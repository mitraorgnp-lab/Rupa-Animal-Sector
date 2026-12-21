-- Apply once to a fresh development project after schema, auth-rls and technician-checkouts.
-- All shared writes pass through a transaction with the authenticated identity.
create schema rupa_private;
revoke all on schema rupa_private from public, anon, authenticated;
create table rupa_private.settings (
 singleton boolean primary key default true check(singleton),
 radius integer not null default 50 check(radius between 10 and 100),
 android_only boolean not null default false,
 admin_mfa boolean not null default false
);
insert into rupa_private.settings default values;

-- Enforce the second factor in the API, checkout policies and Storage policies.
create or replace function public.current_user_role() returns public.user_role
language sql stable security definer set search_path='' as $$
 select p.role from public.profiles p cross join rupa_private.settings s
 where p.id=auth.uid() and p.is_active
 and (p.role<>'admin' or not s.admin_mfa or auth.jwt()->>'aal'='aal2')
$$;

create table rupa_private.receipts (
 actor uuid not null, operation uuid not null, saved_at timestamptz not null default now(),
 actions text[] not null, primary key(actor,operation)
);
create table rupa_private.read_events (
 actor uuid not null references public.profiles(id), event_id text not null, primary key(actor,event_id)
);
create table rupa_private.audit (
 id bigint generated always as identity primary key,
 actor uuid, changed_at timestamptz default now(), entity text not null, action text not null, record_id uuid
);
create function rupa_private.track() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into rupa_private.audit(actor,entity,action,record_id)
 values (auth.uid(),tg_table_name,tg_op,coalesce(new.id,old.id));
 return null;
end $$;
do $$
declare t text;
begin
 foreach t in array array['profiles','farmers','animals','service_logs','service_rates','technician_requests',
 'follow_up_responses','payment_batches','registry_reviews','location_security_alerts','technician_checkouts'] loop
  execute format('create trigger audit_change after insert or update or delete on public.%I for each row execute function rupa_private.track()',t);
 end loop;
end $$;
-- The checkout-only feature keeps its own policies. Close generic table writes and
-- broad reads from the earlier draft, including GPS and photo fields on approved logs.
revoke all on public.profiles,public.farmers,public.animals,public.service_rates,public.service_logs,
 public.follow_up_responses,public.registry_reviews,public.payment_batches from authenticated,anon,public;
grant select on public.profiles to authenticated;
alter table public.service_logs add column checkout_at timestamptz,
 add column call_id uuid unique references public.technician_requests(id),
 add column revision uuid not null default gen_random_uuid();
alter table public.technician_requests add column follow_up_event text,
 add column revision uuid not null default gen_random_uuid();
alter table public.follow_up_responses add column request_id uuid references public.technician_requests(id);
alter table public.animals add column species_pending boolean not null default false;
create unique index animal_tag_ci on public.animals(lower(trim(tag_no)));
create unique index active_ai_event on public.service_logs(animal_id,service_date)
 where service_type='ai' and status<>'rejected' and details->>'feedback'='completed';
create unique index open_follow_up on public.technician_requests(farmer_id,follow_up_event) where status='pending';

-- Account provisioning is performed in the SQL editor by the project owner, never via a browser key.
create function rupa_private.provision(account_login text,display_name text,account_role public.user_role,
 wards int[] default '{}',farmer uuid default null,license text default null)
returns uuid language plpgsql set search_path='' as $$
declare account_id uuid;
begin
 if nullif(trim(account_login),'') is null then raise exception 'Missing login'; end if;
 select id into strict account_id from auth.users where
  case when account_login like '+%' then ltrim(phone,'+')=substring(account_login from 2)
  else lower(email)=lower(trim(account_login)) end;
 if nullif(trim(display_name),'') is null or wards is null or array_position(wards,null) is not null
  or not (wards <@ array[1,2,3,4,5,6,7])
  or (account_role='technician' and (cardinality(wards)=0 or nullif(trim(license),'') is null))
  or ((account_role='farmer')<>(farmer is not null)) then raise exception 'Invalid role, ward, license or farmer link'; end if;
 insert into public.profiles(id,full_name,role,assigned_wards,farmer_id,license_number)
 values(account_id,trim(display_name),account_role,wards,farmer,license);
 return account_id;
end $$;

create function rupa_private.service_kind(kind text) returns public.service_type language sql immutable set search_path='' as $$
 select (case kind when 'pd' then 'pd_check' else kind end)::public.service_type
$$;
create function rupa_private.ui_kind(kind public.service_type) returns text language sql immutable set search_path='' as $$
 select case kind when 'pd_check' then 'pd' when 'deworming' then 'treatment' else kind::text end
$$;

-- One consistent, role-scoped snapshot for the existing React screens.
create function public.workspace_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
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
  where me.role<>'technician' or c.status='pending' or c.completed_by=me.id
 )
 select jsonb_build_object(
  'users',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'role',p.role,'name',coalesce(p.full_name,''),'nameNe',coalesce(p.full_name_ne,''),
    'phone',coalesce(p.phone,''),'email','','wards',p.assigned_wards,'active',p.is_active,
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
    'serviceType',rupa_private.ui_kind(c.service_type),'animalTag',c.animal_tag,'notes',c.notes,'followUpEventId',c.follow_up_event,
    'requestedDate',(c.created_at at time zone 'Asia/Kathmandu')::date,'requestedAt',c.created_at,
    'applicantLocation',jsonb_build_object('lat',c.applicant_lat,'lng',c.applicant_lng,'accuracy',c.applicant_accuracy_m),
    'permittedRadiusMeters',c.permitted_radius_m,'completedByUserId',c.completed_by,'completedAt',c.completed_at,
    'completionLocation',case when me.role<>'farmer' and c.completion_lat is not null then
       jsonb_build_object('lat',c.completion_lat,'lng',c.completion_lng,'accuracy',c.completion_accuracy_m) end,
    'completionDistanceMeters',c.completion_distance_m,'completionLocationStatus',c.completion_location_status,
    'completionProblemNote',case when me.role<>'farmer' then c.completion_problem_note end,
    'completionIntegrity',case when me.role<>'farmer' then nullif(c.completion_integrity,'{}') end,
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
    'totalAmountNpr',coalesce(b.total_amount_npr,0),'status',b.status,'generatedBy',b.generated_by,
    'generatedAt',b.generated_at) order by b.generated_at desc),'[]') from public.payment_batches b
    where me.role='admin' or (me.role='technician' and b.technician_id=me.id)),
  'houseAreaRadiusMeters',cfg.radius,'requireAndroidAppForCompletion',cfg.android_only
 ) into result from rupa_private.settings cfg;
 return result;
end $$;
