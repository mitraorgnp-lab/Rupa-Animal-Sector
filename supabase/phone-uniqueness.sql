-- Idempotent upgrade for existing Rupa Supabase projects that already ran verified-login.sql.
-- Enforces one account per normalized 10-digit phone number across profiles and auth.users.
begin;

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

do $$
begin
 if not exists(
  select 1 from pg_indexes
  where schemaname='public' and indexname='profiles_phone_10_uidx'
 ) then
  create unique index profiles_phone_10_uidx
   on public.profiles (public.normalize_phone_10(phone))
   where public.normalize_phone_10(phone) is not null;
 end if;
end $$;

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

create or replace function public.phone_is_registered(target_phone text) returns boolean
language sql stable security definer set search_path='' as $$
 with norm as (select public.normalize_phone_10(target_phone) as p)
 select case when (select p from norm) is null then false else
  exists(select 1 from public.profiles pr, norm where public.normalize_phone_10(pr.phone)=norm.p)
  or exists(select 1 from auth.users u, norm where public.normalize_phone_10(u.raw_user_meta_data->>'phone')=norm.p)
  or exists(select 1 from auth.users u, norm where public.normalize_phone_10(u.phone)=norm.p)
 end
$$;

revoke all on function public.phone_is_registered(text) from public,anon,authenticated;
grant execute on function public.phone_is_registered(text) to service_role;

commit;
