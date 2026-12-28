-- Idempotent migration for atomic first-accept technician locking, ward-wide Assigned visibility,
-- 10 m auto-approval vs. pending manual Admin approval, and Admin manual review of completed requests.
-- Apply once in the Supabase SQL Editor on existing projects (also included in fresh setup.generated.sql).
begin;

alter table public.profiles
 add column if not exists username text;

create unique index if not exists profiles_username_uidx
 on public.profiles (lower(trim(username)))
 where nullif(trim(username),'') is not null;

-- Keep login_address able to resolve farmer usernames alongside license numbers, farmer codes, and user IDs.
create or replace function public.login_address(identifier text) returns text
language sql stable security definer set search_path='' as $$
 select min(u.email) from auth.users u join public.profiles p on p.id=u.id
 left join public.farmers f on f.id=p.farmer_id
 where p.is_active and (
  p.id::text=lower(trim(identifier))
  or (nullif(trim(p.username),'') is not null and lower(trim(p.username))=lower(trim(identifier)))
  or (p.role='technician' and p.license_number=identifier)
  or (p.role='farmer' and f.farmer_code=identifier)
 )
 having count(*)=1
$$;
revoke all on function public.login_address(text) from public,anon,authenticated;
grant execute on function public.login_address(text) to service_role;

alter table public.payment_batches
 add column if not exists paid_date date,
 add column if not exists payment_note text;

alter table public.technician_requests
 add column if not exists accepted_by uuid references public.profiles(id),
 add column if not exists accepted_at timestamptz,
 add column if not exists animal_species text,
 add column if not exists approval_status text,
 add column if not exists auto_approved boolean not null default false,
 add column if not exists admin_reviewed_by uuid references public.profiles(id),
 add column if not exists admin_reviewed_at timestamptz,
 add column if not exists admin_review_note text,
 add column if not exists previous_rejection_reason text,
 add column if not exists previous_completion_note text,
 add column if not exists resubmitted_at timestamptz,
 add column if not exists earned_amount_npr numeric(12,2),
 add column if not exists completion_photo_url text;

create index if not exists technician_requests_accepted_by_idx
 on public.technician_requests(accepted_by)
 where accepted_by is not null;

-- Fixed acceptance range is always +-100 m.
do $$
declare con record;
begin
 for con in
  select conname, pg_get_constraintdef(oid) as def
  from pg_constraint
  where conrelid='rupa_private.settings'::regclass and contype='c'
 loop
  if con.def ilike '%radius%' then
   execute format('alter table rupa_private.settings drop constraint %I',con.conname);
  end if;
 end loop;
end $$;
alter table rupa_private.settings
 add column if not exists cow_probable_min_days int not null default 18,
 add column if not exists cow_probable_max_days int not null default 24,
 add column if not exists buffalo_probable_min_days int not null default 19,
 add column if not exists buffalo_probable_max_days int not null default 25;
alter table rupa_private.settings
 add constraint settings_radius_v2_check check(radius between 5 and 100);
alter table rupa_private.settings alter column radius set default 100;
update rupa_private.settings set radius=100;

-- Replace older status/completion/radius check constraints on technician_requests to support
-- accepted (assigned), 10 m auto-approval, and out-of-range pending Admin approval without mandatory note.
do $$
declare con record;
begin
 for con in
  select conname, pg_get_constraintdef(oid) as def
  from pg_constraint
  where conrelid='public.technician_requests'::regclass and contype='c'
 loop
  if con.def ilike '%status%pending%completed%'
   or con.def ilike '%completion_problem_note%'
   or con.def ilike '%permitted_radius_m%'
   or con.conname in (
    'technician_requests_status_v2_check',
    'technician_requests_accepted_check',
    'technician_requests_approval_check',
    'technician_requests_completed_v2_check',
    'technician_requests_radius_v2_check'
   )
  then
   execute format('alter table public.technician_requests drop constraint %I',con.conname);
  end if;
 end loop;
end $$;

