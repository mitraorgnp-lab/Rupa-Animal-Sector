-- Apply to an existing service_logs table matching schema.sql.
-- Estimates are calculated automatically when service date or details change.
alter table public.service_logs
 add column if not exists non_return_check_date date generated always as (case when service_type='ai' and details->>'species' in ('cow','buffalo') and coalesce(details->>'feedback','completed')='completed' then service_date+21 end) stored,
 add column if not exists non_return_review_date date generated always as (case when service_type='ai' and details->>'species' in ('cow','buffalo') and coalesce(details->>'feedback','completed')='completed' then service_date+56 end) stored,
 add column if not exists expected_calving_date date generated always as (case when service_type='ai' and coalesce(details->>'feedback','completed')='completed' then case details->>'species' when 'cow' then service_date+283 when 'buffalo' then service_date+310 end end) stored;
