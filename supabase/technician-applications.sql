-- Apply after verified-login.sql. Safe to re-run on an existing database.
-- No signup field can authorize a role without administrator approval.
begin;
create table if not exists rupa_private.technician_applications (
 id uuid primary key default gen_random_uuid(),
 applicant uuid not null references public.profiles(id) on delete cascade,
 license text not null check(license ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'),
 ward integer check(ward is null or ward between 1 and 7),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz, reviewed_by uuid
);
revoke all on rupa_private.technician_applications from public,anon,authenticated;
create unique index if not exists one_pending_technician_application
 on rupa_private.technician_applications(applicant)
 where status='pending';

-- Upsert a pending technician application from auth.users metadata whenever a farmer profile
-- is created OR when an unconfirmed user re-submits registration with technician metadata.
create or replace function rupa_private.upsert_signup_technician_application(target_user uuid)
 returns void language plpgsql security definer set search_path='' as $$
declare
 clean_license text;
 req_ward integer;
begin
 select regexp_replace(trim(coalesce(u.raw_user_meta_data->>'requested_license','')),'\s+','-','g'),
        case when coalesce(u.raw_user_meta_data->>'ward','') ~ '^[1-7]$' then (u.raw_user_meta_data->>'ward')::int end
 into clean_license, req_ward
 from auth.users u
 join public.profiles p on p.id=u.id
 where u.id=target_user
   and p.is_active
   and p.role='farmer'
   and u.raw_user_meta_data->>'requested_role'='technician';

 if clean_license is not null
    and clean_license ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'
    and (req_ward is null or req_ward between 1 and 7)
    and not exists(
     select 1 from rupa_private.technician_applications a
     where a.applicant=target_user and a.status='approved'
    ) then
  insert into rupa_private.technician_applications(applicant,license,ward)
  values(target_user,clean_license,req_ward)
  on conflict(applicant) where status='pending'
  do update set license=excluded.license,ward=excluded.ward,submitted_at=now();
 end if;
end $$;

create or replace function rupa_private.record_technician_application() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 perform rupa_private.upsert_signup_technician_application(new.id);
 return new;
end $$;

drop trigger if exists signup_technician_request on public.profiles;
create trigger signup_technician_request after insert on public.profiles
 for each row execute function rupa_private.record_technician_application();

drop trigger if exists auth_user_technician_request on auth.users;
create trigger auth_user_technician_request after insert or update of raw_user_meta_data on auth.users
 for each row execute function rupa_private.record_technician_application();

-- Explicit server-only helper called by rupa-login after auth.signUp succeeds.
create or replace function public.record_signup_technician_application(
 applicant_id uuid, license_number text, requested_ward integer default null
) returns void language plpgsql security definer set search_path='' as $$
declare
 clean_license text := regexp_replace(trim(coalesce(license_number,'')),'\s+','-','g');
begin
 if applicant_id is null
    or clean_license !~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'
    or (requested_ward is not null and requested_ward not between 1 and 7) then
  return;
 end if;
 if exists(select 1 from public.profiles p where p.id=applicant_id and p.is_active and p.role='farmer') then
  insert into rupa_private.technician_applications(applicant,license,ward)
  values(applicant_id,clean_license,requested_ward)
  on conflict(applicant) where status='pending'
  do update set license=excluded.license,ward=excluded.ward,submitted_at=now();
 end if;
end $$;
revoke all on function public.record_signup_technician_application(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.record_signup_technician_application(uuid,text,integer) to service_role;

-- Recover any applications already submitted via registration metadata.
insert into rupa_private.technician_applications(applicant,license,ward)
 select p.id,
        regexp_replace(trim(u.raw_user_meta_data->>'requested_license'),'\s+','-','g'),
        case when coalesce(u.raw_user_meta_data->>'ward','') ~ '^[1-7]$' then (u.raw_user_meta_data->>'ward')::int end
 from auth.users u join public.profiles p on p.id=u.id
 where p.role='farmer'
   and u.raw_user_meta_data->>'requested_role'='technician'
   and regexp_replace(trim(coalesce(u.raw_user_meta_data->>'requested_license','')),'\s+','-','g') ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'
   and not exists(select 1 from rupa_private.technician_applications a where a.applicant=p.id)
 on conflict(applicant) where status='pending' do nothing;

create or replace function public.request_technician_access(license_number text,requested_ward integer) returns void
 language plpgsql security definer set search_path='' as $$
declare
 clean_license text := regexp_replace(trim(coalesce(license_number,'')),'\s+','-','g');
begin
 perform 1 from public.profiles where id=auth.uid() for update;
 if public.current_user_role() is distinct from 'farmer' then raise exception 'Verified farmer required'; end if;
 insert into rupa_private.technician_applications(applicant,license,ward)
 values(auth.uid(),clean_license,requested_ward);
end $$;

drop function if exists public.technician_applications();
create function public.technician_applications() returns table (
 id uuid,
 full_name text,
 email text,
 phone text,
 tole text,
 license text,
 ward integer,
 email_confirmed boolean,
 status text,
 submitted_at timestamptz
) language plpgsql volatile security definer set search_path='' as $$
#variable_conflict use_column
declare
 caller_role public.user_role := public.current_user_role();
begin
 if caller_role is null then
  return;
 end if;

 -- Auto-sync any signup metadata requests that have not yet been copied into technician_applications.
 if caller_role='admin' then
  insert into rupa_private.technician_applications as ta (applicant,license,ward)
   select p.id,
          regexp_replace(trim(u.raw_user_meta_data->>'requested_license'),'\s+','-','g'),
          case when coalesce(u.raw_user_meta_data->>'ward','') ~ '^[1-7]$' then (u.raw_user_meta_data->>'ward')::int end
   from auth.users u join public.profiles p on p.id=u.id
   where p.is_active and p.role='farmer'
     and u.raw_user_meta_data->>'requested_role'='technician'
     and regexp_replace(trim(coalesce(u.raw_user_meta_data->>'requested_license','')),'\s+','-','g') ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'
     and not exists(select 1 from rupa_private.technician_applications a where a.applicant=p.id)
  on conflict(applicant) where ta.status='pending' do nothing;
 end if;

 return query
  select a.id,
         coalesce(p.full_name, nullif(trim(u.raw_user_meta_data->>'full_name'),'')),
         u.email::text,
         coalesce(p.phone, nullif(trim(u.raw_user_meta_data->>'phone'),'')),
         nullif(trim(u.raw_user_meta_data->>'tole'),''),
         a.license,
         a.ward,
         (u.email_confirmed_at is not null) as email_confirmed,
         a.status,
         a.submitted_at
  from rupa_private.technician_applications a
  join public.profiles p on p.id=a.applicant
  join auth.users u on u.id=a.applicant
  where p.is_active and p.role='farmer' and (
   (caller_role='admin' and a.status='pending')
   or (caller_role='farmer' and a.applicant=auth.uid())
  )
  order by a.submitted_at desc;
end $$;

create or replace function public.review_technician_application(application_id uuid,approve boolean,wards integer[] default '{}')
 returns void language plpgsql security definer set search_path='' as $$
declare
 app rupa_private.technician_applications;
begin
 if public.current_user_role() is distinct from 'admin' then raise exception 'Administrator required'; end if;
 perform 1 from public.profiles p join auth.users u on u.id=p.id
 join rupa_private.technician_applications a on a.applicant=p.id
 where a.id=application_id and p.is_active and p.role='farmer' and not p.is_super_admin
 for update of p;
 if not found or approve is null then raise exception 'Account unavailable'; end if;
 update rupa_private.technician_applications set reviewed_by=auth.uid(),reviewed_at=now(),
 status=case when approve then 'approved' else 'rejected' end
 where id=application_id and status='pending' returning * into app;
 if not found then raise exception 'Already reviewed'; end if;
 if approve then
  if coalesce(cardinality(wards),0)=0 or array_position(wards,null) is not null
   or not wards <@ array[1,2,3,4,5,6,7] then raise exception 'Invalid wards'; end if;
  if exists(select 1 from public.profiles x where x.id<>app.applicant and lower(x.license_number)=lower(app.license)) then
   raise exception 'Duplicate license' using errcode='23505';
  end if;
  update public.profiles set role='technician',license_number=app.license,assigned_wards=wards,farmer_id=null
   where id=app.applicant;
  update auth.users set email_confirmed_at=coalesce(email_confirmed_at,now())
   where id=app.applicant and email_confirmed_at is null;
 end if;
end $$;

-- Confirm any technicians already approved by an administrator so they can log in immediately.
update auth.users u set email_confirmed_at=coalesce(u.email_confirmed_at,now())
 from public.profiles p
 where p.id=u.id and p.role='technician' and p.is_active and u.email_confirmed_at is null;

-- Keep the manual administrator authorization form and queue consistent.
create or replace function rupa_private.close_technician_application() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 update rupa_private.technician_applications set reviewed_by=auth.uid(),reviewed_at=now(),
 status=case when new.role='technician' and new.license_number=license then 'approved' else 'rejected' end
 where applicant=new.id and status='pending';
 return null;
end $$;
drop trigger if exists close_changed_application on public.profiles;
create trigger close_changed_application after update of role on public.profiles
 for each row when (old.role is distinct from new.role) execute function rupa_private.close_technician_application();

revoke all on function public.request_technician_access(text,integer),public.technician_applications(),
 public.review_technician_application(uuid,boolean,integer[]) from public,anon;
grant execute on function public.request_technician_access(text,integer),public.technician_applications(),
 public.review_technician_application(uuid,boolean,integer[]) to authenticated;
commit;
