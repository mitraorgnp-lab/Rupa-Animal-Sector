-- SECURITY BASELINE FOR A NEW SUPABASE PROJECT ONLY.
-- Apply schema.sql first, then this file. Do not apply to a database with existing data
-- without a separately reviewed migration. This does not migrate browser-local records.

alter table public.profiles
 add constraint profiles_auth_user_fk foreign key (id) references auth.users(id) on delete cascade;

create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
 select p.role
 from public.profiles p
 where p.id = (select auth.uid()) and p.is_active
$$;

create or replace function public.current_user_farmer_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
 select p.farmer_id
 from public.profiles p
 where p.id = (select auth.uid()) and p.is_active
$$;

create or replace function public.current_user_wards()
returns integer[]
language sql
stable
security definer
set search_path = ''
as $$
 select p.assigned_wards
 from public.profiles p
 where p.id = (select auth.uid()) and p.is_active
$$;

revoke all on function public.current_user_role() from public, anon;
revoke all on function public.current_user_farmer_id() from public, anon;
revoke all on function public.current_user_wards() from public, anon;
grant execute on function public.current_user_role() to authenticated;
grant execute on function public.current_user_farmer_id() to authenticated;
grant execute on function public.current_user_wards() to authenticated;

alter table public.profiles enable row level security;
alter table public.farmers enable row level security;
alter table public.animals enable row level security;
alter table public.service_rates enable row level security;
alter table public.service_logs enable row level security;
alter table public.follow_up_responses enable row level security;
alter table public.registry_reviews enable row level security;
alter table public.payment_batches enable row level security;
-- Farmer calls and location alerts are local-only until their own policies exist.
alter table public.technician_requests enable row level security;
alter table public.location_security_alerts enable row level security;
revoke all on public.technician_requests, public.location_security_alerts from public, anon, authenticated;

create policy "Profiles are visible to self or admins"
 on public.profiles for select to authenticated
 using (id = (select auth.uid()) or (select public.current_user_role()) = 'admin');
create policy "Admins manage profiles"
 on public.profiles for all to authenticated
 using ((select public.current_user_role()) = 'admin')
 with check ((select public.current_user_role()) = 'admin');

create policy "Farmers visible in assigned scope"
 on public.farmers for select to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or id = (select public.current_user_farmer_id())
  or ((select public.current_user_role()) = 'technician' and ward_no = any(public.current_user_wards()))
 );
create policy "Technicians create farmers in assigned wards"
 on public.farmers for insert to authenticated
 with check (
  (select public.current_user_role()) = 'admin'
  or ((select public.current_user_role()) = 'technician'
   and created_by = (select auth.uid())
   and ward_no = any(public.current_user_wards()))
 );
create policy "Admins or assigned technicians update farmers"
 on public.farmers for update to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or ((select public.current_user_role()) = 'technician' and ward_no = any(public.current_user_wards()))
 )
 with check (
  (select public.current_user_role()) = 'admin'
  or ((select public.current_user_role()) = 'technician' and ward_no = any(public.current_user_wards()))
 );
create policy "Admins delete farmers"
 on public.farmers for delete to authenticated
 using ((select public.current_user_role()) = 'admin');

create policy "Animals visible with farmer access"
 on public.animals for select to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or exists(select 1 from public.farmers f where f.id = farmer_id)
 );
create policy "Assigned technicians or admins manage animals"
 on public.animals for all to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or ((select public.current_user_role()) = 'technician'
   and exists(select 1 from public.farmers f where f.id = farmer_id
    and f.ward_no = any(public.current_user_wards())))
 )
 with check (
  (select public.current_user_role()) = 'admin'
  or ((select public.current_user_role()) = 'technician'
   and exists(select 1 from public.farmers f where f.id = farmer_id
    and f.ward_no = any(public.current_user_wards())))
 );

create policy "Signed-in users read active service rates"
 on public.service_rates for select to authenticated
 using (is_active or (select public.current_user_role()) = 'admin');
create policy "Admins manage service rates"
 on public.service_rates for all to authenticated
 using ((select public.current_user_role()) = 'admin')
 with check ((select public.current_user_role()) = 'admin');

