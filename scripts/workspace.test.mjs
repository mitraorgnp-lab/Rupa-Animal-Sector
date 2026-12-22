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
 const reject=cmd('decision',{...saved,status:'rejected',reason:'Fix'})
 await send(admin,[reject])
 await assert.rejects(send(admin,[reject]),/changed/)
 await login(tech)
 const [rejected]=(await snapshot()).logs
 await send(tech,[cmd('service',{...rejected,notes:'Fixed'})])
 await login(admin)
 const [updated]=(await snapshot()).logs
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
