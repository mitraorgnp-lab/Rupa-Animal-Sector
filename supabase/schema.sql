-- DRAFT DATA MODEL. Do not deploy to a live project.
-- Authentication, access policies and Storage integration are not included.
create type public.user_role as enum ('admin','technician','farmer');
create type public.service_type as enum ('ai','pd_check','vaccination','treatment','deworming','other');
create type public.log_status as enum ('pending','approved','rejected');
create type public.animal_species as enum ('cow','buffalo','goat','other');
create table public.profiles (
 id uuid primary key, full_name text, full_name_ne text, phone text unique,
 role public.user_role not null default 'technician', license_number text unique,
 assigned_wards integer[] not null default '{}', is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.farmers (
 id uuid primary key default gen_random_uuid(), farmer_code text unique,
 full_name text not null, full_name_ne text, ward_no integer check(ward_no between 1 and 7),
 tole text, phone text, gps_lat double precision, gps_lng double precision,
 created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create index farmers_ward_idx on public.farmers(ward_no);
create index farmers_phone_idx on public.farmers(phone);
create index farmers_name_idx on public.farmers(full_name);
-- Optional link between a farmer profile and its registry entry.
alter table public.profiles add column farmer_id uuid unique references public.farmers(id);
create table public.animals (
 id uuid primary key default gen_random_uuid(), farmer_id uuid not null references public.farmers(id) on delete cascade,
 tag_no text unique, species public.animal_species not null, breed text,
 age_months integer check(age_months >= 0), created_at timestamptz not null default now(),
 unique(id,farmer_id)
);
create index animals_farmer_idx on public.animals(farmer_id);
create table public.service_rates (
 id uuid primary key default gen_random_uuid(), service_type public.service_type not null,
 species public.animal_species, rate_npr numeric(10,2) not null check(rate_npr >= 0),
 effective_from date not null, is_active boolean not null default true,
 created_at timestamptz not null default now()
);
create index service_rates_lookup_idx on public.service_rates(service_type,effective_from desc);
create table public.service_logs (
 id uuid primary key default gen_random_uuid(),
 farmer_id uuid not null references public.farmers(id), animal_id uuid references public.animals(id),
 technician_id uuid not null references public.profiles(id),
 service_type public.service_type not null, service_date date not null,
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object'),
 is_historical boolean not null default false, historical_reference text,
 historical_source_date_bs text, recorded_outcome text, outcome_date date,
 -- Calendar estimates for completed AI services. Species is recorded in details.
 non_return_check_date date generated always as (case when service_type='ai' and details->>'species' in ('cow','buffalo') and coalesce(details->>'feedback','completed')='completed' then service_date+21 end) stored,
 non_return_review_date date generated always as (case when service_type='ai' and details->>'species' in ('cow','buffalo') and coalesce(details->>'feedback','completed')='completed' then service_date+56 end) stored,
 expected_calving_date date generated always as (case when service_type='ai' and coalesce(details->>'feedback','completed')='completed' then case details->>'species' when 'cow' then service_date+283 when 'buffalo' then service_date+310 end end) stored,
 gps_lat double precision, gps_lng double precision, gps_accuracy_m double precision,
 photo_url text, status public.log_status not null default 'pending',
 applied_rate numeric(10,2) not null default 0, admin_remarks text,
 verified_by uuid references public.profiles(id), verified_at timestamptz,
 synced_from_offline boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(animal_id,farmer_id) references public.animals(id,farmer_id),
 check(service_type <> 'ai' or animal_id is not null),
 check(not is_historical or (service_type='ai' and nullif(trim(historical_reference),'') is not null and recorded_outcome is not null and recorded_outcome in ('unknown','pregnant','not_pregnant','calved'))),
 check(not is_historical or recorded_outcome='unknown' or outcome_date is not null),
 check(outcome_date is null or outcome_date >= service_date),
 check(not is_historical or applied_rate=0),
 check(gps_accuracy_m is null or gps_accuracy_m >= 0),
 check(gps_lat is null or gps_lat between -90 and 90),
 check(gps_lng is null or gps_lng between -180 and 180)
);
create index service_logs_tech_status_date_idx on public.service_logs(technician_id,status,service_date);
create index service_logs_farmer_date_idx on public.service_logs(farmer_id,service_date desc);
create unique index service_logs_historical_reference_idx on public.service_logs(lower(trim(historical_reference))) where is_historical;
create index service_logs_details_idx on public.service_logs using gin(details);
create table public.follow_up_responses (
 id uuid primary key default gen_random_uuid(),
 service_log_id uuid not null references public.service_logs(id),
 event_kind text not null check(event_kind in ('service','heat_watch','heat_check','non_return','calving_14','calving_3')),
 response text not null check(response in ('heat_seen','heat_not_seen','request_technician','calved')),
 responded_at timestamptz not null default now(),
 unique(service_log_id,event_kind,response)
);
create unique index follow_up_heat_choice_idx on public.follow_up_responses(service_log_id,event_kind)
 where response in ('heat_seen','heat_not_seen');
-- Farmer technician call requests with applicant GPS and house-area completion geofence.
create table public.technician_requests (
 id uuid primary key default gen_random_uuid(),
 farmer_id uuid not null references public.farmers(id),
 requested_by uuid not null references public.profiles(id),
 service_type public.service_type not null,
 animal_tag text,
 notes text not null default '',
 follow_up_response_id uuid references public.follow_up_responses(id),
 applicant_lat double precision not null check(applicant_lat between -90 and 90),
 applicant_lng double precision not null check(applicant_lng between -180 and 180),
 applicant_accuracy_m double precision check(applicant_accuracy_m is null or applicant_accuracy_m >= 0),
 permitted_radius_m integer not null default 50 check(permitted_radius_m between 10 and 100),
 status text not null default 'pending' check(status in ('pending','completed','cancelled')),
 completed_by uuid references public.profiles(id),
 completed_at timestamptz,
 completion_lat double precision check(completion_lat is null or completion_lat between -90 and 90),
 completion_lng double precision check(completion_lng is null or completion_lng between -180 and 180),
 completion_accuracy_m double precision check(completion_accuracy_m is null or completion_accuracy_m >= 0),
 completion_distance_m double precision check(completion_distance_m is null or completion_distance_m >= 0),
 completion_location_status text check(completion_location_status in ('verified','out_of_range_override','gps_unavailable_override')),
 completion_problem_note text,
 completion_location_source text check(completion_location_source is null or completion_location_source in ('android_capacitor','android_webview','web_browser')),
 completion_integrity jsonb not null default '{}'::jsonb check(jsonb_typeof(completion_integrity)='object'),
 linked_service_log_id uuid references public.service_logs(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(coalesce((completion_integrity->>'isMockOs')::boolean, false) = false),
 check(coalesce(completion_integrity->>'riskLevel', 'trusted') <> 'spoofed'),
 check(status <> 'completed' or (completed_by is not null and completed_at is not null and completion_location_status is not null and (
  (completion_location_status = 'verified' and completion_lat is not null and completion_lng is not null and completion_distance_m is not null and completion_distance_m <= permitted_radius_m) or
  (completion_location_status = 'out_of_range_override' and completion_lat is not null and completion_lng is not null and completion_distance_m is not null and length(trim(coalesce(completion_problem_note,''))) > 0) or
  (completion_location_status = 'gps_unavailable_override' and length(trim(coalesce(completion_problem_note,''))) > 0)
 )))
);
create index technician_requests_status_created_idx on public.technician_requests(status,created_at desc);
create index technician_requests_farmer_idx on public.technician_requests(farmer_id,created_at desc);
-- Security audit log for OS-detected mock GPS / spoofed completion attempts.
create table public.location_security_alerts (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.technician_requests(id) on delete cascade,
 farmer_id uuid not null references public.farmers(id),
 technician_id uuid not null references public.profiles(id),
 source text not null check(source in ('android_capacitor','android_webview','web_browser')),
 risk_level text not null check(risk_level in ('suspicious','spoofed')),
 flags text[] not null default '{}',
 reported_lat double precision check(reported_lat is null or reported_lat between -90 and 90),
 reported_lng double precision check(reported_lng is null or reported_lng between -180 and 180),
 reported_accuracy_m double precision check(reported_accuracy_m is null or reported_accuracy_m >= 0),
 travel_speed_kmh integer check(travel_speed_kmh is null or travel_speed_kmh >= 0),
 detected_at timestamptz not null default now()
);
create index location_security_alerts_tech_idx on public.location_security_alerts(technician_id,detected_at desc);
-- Administrative reviews of registry details, independent of account sign-in.
create table public.registry_reviews (
 id uuid primary key default gen_random_uuid(),
 technician_profile_id uuid references public.profiles(id),
 farmer_id uuid references public.farmers(id),
 reviewer_id uuid not null references public.profiles(id),
 result text not null check(result in ('verified','needs_correction')),
 note text not null default '', record_snapshot jsonb not null,
 reviewed_at timestamptz not null default now(),
 check((technician_profile_id is null) <> (farmer_id is null)),
 check(result <> 'needs_correction' or length(trim(note)) > 0)
);
create index registry_reviews_farmer_idx on public.registry_reviews(farmer_id,reviewed_at desc);
create index registry_reviews_technician_idx on public.registry_reviews(technician_profile_id,reviewed_at desc);
create table public.payment_batches (
 id uuid primary key default gen_random_uuid(), technician_id uuid not null references public.profiles(id),
 period_label text, start_date date, end_date date, total_approved_count integer,
 total_amount_npr numeric(12,2), status text not null default 'draft' check(status in ('draft','paid')),
 generated_by uuid references public.profiles(id), generated_at timestamptz not null default now(),
 check(end_date >= start_date)
);
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin
 new.updated_at := now();
 return new;
end;
$$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger service_logs_touch before update on public.service_logs for each row execute function public.touch_updated_at();
create function public.apply_service_rate() returns trigger language plpgsql as $$
declare selected_rate numeric(10,2);
begin
 if new.is_historical then
  new.applied_rate := 0;
  return new;
 end if;
 select r.rate_npr into selected_rate
 from public.service_rates r
 where r.service_type = new.service_type and r.is_active
 and r.effective_from <= new.service_date
 and (r.species is null or r.species::text = new.details->>'species')
 order by (r.species is not null) desc, r.effective_from desc, r.created_at desc, r.id
 limit 1;
 if selected_rate is null then
  raise exception 'No applicable service rate for % on %',new.service_type,new.service_date;
 end if;
 new.applied_rate := selected_rate;
 return new;
end;
$$;
create trigger service_logs_rate before insert on public.service_logs for each row execute function public.apply_service_rate();
create function public.verify_technician_request_completion() returns trigger language plpgsql as $$
declare d_lat double precision; d_lng double precision; h double precision; dist_m double precision;
begin
 if new.status = 'completed' then
  if coalesce((new.completion_integrity->>'isMockOs')::boolean, false) or coalesce(new.completion_integrity->>'riskLevel', '') = 'spoofed' then
   raise exception 'Mock or spoofed GPS location detected for request %', new.id;
  end if;
  new.completed_at := coalesce(new.completed_at, now());
  if new.completion_lat is null or new.completion_lng is null then
   if length(trim(coalesce(new.completion_problem_note, ''))) = 0 then
    raise exception 'A problem note is required to complete request % without GPS coordinates', new.id;
   end if;
   new.completion_distance_m := null;
   new.completion_location_status := 'gps_unavailable_override';
   return new;
  end if;
  d_lat := radians(new.completion_lat - new.applicant_lat);
  d_lng := radians(new.completion_lng - new.applicant_lng);
  h := power(sin(d_lat / 2), 2) + cos(radians(new.applicant_lat)) * cos(radians(new.completion_lat)) * power(sin(d_lng / 2), 2);
  dist_m := round((2 * 6371000 * asin(least(1.0, sqrt(h))))::numeric, 1)::double precision;
  new.completion_distance_m := dist_m;
  if dist_m <= new.permitted_radius_m then
   new.completion_location_status := 'verified';
  else
   if length(trim(coalesce(new.completion_problem_note, ''))) = 0 then
    raise exception 'Technician location is % m away (max % m); provide completion_problem_note for administration review', dist_m, new.permitted_radius_m;
   end if;
   new.completion_location_status := 'out_of_range_override';
  end if;
 end if;
 return new;
end;
$$;
create trigger technician_requests_touch before update on public.technician_requests for each row execute function public.touch_updated_at();
create trigger technician_requests_verify before insert or update on public.technician_requests for each row execute function public.verify_technician_request_completion();
-- For retries, use INSERT ... ON CONFLICT (id) DO NOTHING.
-- Historical applied_rate remains unchanged when rates are edited.