create policy "Logs visible by role and ownership"
 on public.service_logs for select to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or (technician_id = (select auth.uid()) and exists(
   select 1 from public.farmers f where f.id = farmer_id
    and f.ward_no = any(public.current_user_wards())))
  or (status = 'approved' and farmer_id = (select public.current_user_farmer_id()))
 );
create policy "Technicians submit own pending logs in assigned wards"
 on public.service_logs for insert to authenticated
 with check (
  (select public.current_user_role()) = 'admin'
  or ((select public.current_user_role()) = 'technician'
   and technician_id = (select auth.uid())
   and status = 'pending'
   and verified_by is null and verified_at is null and admin_remarks is null
   and exists(select 1 from public.farmers f where f.id = farmer_id
    and f.ward_no = any(public.current_user_wards())))
 );
create policy "Admins or owners update pending logs"
 on public.service_logs for update to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or (technician_id = (select auth.uid()) and status = 'pending'
   and (select public.current_user_role()) = 'technician')
 )
 with check (
  (select public.current_user_role()) = 'admin'
  or (technician_id = (select auth.uid()) and status = 'pending'
   and verified_by is null and verified_at is null and admin_remarks is null
   and (select public.current_user_role()) = 'technician'
   and exists(select 1 from public.farmers f where f.id = farmer_id
    and f.ward_no = any(public.current_user_wards())))
 );
create policy "Admins delete logs"
 on public.service_logs for delete to authenticated
 using ((select public.current_user_role()) = 'admin');

create function public.protect_service_log_review_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
 if auth.uid() is not null
  and (select public.current_user_role()) is distinct from 'admin'::public.user_role
  and (new.status is distinct from old.status
   or new.applied_rate is distinct from old.applied_rate
   or new.admin_remarks is distinct from old.admin_remarks
   or new.verified_by is distinct from old.verified_by
   or new.verified_at is distinct from old.verified_at) then
  raise exception 'Only administrators may change review and rate fields';
 end if;
 return new;
end;
$$;
create trigger service_logs_protect_review_fields
 before update on public.service_logs
 for each row execute function public.protect_service_log_review_fields();

drop trigger service_logs_rate on public.service_logs;
create trigger service_logs_rate
 before insert or update of service_type, service_date, details, is_historical
 on public.service_logs
 for each row execute function public.apply_service_rate();

create policy "Follow-up responses visible to related users"
 on public.follow_up_responses for select to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or exists(select 1 from public.service_logs l where l.id = service_log_id
   and l.technician_id = (select auth.uid()))
  or exists(select 1 from public.service_logs l where l.id = service_log_id
   and l.farmer_id = (select public.current_user_farmer_id()) and l.status = 'approved')
 );
create policy "Farmers submit responses to own approved services"
 on public.follow_up_responses for insert to authenticated
 with check (
  exists(select 1 from public.service_logs l where l.id = service_log_id
   and l.farmer_id = (select public.current_user_farmer_id()) and l.status = 'approved')
 );
create policy "Admins delete follow-up responses"
 on public.follow_up_responses for delete to authenticated
 using ((select public.current_user_role()) = 'admin');

create policy "Admins manage registry reviews"
 on public.registry_reviews for all to authenticated
 using ((select public.current_user_role()) = 'admin')
 with check ((select public.current_user_role()) = 'admin');

create policy "Technicians read own payment batches"
 on public.payment_batches for select to authenticated
 using (
  (select public.current_user_role()) = 'admin'
  or technician_id = (select auth.uid())
 );
create policy "Admins manage payment batches"
 on public.payment_batches for all to authenticated
 using ((select public.current_user_role()) = 'admin')
 with check ((select public.current_user_role()) = 'admin');

revoke all on public.profiles, public.farmers, public.animals, public.service_rates,
 public.service_logs, public.follow_up_responses, public.registry_reviews,
 public.payment_batches from PUBLIC, anon, authenticated;
grant select, insert, update, delete on public.profiles, public.farmers, public.animals,
 public.service_rates, public.service_logs, public.follow_up_responses,
 public.registry_reviews, public.payment_batches to authenticated;
