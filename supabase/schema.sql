-- Data model draft for a local Supabase project.
-- Access controls and authentication integration are not included.
create table public.profiles (
 id uuid primary key, full_name text not null, full_name_ne text, phone text,
 role text not null check (role in ('admin','technician')),
 assigned_wards integer[] not null default '{}', is_active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.farmers (
 id uuid primary key default gen_random_uuid(), farmer_code text not null unique,
 full_name text not null, full_name_ne text, ward_no integer not null check(ward_no > 0),
 tole text, phone text, gps_lat double precision, gps_lng double precision,
 created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create index farmers_ward_idx on public.farmers(ward_no);
create table public.animals (
 id uuid primary key default gen_random_uuid(), farmer_id uuid not null references public.farmers(id),
 tag_no text not null, species text not null check(species in ('cow','buffalo','goat')),
 breed text, age_months integer check(age_months >= 0), created_at timestamptz not null default now()
);
create index animals_farmer_idx on public.animals(farmer_id);
create table public.service_rates (
 id uuid primary key default gen_random_uuid(),
 species text not null check(species in ('cow','buffalo','goat')),
 rate_npr numeric(12,2) not null check(rate_npr >= 0), effective_from date not null,
 is_active boolean not null default true
);
create table public.ai_records (
 id uuid primary key, farmer_id uuid not null references public.farmers(id),
 animal_id uuid not null references public.animals(id),
 technician_id uuid not null references public.profiles(id),
 semen_bull_id text not null, species text not null check(species in ('cow','buffalo','goat')),
 breed text, service_date date not null,
 pd_check_due_date date generated always as (service_date + 90) stored,
 gps_lat double precision, gps_lng double precision, photo_url text,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 admin_remarks text, verified_by uuid references public.profiles(id), verified_at timestamptz,
 applied_rate numeric(12,2) not null check(applied_rate >= 0),
 synced_from_offline boolean not null default false, created_at timestamptz not null default now()
);
create index ai_records_technician_date_idx on public.ai_records(technician_id,service_date);
create index ai_records_status_idx on public.ai_records(status);
create index ai_records_due_idx on public.ai_records(pd_check_due_date);
create table public.payment_batches (
 id uuid primary key default gen_random_uuid(), technician_id uuid not null references public.profiles(id),
 month_bs_or_ad text not null, total_approved_count integer not null,
 total_amount_npr numeric(14,2) not null, generated_by uuid references public.profiles(id),
 generated_at timestamptz not null default now(), status text not null default 'draft' check(status in ('draft','paid'))
);

