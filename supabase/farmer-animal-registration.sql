-- Permanent animal registration by the farmer, or by an assigned technician with explicit farmer consent.
-- The system generates the permanent animal registry code; no tag number needs to be typed.
create or replace function public.register_farmer_animal(
 p_farmer_id uuid,
 p_species public.animal_species,
 p_farmer_consent boolean default false
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 me public.profiles;
 farm public.farmers;
 animal_id uuid;
 generated_code text;
begin
 if auth.uid() is null or p_farmer_consent is not true then
  raise exception 'Explicit farmer consent required';
 end if;
 select * into strict me from public.profiles where id=auth.uid() and is_active for share;
 if public.current_user_role() is null then
  raise exception using errcode='PT403',message='Second factor required';
 end if;
 select * into strict farm from public.farmers where id=p_farmer_id;
 if me.role='farmer' then
  if me.farmer_id is distinct from p_farmer_id then raise exception 'Own farmer record required'; end if;
 elsif me.role='technician' then
  if not coalesce(farm.ward_no=any(me.assigned_wards),false) then raise exception 'Farmer outside assigned ward'; end if;
 elsif me.role<>'admin' then
  raise exception 'Registration not permitted';
 end if;
 generated_code:='RPA-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 insert into public.animals(farmer_id,tag_no,species,species_pending)
 values(p_farmer_id,generated_code,p_species,false)
 returning id into animal_id;
 return animal_id;
end;
$$;
revoke all on function public.register_farmer_animal(uuid,public.animal_species,boolean) from public,anon;
grant execute on function public.register_farmer_animal(uuid,public.animal_species,boolean) to authenticated;
