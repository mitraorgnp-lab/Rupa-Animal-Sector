-- Allow a farmer to edit their own contact and address details.
-- Official full name and the immutable Farmer ID are deliberately not parameters.
create or replace function public.update_my_farmer_profile(
 p_phone text,
 p_tole text,
 p_ward integer
)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
declare
 me public.profiles;
begin
 if auth.uid() is null or public.current_user_role() is distinct from 'farmer' then
  raise exception 'Farmer access required';
 end if;

 select * into strict me
 from public.profiles
 where id=auth.uid() and is_active and role='farmer'
 for share;

 if me.farmer_id is null then
  raise exception 'Farmer profile is not linked';
 end if;

 if p_ward is null or p_ward < 1 or p_ward > 7 then
  raise exception 'Invalid ward';
 end if;

 update public.farmers
 set phone=nullif(trim(coalesce(p_phone,'')),''),
     tole=nullif(trim(coalesce(p_tole,'')),''),
     ward_no=p_ward
 where id=me.farmer_id;

 if not found then
  raise exception 'Farmer record not found';
 end if;

 return true;
end;
$$;

revoke all on function public.update_my_farmer_profile(text,text,integer) from public;
grant execute on function public.update_my_farmer_profile(text,text,integer) to authenticated;
