-- Rupa Animal Sector: bootstrap and protect the permanent Super Admin.
-- Apply this migration in the Supabase SQL Editor for project fjnrhfufegqktzxfefwp.
-- It does not create an Auth user. Invite mitra.org.np@gmail.com in Supabase Auth first.

alter table public.profiles
  add column if not exists is_super_admin boolean not null default false;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
      and p.is_super_admin = true
  );
$$;

revoke all on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated;

-- Automatically provision the profile when an invited Auth user is created.
-- The designated address is the only account granted permanent Super Admin.
create or replace function public.handle_new_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, is_active, is_super_admin)
  values (
    new.id,
    case when lower(coalesce(new.email, '')) = 'mitra.org.np@gmail.com'
      then 'admin'::public.user_role else 'technician'::public.user_role end,
    true,
    lower(coalesce(new.email, '')) = 'mitra.org.np@gmail.com'
  )
  on conflict (id) do update
    set role = case when lower(coalesce(new.email, '')) = 'mitra.org.np@gmail.com'
          then 'admin'::public.user_role else public.profiles.role end,
        is_active = case when lower(coalesce(new.email, '')) = 'mitra.org.np@gmail.com'
          then true else public.profiles.is_active end,
        is_super_admin = public.profiles.is_super_admin
          or lower(coalesce(new.email, '')) = 'mitra.org.np@gmail.com';
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_auth_user_profile();

-- Backfill the designated account if it is already present in Supabase Auth.
insert into public.profiles (id, role, is_active, is_super_admin)
select u.id, 'admin'::public.user_role, true, true
from auth.users u
where lower(coalesce(u.email, '')) = 'mitra.org.np@gmail.com'
on conflict (id) do update
  set role = 'admin'::public.user_role,
      is_active = true,
      is_super_admin = true;

-- A normal admin cannot promote accounts to admin or alter the Super Admin.
create or replace function public.protect_super_admin_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not (select public.is_super_admin()) then
    if old.is_super_admin or new.is_super_admin
       or (new.role = 'admin'::public.user_role and old.role is distinct from new.role) then
      raise exception 'Only the Super Admin may assign or change administrator privileges';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_super_admin on public.profiles;
create trigger profiles_protect_super_admin
  before update on public.profiles
  for each row execute function public.protect_super_admin_profile();

-- Super Admin can promote an already-invited Auth user to Admin by email.
-- It intentionally cannot create Auth users or send invitations from the browser.
create or replace function public.grant_admin_by_email(target_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare target_user_id uuid;
begin
  if not (select public.is_super_admin()) then
    raise exception 'Only the Super Admin may create administrator accounts';
  end if;

  select u.id into target_user_id
  from auth.users u
  where lower(u.email) = lower(trim(target_email))
  limit 1;

  if target_user_id is null then
    raise exception 'This email is not registered. Invite the user first.';
  end if;

  insert into public.profiles (id, role, is_active, is_super_admin)
  values (target_user_id, 'admin'::public.user_role, true, false)
  on conflict (id) do update
    set role = 'admin'::public.user_role,
        is_active = true;
end;
$$;

revoke all on function public.grant_admin_by_email(text) from public, anon;
grant execute on function public.grant_admin_by_email(text) to authenticated;
