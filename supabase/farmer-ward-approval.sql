-- Idempotent migration for:
-- 1) Farmer self-registration approval by any assigned ward technician (or Admin)
-- 2) Farmer livestock headcount tracking (cow, buffalo, goat, other + otherNote)
-- 3) Farmer visibility of active technicians assigned to their registered ward
-- Apply once in the Supabase SQL Editor on existing projects (also included in fresh setup.generated.sql).
begin;

-- 1. Livestock headcount column on public.farmers
alter table public.farmers
 add column if not exists livestock_counts jsonb not null default '{"cow":0,"buffalo":0,"goat":0,"other":0}'::jsonb;

alter table public.animals
 add column if not exists removed_at timestamptz;

alter table public.technician_requests
 add column if not exists previous_rejection_reason text,
 add column if not exists previous_completion_note text,
 add column if not exists resubmitted_at timestamptz,
 add column if not exists earned_amount_npr numeric(12,2),
 add column if not exists completion_photo_url text;

-- Allow active admins & scoped technicians to read private proof photos attached to either service_logs or technician_requests.
create or replace function public.can_read_service_photo(object_name text) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.service_logs l join public.profiles p on p.id=auth.uid() and p.is_active
  join public.farmers f on f.id=l.farmer_id
  where l.photo_url=object_name and (public.current_user_role()='admin' or
    (p.role='technician' and l.technician_id=p.id and f.ward_no=any(p.assigned_wards)))
 ) or exists(
  select 1 from public.technician_requests c join public.profiles p on p.id=auth.uid() and p.is_active
  join public.farmers f on f.id=c.farmer_id
  where c.completion_photo_url=object_name and (public.current_user_role()='admin' or
    (p.role='technician' and (c.completed_by=p.id or c.accepted_by=p.id or f.ward_no=any(p.assigned_wards))))
 )
$$;

-- 2. Pending farmer self-registration applications table
create table if not exists rupa_private.farmer_applications (
 id uuid primary key default gen_random_uuid(),
 applicant uuid not null references public.profiles(id) on delete cascade,
 full_name text not null,
 phone text,
 ward integer not null check(ward between 1 and 7),
 tole text,
 username text,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references public.profiles(id)
);
revoke all on rupa_private.farmer_applications from public,anon,authenticated;
create unique index if not exists one_pending_farmer_application
 on rupa_private.farmer_applications(applicant)
 where status='pending';
create index if not exists farmer_applications_ward_status_idx
 on rupa_private.farmer_applications(ward,status,submitted_at);

-- 3. Auth signup trigger: persist username and place self-registered farmers in pending ward approval.
create or replace function public.handle_new_auth_user_profile() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 reg_phone text;
 reg_name text;
 reg_username text;
 reg_ward_txt text;
 reg_tole text;
 is_pending_farmer boolean;
begin
 reg_phone:=public.normalize_phone_10(coalesce(new.raw_user_meta_data->>'phone',new.phone));
 if reg_phone is not null and exists(
  select 1 from public.profiles x
  where x.id<>new.id and public.normalize_phone_10(x.phone)=reg_phone
 ) then
  raise exception 'duplicate_phone' using errcode='23505';
 end if;
 reg_name:=nullif(left(trim(coalesce(new.raw_user_meta_data->>'full_name','')),100),'');
 reg_username:=nullif(lower(trim(coalesce(new.raw_user_meta_data->>'username',''))),'');
 reg_ward_txt:=coalesce(new.raw_user_meta_data->>'ward','');
 reg_tole:=nullif(left(trim(coalesce(new.raw_user_meta_data->>'tole','')),120),'');
 is_pending_farmer:=coalesce(new.raw_user_meta_data->>'pending_farmer_approval','')='true'
  and coalesce(new.raw_user_meta_data->>'requested_role','') is distinct from 'technician'
  and reg_ward_txt ~ '^[1-7]$';

 insert into public.profiles(id,role,full_name,phone,username,is_active)
 values(new.id,'farmer',reg_name,reg_phone,reg_username,not is_pending_farmer)
 on conflict(id) do nothing;

 if is_pending_farmer then
  insert into rupa_private.farmer_applications(applicant,full_name,phone,ward,tole,username)
  values(new.id,coalesce(reg_name,'Farmer'),reg_phone,reg_ward_txt::int,reg_tole,reg_username)
  on conflict(applicant) where status='pending'
  do update set full_name=excluded.full_name,phone=excluded.phone,ward=excluded.ward,tole=excluded.tole,
   username=coalesce(excluded.username,rupa_private.farmer_applications.username),submitted_at=now();
 end if;
 return new;
