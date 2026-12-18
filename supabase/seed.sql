-- Fictional draft data for a disposable database.
-- Profile IDs are sample identifiers. No login accounts are created.
insert into public.profiles(id,full_name,full_name_ne,role,assigned_wards) values
 ('00000000-0000-4000-8000-000000000001','Sample Admin','नमुना प्रशासक','admin','{}'),
 ('00000000-0000-4000-8000-000000000002','Technician 1','प्राविधिक १','technician','{1,2}'),
 ('00000000-0000-4000-8000-000000000003','Technician 2','प्राविधिक २','technician','{3,4}'),
 ('00000000-0000-4000-8000-000000000004','Technician 3','प्राविधिक ३','technician','{5,6,7}');
-- Illustrative identifiers only. Replace with verified licence numbers in real records.
update public.profiles set license_number='DEMO-AI-001' where id='00000000-0000-4000-8000-000000000002';
update public.profiles set license_number='DEMO-AI-002' where id='00000000-0000-4000-8000-000000000003';
update public.profiles set license_number='DEMO-AI-003' where id='00000000-0000-4000-8000-000000000004';
insert into public.farmers(id,farmer_code,full_name,full_name_ne,ward_no,tole)
 select md5('farmer-'||n)::uuid,'RUP-'||lpad(n::text,4,'0'),'Sample Farmer '||n,'नमुना किसान '||n,(n-1)%7+1,'Sample tole' from generate_series(1,10) n;
insert into public.animals(id,farmer_id,tag_no,species,breed)
 select md5('animal-'||n)::uuid,md5('farmer-'||n)::uuid,'TAG-'||n,'cow','Local' from generate_series(1,10) n;
insert into public.profiles(id,full_name,full_name_ne,role,farmer_id,assigned_wards)
 select md5('farmer-profile-'||n)::uuid,'Sample Farmer '||n,'नमुना किसान '||n,
 'farmer',md5('farmer-'||n)::uuid,array[(n-1)%7+1] from generate_series(1,3) n;
insert into public.service_rates(service_type,rate_npr,effective_from)
 select t::public.service_type,500,current_date from unnest(array['ai','pd_check','vaccination','treatment','deworming','other']) t;
insert into public.service_logs(id,farmer_id,animal_id,technician_id,service_type,service_date,details)
 select md5('log-'||n)::uuid,md5('farmer-'||n)::uuid,md5('animal-'||n)::uuid,
 ('00000000-0000-4000-8000-00000000000'||(2+(n-1)%3))::uuid,
 (array['ai','pd_check','vaccination','treatment','deworming'])[n]::public.service_type,
 current_date,jsonb_build_object('species','cow') from generate_series(1,5) n;

