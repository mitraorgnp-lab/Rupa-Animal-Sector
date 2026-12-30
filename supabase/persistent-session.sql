-- Idempotent migration: extend verified login session lifetime from 8 hours to 30 days
-- so mobile and PWA users stay signed in after closing recent tabs until explicit logout.
-- Security invariants (profile deactivation, role/ward changes, password reset global sign-out)
-- still revoke sessions immediately via rupa_private.revoke_access() and auth.sessions.
begin;

alter table rupa_private.verified_sessions
 alter column expires_at set default now()+interval '30 days';

update rupa_private.verified_sessions
set expires_at=greatest(expires_at,now()+interval '30 days')
where expires_at>now();

create or replace function public.login_step(step text, admin_portal boolean, actor_id uuid default null,
 challenge uuid default null, verified_id uuid default null, login_email text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c rupa_private.login_challenges;
 p public.profiles;
 u auth.users;
 farm uuid;
 ward text;
 reg_phone text;
 reg_tole text;
 farmer_app_status text;
begin
 if step='direct' then
  if admin_portal then return '{"error":"credentials"}'; end if;
  select * into p from public.profiles where id=actor_id for update;
  select * into u from auth.users where id=actor_id;
  if p.id is null or u.email is distinct from login_email
    or u.email_confirmed_at is null or verified_id is null
    or not exists(select 1 from auth.sessions where id=verified_id and user_id=actor_id)
    then return '{"error":"credentials"}'; end if;
  if p.role='admin' then
   if not p.is_active then return '{"error":"credentials"}'; end if;
   return '{"require_otp":true}';
  end if;
  if not p.is_active then
   select fa.status into farmer_app_status
   from rupa_private.farmer_applications fa
   where fa.applicant=p.id
   order by fa.submitted_at desc
   limit 1;
   if farmer_app_status='pending' then return '{"error":"pending_approval"}'; end if;
   if farmer_app_status='rejected' then return '{"error":"rejected_approval"}'; end if;
   return '{"error":"credentials"}';
  end if;
  ward:=u.raw_user_meta_data->>'ward';
  reg_phone:=coalesce(p.phone,public.normalize_phone_10(u.raw_user_meta_data->>'phone'));
  reg_tole:=nullif(left(trim(coalesce(u.raw_user_meta_data->>'tole','')),120),'');
  if p.role='farmer' and p.farmer_id is null and ward ~ '^[1-7]$' and p.full_name is not null then
   insert into public.farmers(full_name,ward_no,tole,phone,created_by)
   values(p.full_name,ward::int,reg_tole,reg_phone,p.id) returning id into farm;
   update public.profiles set farmer_id=farm,
    phone=coalesce(p.phone,case when reg_phone is not null and not exists(select 1 from public.profiles x where x.id<>p.id and public.normalize_phone_10(x.phone)=public.normalize_phone_10(reg_phone)) then reg_phone end)
    where id=p.id;
  end if;
  delete from rupa_private.verified_sessions where expires_at<=now();
  insert into rupa_private.verified_sessions(session_id,actor,account_role,expires_at)
   values(verified_id,p.id,p.role,now()+interval '30 days')
   on conflict(session_id) do update set actor=excluded.actor,account_role=excluded.account_role,expires_at=now()+interval '30 days';
  return jsonb_build_object('role',p.role);
 elsif step='begin' then
  select * into p from public.profiles where id=actor_id and is_active for update;
  select * into u from auth.users where id=actor_id;
  if p.id is null or p.role<>'admin' or u.email is distinct from login_email
    or u.email_confirmed_at is null then return '{"error":"credentials"}'; end if;
  insert into rupa_private.login_challenges(actor,portal_admin,account_role,email)
  values(actor_id,admin_portal,p.role,u.email)
  on conflict(actor) do update set nonce=gen_random_uuid(),sent_at=now(),attempts=0,
   portal_admin=excluded.portal_admin,account_role=excluded.account_role,email=excluded.email
  where login_challenges.sent_at<=now()-interval '60 seconds'
  returning * into c;
  if not found then return '{"error":"cooldown"}'; end if;
 else
  select * into p from public.profiles where is_active and id=(
   select actor from rupa_private.login_challenges where nonce=challenge) for update;
  select * into u from auth.users where id=p.id;
  select * into c from rupa_private.login_challenges where nonce=challenge and portal_admin=admin_portal for update;
  if c.actor is null or p.id is null or p.role<>c.account_role or u.email is distinct from c.email
   or c.sent_at<=now()-interval '5 minutes' then return '{"error":"expired"}'; end if;
  if step='complete' then
   if c.attempts<1 or actor_id is distinct from c.actor or login_email is distinct from c.email
    or not exists(select 1 from auth.sessions where id=verified_id and user_id=c.actor and created_at>=c.sent_at)
    then return '{"error":"expired"}'; end if;
   ward:=u.raw_user_meta_data->>'ward';
   reg_phone:=coalesce(p.phone,public.normalize_phone_10(u.raw_user_meta_data->>'phone'));
   reg_tole:=nullif(left(trim(coalesce(u.raw_user_meta_data->>'tole','')),120),'');
   if p.role='farmer' and p.farmer_id is null and ward ~ '^[1-7]$' and p.full_name is not null then
    insert into public.farmers(full_name,ward_no,tole,phone,created_by)
    values(p.full_name,ward::int,reg_tole,reg_phone,p.id) returning id into farm;
    update public.profiles set farmer_id=farm,
     phone=coalesce(p.phone,case when reg_phone is not null and not exists(select 1 from public.profiles x where x.id<>p.id and public.normalize_phone_10(x.phone)=public.normalize_phone_10(reg_phone)) then reg_phone end)
     where id=p.id;
   end if;
   delete from rupa_private.login_challenges where nonce=challenge;
   delete from rupa_private.verified_sessions where expires_at<=now();
   insert into rupa_private.verified_sessions(session_id,actor,account_role,expires_at)
    values(verified_id,c.actor,p.role,now()+interval '30 days')
    on conflict(session_id) do update set actor=excluded.actor,account_role=excluded.account_role,expires_at=now()+interval '30 days';
   return jsonb_build_object('role',p.role);
  elsif c.attempts>=5 then return '{"error":"limit"}';
  elsif step='attempt' then
   update rupa_private.login_challenges set attempts=attempts+1 where nonce=challenge;
  elsif step='resend' then
   if c.sent_at>now()-interval '60 seconds' then return '{"error":"cooldown"}'; end if;
   update rupa_private.login_challenges set sent_at=now(),nonce=gen_random_uuid()
    where nonce=challenge returning * into c;
  else raise exception 'Invalid login step';
  end if;
 end if;
 return jsonb_build_object('nonce',c.nonce,'email',c.email,'actor',c.actor);
end $$;

create or replace function public.farmer_password_login(actor_id uuid,login_email text,verified_id uuid)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare
 p public.profiles;
 meta jsonb;
 farm uuid;
begin
 select * into p from public.profiles where id=actor_id and is_active for update;
 if not found then return '{"error":"credentials"}'; end if;
 if p.role<>'farmer' or p.is_super_admin then return '{"otp":true}'; end if;
 select u.raw_user_meta_data into meta from auth.users u
 join auth.sessions s on s.user_id=u.id
 where u.id=p.id and u.email=login_email and u.email_confirmed_at is not null
 and s.id=verified_id and s.created_at>=now()-interval '2 minutes';
 if not found then return '{"error":"credentials"}'; end if;
 if meta->>'requested_role'='technician' then return '{"otp":true}'; end if;
 if p.farmer_id is null and meta->>'ward' ~ '^[1-7]$' and p.full_name is not null then
  insert into public.farmers(full_name,ward_no,tole,phone,created_by)
  values(p.full_name,(meta->>'ward')::int,nullif(left(trim(meta->>'tole'),120),''),p.phone,p.id)
  returning id into farm;
  update public.profiles set farmer_id=farm where id=p.id;
 end if;
 delete from rupa_private.login_challenges where actor=p.id;
 delete from rupa_private.verified_sessions where expires_at<=now();
 insert into rupa_private.verified_sessions(session_id,actor,account_role,expires_at)
  values(verified_id,p.id,'farmer',now()+interval '30 days')
  on conflict(session_id) do update set actor=excluded.actor,account_role=excluded.account_role,expires_at=now()+interval '30 days';
 return '{"role":"farmer"}';
end $$;

revoke all on function public.login_step(text,boolean,uuid,uuid,uuid,text),public.farmer_password_login(uuid,text,uuid)
 from public,anon,authenticated;
grant execute on function public.login_step(text,boolean,uuid,uuid,uuid,text),public.farmer_password_login(uuid,text,uuid)
 to service_role;

notify pgrst, 'reload schema';
commit;