end $$;

-- 4. Server-only helper called by rupa-login on farmer self-registration.
create or replace function public.record_signup_farmer_application(
 applicant_id uuid,
 full_name text,
 phone text,
 requested_ward integer,
 tole text default null,
 username text default null
) returns void language plpgsql security definer set search_path='' as $$
declare
 clean_name text := nullif(left(trim(coalesce(full_name,'')),100),'');
 clean_phone text := public.normalize_phone_10(phone);
 clean_tole text := nullif(left(trim(coalesce(tole,'')),120),'');
 clean_username text := nullif(lower(trim(coalesce(username,''))),'');
begin
 if applicant_id is null or requested_ward is null or requested_ward not between 1 and 7 then
  return;
 end if;
 if exists(
  select 1 from public.profiles p
  where p.id=applicant_id and p.role='farmer' and p.farmer_id is null and not p.is_super_admin
 ) and not exists(
  select 1 from rupa_private.farmer_applications a where a.applicant=applicant_id and a.status='approved'
 ) then
  update public.profiles
  set is_active=false,
      full_name=coalesce(nullif(trim(public.profiles.full_name),''),clean_name),
      phone=coalesce(public.profiles.phone,clean_phone),
      username=coalesce(public.profiles.username,clean_username)
  where id=applicant_id;

  insert into rupa_private.farmer_applications(applicant,full_name,phone,ward,tole,username)
  values(applicant_id,coalesce(clean_name,'Farmer'),clean_phone,requested_ward,clean_tole,clean_username)
  on conflict(applicant) where status='pending'
  do update set full_name=excluded.full_name,phone=excluded.phone,ward=excluded.ward,tole=excluded.tole,
   username=coalesce(excluded.username,rupa_private.farmer_applications.username),submitted_at=now();
 end if;
