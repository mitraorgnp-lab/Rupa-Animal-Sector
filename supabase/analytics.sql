-- Draft reporting queries for the proposed schema. Run against an approved database.
-- Date range is inclusive. Replace the two dates with the reporting period.
select f.ward_no, l.service_type,
 count(*) as service_records,
 count(distinct l.farmer_id) as distinct_farmers,
 count(*) filter (where l.status = 'approved') as approved_records,
 count(*) filter (where l.gps_lat is not null and l.gps_lng is not null) as gps_records,
 round(100.0 * count(*) filter (where l.status = 'approved') / nullif(count(*),0), 1) as approved_pct
from public.service_logs l
join public.farmers f on f.id = l.farmer_id
where l.service_date between date '2026-01-01' and date '2026-12-31'
group by f.ward_no, l.service_type
order by f.ward_no, l.service_type;

-- Monthly counts and historical approved amounts use the recorded rate.
select date_trunc('month', service_date)::date as month,
 service_type, count(*) as records,
 coalesce(sum(applied_rate) filter (where status = 'approved'),0) as approved_npr
from public.service_logs
where service_date between date '2026-01-01' and date '2026-12-31'
group by 1, 2 order by 1, 2;