alter table public.technician_requests alter column permitted_radius_m set default 100;
alter table public.technician_requests
 add constraint technician_requests_radius_v2_check check(permitted_radius_m between 5 and 100),
 add constraint technician_requests_status_v2_check check(status in ('pending','accepted','completed','cancelled')),
 add constraint technician_requests_accepted_check check(status <> 'accepted' or (accepted_by is not null and accepted_at is not null)),
 add constraint technician_requests_approval_check check(approval_status is null or approval_status in ('pending','approved','rejected')),
 add constraint technician_requests_completed_v2_check check(
  status <> 'completed' or (
   completed_by is not null and completed_at is not null and completion_location_status is not null
   and length(trim(coalesce(completion_problem_note,''))) > 0 and (
    (completion_location_status = 'verified' and completion_lat is not null and completion_lng is not null and completion_distance_m is not null and completion_distance_m <= permitted_radius_m) or
    (completion_location_status = 'out_of_range_override' and completion_lat is not null and completion_lng is not null and completion_distance_m is not null) or
    (completion_location_status = 'gps_unavailable_override')
   )
  )
 ) not valid;

-- Server-side GPS verification: a technician note is compulsory on EVERY completion
-- (whether inside or outside +-100 m); <= 100 m marks location verified and ALL completions
-- submit as pending for Admin earning entry and approval/rejection.
create or replace function public.verify_technician_request_completion() returns trigger language plpgsql as $$
declare d_lat double precision; d_lng double precision; h double precision; dist_m double precision;
begin
 if new.status = 'completed' then
  if coalesce((new.completion_integrity->>'isMockOs')::boolean, false) or coalesce(new.completion_integrity->>'riskLevel', '') = 'spoofed' then
   raise exception 'Mock or spoofed GPS location detected for request %', new.id;
  end if;
  if (tg_op = 'INSERT' or old.status is distinct from 'completed' or old.approval_status = 'rejected') and length(trim(coalesce(new.completion_problem_note, ''))) = 0 then
   raise exception 'A technician note is required when completing request %', new.id;
  end if;
  new.completed_at := coalesce(new.completed_at, now());
  new.accepted_by := coalesce(new.accepted_by, new.completed_by);
  new.accepted_at := coalesce(new.accepted_at, new.completed_at);
  new.permitted_radius_m := 100;

  if new.completion_lat is null or new.completion_lng is null then
   new.completion_distance_m := null;
   new.completion_location_status := 'gps_unavailable_override';
   if new.approval_status is null then
    new.approval_status := 'pending';
    new.auto_approved := false;
   end if;
   return new;
  end if;

  d_lat := radians(new.completion_lat - new.applicant_lat);
  d_lng := radians(new.completion_lng - new.applicant_lng);
  h := power(sin(d_lat / 2), 2) + cos(radians(new.applicant_lat)) * cos(radians(new.completion_lat)) * power(sin(d_lng / 2), 2);
  dist_m := round((2 * 6371000 * asin(least(1.0, sqrt(h))))::numeric, 1)::double precision;
  new.completion_distance_m := dist_m;

  if dist_m <= new.permitted_radius_m then
   new.completion_location_status := 'verified';
   if new.approval_status is null then
    new.approval_status := 'pending';
    new.auto_approved := false;
   end if;
  else
   new.completion_location_status := 'out_of_range_override';
   if new.approval_status is null then
    new.approval_status := 'pending';
    new.auto_approved := false;
   end if;
  end if;
 end if;
 return new;
end;
$$;