end $$;
revoke all on function public.record_signup_farmer_application(uuid,text,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.record_signup_farmer_application(uuid,text,text,integer,text,text) to service_role;

-- 5. Pending farmer applications RPC: technicians see pending farmers in ANY of their assigned wards;
-- Admins see pending farmers across all wards 1–7.
drop function if exists public.farmer_applications();
create function public.farmer_applications() returns table (
 id uuid,
 applicant_id uuid,
 full_name text,
 email text,
 username text,
 phone text,
 ward integer,
 tole text,
 status text,
 submitted_at timestamptz
) language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare
 caller_role public.user_role := public.current_user_role();
 caller_wards integer[];
begin
 if caller_role is null or caller_role not in ('admin','technician') then
  return;
 end if;
 if caller_role='technician' then
  select p.assigned_wards into caller_wards from public.profiles p where p.id=auth.uid() and p.is_active;
  if coalesce(cardinality(caller_wards),0)=0 then
   return;
  end if;
 end if;
 return query
  select a.id,
         a.applicant as applicant_id,
         coalesce(nullif(trim(a.full_name),''),p.full_name,'Farmer'),
         u.email::text,
         coalesce(a.username,p.username),
         coalesce(a.phone,p.phone),
         a.ward,
         a.tole,
         a.status,
         a.submitted_at
  from rupa_private.farmer_applications a
  join public.profiles p on p.id=a.applicant
  join auth.users u on u.id=a.applicant
  where a.status='pending'
    and p.role='farmer'
    and not p.is_super_admin
    and (caller_role='admin' or a.ward=any(caller_wards))
  order by a.submitted_at asc;
end $$;

-- 6. Atomic approval / rejection RPC for pending farmer registrations.
-- Any technician assigned to the farmer's ward (or Admin) can approve or reject.
create or replace function public.review_farmer_application(application_id uuid,approve boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 caller_role public.user_role := public.current_user_role();
 me public.profiles;
 app rupa_private.farmer_applications;
 applicant_prof public.profiles;
 farm_id uuid;
begin
 if caller_role is null or caller_role not in ('admin','technician') then
  raise exception 'Technician or administrator required';
 end if;
 select * into strict me from public.profiles where id=auth.uid() and is_active for share;
 if application_id is null or approve is null then
  raise exception 'Invalid farmer application review';
 end if;
 select * into app from rupa_private.farmer_applications where id=application_id for update;
 if app.id is null then
  raise exception 'Application unavailable';
 end if;
 if app.status<>'pending' then
  raise exception 'Already reviewed';
 end if;
 if caller_role='technician' and not coalesce(app.ward=any(me.assigned_wards),false) then
  raise exception 'Ward outside technician assignment';
 end if;
 select * into applicant_prof from public.profiles
 where id=app.applicant and role='farmer' and not is_super_admin
 for update;
 if applicant_prof.id is null then
  raise exception 'Account unavailable';
 end if;

 update rupa_private.farmer_applications
 set status=case when approve then 'approved' else 'rejected' end,
     reviewed_by=me.id,
     reviewed_at=now()
 where id=application_id and status='pending';
 if not found then
  raise exception 'Already reviewed';
 end if;

 if approve then
  if applicant_prof.farmer_id is null then
   insert into public.farmers(full_name,ward_no,tole,phone,created_by)
   values(
    coalesce(nullif(trim(app.full_name),''),nullif(trim(applicant_prof.full_name),''),'Farmer'),
    app.ward,
    nullif(trim(coalesce(app.tole,'')),''),
    coalesce(applicant_prof.phone,app.phone),
    me.id
   ) returning id into farm_id;
  else
   farm_id:=applicant_prof.farmer_id;
  end if;
  update public.profiles
  set is_active=true,
      farmer_id=farm_id,
      full_name=coalesce(nullif(trim(full_name),''),app.full_name),
      phone=coalesce(phone,app.phone),
      username=coalesce(username,app.username)
  where id=app.applicant;
  update auth.users set email_confirmed_at=coalesce(email_confirmed_at,now())
  where id=app.applicant and email_confirmed_at is null;
 else
  update public.profiles set is_active=false where id=app.applicant;
 end if;

 return jsonb_build_object(
  'ok',true,
  'applicationId',app.id,
  'farmerId',farm_id,
  'status',case when approve then 'approved' else 'rejected' end
 );
end $$;

revoke all on function public.farmer_applications(),public.review_farmer_application(uuid,boolean) from public,anon;
grant execute on function public.farmer_applications(),public.review_farmer_application(uuid,boolean) to authenticated;

-- 7. Allow login_address to resolve pending/rejected farmer usernames so login_step can return
-- a clear pending_approval / rejected_approval status after checking password.
create or replace function public.login_address(identifier text) returns text
language sql stable security definer set search_path='' as $$
 select min(u.email) from auth.users u join public.profiles p on p.id=u.id
 left join public.farmers f on f.id=p.farmer_id
 where (p.is_active or exists(select 1 from rupa_private.farmer_applications fa where fa.applicant=p.id)) and (
  p.id::text=lower(trim(identifier))
  or (nullif(trim(p.username),'') is not null and lower(trim(p.username))=lower(trim(identifier)))
  or (p.role='technician' and p.license_number=identifier)
  or (p.role='farmer' and f.farmer_code=identifier)
 )
 having count(*)=1
$$;
revoke all on function public.login_address(text) from public,anon,authenticated;
grant execute on function public.login_address(text) to service_role;

-- 8. Return clear pending_approval / rejected_approval errors if an unapproved farmer attempts sign-in.
create or replace function public.login_step(step text, admin_portal boolean, actor_id uuid default null,
 challenge uuid default null, verified_id uuid default null, login_email text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 c rupa_private.login_challenges;
 p public.profiles;
 u auth.users;
 farm uuid;
 ward text;
 reg_phone text;
 reg_tole text;
 farmer_app_status text;
begin
 if step='direct' then
  if admin_portal then return '{"error":"credentials"}'; end if;
  select * into p from public.profiles where id=actor_id for update;
  select * into u from auth.users where id=actor_id;
  if p.id is null or u.email is distinct from login_email
    or u.email_confirmed_at is null or verified_id is null
    or not exists(select 1 from auth.sessions where id=verified_id and user_id=actor_id)
    then return '{"error":"credentials"}'; end if;
  if p.role='admin' then
   if not p.is_active then return '{"error":"credentials"}'; end if;
   return '{"require_otp":true}';
  end if;
  if not p.is_active then
   select fa.status into farmer_app_status
   from rupa_private.farmer_applications fa
   where fa.applicant=p.id
   order by fa.submitted_at desc
   limit 1;
   if farmer_app_status='pending' then return '{"error":"pending_approval"}'; end if;
   if farmer_app_status='rejected' then return '{"error":"rejected_approval"}'; end if;
   return '{"error":"credentials"}';
  end if;
  ward:=u.raw_user_meta_data->>'ward';
  reg_phone:=coalesce(p.phone,public.normalize_phone_10(u.raw_user_meta_data->>'phone'));
  reg_tole:=nullif(left(trim(coalesce(u.raw_user_meta_data->>'tole','')),120),'');
  if p.role='farmer' and p.farmer_id is null and ward ~ '^[1-7]$' and p.full_name is not null then
   insert into public.farmers(full_name,ward_no,tole,phone,created_by)
   values(p.full_name,ward::int,reg_tole,reg_phone,p.id) returning id into farm;
   update public.profiles set farmer_id=farm,
    phone=coalesce(p.phone,case when reg_phone is not null and not exists(select 1 from public.profiles x where x.id<>p.id and public.normalize_phone_10(x.phone)=public.normalize_phone_10(reg_phone)) then reg_phone end)
    where id=p.id;
  end if;
  delete from rupa_private.verified_sessions where expires_at<=now();
  insert into rupa_private.verified_sessions(session_id,actor,account_role) values(verified_id,p.id,p.role)
   on conflict(session_id) do update set actor=excluded.actor,account_role=excluded.account_role,expires_at=now()+interval '8 hours';
  return jsonb_build_object('role',p.role);
 elsif step='begin' then
  select * into p from public.profiles where id=actor_id and is_active for update;
  select * into u from auth.users where id=actor_id;
  if p.id is null or p.role<>'admin' or u.email is distinct from login_email
    or u.email_confirmed_at is null then return '{"error":"credentials"}'; end if;
  insert into rupa_private.login_challenges(actor,portal_admin,account_role,email)
  values(actor_id,admin_portal,p.role,u.email)
  on conflict(actor) do update set nonce=gen_random_uuid(),sent_at=now(),attempts=0,
   portal_admin=excluded.portal_admin,account_role=excluded.account_role,email=excluded.email
  where login_challenges.sent_at<=now()-interval '60 seconds'
  returning * into c;
  if not found then return '{"error":"cooldown"}'; end if;
 else
  select * into p from public.profiles where is_active and id=(
   select actor from rupa_private.login_challenges where nonce=challenge) for update;
  select * into u from auth.users where id=p.id;
  select * into c from rupa_private.login_challenges where nonce=challenge and portal_admin=admin_portal for update;
  if c.actor is null or p.id is null or p.role<>c.account_role or u.email is distinct from c.email
   or c.sent_at<=now()-interval '5 minutes' then return '{"error":"expired"}'; end if;
  if step='complete' then
   if c.attempts<1 or actor_id is distinct from c.actor or login_email is distinct from c.email
    or not exists(select 1 from auth.sessions where id=verified_id and user_id=c.actor and created_at>=c.sent_at)
    then return '{"error":"expired"}'; end if;
   ward:=u.raw_user_meta_data->>'ward';
   reg_phone:=coalesce(p.phone,public.normalize_phone_10(u.raw_user_meta_data->>'phone'));
   reg_tole:=nullif(left(trim(coalesce(u.raw_user_meta_data->>'tole','')),120),'');
   if p.role='farmer' and p.farmer_id is null and ward ~ '^[1-7]$' and p.full_name is not null then
    insert into public.farmers(full_name,ward_no,tole,phone,created_by)
    values(p.full_name,ward::int,reg_tole,reg_phone,p.id) returning id into farm;
    update public.profiles set farmer_id=farm,
     phone=coalesce(p.phone,case when reg_phone is not null and not exists(select 1 from public.profiles x where x.id<>p.id and public.normalize_phone_10(x.phone)=public.normalize_phone_10(reg_phone)) then reg_phone end)
     where id=p.id;
   end if;
   delete from rupa_private.login_challenges where nonce=challenge;
   delete from rupa_private.verified_sessions where expires_at<=now();
   insert into rupa_private.verified_sessions(session_id,actor,account_role) values(verified_id,c.actor,p.role);
   return jsonb_build_object('role',p.role);
  elsif c.attempts>=5 then return '{"error":"limit"}';
  elsif step='attempt' then
   update rupa_private.login_challenges set attempts=attempts+1 where nonce=challenge;
  elsif step='resend' then
   if c.sent_at>now()-interval '60 seconds' then return '{"error":"cooldown"}'; end if;
   update rupa_private.login_challenges set sent_at=now(),nonce=gen_random_uuid()
    where nonce=challenge returning * into c;
  else raise exception 'Invalid login step';
  end if;
 end if;
 return jsonb_build_object('nonce',c.nonce,'email',c.email,'actor',c.actor);
end $$;
revoke all on function public.login_step(text,boolean,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.login_step(text,boolean,uuid,uuid,uuid,text) to service_role;

-- 9. Update workspace_snapshot() so farmers receive:
--    a) their own livestockCounts on their farmer record
--    b) the directory of active technicians assigned to their single registered ward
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
    'phone',coalesce(p.phone,''),'email','',
    'username',case when me.role='admin' or p.id=me.id then p.username end,
    'wards',p.assigned_wards,'active',p.is_active,
    'farmerId',p.farmer_id,'licenseNumber',p.license_number) order by p.full_name),'[]')
    from public.profiles p
    where me.role='admin'
      or p.id=me.id
      or (me.role='farmer' and p.role='technician' and p.is_active and exists(
        select 1 from farms mf where mf.ward_no=any(p.assigned_wards)
      ))),
  'farmers',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',f.id,'name',f.full_name,'nameNe',coalesce(f.full_name_ne,''),'phone',coalesce(f.phone,''),
    'tole',coalesce(f.tole,''),'ward',f.ward_no,'gpsLat',f.gps_lat,'gpsLng',f.gps_lng,
    'livestockCounts',coalesce(f.livestock_counts,'{"cow":0,"buffalo":0,"goat":0,"other":0}'::jsonb),
    'animals',(select coalesce(jsonb_agg(a.tag_no order by a.tag_no),'[]') from public.animals a
      where a.farmer_id=f.id and a.tag_no is not null and a.removed_at is null),
    'animalDetails',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',a.id,'tag',a.tag_no,'species',a.species,'breed',coalesce(a.breed,''),'ageMonths',a.age_months
    ) order by a.tag_no),'[]') from public.animals a where a.farmer_id=f.id and a.tag_no is not null and a.removed_at is null)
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
    'completionPhoto',case when me.role<>'farmer' then c.completion_photo_url end,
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

