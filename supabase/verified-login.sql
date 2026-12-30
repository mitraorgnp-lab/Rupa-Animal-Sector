-- Apply once, after workspace-write.sql. Existing accounts and records are retained.
begin;
alter table public.profiles add column if not exists is_super_admin boolean not null default false;
alter table public.profiles alter column role set default 'farmer';

-- Normalize a Nepali phone number to exactly 10 ASCII digits (legacy +977/977 normalized for uniqueness checks).
create or replace function public.normalize_phone_10(raw text) returns text
language sql immutable set search_path='' as $$
 select case
  when s ~ '^[0-9]{10}$' then s
  when s ~ '^\+?977[0-9]{10}$' then right(s,10)
  else null
 end
 from (
  select regexp_replace(translate(trim(coalesce(raw,'')),'०१२३४५६७८९','0123456789'),'[\s()-]','','g') as s
 ) norm
$$;

-- Never derive privileges or registry ownership from user-supplied metadata.
-- Persist normalized 10-digit phone and block duplicates across accounts.
create or replace function public.handle_new_auth_user_profile() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 reg_phone text;
begin
 reg_phone:=public.normalize_phone_10(coalesce(new.raw_user_meta_data->>'phone',new.phone));
 if reg_phone is not null and exists(
  select 1 from public.profiles x
  where x.id<>new.id and public.normalize_phone_10(x.phone)=reg_phone
 ) then
  raise exception 'duplicate_phone' using errcode='23505';
 end if;
 insert into public.profiles(id,role,full_name,phone)
 values(new.id,'farmer',nullif(left(trim(new.raw_user_meta_data->>'full_name'),100),''),reg_phone)
 on conflict(id) do nothing;
 return new;
end $$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
 for each row execute function public.handle_new_auth_user_profile();

create unique index if not exists profiles_phone_10_uidx
 on public.profiles (public.normalize_phone_10(phone))
 where public.normalize_phone_10(phone) is not null;

-- Server-only check across confirmed profiles and pending auth.users registrations.
create or replace function public.phone_is_registered(target_phone text) returns boolean
language sql stable security definer set search_path='' as $$
 with norm as (select public.normalize_phone_10(target_phone) as p)
 select case when (select p from norm) is null then false else
  exists(select 1 from public.profiles pr, norm where public.normalize_phone_10(pr.phone)=norm.p)
  or exists(select 1 from auth.users u, norm where public.normalize_phone_10(u.raw_user_meta_data->>'phone')=norm.p)
  or exists(select 1 from auth.users u, norm where public.normalize_phone_10(u.phone)=norm.p)
 end
$$;

-- Only the server can exchange a successful password check for a challenge.
create table rupa_private.login_challenges(
 actor uuid primary key references auth.users on delete cascade,
 nonce uuid not null unique default gen_random_uuid(),
 portal_admin boolean not null, account_role public.user_role not null, email text not null,
 sent_at timestamptz not null default now(), attempts int not null default 0
);
create table rupa_private.verified_sessions(
 session_id uuid primary key, actor uuid not null references auth.users on delete cascade,
 account_role public.user_role not null, expires_at timestamptz not null default now()+interval '8 hours'
);
create index verified_sessions_actor on rupa_private.verified_sessions(actor);
revoke all on rupa_private.login_challenges,rupa_private.verified_sessions from public,anon,authenticated;

create function public.login_address(identifier text) returns text
language sql stable security definer set search_path='' as $$
 select min(u.email) from auth.users u join public.profiles p on p.id=u.id
 left join public.farmers f on f.id=p.farmer_id
 where p.is_active and (p.id::text=lower(identifier)
  or (p.role='technician' and p.license_number=identifier)
  or (p.role='farmer' and f.farmer_code=identifier))
 having count(*)=1
$$;

-- The row lock serializes sends, attempt reservations and one-time consumption.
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
  if not p.is_active then return '{"error":"credentials"}'; end if;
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
  insert into rupa_private.verified_sessions(session_id,actor,account_role) values(verified_id,p.id,p.role)
   on conflict(session_id) do update set actor=excluded.actor,account_role=excluded.account_role,expires_at=now()+interval '8 hours';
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
   -- Provision a new registry row only after mailbox verification. Never claim a pre-existing farm.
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
   insert into rupa_private.verified_sessions(session_id,actor,account_role) values(verified_id,c.actor,p.role);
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
revoke all on function public.login_step(text,boolean,uuid,uuid,uuid,text),public.login_address(text),public.phone_is_registered(text) from public,anon,authenticated;
grant execute on function public.login_step(text,boolean,uuid,uuid,uuid,text),public.login_address(text),public.phone_is_registered(text) to service_role;