-- Atomic single-winner acceptance RPC: row-level FOR UPDATE lock guarantees two technicians
-- cannot accept the same request either simultaneously or consecutively.
create or replace function public.accept_technician_request(request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me public.profiles;
 c public.technician_requests;
 winner_name text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into strict me from public.profiles where id=auth.uid() and is_active for share;
 if public.current_user_role() is distinct from 'technician' then
  raise exception 'Technician required';
 end if;

 select * into c from public.technician_requests where id=request_id for update;
 if c.id is null then
  return jsonb_build_object('ok',false,'reason','not_found');
 end if;
 if not exists(select 1 from public.farmers f where f.id=c.farmer_id and f.ward_no=any(me.assigned_wards)) then
  raise exception 'Request outside assigned ward';
 end if;
 if c.status='accepted' or c.accepted_by is not null then
  select nullif(trim(p.full_name),'') into winner_name from public.profiles p where p.id=c.accepted_by;
  return jsonb_build_object(
   'ok',false,
   'reason','already_assigned',
   'assignedToUserId',c.accepted_by,
   'assignedToName',coalesce(winner_name,'')
  );
 end if;
 if c.status<>'pending' then
  return jsonb_build_object('ok',false,'reason','not_pending','status',c.status);
 end if;

 update public.technician_requests
 set status='accepted',
     accepted_by=me.id,
     accepted_at=now(),
     revision=gen_random_uuid()
 where id=request_id and status='pending' and accepted_by is null
 returning * into c;

 if not found then
  select * into c from public.technician_requests where id=request_id;
  select nullif(trim(p.full_name),'') into winner_name from public.profiles p where p.id=c.accepted_by;
  return jsonb_build_object(
   'ok',false,
   'reason','already_assigned',
   'assignedToUserId',c.accepted_by,
   'assignedToName',coalesce(winner_name,'')
  );
 end if;

 return jsonb_build_object(
  'ok',true,
  'requestId',c.id,
  'acceptedByUserId',c.accepted_by,
  'acceptedAt',c.accepted_at,
  'revision',c.revision
 );
end $$;

revoke all on function public.accept_technician_request(uuid) from public, anon;
grant execute on function public.accept_technician_request(uuid) to authenticated;

-- Admin-only account deactivation / reactivation RPC for technicians and farmers.
create or replace function public.set_account_active(target_user_id uuid,next_active boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me public.profiles;
 target public.profiles;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into strict me from public.profiles where id=auth.uid() and is_active for share;
 if public.current_user_role() is distinct from 'admin' then
  raise exception 'Administrator required';
 end if;
 if target_user_id is null or next_active is null then
  raise exception 'Invalid account status request';
 end if;
 select * into target from public.profiles where id=target_user_id for update;
 if target.id is null or target.role not in ('technician','farmer') then
  raise exception 'Account not eligible';
 end if;
 update public.profiles set is_active=next_active where id=target_user_id;
 return jsonb_build_object('ok',true,'userId',target_user_id,'role',target.role,'active',next_active);
end $$;

revoke all on function public.set_account_active(uuid,boolean) from public, anon;
grant execute on function public.set_account_active(uuid,boolean) to authenticated;

-- Update workspace_snapshot() so all technicians in a farmer's ward see both open (pending)
-- requests and already-accepted (Assigned) requests with the winner's identity, plus approval status.
create or replace function public.workspace_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me public.profiles; result jsonb;
begin
 select * into strict me from public.profiles where id=auth.uid() and is_active;
 if public.current_user_role() is null then raise exception using errcode='PT403',message='Second factor required'; end if;
 with farms as (
  select f.* from public.farmers f where me.role='admin'
    or (me.role='technician' and f.ward_no=any(me.assigned_wards))
    or (me.role='farmer' and f.id=me.farmer_id)
 ), logs as (
  select l.* from public.service_logs l join farms f on f.id=l.farmer_id
  where me.role='admin' or (me.role='technician' and l.technician_id=me.id)
   or (me.role='farmer' and l.status='approved')
 ), calls as (
  select c.* from public.technician_requests c join farms f on f.id=c.farmer_id
  where me.role<>'technician'
    or c.status in ('pending','accepted')
    or c.accepted_by=me.id
    or c.completed_by=me.id
 )
 select jsonb_build_object(
  'users',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'role',p.role,'name',coalesce(p.full_name,''),'nameNe',coalesce(p.full_name_ne,''),
    'phone',coalesce(p.phone,''),'email','','username',p.username,'wards',p.assigned_wards,'active',p.is_active,
    'farmerId',p.farmer_id,'licenseNumber',p.license_number) order by p.full_name),'[]')
    from public.profiles p where me.role='admin' or p.id=me.id),
  'farmers',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',f.id,'name',f.full_name,'nameNe',coalesce(f.full_name_ne,''),'phone',coalesce(f.phone,''),
    'tole',coalesce(f.tole,''),'ward',f.ward_no,'gpsLat',f.gps_lat,'gpsLng',f.gps_lng,
    'animals',(select coalesce(jsonb_agg(a.tag_no order by a.tag_no),'[]') from public.animals a
      where a.farmer_id=f.id and a.tag_no is not null),
    'animalDetails',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',a.id,'tag',a.tag_no,'species',a.species,'breed',coalesce(a.breed,''),'ageMonths',a.age_months
    ) order by a.tag_no),'[]') from public.animals a where a.farmer_id=f.id and a.tag_no is not null)
  ) order by f.created_at desc),'[]') from farms f),
  'rates',jsonb_build_object('ai',null,'pd',null,'vaccination',null,'treatment',null,'other',null)||
    coalesce((select jsonb_object_agg(rupa_private.ui_kind(k.service_type),k.rate_npr) from (
      select distinct on (service_type) service_type,rate_npr from public.service_rates
       where species is null and service_type<>'deworming' and is_active and effective_from<=(now() at time zone 'Asia/Kathmandu')::date
       order by service_type,effective_from desc,created_at desc,id
    ) k where me.role<>'farmer'),'{}'),
  'logs',(select coalesce(jsonb_agg(
    (l.details-'locationVerification')||jsonb_build_object('id',l.id,'revision',l.revision,'farmerId',l.farmer_id,
    'userId',l.technician_id,'type',rupa_private.ui_kind(l.service_type),'date',l.service_date,'animalTag',a.tag_no,
    'status',l.status,'reason',coalesce(l.admin_remarks,''),'requestId',l.call_id,
    'rate',case when me.role='farmer' then 0 else l.applied_rate end,
    'lat',case when me.role<>'farmer' then l.gps_lat end,'lng',case when me.role<>'farmer' then l.gps_lng end,
    'accuracy',case when me.role<>'farmer' then l.gps_accuracy_m end,
    'checkedOutAt',case when me.role<>'farmer' then l.checkout_at end,
    'locationVerification',case when me.role<>'farmer' then l.details->'locationVerification' end,
    'photo',case when me.role<>'farmer' then l.photo_url end,
    'nonReturnCheckDate',l.non_return_check_date,'nonReturnReviewDate',l.non_return_review_date,
    'expectedCalvingDate',l.expected_calving_date,
    'historical',case when l.is_historical then jsonb_build_object('reference',l.historical_reference,
      'sourceDateBs',l.historical_source_date_bs,'outcome',l.recorded_outcome,'outcomeDate',l.outcome_date) end
    ) order by l.created_at desc),'[]') from logs l left join public.animals a on a.id=l.animal_id),
  'technicianRequests',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'revision',c.revision,'status',c.status,'farmerId',c.farmer_id,'requestedByUserId',c.requested_by,
    'serviceType',rupa_private.ui_kind(c.service_type),'animalSpecies',c.animal_species,'animalTag',c.animal_tag,
    'notes',c.notes,'followUpEventId',c.follow_up_event,
    'requestedDate',(c.created_at at time zone 'Asia/Kathmandu')::date,'requestedAt',c.created_at,
    'applicantLocation',jsonb_build_object('lat',c.applicant_lat,'lng',c.applicant_lng,'accuracy',c.applicant_accuracy_m),
    'permittedRadiusMeters',c.permitted_radius_m,
    'acceptedByUserId',c.accepted_by,'acceptedAt',c.accepted_at,
    'acceptedByName',(select nullif(trim(p.full_name),'') from public.profiles p where p.id=c.accepted_by),
    'acceptedByPhone',(select nullif(trim(p.phone),'') from public.profiles p where p.id=c.accepted_by),
    'completedByUserId',c.completed_by,'completedAt',c.completed_at,
    'completedByName',(select nullif(trim(p.full_name),'') from public.profiles p where p.id=c.completed_by),
    'completedByPhone',(select nullif(trim(p.phone),'') from public.profiles p where p.id=c.completed_by),
    'completionLocation',case when me.role<>'farmer' and c.completion_lat is not null then
       jsonb_build_object('lat',c.completion_lat,'lng',c.completion_lng,'accuracy',c.completion_accuracy_m) end,
    'completionDistanceMeters',c.completion_distance_m,'completionLocationStatus',c.completion_location_status,
    'completionProblemNote',case when me.role<>'farmer' then c.completion_problem_note end,
    'completionIntegrity',case when me.role<>'farmer' then nullif(c.completion_integrity,'{}') end,
    'approvalStatus',c.approval_status,'autoApproved',c.auto_approved,
    'adminReviewedByUserId',c.admin_reviewed_by,'adminReviewedAt',c.admin_reviewed_at,
    'adminReviewNote',c.admin_review_note,
    'previousRejectionReason',case when me.role<>'farmer' then c.previous_rejection_reason end,
    'previousCompletionNote',case when me.role<>'farmer' then c.previous_completion_note end,
    'resubmittedAt',case when me.role<>'farmer' then c.resubmitted_at end,
    'earnedAmountNpr',case when me.role<>'farmer' then c.earned_amount_npr end,
    'linkedLogId',c.linked_service_log_id) order by c.created_at desc),'[]') from calls c),
  'followUpResponses',(select coalesce(jsonb_agg(jsonb_build_object(
    'eventId',l.id::text||':'||r.event_kind,'logId',l.id,'farmerId',l.farmer_id,'technicianId',l.technician_id,
    'choice',r.response,'respondedAt',r.responded_at,'respondedOn',(r.responded_at at time zone 'Asia/Kathmandu')::date,
    'requestId',r.request_id,'applicantLat',c.applicant_lat,'applicantLng',c.applicant_lng,'applicantAccuracy',c.applicant_accuracy_m)),'[]')
    from public.follow_up_responses r join logs l on l.id=r.service_log_id left join calls c on c.id=r.request_id),
  'readFollowUps',(select coalesce(jsonb_agg(event_id),'[]') from rupa_private.read_events where actor=me.id),
  'recordReviews',(select coalesce(jsonb_agg(jsonb_build_object(
    'kind',case when r.farmer_id is null then 'technician_license' else 'farmer_record' end,
    'recordId',coalesce(r.technician_profile_id,r.farmer_id),'reviewerId',r.reviewer_id,
    'result',r.result,'note',r.note,'reviewedAt',r.reviewed_at,'recordSnapshot',r.record_snapshot)
    order by r.reviewed_at desc),'[]') from public.registry_reviews r
    where me.role='admin' or (me.role='technician' and r.farmer_id in (select id from farms))),
  'locationAlerts',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',s.id,'requestId',s.request_id,'farmerId',s.farmer_id,'technicianUserId',s.technician_id,
    'detectedAt',s.detected_at,'source',s.source,'riskLevel',s.risk_level,'flags',s.flags,
    'travelSpeedKmh',s.travel_speed_kmh,'reportedLocation',case when s.reported_lat is not null then
      jsonb_build_object('lat',s.reported_lat,'lng',s.reported_lng,'accuracy',s.reported_accuracy_m) end)
    order by s.detected_at desc),'[]') from public.location_security_alerts s where me.role='admin'),
  'paymentBatches',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,'technicianId',b.technician_id,'periodLabel',coalesce(b.period_label,''),
    'startDate',b.start_date,'endDate',b.end_date,'totalApprovedCount',coalesce(b.total_approved_count,0),
    'totalAmountNpr',coalesce(b.total_amount_npr,0),'status',b.status,'paidDate',b.paid_date,
    'paymentNote',b.payment_note,'generatedBy',b.generated_by,
    'generatedAt',b.generated_at) order by coalesce(b.paid_date::timestamptz,b.generated_at) desc),'[]') from public.payment_batches b
    where me.role='admin' or (me.role='technician' and b.technician_id=me.id)),
  'houseAreaRadiusMeters',cfg.radius,'requireAndroidAppForCompletion',cfg.android_only,
  'aiProbableRange',jsonb_build_object(
   'cowMinDays',cfg.cow_probable_min_days,
   'cowMaxDays',cfg.cow_probable_max_days,
   'buffaloMinDays',cfg.buffalo_probable_min_days,
   'buffaloMaxDays',cfg.buffalo_probable_max_days
  )
 ) into result from rupa_private.settings cfg;
 return result;
