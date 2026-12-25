import {PGlite} from '@electric-sql/pglite'
import {randomUUID as id} from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import {setupSql} from './setup-sql.mjs'
import {readFileSync} from 'node:fs'

test('shared workspace enforces roles, transactions, retries and approval boundaries',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth; create table auth.users(id uuid primary key,email text,phone text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
 create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal',current_setting('test.aal',true),'session_id',current_setting('test.uid',true))$$;
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid',true)::uuid$$;
 grant usage on schema auth to authenticated;
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated;
 grant select,insert on storage.objects to authenticated;`)
 // Exercise the upgrade against an already provisioned workspace.
 await db.exec(setupSql().split('-- verified-login.sql')[0]+'commit;')
 const admin=id(),tech=id(),other=id(),farmer=id(),fid=id(),logId=id(),callId=id()
 async function login(uid){
  await db.exec("reset role;set test.uid='"+uid+"';set role authenticated")
 }
 async function snapshot(){return (await db.query('select public.workspace_snapshot() as s')).rows[0].s}
 const send=(uid,commands,op=id())=>db.query('select public.apply_workspace_change($1,$2,$3::jsonb,false)',[uid,op,JSON.stringify(commands)])
 const cmd=(kind,data)=>({kind,data})
 for(const [uid,role,wards] of [[admin,'admin',[]],[tech,'technician',[3]],[other,'technician',[2]],[farmer,'farmer',[]]]){
  await db.query('insert into auth.users values($1,$2)',[uid,uid+'@example.org'])
  if(uid!==farmer)await db.query('select rupa_private.provision($1,$2,$3,$4,null,$5)',[uid+'@example.org',role,role,wards,uid])
 }
 await db.exec(readFileSync(new URL('../supabase/verified-login.sql',import.meta.url),'utf8'))
 await db.exec(readFileSync(new URL('../supabase/technician-applications.sql',import.meta.url),'utf8'))
 await db.exec(readFileSync(new URL('../supabase/technician-signup-wards.sql',import.meta.url),'utf8'))
 await db.exec(`insert into auth.sessions(id,user_id) select id,id from auth.users;
  insert into rupa_private.verified_sessions(session_id,actor,account_role) select id,id,role from public.profiles;`)
 await login(admin)
 await send(admin,[cmd('rate',{type:'ai',amount:125}),cmd('settings',{radius:70})])
 await login(tech)
 const farm={id:fid,name:'Test',phone:'0000000',ward:3,animals:['T1']}
 await assert.rejects(send(tech,[cmd('farmer',farm),cmd('farmer',{...farm,id:id(),ward:2})]),/ward/)
 assert.equal((await snapshot()).farmers.length,0)
 const op=id()
 await send(tech,[cmd('farmer',farm)],op)
 await send(tech,[cmd('farmer',farm)],op)
 assert.equal((await snapshot()).farmers.length,1)
 await assert.rejects(send(admin,[cmd('rate',{type:'ai',amount:50})]),/session/)
 await assert.rejects(db.exec('update public.profiles set role=\'admin\''),/permission denied/)
 await db.exec('reset role')
 await db.query("select rupa_private.provision($1,'Farmer','farmer','{}',$2,null)",[farmer+'@example.org',fid])
 await db.query("insert into rupa_private.verified_sessions(session_id,actor,account_role) values($1,$1,'farmer')",[farmer])
 await login(farmer)
 const call={id:callId,farmerId:fid,serviceType:'ai',applicantLocation:{lat:28,lng:84,accuracy:5},status:'pending'}
 await send(farmer,[cmd('call',call)])
 await login(other)
 assert.equal((await snapshot()).technicianRequests.length,0)
 assert.equal((await snapshot()).farmers.length,0)
 await login(tech)
 const [pending]=(await snapshot()).technicianRequests
 assert.equal(pending.permittedRadiusMeters,70)
 const completed={...pending,status:'completed',completionLocation:call.applicantLocation,completionIntegrity:{source:'web_browser',riskLevel:'unverified_web',flags:[]}}
 await assert.rejects(send(tech,[cmd('call',{...completed,completionLocation:{lat:27,lng:83}})]),/away/)
 const change=id(),photo=tech+'/'+logId+'/'+change+'.webp'
 const log={id:logId,userId:tech,farmerId:fid,type:'ai',date:(await db.query("select (now() at time zone 'Asia/Kathmandu')::date::text d")).rows[0].d,
  animalTag:'T1',species:'cow',breed:'Local',bull:'Test',feedback:'completed',rate:999,requestId:callId,photo}
 await assert.rejects(send(tech,[cmd('service',{...log,requestId:null,photo:null})]),/GPS required/)
 await db.query("insert into storage.objects values('service-photos',$1)",[photo])
 await send(tech,[cmd('call',completed),cmd('service',log)],change)
 const [saved]=(await snapshot()).logs
 assert.equal(saved.status,'pending')
 assert.equal(saved.locationVerification.verified,true)
 assert.equal(saved.rate,125)
 assert.equal(saved.lat,28)
 assert.equal((await db.query('select * from storage.objects')).rows.length,1)
 await assert.rejects(send(tech,[cmd('decision',{...saved,status:'approved'})]),/Invalid review/)
 await login(farmer)
 assert.equal((await snapshot()).logs.length,0)
 assert.equal((await db.query('select * from storage.objects')).rows.length,0)
 await login(admin)
 await assert.rejects(send(admin,[cmd('decision',{...saved,status:'rejected',reason:''})]),/Rejection reason required/)
 const reject=cmd('decision',{...saved,status:'rejected',reason:'Incomplete details'})
 await send(admin,[reject])
 await assert.rejects(send(admin,[reject]),/changed/)
 await login(tech)
 const [rejected]=(await snapshot()).logs
 await send(tech,[cmd('service',{...rejected,notes:'Fixed'})])
 await login(admin)
 const [updated]=(await snapshot()).logs
 assert.equal(updated.previousRejectionReason,'Incomplete details')
 assert.ok(updated.resubmittedAt)
 await send(admin,[cmd('decision',{...updated,status:'approved'})])
 await login(farmer)
 const [visible]=(await snapshot()).logs
 assert.equal(visible.photo,null);assert.equal(visible.lat,null);assert.equal(visible.locationVerification,null)
 const eventId=logId+':heat_check'
 await send(farmer,[cmd('response',{eventId,choice:'heat_seen'})])
 assert.equal((await snapshot()).followUpResponses[0].choice,'heat_seen')
 await login(tech)
 await assert.rejects(send(tech,[cmd('service',(await snapshot()).logs[0])]),/locked/)
 const history={...log,id:id(),animalTag:'B1',species:'buffalo',photo:null,requestId:null,
  historical:{reference:'Book-01',outcome:'unknown'}}
 await send(tech,[cmd('service',history)])
 const backfill=(await snapshot()).logs.find(l=>l.id===history.id)
 assert.equal(backfill.rate,0)
 assert.equal(backfill.lat,null)
 await assert.rejects(send(tech,[cmd('service',{...history,id:id(),animalTag:'B2'})]),/duplicate/)
 assert.ok(!(await snapshot()).farmers[0].animals.includes('B2'))
 await send(tech,[cmd('review',{kind:'farmer_record',recordId:fid,result:'verified',note:'',recordSnapshot:'[]'})])
 await login(farmer)
 const followId=id()
 await send(farmer,[cmd('call',{...call,id:followId,followUpEventId:eventId}),
  cmd('response',{eventId,choice:'request_technician',requestId:followId})])
 await login(tech)
 const follow=(await snapshot()).technicianRequests.find(c=>c.id===followId)
 await send(tech,[cmd('alert',{id:id(),requestId:followId,source:'android_webview',riskLevel:'spoofed',flags:['mock_location_os']})])
 await send(tech,[cmd('call',{...follow,status:'completed',completionProblemNote:'No GPS available'})])
 await login(admin)
 const report=await snapshot()
 assert.equal(report.locationAlerts.length,1)
 assert.equal(report.recordReviews[0].reviewerId,tech)
 assert.equal(report.technicianRequests.find(c=>c.id===followId).completionLocationStatus,'gps_unavailable_override')
 // Phase 2: farmer update with structured animals and server-calculated payment batches.
 await send(admin,[cmd('farmer_update',{...farm,name:'Updated Test',animalDetails:[{tag:'T1',species:'cow',breed:'Jersey',ageMonths:36},{tag:'G1',species:'goat',breed:'Local',ageMonths:12}]})])
 const updatedFarm=(await snapshot()).farmers.find(f=>f.id===fid)
 assert.equal(updatedFarm.name,'Updated Test')
 assert.ok(updatedFarm.animalDetails.some(a=>a.tag==='G1'&&a.species==='goat'&&a.ageMonths===12))
 const batchId=id(),todayStr=(await db.query("select (now() at time zone 'Asia/Kathmandu')::date::text d")).rows[0].d
 await send(admin,[cmd('payment_batch',{id:batchId,technicianId:tech,periodLabel:'Test batch',startDate:todayStr,endDate:todayStr,status:'draft'})])
 await assert.rejects(send(admin,[cmd('payment_batch',{id:id(),technicianId:tech,periodLabel:'Dup',startDate:todayStr,endDate:todayStr,status:'draft'})]),/Overlapping/)
 await send(admin,[cmd('payment_batch',{id:batchId,technicianId:tech,periodLabel:'Test batch',startDate:todayStr,endDate:todayStr,status:'paid'})])
 const batches=(await snapshot()).paymentBatches
 assert.equal(batches.length,1)
 assert.equal(batches[0].totalApprovedCount,1)
 assert.equal(Number(batches[0].totalAmountNpr),125)
 assert.equal(batches[0].status,'paid')
 // Post-approval earning rate update via decision updates applied_rate without wiping status.
 const approvedLog=(await snapshot()).logs.find(l=>l.id===logId)
 await send(admin,[cmd('decision',{id:logId,status:'approved',reason:approvedLog.reason,revision:approvedLog.revision,rate:375})])
 assert.equal(Number((await snapshot()).logs.find(l=>l.id===logId).rate),375)
 await assert.rejects(send(admin,[cmd('service',log)]),/scope/)
 await login(other)
 await assert.rejects(db.query("insert into storage.objects values('service-photos',$1)",[photo]),/row-level security/)
 assert.equal((await db.query('select * from storage.objects')).rows.length,0)
 await db.exec("reset role;update public.profiles set is_active=false where role='technician'")
 await login(tech)
 await assert.rejects(snapshot(),/no rows/)
 await db.exec('reset role;update rupa_private.settings set admin_mfa=true')
 await login(admin)
 await assert.rejects(snapshot(),/Second factor required/)
 await assert.rejects(send(admin,[cmd('rate',{type:'ai',amount:1})]),/Second factor required/)
 await db.exec("set test.aal='aal2'")
 assert.equal((await snapshot()).rates.ai,125)
 await db.exec('reset role;set role anon')
 await assert.rejects(snapshot(),/permission denied/)
})

test('atomic Ward 1 first-accept lock prevents consecutive acceptance and shows Assigned to late technicians',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth; create table auth.users(id uuid primary key,email text,phone text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
 create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal','aal1','session_id',current_setting('test.uid',true))$$;
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid',true)::uuid$$;
 grant usage on schema auth to authenticated;
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated;
 grant select,insert on storage.objects to authenticated;`)
 await db.exec(setupSql())
 const admin=id(),tech1=id(),tech2=id(),otherWardTech=id(),farmer=id(),fid=id(),req1=id(),req2=id()
 async function login(uid){await db.exec("reset role;set test.uid='"+uid+"';set role authenticated")}
 async function snapshot(){return (await db.query('select public.workspace_snapshot() as s')).rows[0].s}
 const send=(uid,commands,op=id())=>db.query('select public.apply_workspace_change($1,$2,$3::jsonb,false)',[uid,op,JSON.stringify(commands)])
 const cmd=(kind,data)=>({kind,data})
 for(const [uid,name,role,wards,lic] of [
  [admin,'Admin User','admin',[],null],
  [tech1,'Ram Tech','technician',[1,2],'LIC-W1-A'],
  [tech2,'Sita Tech','technician',[1],'LIC-W1-B'],
  [otherWardTech,'Hari Ward5','technician',[5],'LIC-W5-A'],
  [farmer,'Ward1 Farmer','farmer',[],null]
 ]){
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3)',[uid,uid+'@example.org',JSON.stringify({full_name:name})])
  if(role!=='farmer'){
   await db.query('update public.profiles set full_name=$2,role=$3,assigned_wards=$4,license_number=$5 where id=$1',[uid,name,role,wards,lic])
  }
 }
 await db.exec(`insert into auth.sessions(id,user_id) select id,id from auth.users;
  insert into rupa_private.verified_sessions(session_id,actor,account_role) select id,id,role from public.profiles;`)
 await login(admin)
 await send(admin,[cmd('farmer',{id:fid,name:'Ward1 Farmer',phone:'9800001111',ward:1,tole:'Simpani',animals:['C-01']})])
 await db.exec('reset role')
 await db.query('update public.profiles set farmer_id=$2 where id=$1',[farmer,fid])

 // Farmer in Ward 1 sends two service calls
 await login(farmer)
 await send(farmer,[
  cmd('call',{id:req1,farmerId:fid,serviceType:'treatment',animalSpecies:'cow',animalTag:'C-01',notes:'Fever',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},status:'pending'}),
  cmd('call',{id:req2,farmerId:fid,serviceType:'ai',animalSpecies:'cow',animalTag:'C-01',notes:'Heat',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},status:'pending'})
 ])

 // Ward 5 technician sees ZERO requests from Ward 1
 await login(otherWardTech)
 assert.equal((await snapshot()).technicianRequests.length,0)
 await assert.rejects(db.query('select public.accept_technician_request($1)',[req1]),/ward/)

 // BOTH Ward 1 technicians see req1 as pending
 await login(tech1)
 assert.equal((await snapshot()).technicianRequests.find(r=>r.id===req1).status,'pending')
 await login(tech2)
 assert.equal((await snapshot()).technicianRequests.find(r=>r.id===req1).status,'pending')

 // Tech 1 clicks Accept first -> succeeds atomically
 await db.exec('reset role')
 await db.query("update public.profiles set phone='9856011122' where id=$1",[tech1])
 await login(tech1)
 const firstAccept=(await db.query('select public.accept_technician_request($1) as res',[req1])).rows[0].res
 assert.equal(firstAccept.ok,true)
 assert.equal(firstAccept.acceptedByUserId,tech1)

 // Farmer immediately receives assigned technician's name and clickable phone number in snapshot
 await login(farmer)
 const farmerView=(await snapshot()).technicianRequests.find(r=>r.id===req1)
 assert.equal(farmerView.status,'accepted')
 assert.equal(farmerView.acceptedByName,'Ram Tech')
 assert.equal(farmerView.acceptedByPhone,'9856011122')

 // Tech 2 clicks Accept consecutively -> BLOCKED with already_assigned!
 await login(tech2)
 const secondAccept=(await db.query('select public.accept_technician_request($1) as res',[req1])).rows[0].res
 assert.equal(secondAccept.ok,false)
 assert.equal(secondAccept.reason,'already_assigned')
 assert.equal(secondAccept.assignedToUserId,tech1)
 assert.equal(secondAccept.assignedToName,'Ram Tech')

 // Tech 2's snapshot clearly shows Assigned with Ram Tech's name
 const tech2View=(await snapshot()).technicianRequests.find(r=>r.id===req1)
 assert.equal(tech2View.status,'accepted')
 assert.equal(tech2View.acceptedByUserId,tech1)
 assert.equal(tech2View.acceptedByName,'Ram Tech')

 // Tech 2 CANNOT accept via apply_workspace_change OR complete Tech 1's assigned request
 await assert.rejects(send(tech2,[cmd('call',{...tech2View,status:'accepted'})]),/Already assigned/)
 await assert.rejects(send(tech2,[cmd('call',{...tech2View,status:'completed',completionLocation:{lat:28.145,lng:84.112,accuracy:5}})]),/Assigned to another technician/)

 // Tech 1 CANNOT complete req1 even within +-100 m without a compulsory technician note!
 await login(tech1)
 const tech1View=(await snapshot()).technicianRequests.find(r=>r.id===req1)
 await assert.rejects(send(tech1,[cmd('call',{...tech1View,status:'completed',completionLocation:{lat:28.14550,lng:84.112,accuracy:5},completionIntegrity:{source:'web_browser',riskLevel:'unverified_web',flags:[]}})]),/note is required/)
 // With compulsory note within +-100 m -> location verified, stays pending until Admin reviews and approves
 await send(tech1,[cmd('call',{...tech1View,status:'completed',completionLocation:{lat:28.14550,lng:84.112,accuracy:5},completionProblemNote:'Treated cow fever at farm',completionIntegrity:{source:'web_browser',riskLevel:'unverified_web',flags:[]}})])
 const doneReq1=(await snapshot()).technicianRequests.find(r=>r.id===req1)
 assert.equal(doneReq1.status,'completed')
 assert.equal(doneReq1.completionLocationStatus,'verified')
 assert.equal(doneReq1.approvalStatus,'pending')
 assert.equal(doneReq1.autoApproved,false)
 assert.equal(doneReq1.completionProblemNote,'Treated cow fever at farm')
 // Admin approves req1 with earning amount
 await login(admin)
 const adminReq1=(await snapshot()).technicianRequests.find(r=>r.id===req1)
 await send(admin,[cmd('call',{...adminReq1,approvalStatus:'approved',adminReviewNote:'',earnedAmountNpr:300})])
 const approvedReq1=(await snapshot()).technicianRequests.find(r=>r.id===req1)
 assert.equal(approvedReq1.approvalStatus,'approved')
 assert.equal(Number(approvedReq1.earnedAmountNpr),300)

 // Tech 2 accepts req2 and tries completing > 100 m away WITHOUT a note -> BLOCKED!
 await login(tech2)
 const acc2=(await db.query('select public.accept_technician_request($1) as res',[req2])).rows[0].res
 assert.equal(acc2.ok,true)
 const req2Accepted=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 await assert.rejects(send(tech2,[cmd('call',{...req2Accepted,status:'completed',completionLocation:{lat:28.147,lng:84.112,accuracy:8},completionIntegrity:{source:'web_browser',riskLevel:'unverified_web',flags:[]}})]),/note is required/)
 // With compulsory note -> saved as pending manual Admin approval
 await send(tech2,[cmd('call',{...req2Accepted,status:'completed',completionLocation:{lat:28.147,lng:84.112,accuracy:8},completionProblemNote:'Completed after returning home',completionIntegrity:{source:'web_browser',riskLevel:'unverified_web',flags:[]}})])
 const doneReq2=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 assert.equal(doneReq2.status,'completed')
 assert.equal(doneReq2.completionLocationStatus,'out_of_range_override')
 assert.equal(doneReq2.approvalStatus,'pending')
 assert.equal(doneReq2.autoApproved,false)
 assert.equal(doneReq2.completionProblemNote,'Completed after returning home')

 // Admin sees pending req2; rejecting without a reason is blocked, rejecting with a reason succeeds
 await login(admin)
 const adminReq2=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 assert.equal(adminReq2.approvalStatus,'pending')
 await assert.rejects(send(admin,[cmd('call',{...adminReq2,approvalStatus:'rejected',adminReviewNote:''})]),/Rejection reason required/)
 await send(admin,[cmd('call',{...adminReq2,approvalStatus:'rejected',adminReviewNote:'Check location'})])
 const rejectedReq2=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 assert.equal(rejectedReq2.approvalStatus,'rejected')
 assert.equal(rejectedReq2.adminReviewNote,'Check location')

 // Owning technician (tech2) resubmits rejected req2 with updated note -> preserves past reason & note
 await login(tech2)
 const tech2RejView=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 await send(tech2,[cmd('call',{...tech2RejView,status:'completed',completionProblemNote:'Re-checked with farmer and added details',completionLocation:null,completionIntegrity:{source:'web_browser',riskLevel:'unverified_web',flags:[]}})])
 const resubmittedReq2=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 assert.equal(resubmittedReq2.approvalStatus,'pending')
 assert.equal(resubmittedReq2.autoApproved,false)
 assert.equal(resubmittedReq2.adminReviewNote,null)
 assert.equal(resubmittedReq2.previousRejectionReason,'Check location')
 assert.equal(resubmittedReq2.previousCompletionNote,'Completed after returning home')
 assert.ok(resubmittedReq2.resubmittedAt)
 assert.equal(resubmittedReq2.completionProblemNote,'Re-checked with farmer and added details')

 // Admin reviews resubmitted req2 again, approves it with custom earnedAmountNpr
 await login(admin)
 const adminReq2Again=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 await send(admin,[cmd('call',{...adminReq2Again,approvalStatus:'approved',adminReviewNote:'Verified by phone with farmer',earnedAmountNpr:500})])
 const approvedReq2=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 assert.equal(approvedReq2.approvalStatus,'approved')
 assert.equal(approvedReq2.adminReviewNote,'Verified by phone with farmer')
 assert.equal(Number(approvedReq2.earnedAmountNpr),500)
 // Farmer snapshot must not expose internal technician earning amount
 await login(farmer)
 const farmerReq2=(await snapshot()).technicianRequests.find(r=>r.id===req2)
 assert.equal(farmerReq2?.earnedAmountNpr ?? null,null)
 await login(admin)

 // Admin updates Cow & Buffalo AI probable day ranges (X-Y) -> synced to snapshot for all roles
 await send(admin,[cmd('settings',{aiProbableRange:{cowMinDays:16,cowMaxDays:23,buffaloMinDays:20,buffaloMaxDays:28}})])
 const adminSnapWithRange=await snapshot()
 assert.deepEqual(adminSnapWithRange.aiProbableRange,{cowMinDays:16,cowMaxDays:23,buffaloMinDays:20,buffaloMaxDays:28})

 // Admin can deactivate & reactivate any technician or farmer ID, but cannot deactivate an admin
 await assert.rejects(db.query('select public.set_account_active($1,$2)',[admin,false]),/not eligible/)
 const deactTech=(await db.query('select public.set_account_active($1,$2) as res',[tech2,false])).rows[0].res
 assert.equal(deactTech.ok,true)
 assert.equal(deactTech.active,false)
 // Deactivated technician immediately loses workspace access
 await login(tech2)
 await assert.rejects(snapshot())
 // Admin reactivates tech2 and deactivates farmer
 await login(admin)
 const reactTech=(await db.query('select public.set_account_active($1,$2) as res',[tech2,true])).rows[0].res
 assert.equal(reactTech.active,true)
 const deactFarmer=(await db.query('select public.set_account_active($1,$2) as res',[farmer,false])).rows[0].res
 assert.equal(deactFarmer.ok,true)
 assert.equal(deactFarmer.active,false)
 await login(farmer)
 await assert.rejects(snapshot())

 // Admin records direct paid settlement with required paidDate -> persisted and visible to Technician
 await login(admin)
 const payId=id()
 await assert.rejects(send(admin,[cmd('payment_batch',{id:payId,technicianId:tech1,periodLabel:'No date',startDate:'2026-12-01',endDate:'2026-12-25',totalApprovedCount:1,totalAmountNpr:200,status:'paid',generatedAt:new Date().toISOString()})]),/Payment date/)
 await send(admin,[cmd('payment_batch',{id:payId,technicianId:tech1,periodLabel:'Paid Dec 25',startDate:'2026-12-01',endDate:'2026-12-25',totalApprovedCount:1,totalAmountNpr:200,status:'paid',paidDate:'2026-12-25',paymentNote:'Voucher 88',generatedAt:new Date().toISOString()})])
 await login(tech1)
 const tech1PaySnap=await snapshot()
 const savedPay=tech1PaySnap.paymentBatches.find(b=>b.id===payId)
 assert.ok(savedPay)
 assert.equal(savedPay.status,'paid')
 assert.equal(savedPay.paidDate,'2026-12-25')
 assert.equal(savedPay.paymentNote,'Voucher 88')
 assert.equal(Number(savedPay.totalAmountNpr),200)

 // Admin saves a manual draft payable ("To be paid") and later marks it paid with an edited amount
 await login(admin)
 const payableId=id()
 await send(admin,[cmd('payment_batch',{id:payableId,technicianId:tech1,periodLabel:'To be paid · Dec 26',startDate:'2026-12-26',endDate:'2026-12-26',totalApprovedCount:1,totalAmountNpr:450,status:'draft',paymentNote:'Pending voucher',generatedAt:new Date().toISOString()})])
 const draftPay=(await snapshot()).paymentBatches.find(b=>b.id===payableId)
 assert.equal(draftPay.status,'draft')
 assert.equal(Number(draftPay.totalAmountNpr),450)
 await send(admin,[cmd('payment_batch',{...draftPay,status:'paid',totalAmountNpr:500,paidDate:'2026-12-27',paymentNote:'Paid adjusted'})])
 const paidEdited=(await snapshot()).paymentBatches.find(b=>b.id===payableId)
 assert.equal(paidEdited.status,'paid')
 assert.equal(Number(paidEdited.totalAmountNpr),500)
 assert.equal(paidEdited.paidDate,'2026-12-27')
 assert.equal(paidEdited.paymentNote,'Paid adjusted')
})