-- A password-only or OTP-only GoTrue session has no matching application grant.
create function public.verified_role() returns public.user_role
language sql stable security definer set search_path='' as $$
 select p.role from public.profiles p
 join rupa_private.verified_sessions v on v.actor=p.id and v.account_role=p.role
 join auth.sessions s on s.id=v.session_id and s.user_id=p.id
 where p.id=auth.uid() and p.is_active and v.expires_at>now()
 and v.session_id=(auth.jwt()->>'session_id')::uuid
$$;
create or replace function public.current_user_role() returns public.user_role
language sql stable security definer set search_path='' as $$
 select r from public.verified_role() r cross join rupa_private.settings s
 where r<>'admin' or not s.admin_mfa or auth.jwt()->>'aal'='aal2'
$$;
create or replace function public.current_user_farmer_id() returns uuid
language sql stable security definer set search_path='' as $$
 select farmer_id from public.profiles where id=auth.uid() and public.current_user_role()='farmer'
$$;
create or replace function public.current_user_wards() returns integer[]
language sql stable security definer set search_path='' as $$
 select assigned_wards from public.profiles where id=auth.uid() and public.current_user_role() is not null
$$;
create or replace function public.can_read_service_photo(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.service_logs l join public.farmers f on f.id=l.farmer_id
 where l.photo_url=object_name and (public.current_user_role()='admin' or
  (public.current_user_role()='technician' and l.technician_id=auth.uid() and f.ward_no=any(public.current_user_wards()))))
$$;
revoke insert,update,delete on public.profiles from anon,authenticated,public;
drop policy if exists "Admins manage profiles" on public.profiles;
drop policy if exists "Profiles are visible to self or admins" on public.profiles;
create policy "Verified profiles" on public.profiles for select to authenticated
 using ((id=auth.uid() and (select public.verified_role()) is not null) or (select public.current_user_role())='admin');

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and is_super_admin and public.current_user_role()='admin')
$$;
create or replace function public.grant_admin_by_email(target_email text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_super_admin() then raise exception 'Only a verified Super Admin can promote'; end if;
 update public.profiles p set role='admin', assigned_wards=array[1,2,3,4,5,6,7],farmer_id=null
 from auth.users u where u.id=p.id and lower(u.email)=lower(trim(target_email)) and u.email_confirmed_at is not null
 and p.is_active and p.role<>'admin';
 if not found then raise exception 'Account not registered or not eligible'; end if;
end $$;
create function public.authorize_technician(target_email text, license text, wards integer[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.current_user_role() is distinct from 'admin' then raise exception 'Administrator required'; end if;
 if nullif(trim(license),'') is null or length(license)>80 or coalesce(cardinality(wards),0)=0
  or array_position(wards,null) is not null or not wards <@ array[1,2,3,4,5,6,7] then raise exception 'Invalid license or wards'; end if;
 update public.profiles p set role='technician',assigned_wards=wards,license_number=trim(license),farmer_id=null
 from auth.users u where u.id=p.id and lower(u.email)=lower(trim(target_email)) and u.email_confirmed_at is not null
 and p.is_active and p.role='farmer' and not p.is_super_admin;
 if not found then raise exception 'Account not eligible'; end if;
end $$;
create function rupa_private.revoke_access() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from rupa_private.verified_sessions where actor=old.id;
 delete from rupa_private.login_challenges where actor=old.id;
 return null;
end $$;
create trigger revoke_changed_access after update of role,is_active,is_super_admin,assigned_wards or delete on public.profiles
 for each row execute function rupa_private.revoke_access();
revoke all on function public.verified_role(),public.is_super_admin(),public.grant_admin_by_email(text),
 public.authorize_technician(text,text,integer[]) from public,anon;
grant execute on function public.verified_role(),public.is_super_admin(),public.grant_admin_by_email(text),
 public.authorize_technician(text,text,integer[]) to authenticated;
commit;
