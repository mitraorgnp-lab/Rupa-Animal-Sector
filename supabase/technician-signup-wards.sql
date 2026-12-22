-- Technicians choose no service wards at signup. Administrators assign them on approval.
begin;
alter table rupa_private.technician_applications alter column ward drop not null;

create or replace function rupa_private.record_technician_application() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 insert into rupa_private.technician_applications(applicant,license,ward)
 select new.id,trim(u.raw_user_meta_data->>'requested_license'),
  case when u.raw_user_meta_data->>'ward' ~ '^[1-7]$' then (u.raw_user_meta_data->>'ward')::int end
 from auth.users u where u.id=new.id and new.role='farmer'
 and u.raw_user_meta_data->>'requested_role'='technician'
 and trim(u.raw_user_meta_data->>'requested_license') ~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{1,79}$';
 return new;
end $$;

-- Recover missed requests only when no previous review or application exists.
insert into rupa_private.technician_applications(applicant,license)
 select p.id,trim(u.raw_user_meta_data->>'requested_license')
 from public.profiles p join auth.users u on u.id=p.id
 where p.role='farmer' and p.is_active
 and u.raw_user_meta_data->>'requested_role'='technician'
 and trim(u.raw_user_meta_data->>'requested_license') ~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{1,79}$'
 and not exists (select 1 from rupa_private.technician_applications a where a.applicant=p.id)
 on conflict do nothing;
commit;
