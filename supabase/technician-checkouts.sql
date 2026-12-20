-- Optional standalone checkout register. Apply after schema.sql and auth-rls.sql.
-- Independent of local logs, approval and payment calculations.
begin;
create table public.technician_checkouts (
 id uuid primary key,
 technician_id uuid not null default auth.uid() references public.profiles(id),
 ward_no integer not null check (ward_no between 1 and 7),
 service_type public.service_type not null check (service_type <> 'deworming'),
 gps_lat double precision not null check (gps_lat between -90 and 90),
 gps_lng double precision not null check (gps_lng between -180 and 180),
 gps_accuracy_m double precision not null check (gps_accuracy_m >= 0 and gps_accuracy_m < 'Infinity'::float8),
 gps_captured_at timestamptz not null check (isfinite(gps_captured_at)),
 checked_out_at timestamptz not null default now()
);
create index technician_checkouts_time_idx on public.technician_checkouts(checked_out_at desc);
alter table public.technician_checkouts enable row level security;
revoke all on public.technician_checkouts from public, anon, authenticated;
-- Identity and time come from the authenticated session and database clock.
grant insert (id,ward_no,service_type,gps_lat,gps_lng,gps_accuracy_m,gps_captured_at)
 on public.technician_checkouts to authenticated;
grant select on public.technician_checkouts to authenticated;
create policy "Active technicians submit checkouts in their wards"
 on public.technician_checkouts for insert to authenticated
 with check (
  (select public.current_user_role())='technician'
  and technician_id=(select auth.uid())
  and ward_no=any(public.current_user_wards())
 );
create policy "Admins read checkouts and technicians confirm their own"
 on public.technician_checkouts for select to authenticated
 using (
  (select public.current_user_role())='admin'
  or ((select public.current_user_role())='technician' and technician_id=(select auth.uid()))
 );
commit;
