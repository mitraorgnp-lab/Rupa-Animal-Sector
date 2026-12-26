-- Permanent animal registration by the farmer, or by an assigned technician with explicit farmer consent.
alter table public.animals add column if not exists registration_method text not null default 'legacy' check(registration_method in ('legacy','farmer_self','technician_assisted','admin_assisted'));
alter table public.animals add column if not exists registration_consent_at timestamptz;
alter table public.animals add column if not exists registration_actor uuid references public.profiles(id);
alter table public.animals add column if not exists removed_at timestamptz;
-- Optional custom animal ID (or auto-generated RPA-... code when blank).
drop function if exists public.register_farmer_animal(uuid,public.animal_species,boolean);
drop function if exists public.register_farmer_animal(uuid,public.animal_species,boolean,text);
create or replace function public.register_farmer_animal(
 p_farmer_id uuid,
 p_species public.animal_species,
 p_farmer_consent boolean default false,
 p_custom_name text default null,
 p_animal_tag text default null,
 p_livestock_counts jsonb default null
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 me public.profiles;
 farm public.farmers;
 animal_id uuid;
 generated_code text;
 clean_name text := nullif(left(trim(coalesce(p_custom_name,'')),60),'');
 clean_tag text := nullif(left(regexp_replace(trim(coalesce(p_animal_tag,'')),'\s+',' ','g'),40),'');
 cur_counts jsonb;
 species_key text := p_species::text;
 prev_explicit int;
 prev_registered int;
 next_count int;
 cur_note text;
begin
 if auth.uid() is null or p_farmer_consent is not true then
  raise exception 'Explicit farmer consent required';
 end if;
 select * into strict me from public.profiles where id=auth.uid() and is_active for share;
 if public.current_user_role() is null then
  raise exception using errcode='PT403',message='Second factor required';
 end if;
 select * into strict farm from public.farmers where id=p_farmer_id for update;
 if me.role='farmer' then
  if me.farmer_id is distinct from p_farmer_id then raise exception 'Own farmer record required'; end if;
 elsif me.role='technician' then
  if not coalesce(farm.ward_no=any(me.assigned_wards),false) then raise exception 'Farmer outside assigned ward'; end if;
 elsif me.role<>'admin' then
  raise exception 'Registration not permitted';
 end if;
 if clean_tag is not null then
  if exists(select 1 from public.animals a where lower(trim(a.tag_no))=lower(clean_tag)) then
   raise exception 'Animal ID already exists';
  end if;
  generated_code:=clean_tag;
 else
  generated_code:='RPA-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 end if;
 select count(*)::int into prev_registered
 from public.animals a
 where a.farmer_id=p_farmer_id and a.species=p_species and a.removed_at is null;
 insert into public.animals(farmer_id,tag_no,species,breed,species_pending,registration_method,registration_consent_at,registration_actor)
 values(p_farmer_id,generated_code,p_species,
  case when p_species='other' then clean_name else null end,
  false,
  case me.role when 'farmer' then 'farmer_self' when 'technician' then 'technician_assisted' else 'admin_assisted' end,
  now(),me.id)
 returning id into animal_id;
 if p_livestock_counts is not null then
  update public.farmers
  set livestock_counts=rupa_private.sanitize_livestock_counts(p_livestock_counts)
  where id=p_farmer_id;
 else
  cur_counts:=coalesce(farm.livestock_counts,'{"cow":0,"buffalo":0,"goat":0,"other":0}'::jsonb);
  prev_explicit:=greatest(0,coalesce(nullif(cur_counts->>species_key,'')::int,0));
  next_count:=least(9999,greatest(prev_explicit,prev_registered)+1);
  cur_counts:=jsonb_set(cur_counts,array[species_key],to_jsonb(next_count),true);
  if p_species='other' and clean_name is not null then
   cur_note:=trim(coalesce(cur_counts->>'otherNote',''));
   if cur_note='' then
    cur_counts:=jsonb_set(cur_counts,'{otherNote}',to_jsonb(clean_name),true);
   elsif position(lower(clean_name) in lower(cur_note))=0 and length(cur_note||', '||clean_name)<=120 then
    cur_counts:=jsonb_set(cur_counts,'{otherNote}',to_jsonb(cur_note||', '||clean_name),true);
   end if;
  end if;
  update public.farmers set livestock_counts=cur_counts where id=p_farmer_id;
 end if;
 return animal_id;
end;
$$;
revoke all on function public.register_farmer_animal(uuid,public.animal_species,boolean,text,text,jsonb) from public,anon;
grant execute on function public.register_farmer_animal(uuid,public.animal_species,boolean,text,text,jsonb) to authenticated;

create or replace function public.remove_farmer_animal(
 p_farmer_id uuid,
 p_animal_tag text,
 p_livestock_counts jsonb default null
) returns boolean
language plpgsql security definer set search_path='' as $$
declare
 me public.profiles;
 farm public.farmers;
 clean_tag text := nullif(trim(coalesce(p_animal_tag,'')),'');
begin
 if auth.uid() is null then
  raise exception 'Authentication required';
 end if;
 if clean_tag is null then
  raise exception 'Animal tag required';
 end if;
 select * into strict me from public.profiles where id=auth.uid() and is_active for share;
 if public.current_user_role() is null then
  raise exception using errcode='PT403',message='Second factor required';
 end if;
 select * into strict farm from public.farmers where id=p_farmer_id for update;
 if me.role='farmer' then
  if me.farmer_id is distinct from p_farmer_id then raise exception 'Own farmer record required'; end if;
 elsif me.role='technician' then
  if not coalesce(farm.ward_no=any(me.assigned_wards),false) then raise exception 'Farmer outside assigned ward'; end if;
 elsif me.role<>'admin' then
  raise exception 'Removal not permitted';
 end if;
 update public.animals
 set removed_at=now()
 where farmer_id=p_farmer_id
   and tag_no=clean_tag
   and removed_at is null;
 if not found then
  raise exception 'Registered animal not found';
 end if;
 if p_livestock_counts is not null then
  update public.farmers
  set livestock_counts=rupa_private.sanitize_livestock_counts(p_livestock_counts)
  where id=p_farmer_id;
 end if;
 return true;
end;
$$;
revoke all on function public.remove_farmer_animal(uuid,text,jsonb) from public,anon;
grant execute on function public.remove_farmer_animal(uuid,text,jsonb) to authenticated;