end $$;

-- Update apply_workspace_change() to enforce single-winner acceptance, owner-only completion,
-- and Admin manual approval/rejection on completed requests.
create or replace function public.apply_workspace_change(actor uuid,operation uuid,commands jsonb,offline boolean default false)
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
   if x->'aiProbableRange' is not null then
    if coalesce((x->'aiProbableRange'->>'cowMinDays')::int,0) not between 1 and 365
     or coalesce((x->'aiProbableRange'->>'cowMaxDays')::int,0) not between 1 and 365
     or (x->'aiProbableRange'->>'cowMinDays')::int > (x->'aiProbableRange'->>'cowMaxDays')::int
     or coalesce((x->'aiProbableRange'->>'buffaloMinDays')::int,0) not between 1 and 365
     or coalesce((x->'aiProbableRange'->>'buffaloMaxDays')::int,0) not between 1 and 365
     or (x->'aiProbableRange'->>'buffaloMinDays')::int > (x->'aiProbableRange'->>'buffaloMaxDays')::int
    then raise exception 'Invalid probable day range'; end if;
   end if;
   update rupa_private.settings set
    radius=coalesce((x->>'radius')::int,radius),
    android_only=coalesce((x->>'android')::boolean,android_only),
    cow_probable_min_days=coalesce((x->'aiProbableRange'->>'cowMinDays')::int,cow_probable_min_days),
    cow_probable_max_days=coalesce((x->'aiProbableRange'->>'cowMaxDays')::int,cow_probable_max_days),
    buffalo_probable_min_days=coalesce((x->'aiProbableRange'->>'buffaloMinDays')::int,buffalo_probable_min_days),
    buffalo_probable_max_days=coalesce((x->'aiProbableRange'->>'buffaloMaxDays')::int,buffalo_probable_max_days);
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
   if c.id is not null and c.farmer_id is distinct from fid then
    raise exception 'Call changed';
   end if;
   if me.role='farmer' and fid=me.farmer_id and x->>'status'='pending' then
    if c.id is not null and (c.status<>'pending' or c.revision is distinct from (x->>'revision')::uuid) then
     raise exception 'Call changed';
    end if;
    loc:=x->'applicantLocation';
    if c.id is null then
     insert into public.technician_requests(id,farmer_id,requested_by,service_type,animal_species,animal_tag,notes,follow_up_event,
       applicant_lat,applicant_lng,applicant_accuracy_m,permitted_radius_m,revision)
     values(key_id,fid,me.id,rupa_private.service_kind(x->>'serviceType'),nullif(trim(coalesce(x->>'animalSpecies','')),''),
      x->>'animalTag',coalesce(x->>'notes',''),x->>'followUpEventId',
      (loc->>'lat')::float8,(loc->>'lng')::float8,(loc->>'accuracy')::float8,cfg.radius,operation);
    else
     update public.technician_requests set applicant_lat=(loc->>'lat')::float8,applicant_lng=(loc->>'lng')::float8,
      applicant_accuracy_m=(loc->>'accuracy')::float8,revision=operation where id=key_id;
    end if;
    update public.farmers set gps_lat=(loc->>'lat')::float8,gps_lng=(loc->>'lng')::float8 where id=fid;
   elsif me.role='farmer' and fid=me.farmer_id and x->>'status'='cancelled' and c.id is not null then
    if c.status<>'pending' or c.accepted_by is not null then
     raise exception 'Call already assigned or completed';
    end if;
    update public.technician_requests set status='cancelled',revision=operation where id=key_id;
   elsif me.role='technician' and c.id is not null and x->>'status'='accepted' and exists(
      select 1 from public.farmers where id=fid and ward_no=any(me.assigned_wards)) then
    if c.status<>'pending' or c.accepted_by is not null then
     raise exception 'Already assigned to another technician';
    end if;
    update public.technician_requests
    set status='accepted',accepted_by=me.id,accepted_at=now(),revision=operation
    where id=key_id and status='pending' and accepted_by is null;
    if not found then raise exception 'Already assigned to another technician'; end if;
   elsif me.role='technician' and c.id is not null and x->>'status'='completed' and exists(
      select 1 from public.farmers where id=fid and ward_no=any(me.assigned_wards)) then
    if c.status='cancelled' or (c.status='completed' and coalesce(c.approval_status,'')<>'rejected') then
     raise exception 'Call changed';
    end if;
    if (c.accepted_by is not null and c.accepted_by<>me.id) or (c.completed_by is not null and c.completed_by<>me.id) then
     raise exception 'Assigned to another technician';
    end if;
    loc:=x->'completionLocation'; info:=coalesce(nullif(x->'completionIntegrity','null'),'{}');
    if cfg.android_only and coalesce(info->>'source','') not in ('android_capacitor','android_webview')
      then raise exception 'Android app required'; end if;
    if coalesce((info->>'mockAppEnabled')::boolean,false) or (info->>'playIntegrityPassed')::boolean=false
      then raise exception 'Invalid location integrity'; end if;
    if c.status='completed' and c.approval_status='rejected' then
     update public.technician_requests
     set status='completed',
         accepted_by=coalesce(c.accepted_by,me.id),
         accepted_at=coalesce(c.accepted_at,now()),
         completed_by=me.id,
         completed_at=now(),
         completion_lat=case when loc is not null and jsonb_typeof(loc)='object' and (loc->>'lat') is not null then (loc->>'lat')::float8 else c.completion_lat end,
         completion_lng=case when loc is not null and jsonb_typeof(loc)='object' and (loc->>'lng') is not null then (loc->>'lng')::float8 else c.completion_lng end,
         completion_accuracy_m=case when loc is not null and jsonb_typeof(loc)='object' and (loc->>'lat') is not null then (loc->>'accuracy')::float8 else c.completion_accuracy_m end,
         permitted_radius_m=cfg.radius,
         completion_location_source=coalesce(info->>'source',c.completion_location_source),
         completion_integrity=case when info='{}'::jsonb then c.completion_integrity else info end,
         completion_problem_note=nullif(trim(coalesce(x->>'completionProblemNote','')),''),
         previous_rejection_reason=coalesce(nullif(trim(coalesce(c.admin_review_note,'')),''),c.previous_rejection_reason),
         previous_completion_note=coalesce(nullif(trim(coalesce(c.completion_problem_note,'')),''),c.previous_completion_note),
         resubmitted_at=now(),
         approval_status='pending',
         auto_approved=false,
         admin_reviewed_by=null,
         admin_reviewed_at=null,
         admin_review_note=null,
         revision=operation
     where id=key_id;
    else
     update public.technician_requests
     set status='completed',
         accepted_by=coalesce(c.accepted_by,me.id),
         accepted_at=coalesce(c.accepted_at,now()),
         completed_by=me.id,
         completed_at=now(),
         completion_lat=(loc->>'lat')::float8,
         completion_lng=(loc->>'lng')::float8,
         completion_accuracy_m=(loc->>'accuracy')::float8,
         permitted_radius_m=cfg.radius,
         completion_location_source=info->>'source',
         completion_integrity=info,
         completion_problem_note=nullif(trim(coalesce(x->>'completionProblemNote','')),''),
         approval_status=null,
         auto_approved=false,
         revision=operation
     where id=key_id;
    end if;
   elsif me.role='admin' and c.id is not null and c.status='completed' and x->>'approvalStatus' in ('approved','rejected') then
    if x->>'approvalStatus'='rejected' and nullif(trim(coalesce(x->>'adminReviewNote','')),'') is null then
     raise exception 'Rejection reason required';
    end if;
    update public.technician_requests
    set approval_status=x->>'approvalStatus',
        auto_approved=false,
        admin_reviewed_by=me.id,
        admin_reviewed_at=now(),
        admin_review_note=nullif(trim(coalesce(x->>'adminReviewNote','')),''),
        earned_amount_npr=case when (x->>'earnedAmountNpr') is not null and (x->>'earnedAmountNpr')::numeric>=0 then (x->>'earnedAmountNpr')::numeric(12,2) else c.earned_amount_npr end,
        revision=operation
    where id=key_id;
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
    b_start:=coalesce(nullif(trim(coalesce(x->>'startDate','')),'')::date,nullif(trim(coalesce(x->>'paidDate','')),'')::date);
    b_end:=coalesce(nullif(trim(coalesce(x->>'endDate','')),'')::date,b_start);
    if b_tech is null or b_start is null or b_end is null or b_end<b_start
     or not exists(select 1 from public.profiles where id=b_tech and role='technician')
    then raise exception 'Invalid payment batch period or technician'; end if;
    if x->>'status'='paid' then
     b_total:=coalesce((x->>'totalAmountNpr')::numeric(12,2),0);
     b_count:=greatest(0,coalesce((x->>'totalApprovedCount')::int,0));
     if nullif(trim(coalesce(x->>'paidDate','')),'') is null or b_total<=0 then
      raise exception 'Payment date and positive amount are required';
     end if;
     insert into public.payment_batches(id,technician_id,period_label,start_date,end_date,total_approved_count,total_amount_npr,status,paid_date,payment_note,generated_by)
     values(key_id,b_tech,coalesce(nullif(trim(x->>'periodLabel'),''),'Paid '||(x->>'paidDate')),
      b_start,b_end,b_count,b_total,'paid',(x->>'paidDate')::date,nullif(trim(coalesce(x->>'paymentNote','')),''),me.id);
    else
     if (x->>'totalAmountNpr') is not null then
      b_total:=coalesce((x->>'totalAmountNpr')::numeric(12,2),0);
      b_count:=greatest(0,coalesce((x->>'totalApprovedCount')::int,0));
      if b_total<=0 then
       raise exception 'Positive amount is required';
      end if;
      insert into public.payment_batches(id,technician_id,period_label,start_date,end_date,total_approved_count,total_amount_npr,status,payment_note,generated_by)
      values(key_id,b_tech,coalesce(nullif(trim(x->>'periodLabel'),''),'To be paid · '||b_start::text),
       b_start,b_end,b_count,b_total,'draft',nullif(trim(coalesce(x->>'paymentNote','')),''),me.id);
     else
      if exists(select 1 from public.payment_batches where technician_id=b_tech and status='draft' and not (end_date<b_start or start_date>b_end))
      then raise exception 'Overlapping payment batch already exists'; end if;
      select count(*)::int, coalesce(sum(applied_rate),0)::numeric(12,2) into b_count, b_total
       from public.service_logs
       where technician_id=b_tech and status='approved' and not is_historical and service_date between b_start and b_end;
      if b_count=0 then raise exception 'No approved services in selected payout period'; end if;
      insert into public.payment_batches(id,technician_id,period_label,start_date,end_date,total_approved_count,total_amount_npr,status,generated_by)
      values(key_id,b_tech,coalesce(nullif(trim(x->>'periodLabel'),''),b_start::text||' - '||b_end::text),
       b_start,b_end,b_count,b_total,'draft',me.id);
     end if;
    end if;
   elsif batch_row.status='draft' and x->>'status'='paid' then
    update public.payment_batches
     set status='paid',
         total_amount_npr=case when (x->>'totalAmountNpr') is not null and (x->>'totalAmountNpr')::numeric(12,2)>0 then (x->>'totalAmountNpr')::numeric(12,2) else batch_row.total_amount_npr end,
         paid_date=coalesce(nullif(trim(coalesce(x->>'paidDate','')),'')::date,(now() at time zone 'Asia/Kathmandu')::date),
         payment_note=nullif(trim(coalesce(x->>'paymentNote','')),'')
     where id=key_id;
   elsif batch_row.status='paid' and x->>'status'='paid' then
    null;
   else raise exception 'Invalid payment batch update'; end if;
  else raise exception 'Unknown workspace action';
  end case;
 end loop;
 return operation;
end $$;

commit;
