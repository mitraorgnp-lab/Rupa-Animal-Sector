-- Only callable by the workspace RPC. Lock the previous version so concurrent
-- edits, reviews and offline retries cannot overwrite another person's work.
drop trigger service_logs_protect_review_fields on public.service_logs;
create function rupa_private.save_service(me public.profiles,x jsonb,op uuid,offline boolean) returns void
language plpgsql set search_path='' as $$
declare
 lid uuid:=(x->>'id')::uuid;
 fid uuid:=(x->>'farmerId')::uuid;
 cid uuid:=(x->>'requestId')::uuid;
 old_log public.service_logs;
 call_row public.technician_requests;
 kind public.service_type:=rupa_private.service_kind(x->>'type');
 animal uuid;
 tag text:=nullif(trim(x->>'animalTag'),'');
 species public.animal_species:=(x->>'species')::public.animal_species;
 service_day date:=(x->>'date')::date;
 today date:=(now() at time zone 'Asia/Kathmandu')::date;
 hist jsonb:=nullif(x->'historical','null');
 result text:=x->>'feedback';
 payload jsonb;
 photo text:=x->>'photo';
 lat double precision:=(x->>'lat')::double precision;
 lng double precision:=(x->>'lng')::double precision;
 accuracy double precision:=(x->>'accuracy')::double precision;
 checked_at timestamptz:=(x->>'checkedOutAt')::timestamptz;
