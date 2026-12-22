-- Apply after technician-signup-wards.sql. Only the login function can call these RPCs.
begin;

-- Limit the transition to ordinary, unlinked registrations awaiting their first login.
create or replace function public.pending_farmer_id(login_email text) returns uuid
 language sql stable security definer set search_path='' as $$
 select p.id from public.profiles p join auth.users u on u.id=p.id
 where lower(u.email)=lower(login_email) and u.email_confirmed_at is null
 and p.role='farmer' and p.is_active and not p.is_super_admin and p.farmer_id is null
 and p.full_name is not null and u.raw_user_meta_data->>'ward' ~ '^[1-7]$'
 and u.raw_user_meta_data->>'requested_role' is distinct from 'technician'
 and not exists (select 1 from rupa_private.technician_applications a where a.applicant=p.id)
$$;

-- The caller supplies a fresh session from signInWithPassword, never browser input.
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
 -- Never attach a farm by a self-reported phone, name or email.
 if p.farmer_id is null and meta->>'ward' ~ '^[1-7]$' and p.full_name is not null then
  insert into public.farmers(full_name,ward_no,tole,phone,created_by)
  values(p.full_name,(meta->>'ward')::int,nullif(left(trim(meta->>'tole'),120),''),p.phone,p.id)
  returning id into farm;
  update public.profiles set farmer_id=farm where id=p.id;
 end if;
 delete from rupa_private.login_challenges where actor=p.id;
 delete from rupa_private.verified_sessions where expires_at<=now();
 insert into rupa_private.verified_sessions(session_id,actor,account_role) values(verified_id,p.id,'farmer');
 return '{"role":"farmer"}';
end $$;

revoke all on function public.pending_farmer_id(text),public.farmer_password_login(uuid,text,uuid)
 from public,anon,authenticated;
grant execute on function public.pending_farmer_id(text),public.farmer_password_login(uuid,text,uuid)
 to service_role;
notify pgrst, 'reload schema';
commit;
