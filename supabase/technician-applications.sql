-- Apply after verified-login.sql. No signup field can authorize a role.
begin;
create table rupa_private.technician_applications (
 id uuid primary key default gen_random_uuid(),
 applicant uuid not null references public.profiles(id) on delete cascade,
 license text not null check(license ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'),
 ward integer not null check(ward between 1 and 7),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz, reviewed_by uuid
);
revoke all on rupa_private.technician_applications from public,anon,authenticated;
create unique index one_pending_technician_application on rupa_private.technician_applications(applicant)
 where status='pending';

-- Snapshot the original application once. Later changes to user metadata never grant access.
create function rupa_private.record_technician_application() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 insert into rupa_private.technician_applications(applicant,license,ward)
 select new.id,trim(u.raw_user_meta_data->>'requested_license'),(u.raw_user_meta_data->>'ward')::int
 from auth.users u where u.id=new.id and new.role='farmer'
 and u.raw_user_meta_data->>'requested_role'='technician'
 and trim(u.raw_user_meta_data->>'requested_license') ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'
 and u.raw_user_meta_data->>'ward' ~ '^[1-7]$';
 return new;
end $$;
create trigger signup_technician_request after insert on public.profiles
 for each row execute function rupa_private.record_technician_application();

-- Recover applications already submitted via the previous registration form.
insert into rupa_private.technician_applications(applicant,license,ward)
 select p.id,trim(u.raw_user_meta_data->>'requested_license'),(u.raw_user_meta_data->>'ward')::int
 from auth.users u join public.profiles p on p.id=u.id where p.role='farmer'
 and u.raw_user_meta_data->>'requested_role'='technician'
 and trim(u.raw_user_meta_data->>'requested_license') ~ '^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$'
 and u.raw_user_meta_data->>'ward' ~ '^[1-7]$';

create function public.request_technician_access(license_number text,requested_ward integer) returns void
 language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.profiles where id=auth.uid() for update;
 if public.current_user_role() is distinct from 'farmer' then raise exception 'Verified farmer required'; end if;
 insert into rupa_private.technician_applications(applicant,license,ward)
 values(auth.uid(),trim(license_number),requested_ward);
end $$;

create function public.technician_applications() returns table (
 id uuid,full_name text,email text,license text,ward integer,status text,submitted_at timestamptz
) language sql stable security definer set search_path='' as $$
 select a.id,p.full_name,u.email::text,a.license,a.ward,a.status,a.submitted_at
 from rupa_private.technician_applications a join public.profiles p on p.id=a.applicant
 join auth.users u on u.id=a.applicant
 where p.is_active and p.role='farmer' and u.email_confirmed_at is not null and (
  ((select public.current_user_role())='admin' and a.status='pending')
  or ((select public.current_user_role())='farmer' and a.applicant=auth.uid()))
 order by a.submitted_at desc
$$;

create function public.review_technician_application(application_id uuid,approve boolean,wards integer[] default '{}')
 returns void language plpgsql security definer set search_path='' as $$
declare
 app rupa_private.technician_applications;
begin
 if public.current_user_role() is distinct from 'admin' then raise exception 'Administrator required'; end if;
 perform 1 from public.profiles p join auth.users u on u.id=p.id
 join rupa_private.technician_applications a on a.applicant=p.id
 where a.id=application_id and p.is_active and p.role='farmer' and not p.is_super_admin
 and u.email_confirmed_at is not null for update of p;
 if not found or approve is null then raise exception 'Account unavailable'; end if;
 update rupa_private.technician_applications set reviewed_by=auth.uid(),reviewed_at=now(),
 status=case when approve then 'approved' else 'rejected' end
 where id=application_id and status='pending' returning * into app;
 if not found then raise exception 'Already reviewed'; end if;
 if approve then
  if coalesce(cardinality(wards),0)=0 or array_position(wards,null) is not null
   or not wards <@ array[1,2,3,4,5,6,7] then raise exception 'Invalid wards'; end if;
  update public.profiles set role='technician',license_number=app.license,assigned_wards=wards,farmer_id=null
   where id=app.applicant;
 end if;
end $$;
-- Keep the manual administrator authorization form and queue consistent.
create function rupa_private.close_technician_application() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 update rupa_private.technician_applications set reviewed_by=auth.uid(),reviewed_at=now(),
 status=case when new.role='technician' and new.license_number=license then 'approved' else 'rejected' end
 where applicant=new.id and status='pending';
 return null;
end $$;
create trigger close_changed_application after update of role on public.profiles
 for each row when (old.role is distinct from new.role) execute function rupa_private.close_technician_application();

revoke all on function public.request_technician_access(text,integer),public.technician_applications(),
 public.review_technician_application(uuid,boolean,integer[]) from public,anon;
grant execute on function public.request_technician_access(text,integer),public.technician_applications(),
 public.review_technician_application(uuid,boolean,integer[]) to authenticated;
commit;