-- 10. Update apply_workspace_change() to support farmer_livestock updates by farmers (own farm),
-- ward technicians, and admins.
create or replace function rupa_private.sanitize_livestock_counts(raw jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object(
  'cow', least(9999, greatest(0, coalesce(nullif(raw->>'cow','')::int, 0))),
  'buffalo', least(9999, greatest(0, coalesce(nullif(raw->>'buffalo','')::int, 0))),
  'goat', least(9999, greatest(0, coalesce(nullif(raw->>'goat','')::int, 0))),
  'other', least(9999, greatest(0, coalesce(nullif(raw->>'other','')::int, 0))),
  'otherNote', case when least(9999, greatest(0, coalesce(nullif(raw->>'other','')::int, 0))) > 0
   then nullif(left(trim(coalesce(raw->>'otherNote','')), 120), '') else null end
 ))
$$;

create or replace function rupa_private.save_service(me public.profiles,x jsonb,op uuid,offline boolean) returns void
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

create or replace function public.apply_workspace_change(actor uuid,operation uuid,commands jsonb,offline boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 me public.profiles;
 cfg rupa_private.settings;
 item jsonb; x jsonb; action_name text;
 key_id uuid; fid uuid; tag text; c public.technician_requests;
 loc jsonb; info jsonb; event_kind_value text; call_photo text;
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
   insert into public.farmers(id,full_name,full_name_ne,phone,tole,ward_no,livestock_counts,created_by)
    values(key_id,trim(x->>'name'),x->>'nameNe',x->>'phone',x->>'tole',(x->>'ward')::int,
     case when jsonb_typeof(x->'livestockCounts')='object' then rupa_private.sanitize_livestock_counts(x->'livestockCounts')
      else '{"cow":0,"buffalo":0,"goat":0,"other":0}'::jsonb end,me.id);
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
    phone=x->>'phone',tole=x->>'tole',ward_no=(x->>'ward')::int,
    livestock_counts=case when jsonb_typeof(x->'livestockCounts')='object'
     then rupa_private.sanitize_livestock_counts(x->'livestockCounts') else livestock_counts end
    where id=key_id;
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
  when 'farmer_livestock' then
   select * into farm_row from public.farmers where id=key_id for update;
   if farm_row.id is null then raise exception 'Farmer not found'; end if;
   if not (
    me.role='admin'
    or (me.role='farmer' and farm_row.id=me.farmer_id)
    or (me.role='technician' and coalesce(farm_row.ward_no=any(me.assigned_wards),false))
   ) then raise exception 'Farmer outside assigned scope'; end if;
   if jsonb_typeof(x->'livestockCounts') is distinct from 'object' then
    raise exception 'Invalid livestock counts'; end if;
   update public.farmers
   set livestock_counts=rupa_private.sanitize_livestock_counts(x->'livestockCounts')
   where id=key_id;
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
    call_photo:=nullif(trim(coalesce(x->>'completionPhoto','')),'');
    if call_photo is not null and call_photo is distinct from c.completion_photo_url then
     if split_part(call_photo,'/',1)<>me.id::text or not exists(
      select 1 from storage.objects where bucket_id='service-photos' and name=call_photo
     ) then
      raise exception 'Invalid photo';
     end if;
    end if;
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
         completion_photo_url=coalesce(call_photo,c.completion_photo_url),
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
         completion_photo_url=call_photo,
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

notify pgrst, 'reload schema';
commit;
