-- Fictional data for a disposable local database.
-- Profile IDs are sample identifiers and do not create login accounts.
insert into public.profiles(id,full_name,full_name_ne,role,assigned_wards) values
 ('00000000-0000-4000-8000-000000000001','Sample Admin','नमुना प्रशासक','admin','{}'),
 ('00000000-0000-4000-8000-000000000002','Sample Technician 1','नमुना प्राविधिक १','technician','{1,2}'),
 ('00000000-0000-4000-8000-000000000003','Sample Technician 2','नमुना प्राविधिक २','technician','{3,4}'),
 ('00000000-0000-4000-8000-000000000004','Sample Technician 3','नमुना प्राविधिक ३','technician','{5,6,7}');
insert into public.farmers(id,farmer_code,full_name,full_name_ne,ward_no,tole)
 select md5('farmer-'||n)::uuid,'RUP-'||lpad(n::text,4,'0'),'Sample Farmer '||n,'नमुना किसान '||n,(n-1)%7+1,'Sample tole' from generate_series(1,10) n;
insert into public.animals(id,farmer_id,tag_no,species,breed)
 select md5('animal-'||n)::uuid,md5('farmer-'||n)::uuid,'TAG-'||n,'cow','Local' from generate_series(1,10) n;
insert into public.service_rates(species,rate_npr,effective_from) values
 ('cow',500,current_date),('buffalo',500,current_date),('goat',500,current_date);
insert into public.ai_records(id,farmer_id,animal_id,technician_id,semen_bull_id,species,breed,service_date,status,applied_rate)
 select md5('record-'||n)::uuid,md5('farmer-'||n)::uuid,md5('animal-'||n)::uuid,
 ('00000000-0000-4000-8000-00000000000'||(2+(n-1)%3))::uuid,'Sample '||n,'cow','Local',current_date,
 case when n<=2 then 'approved' else 'pending' end,500 from generate_series(1,5) n;