begin
 if me.role<>'technician' or (x->>'userId')::uuid is distinct from me.id or not exists(
  select 1 from public.farmers where id=fid and ward_no=any(me.assigned_wards)
 ) then raise exception 'Service outside assigned scope'; end if;
 select * into old_log from public.service_logs where id=lid for update;
 if old_log.revision is distinct from (x->>'revision')::uuid or
  (old_log.id is not null and (old_log.technician_id<>me.id or old_log.status='approved' or
   old_log.is_historical<>(hist is not null) or old_log.farmer_id<>fid or old_log.call_id is distinct from cid))
 then raise exception 'Service changed or is locked'; end if;
 if species is null or kind is null or result is null or result not in ('completed','not_completed','follow_up')
  or service_day>today or not isfinite(service_day) or kind='deworming'
  or (hist is not null and (kind<>'ai' or species not in ('cow','buffalo') or service_day<date '2026-07-17'
   or result<>'completed' or cid is not null or (hist->>'outcomeDate')::date>today))
  or (hist is null and ((kind='ai' and (nullif(trim(x->>'bull'),'') is null or nullif(trim(x->>'breed'),'') is null))
   or (kind='vaccination' and (nullif(trim(x->>'vaccine'),'') is null or nullif(trim(x->>'dose'),'') is null))
   or (kind='treatment' and (nullif(trim(x->>'medicine'),'') is null or nullif(trim(x->>'symptoms'),'') is null))))
 then raise exception 'Invalid service details'; end if;

 if tag is not null then
  insert into public.animals(farmer_id,tag_no,species,breed) values(fid,tag,species,nullif(x->>'breed','')) on conflict do nothing;
  select id into animal from public.animals where farmer_id=fid and lower(trim(tag_no))=lower(tag)
   and (species_pending or animals.species=(x->>'species')::public.animal_species) for update;
  if animal is null then raise exception 'Animal tag already registered to a different farmer or species'; end if;
  update public.animals set species=(x->>'species')::public.animal_species,species_pending=false,breed=nullif(x->>'breed','')
   where id=animal and species_pending;
 end if;
 payload:=jsonb_build_object('species',species,'feedback',result,'breed',coalesce(x->>'breed',''),
  'bull',coalesce(x->>'bull',''),'symptoms',coalesce(x->>'symptoms',''),'medicine',coalesce(x->>'medicine',''),
  'vaccine',coalesce(x->>'vaccine',''),'dose',coalesce(x->>'dose',''),'notes',coalesce(x->>'notes',''));
 if cid is not null then
  select * into strict call_row from public.technician_requests where id=cid and farmer_id=fid for update;
  if call_row.status='cancelled' or (call_row.linked_service_log_id is not null and call_row.linked_service_log_id<>lid)
   or (call_row.status='completed' and call_row.completed_by<>me.id)
   or (result='completed' and call_row.status<>'completed') then raise exception 'Call not available'; end if;
  if call_row.status='completed' then
   lat:=call_row.completion_lat; lng:=call_row.completion_lng; accuracy:=call_row.completion_accuracy_m;
   checked_at:=call_row.completed_at;
   payload:=payload||jsonb_build_object('locationVerification',jsonb_build_object(
    'applicantLat',call_row.applicant_lat,'applicantLng',call_row.applicant_lng,
    'permittedRadiusMeters',call_row.permitted_radius_m,'distanceMeters',call_row.completion_distance_m,
    'verified',call_row.completion_location_status='verified' and coalesce(call_row.completion_integrity->>'riskLevel','')<>'suspicious',
    'status',call_row.completion_location_status,'problemNote',call_row.completion_problem_note,
    'integrity',nullif(call_row.completion_integrity,'{}')));
  end if;
 elsif hist is not null then
  lat:=null; lng:=null; accuracy:=null; checked_at:=null;
 elsif old_log.checkout_at is not null then
  lat:=old_log.gps_lat; lng:=old_log.gps_lng; accuracy:=old_log.gps_accuracy_m; checked_at:=old_log.checkout_at;
 elsif result='completed' then
  if lat is null or lng is null or accuracy is null or accuracy>='Infinity'::float8 or checked_at is null
   or not isfinite(checked_at) or checked_at>now()+interval '5 minutes' then raise exception 'Checkout GPS required'; end if;
 else checked_at:=null;
 end if;
 if photo is not null and photo is distinct from old_log.photo_url and
   (photo<>me.id::text||'/'||lid::text||'/'||op::text||'.webp' or not exists(
     select 1 from storage.objects where bucket_id='service-photos' and name=photo
   )) then raise exception 'Invalid service photo'; end if;

 if old_log.id is null then
  insert into public.service_logs(id,farmer_id,animal_id,technician_id,service_type,service_date,details,is_historical,
   historical_reference,historical_source_date_bs,recorded_outcome,outcome_date,gps_lat,gps_lng,gps_accuracy_m,
   photo_url,checkout_at,call_id,revision,synced_from_offline)
  values(lid,fid,animal,me.id,kind,service_day,payload,hist is not null,trim(hist->>'reference'),hist->>'sourceDateBs',
   hist->>'outcome',(hist->>'outcomeDate')::date,lat,lng,accuracy,photo,checked_at,cid,op,offline);
 else
  update public.service_logs set animal_id=animal,service_type=kind,service_date=service_day,
   details=case when old_log.status='rejected' then payload||jsonb_build_object(
    'previousRejectionReason',coalesce(nullif(trim(coalesce(old_log.admin_remarks,'')),''),old_log.details->>'previousRejectionReason'),
    'previousNote',coalesce(nullif(trim(coalesce(old_log.details->'locationVerification'->>'problemNote',old_log.details->>'notes','')),''),old_log.details->>'previousNote'),
    'resubmittedAt',now()
   ) else payload end,
   historical_reference=trim(hist->>'reference'),historical_source_date_bs=hist->>'sourceDateBs',recorded_outcome=hist->>'outcome',
   outcome_date=(hist->>'outcomeDate')::date,gps_lat=lat,gps_lng=lng,gps_accuracy_m=accuracy,photo_url=photo,
   checkout_at=checked_at,revision=op,status='pending',admin_remarks=null,verified_by=null,verified_at=null,
   synced_from_offline=offline where id=lid;
 end if;
 if cid is not null then
  update public.technician_requests set linked_service_log_id=lid,revision=op where id=cid and linked_service_log_id is null;
 end if;
end $$;
