create function public.apply_workspace_change(actor uuid,operation uuid,commands jsonb,offline boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 me public.profiles;
 cfg rupa_private.settings;
 item jsonb; x jsonb; action_name text;
 key_id uuid; fid uuid; tag text; c public.technician_requests;
 loc jsonb; info jsonb; event_kind_value text;
 animal_item jsonb; farm_row public.farmers; batch_row public.payment_batches;
 b_tech uuid; b_start date; b_end date; b_count int; b_total numeric(12,2);
begin
 if actor is distinct from auth.uid() or actor is null then raise exception 'Wrong session'; end if;
 select * into strict me from public.profiles where id=actor and is_active for share;
 if public.current_user_role() is null then raise exception using errcode='PT403',message='Second factor required'; end if;
 if jsonb_typeof(commands) is distinct from 'array' or jsonb_array_length(commands) not between 1 and 2500 then
  raise exception 'Invalid changes'; end if;
 insert into rupa_private.receipts(actor,operation,actions)
 values(me.id,operation,array(select v->>'kind' from jsonb_array_elements(commands) v))
 on conflict on constraint receipts_pkey do nothing;
 if not found then return operation; end if;
 select * into strict cfg from rupa_private.settings;
 for item in select value from jsonb_array_elements(commands) loop
  action_name:=item->>'kind'; x:=item->'data'; key_id:=(x->>'id')::uuid;
  case action_name
  when 'farmer' then
   if me.role='farmer' or nullif(trim(x->>'name'),'') is null or (x->>'ward') is null
    or (me.role='technician' and not coalesce((x->>'ward')::int=any(me.assigned_wards),false))
   then raise exception 'Invalid farmer or ward'; end if;
   insert into public.farmers(id,full_name,full_name_ne,phone,tole,ward_no,created_by)
    values(key_id,trim(x->>'name'),x->>'nameNe',x->>'phone',x->>'tole',(x->>'ward')::int,me.id);
   if jsonb_typeof(x->'animalDetails')='array' and jsonb_array_length(x->'animalDetails')>0 then
    for animal_item in select value from jsonb_array_elements(x->'animalDetails') loop
     tag:=nullif(trim(animal_item->>'tag'),'');
     if tag is not null then
      insert into public.animals(farmer_id,tag_no,species,breed,age_months,species_pending)
      values(key_id,tag,coalesce(nullif(animal_item->>'species',''),'other')::public.animal_species,
       nullif(trim(animal_item->>'breed'),''),nullif(trim(coalesce(animal_item->>'ageMonths','')),'')::int,false);
     end if;
    end loop;
   else
    for tag in select distinct trim(value) from jsonb_array_elements_text(x->'animals') where trim(value)<>'' loop
     insert into public.animals(farmer_id,tag_no,species,species_pending) values(key_id,tag,'other',true);
    end loop;
   end if;
  when 'farmer_update' then
   if me.role='farmer' or nullif(trim(x->>'name'),'') is null or (x->>'ward') is null then
    raise exception 'Invalid farmer details'; end if;
   select * into farm_row from public.farmers where id=key_id for update;
   if farm_row.id is null or (me.role='technician' and (
     not coalesce(farm_row.ward_no=any(me.assigned_wards),false) or
     not coalesce((x->>'ward')::int=any(me.assigned_wards),false)))
   then raise exception 'Farmer outside assigned ward'; end if;
   update public.farmers set full_name=trim(x->>'name'),full_name_ne=x->>'nameNe',
    phone=x->>'phone',tole=x->>'tole',ward_no=(x->>'ward')::int where id=key_id;
   if jsonb_typeof(x->'animalDetails')='array' then
    for animal_item in select value from jsonb_array_elements(x->'animalDetails') loop
     tag:=nullif(trim(animal_item->>'tag'),'');
     if tag is not null then
      if exists(select 1 from public.animals where lower(trim(tag_no))=lower(tag) and farmer_id=key_id) then
       update public.animals set species=coalesce(nullif(animal_item->>'species',''),'other')::public.animal_species,
        breed=nullif(trim(animal_item->>'breed'),''),age_months=nullif(trim(coalesce(animal_item->>'ageMonths','')),'')::int,species_pending=false
        where farmer_id=key_id and lower(trim(tag_no))=lower(tag);
      else
       insert into public.animals(farmer_id,tag_no,species,breed,age_months,species_pending)
       values(key_id,tag,coalesce(nullif(animal_item->>'species',''),'other')::public.animal_species,
        nullif(trim(animal_item->>'breed'),''),(animal_item->>'ageMonths')::int,false);
      end if;
     end if;
    end loop;
   else
    for tag in select distinct trim(value) from jsonb_array_elements_text(x->'animals') where trim(value)<>'' loop
     if not exists(select 1 from public.animals where lower(trim(tag_no))=lower(tag) and farmer_id=key_id) then
      insert into public.animals(farmer_id,tag_no,species,species_pending) values(key_id,tag,'other',true);
     end if;
    end loop;
   end if;
  when 'rate' then
   if me.role<>'admin' then raise exception 'Administrator required'; end if;
   if x->>'amount' is null then
    update public.service_rates set is_active=false where service_type=rupa_private.service_kind(x->>'type') and species is null;
   else
    insert into public.service_rates(service_type,rate_npr,effective_from)
     values(rupa_private.service_kind(x->>'type'),(x->>'amount')::numeric,(now() at time zone 'Asia/Kathmandu')::date);
   end if;
  when 'settings' then
   if me.role<>'admin' then raise exception 'Administrator required'; end if;
   update rupa_private.settings set radius=coalesce((x->>'radius')::int,radius),
    android_only=coalesce((x->>'android')::boolean,android_only);
  when 'service' then perform rupa_private.save_service(me,x,operation,offline);
  when 'decision' then
   if me.role<>'admin' or x->>'status' not in ('approved','rejected')
   then raise exception 'Invalid review'; end if;
   if x->>'status'='rejected' and nullif(trim(coalesce(x->>'reason','')),'') is null
   then raise exception 'Rejection reason required'; end if;
   update public.service_logs set
    status=(x->>'status')::public.log_status,
    admin_remarks=case when status='approved' and x->>'status'='approved' and not (x ? 'reason') then admin_remarks else nullif(trim(x->>'reason'),'') end,
    applied_rate=case when not is_historical and (x->>'rate') is not null and (x->>'rate')::numeric>=0 then (x->>'rate')::numeric(10,2) else applied_rate end,
    verified_by=me.id,verified_at=now(),revision=operation
    where id=key_id and (status='pending' or (status='approved' and x->>'status'='approved')) and revision=(x->>'revision')::uuid;
   if not found then raise exception 'Service already reviewed or changed'; end if;
  when 'call' then
   fid:=(x->>'farmerId')::uuid;
   select * into c from public.technician_requests where id=key_id for update;
   if c.revision is distinct from (x->>'revision')::uuid or
      (c.id is not null and (c.status<>'pending' or c.farmer_id is distinct from fid))
   then raise exception 'Call changed'; end if;
   if me.role='farmer' and fid=me.farmer_id and x->>'status'='pending' then
    loc:=x->'applicantLocation';
    if c.id is null then
     insert into public.technician_requests(id,farmer_id,requested_by,service_type,animal_tag,notes,follow_up_event,
       applicant_lat,applicant_lng,applicant_accuracy_m,permitted_radius_m,revision)
     values(key_id,fid,me.id,rupa_private.service_kind(x->>'serviceType'),x->>'animalTag',coalesce(x->>'notes',''),
      x->>'followUpEventId',(loc->>'lat')::float8,(loc->>'lng')::float8,(loc->>'accuracy')::float8,cfg.radius,operation);
    else
     update public.technician_requests set applicant_lat=(loc->>'lat')::float8,applicant_lng=(loc->>'lng')::float8,
      applicant_accuracy_m=(loc->>'accuracy')::float8,revision=operation where id=key_id;
    end if;
    update public.farmers set gps_lat=(loc->>'lat')::float8,gps_lng=(loc->>'lng')::float8 where id=fid;
   elsif me.role='farmer' and fid=me.farmer_id and x->>'status'='cancelled' and c.id is not null then
    update public.technician_requests set status='cancelled',revision=operation where id=key_id;
   elsif me.role='technician' and c.id is not null and x->>'status'='completed' and exists(
      select 1 from public.farmers where id=fid and ward_no=any(me.assigned_wards)) then
    loc:=x->'completionLocation'; info:=coalesce(nullif(x->'completionIntegrity','null'),'{}');
    if cfg.android_only and coalesce(info->>'source','') not in ('android_capacitor','android_webview')
      then raise exception 'Android app required'; end if;
    if coalesce((info->>'mockAppEnabled')::boolean,false) or (info->>'playIntegrityPassed')::boolean=false
      then raise exception 'Invalid location integrity'; end if;
    update public.technician_requests set status='completed',completed_by=me.id,completed_at=now(),
      completion_lat=(loc->>'lat')::float8,completion_lng=(loc->>'lng')::float8,completion_accuracy_m=(loc->>'accuracy')::float8,
      permitted_radius_m=cfg.radius,completion_location_source=info->>'source',completion_integrity=info,
      completion_problem_note=x->>'completionProblemNote',revision=operation where id=key_id;
   else raise exception 'Call outside assigned scope'; end if;
  when 'alert' then
   if me.role<>'technician' then raise exception 'Technician required'; end if;
   select r.farmer_id into strict fid from public.technician_requests r join public.farmers f on f.id=r.farmer_id
    where r.id=(x->>'requestId')::uuid and f.ward_no=any(me.assigned_wards);
   loc:=x->'reportedLocation';
   insert into public.location_security_alerts(id,request_id,farmer_id,technician_id,source,risk_level,flags,reported_lat,
    reported_lng,reported_accuracy_m,travel_speed_kmh)
   values(key_id,(x->>'requestId')::uuid,fid,me.id,x->>'source',x->>'riskLevel',array(select jsonb_array_elements_text(x->'flags')),
    (loc->>'lat')::float8,(loc->>'lng')::float8,(loc->>'accuracy')::float8,round((x->>'travelSpeedKmh')::numeric));
  when 'response','read' then
   key_id:=split_part(x->>'eventId',':',1)::uuid;
   event_kind_value:=split_part(x->>'eventId',':',2);
   if me.role<>'farmer' or not exists(select 1 from public.service_logs where id=key_id and farmer_id=me.farmer_id
    and status='approved' and service_type='ai' and not is_historical and details->>'feedback'='completed')
   then raise exception 'Follow-up unavailable'; end if;
   insert into rupa_private.read_events values(me.id,x->>'eventId') on conflict do nothing;
   if action_name='response' then
    if x->>'choice'='request_technician' and not exists(select 1 from public.technician_requests
      where id=(x->>'requestId')::uuid and farmer_id=me.farmer_id and follow_up_event=x->>'eventId')
     then raise exception 'Invalid follow-up request'; end if;
    if x->>'choice' in ('heat_seen','heat_not_seen') then
     delete from public.follow_up_responses where service_log_id=key_id and event_kind=event_kind_value
      and response in ('heat_seen','heat_not_seen');
    end if;
    insert into public.follow_up_responses(service_log_id,event_kind,response,request_id)
    values(key_id,event_kind_value,x->>'choice',case when x->>'choice'='request_technician' then (x->>'requestId')::uuid end)
    on conflict (service_log_id,event_kind,response) do update set responded_at=now(),request_id=excluded.request_id;
   end if;
  when 'review' then
   key_id:=(x->>'recordId')::uuid;
   if x->>'kind'='technician_license' and me.role='admin' and exists(select 1 from public.profiles where id=key_id and role='technician') then
    insert into public.registry_reviews(technician_profile_id,reviewer_id,result,note,record_snapshot)
     values(key_id,me.id,x->>'result',x->>'note',x->'recordSnapshot');
   elsif x->>'kind'='farmer_record' and me.role='technician' and exists(select 1 from public.farmers
     where id=key_id and ward_no=any(me.assigned_wards)) then
    insert into public.registry_reviews(farmer_id,reviewer_id,result,note,record_snapshot)
     values(key_id,me.id,x->>'result',x->>'note',x->'recordSnapshot');
   else raise exception 'Review outside assigned scope'; end if;
  when 'payment_batch' then
   if me.role<>'admin' then raise exception 'Administrator required'; end if;
   select * into batch_row from public.payment_batches where id=key_id for update;
   if batch_row.id is null then
    b_tech:=(x->>'technicianId')::uuid;
    b_start:=(x->>'startDate')::date;
    b_end:=(x->>'endDate')::date;
    if b_tech is null or b_start is null or b_end is null or b_end<b_start
     or not exists(select 1 from public.profiles where id=b_tech and role='technician')
    then raise exception 'Invalid payment batch period or technician'; end if;
    if exists(select 1 from public.payment_batches where technician_id=b_tech and not (end_date<b_start or start_date>b_end))
    then raise exception 'Overlapping payment batch already exists'; end if;
    select count(*)::int, coalesce(sum(applied_rate),0)::numeric(12,2) into b_count, b_total
     from public.service_logs
     where technician_id=b_tech and status='approved' and not is_historical and service_date between b_start and b_end;
    if b_count=0 then raise exception 'No approved services in selected payout period'; end if;
    insert into public.payment_batches(id,technician_id,period_label,start_date,end_date,total_approved_count,total_amount_npr,status,generated_by)
    values(key_id,b_tech,coalesce(nullif(trim(x->>'periodLabel'),''),b_start::text||' - '||b_end::text),
     b_start,b_end,b_count,b_total,'draft',me.id);
   elsif batch_row.status='draft' and x->>'status'='paid' then
    update public.payment_batches set status='paid' where id=key_id;
   elsif batch_row.status='paid' and x->>'status'='paid' then
    null;
   else raise exception 'Invalid payment batch update'; end if;
  else raise exception 'Unknown workspace action';
  end case;
 end loop;
 return operation;
end $$;

revoke execute on all functions in schema rupa_private from public,anon,authenticated;
revoke all on function public.workspace_snapshot(),public.apply_workspace_change(uuid,uuid,jsonb,boolean) from public,anon;
grant execute on function public.workspace_snapshot(),public.apply_workspace_change(uuid,uuid,jsonb,boolean) to authenticated;

-- Storage is private. Never expose a bucket URL or overwrite a previously reviewed photo.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('service-photos','service-photos',false,262144,array['image/webp']);
create policy "Technicians upload their own service photos" on storage.objects for insert to authenticated
 with check(bucket_id='service-photos' and public.current_user_role()='technician'
   and split_part(name,'/',1)=auth.uid()::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');
create function public.can_read_service_photo(object_name text) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.service_logs l join public.profiles p on p.id=auth.uid() and p.is_active
  join public.farmers f on f.id=l.farmer_id
  where l.photo_url=object_name and (public.current_user_role()='admin' or
    (p.role='technician' and l.technician_id=p.id and f.ward_no=any(p.assigned_wards)))
 )
$$;
revoke all on function public.can_read_service_photo(text) from public,anon;
grant execute on function public.can_read_service_photo(text) to authenticated;
create policy "Read attached photos in scope" on storage.objects for select to authenticated
 using(bucket_id='service-photos' and public.can_read_service_photo(name));
