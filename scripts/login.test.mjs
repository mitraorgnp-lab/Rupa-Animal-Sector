import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import {setupSql} from './setup-sql.mjs'
import {endpoint} from '../server/login.mjs'
import {login,handle} from '../supabase/functions/rupa-login/login.mjs'

test('HTTP login rejects cross-origin attempts and fails closed without public configuration',async()=>{
 const res={setHeader(){},end(body){this.json=JSON.parse(body)}}
 const req={method:'POST',headers:{'content-type':'application/json','x-rupa-login':'1','sec-fetch-site':'cross-site'}}
 await endpoint(false,{})(req,res)
 assert.equal(res.statusCode,403)
 req.headers['sec-fetch-site']='same-origin'
 await endpoint(false,{})(req,res)
 assert.equal(res.statusCode,503)
 assert.equal(res.json.reason,'missing_env')
 assert.deepEqual(res.json.missing,['VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY'])
 req.body={action:'cancel'}
 await endpoint(false,{NEXT_PUBLIC_SUPABASE_URL:'https://example.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'sb_publishable_test'})(req,res)
 assert.equal(res.statusCode,200)
 assert.deepEqual(res.json,{})
})

test('Hosted login uses Supabase secrets only inside the function and keeps the nonce in an HTTP-only cookie',async()=>{
 const env={VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'public',VERCEL:'1'}
 const secrets=new Map([['SUPABASE_URL',env.VITE_SUPABASE_URL],['SUPABASE_PUBLISHABLE_KEYS','{"default":"public"}'],['SUPABASE_SECRET_KEYS','{"default":"server"}']])
 const nonce=id(),user={id:id(),email:'admin@example.org'}
 const auth={
  async signInWithPassword(){return {data:{user,session:{}}}},
  async signOut(){return {}},
  async signInWithOtp(){return {}}
 }
 const makeClient=(url,key)=>key==='public'?{auth}:{rpc:async(name,args)=>{
  assert.equal(key,'server')
  assert.equal(name,'login_step')
  assert.equal(args.admin_portal,true)
  if(args.step==='begin')return {data:{email:user.email,nonce}}
  assert.equal(args.challenge,nonce)
  return {data:{error:'expired'}}
 }}
 const forward=async(url,options)=>{
  assert.equal(url.href,env.VITE_SUPABASE_URL+'/functions/v1/rupa-login')
  assert.equal(options.headers.apikey,'public')
  return handle(new Request(url,options),makeClient,secrets)
 }
 const req={headers:{'content-type':'application/json','x-rupa-login':'1'},method:'POST',body:{action:'login',identifier:user.email,password:id(),portal:'common'}}
 const res={setHeader(k,v){this[k]=v},end(body){this.json=JSON.parse(body)}}
 const handler=endpoint(true,env,forward)
 await handler(req,res)
 assert.equal(res.statusCode,200)
 assert.deepEqual(res.json,{sent:true})
 assert.match(res['Set-Cookie'],/SameSite=Strict; HttpOnly; Max-Age=300; Secure/)
 req.headers.cookie=res['Set-Cookie'].split(';')[0]
 req.body={action:'verify',code:'000000',nonce:id()}
 await handler(req,res)
 assert.equal(res.json.error,'expired')
 assert.match(res['Set-Cookie'],/Max-Age=0/)
})

test('Login server and PostgreSQL authorization with simulated Supabase Auth delivery',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth;
 create table auth.users(id uuid primary key,email text,phone text,email_confirmed_at timestamptz default now(),raw_user_meta_data jsonb);
 create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('test.sid',true),'aal','aal1')$$;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 grant usage on schema auth to authenticated;
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated;
 grant select,insert on storage.objects to authenticated;`)
 await db.exec(setupSql())
 const query=async(sql,args=[])=>(await db.query(sql,args)).rows
 const actor=async(uid,sid)=>db.exec("reset role; set test.uid='"+uid+"';set test.sid='"+sid+"';set role authenticated")
 const reset=()=>db.exec("reset role;set test.uid=''")
 async function rpc(name,args){
  await reset()
  await db.exec('set role service_role')
  const named=Object.keys(args).map((k,i)=>k+'=>$'+(i+1)).join(',')
  try{return (await query('select public.'+name+'('+named+') result',Object.values(args)))[0].result}
  finally{await reset()}
 }
 const users={},password=id()+'a1'
 let emails=0
 async function makeSession(user){
  const session_id=id()
  await query('insert into auth.sessions(id,user_id) values($1,$2)',[session_id,user.id])
  const access_token='test.'+Buffer.from(JSON.stringify({session_id})).toString('base64url')+'.test'
  return {data:{user,session:{access_token,refresh_token:id()}}}
 }
 const auth={
  async signUp({email,options}){
   const user={id:id(),email}
   users[email]=user
   await query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',[user.id,email,JSON.stringify(options.data)])
   return {data:{user}}
  },
  async signInWithPassword(input){
   if(input.password!==password||!users[input.email])return {error:{status:400}}
   const user=users[input.email]
   const [account]=await query('select email_confirmed_at from auth.users where id=$1',[user.id])
   if(!account.email_confirmed_at)return {error:{code:'email_not_confirmed'}}
   return makeSession(user)
  },
  async signOut(){return {}},
  async signInWithOtp(){emails++;return {}},
  async verifyOtp({email,token}){
   if(token!=='123456')return {error:{status:403}}
   return makeSession(users[email])
  }
 }
 const accounts={
  async createUser({email,user_metadata,email_confirm}){
   assert.equal(email_confirm,true)
   assert.equal(user_metadata.requested_role,undefined)
   return auth.signUp({email,options:{data:user_metadata}})
  },
  async updateUserById(uid,options){
   assert.equal(options.email_confirm,true)
   await query('update auth.users set email_confirmed_at=now() where id=$1',[uid])
   return {}
  }
 }
 const run=(body,admin=false,nonce)=>login(body,admin,nonce,auth,rpc,{accounts})
 const start=(identifier,admin=false)=>run({action:'login',identifier,password},admin)
 const verify=(nonce,admin=false,code='123456')=>run({action:'verify',code},admin,nonce)
 const roles=['admin','technician','farmer']
 const phones={admin:'9800000001',technician:'9800000002',farmer:'9800000003'}
 for(const role of roles){
  const identifier=role+'@example.org'
  const extra=role==='technician'?{requestedRole:'technician',licenseNumber:'LICENSE-1'}:{}
  assert.deepEqual(await run({action:'register',identifier,password,name:role,phone:phones[role],ward:3,role:'admin',...extra}),{registered:true,pendingApproval:true})
 }
 assert.equal((await run({action:'register',identifier:'dup@example.org',password:'rupa2083',phone:phones.farmer,name:'Dup',ward:3})).error,'duplicate_phone')
 assert.equal((await run({action:'register',identifier:'badphone@example.org',password:'rupa2083',phone:'98066585897',name:'Bad',ward:3})).error,'invalid_phone')
 assert.equal((await run({action:'register',identifier:'weak@example.org',password:'rupakask',phone:'9800000009',name:'Weak',ward:3})).error,'weak_password')
 await query("insert into auth.users(id,email,raw_user_meta_data) values($1,'extra@example.org',$2)",[id(),'{"role":"admin","is_super_admin":true}'])
 assert.equal((await query("select * from profiles where role<>'farmer' or is_super_admin")).length,0)
 await db.exec("update profiles set role='admin',is_active=true where full_name='admin'")
 const admin=users['admin@example.org'],tech=users['technician@example.org'],pendingFarmer=users['farmer@example.org']
 // Self-registered farmer starts pending approval by any assigned ward technician
 assert.equal((await start(pendingFarmer.email)).error,'pending_approval')
 await t.test('invalid password, wrong portal and unverified API requests',async()=>{
  assert.equal((await run({action:'login',identifier:admin.email,password:'bad'},true)).error,'credentials')
  assert.equal((await run({action:'login',identifier:admin.email,password:'bad'},false)).error,'credentials')
  assert.equal((await start(tech.email,true)).error,'credentials')
  assert.equal(emails,0)
  // Admin can initiate email OTP from the unified portal (admin=false), and cross-portal verify is rejected.
  const unified=await start(admin.email,false)
  assert.ok(unified.nonce)
  assert.equal(emails,1)
  assert.equal((await verify(unified.nonce,true)).error,'expired')
  const verifiedUnified=await verify(unified.nonce,false)
  assert.ok(verifiedUnified.session)
  await db.exec("delete from rupa_private.login_challenges")
  emails=0
  await actor(admin.id,id())
  assert.deepEqual(await query('select * from profiles'),[])
  await assert.rejects(query('select workspace_snapshot()'),/Second factor/)
  await assert.rejects(query("select login_step('begin',true)"),/permission denied/)
  await assert.rejects(query("select login_address('x')"),/permission denied/)
  await assert.rejects(query("select pending_farmer_id('x')"),/permission denied/)
  await assert.rejects(query("select farmer_password_login(null,'x',null)"),/permission denied/)
  await assert.rejects(query("select phone_is_registered('9800000003')"),/permission denied/)
  await assert.rejects(query("select authorize_technician('x','L1','{1}')"),/Administrator required/)
  assert.deepEqual(await query('select * from technician_applications()'),[])
  await assert.rejects(query("select request_technician_access('L1',1)"),/Verified farmer/)
  await reset()
 })
 await t.test('existing unconfirmed farmers can sign in after a valid password only',async()=>{
  const email='original@example.org'
  const {data:{user}}=await auth.signUp({email,options:{data:{ward:1,full_name:'Existing Farmer',phone:'9800000091'}}})
  await query('update auth.users set email_confirmed_at=null where id in ($1,$2,$3)',[user.id,admin.id,tech.id])
  assert.equal((await run({action:'login',identifier:email,password:'wrong'})).error,'credentials')
  assert.equal(await rpc('pending_farmer_id',{login_email:email}),user.id)
  assert.equal(await rpc('pending_farmer_id',{login_email:admin.email}),null)
  assert.equal(await rpc('pending_farmer_id',{login_email:tech.email}),null)
  assert.equal((await start(tech.email)).error,'confirmation')
  assert.equal((await start(email,true)).error,'credentials')
  assert.equal((await rpc('farmer_password_login',{actor_id:user.id,login_email:email,verified_id:id()})).error,'credentials')
  assert.ok((await start(email)).session)
  assert.ok((await start(email)).session)
  assert.equal(emails,0)
  assert.equal((await query('select id from farmers where created_by=$1',[user.id])).length,1)
  await query('update auth.users set email_confirmed_at=now() where id in ($1,$2)',[admin.id,tech.id])
 })
 for(const role of roles)await t.test(role+(role==='admin'?' password → email OTP → scoped workspace':' password → direct login → scoped workspace'),async()=>{
  const user=users[role+'@example.org'],isAdmin=role==='admin'
  const identifier=role==='technician'?'LICENSE-1':role==='farmer'?user.id:user.email
  const emailsBefore=emails
  let session
  if(isAdmin){
   const {nonce}=await start(identifier,true)
   assert.ok(nonce)
   assert.equal(emails,emailsBefore+1)
   assert.equal((await start(identifier,true)).error,'cooldown')
   assert.equal((await run({action:'resend'},true,nonce)).error,'cooldown')
   assert.equal((await verify(nonce,false)).error,'expired')
   assert.equal((await verify(nonce,true,'000000')).error,'code')
   ;({session}=await verify(nonce,true))
   assert.ok(session)
   assert.equal((await verify(nonce,true)).error,'expired')
  }else{
   const res=await start(identifier,false)
   assert.equal(res.nonce,undefined)
   assert.equal(emails,emailsBefore)
   session=res.session
   assert.ok(session)
  }
  const {session_id}=JSON.parse(Buffer.from(session.access_token.split('.')[1],'base64url'))
  await actor(user.id,id())
  await assert.rejects(query('select workspace_snapshot()'),/Second factor/)
  await actor(user.id,session_id)
  const snapshot=(await query('select workspace_snapshot() s'))[0].s
  assert.equal(snapshot.users.find(u=>u.id===user.id).role,role)
  if(isAdmin){
   const apps=await query('select * from technician_applications()')
   assert.equal(apps.length,1)
   assert.equal(apps[0].email,tech.email)
   assert.equal(apps[0].license,'LICENSE-1')
   assert.equal(apps[0].ward,null)
   await assert.rejects(query("select review_technician_application($1,true,'{8}')",[apps[0].id]),/Invalid wards/)
   await query("select review_technician_application($1,true,'{3}')",[apps[0].id])
   await assert.rejects(query("select review_technician_application($1,true,'{3}')",[apps[0].id]),/unavailable/)
   assert.deepEqual(await query('select * from technician_applications()'),[])
  }else{
   if(role==='technician'){
    assert.equal(snapshot.users.length,1)
    // Ward 3 technician sees pending Ward 3 farmer registration and approves it!
    const fApps=await query('select * from farmer_applications()')
    const ward3App=fApps.find(a=>a.email===pendingFarmer.email)
    assert.ok(ward3App,'Expected Ward 3 technician to see pending Ward 3 farmer application')
    assert.equal(ward3App.ward,3)
    const reviewRes=(await query('select review_farmer_application($1,true) as res',[ward3App.id]))[0].res
    assert.equal(reviewRes.ok,true)
    assert.equal(reviewRes.status,'approved')
    await assert.rejects(query('select review_farmer_application($1,true)',[ward3App.id]),/Already reviewed/)
   }
   if(role==='farmer'){
    // Farmer sees themselves + active technician(s) assigned to their ward (Ward 3), never admins
    assert.equal(snapshot.users.length,2)
    assert.ok(snapshot.users.some(u=>u.id===tech.id&&u.role==='technician'&&u.wards.includes(3)))
    assert.ok(!snapshot.users.some(u=>u.role==='admin'))
    assert.equal(snapshot.farmers.length,1)
    const myFarmerId=snapshot.farmers[0].id
    // Farmer can update their own livestock headcounts (cows, buffaloes, goats, others)
    await query('select apply_workspace_change($1,$2,$3::jsonb,false)',[
     user.id,
     id(),
     JSON.stringify([{kind:'farmer_livestock',data:{id:myFarmerId,livestockCounts:{cow:3,buffalo:2,goat:5,other:1,otherNote:'Pig'}}}])
    ])
    const afterCounts=(await query('select workspace_snapshot() s'))[0].s
    assert.deepEqual(afterCounts.farmers[0].livestockCounts,{cow:3,buffalo:2,goat:5,other:1,otherNote:'Pig'})
    await query("select request_technician_access('LICENSE-2',2)")
    const [app]=await query('select * from technician_applications()')
    assert.equal(app.status,'pending')
    await assert.rejects(query("select request_technician_access('LICENSE-3',3)"),/duplicate key/)
    await assert.rejects(query("select review_technician_application($1,true,'{2}')",[app.id]),/Administrator required/)
    await reset()
    const adminSid=id()
    await query('insert into auth.sessions(id,user_id) values($1,$2)',[adminSid,admin.id])
    await query("insert into rupa_private.verified_sessions(session_id,actor,account_role) values($1,$2,'admin')",[adminSid,admin.id])
    await actor(admin.id,adminSid)
    await query("select review_technician_application($1,false)",[app.id])
    await actor(user.id,session_id)
    assert.equal((await query('select * from technician_applications()'))[0].status,'rejected')
    await query("select request_technician_access('LICENSE-3',2)")
    assert.equal((await query('select current_user_role() as role'))[0].role,'farmer')
   }
   await assert.rejects(query("select authorize_technician('extra@example.org','L2','{3}')"),/Administrator required/)
   await assert.rejects(query("select grant_admin_by_email('extra@example.org')"),/Super Admin/)
   await assert.rejects(query("update profiles set role='admin'"),/permission denied/)
   await assert.rejects(query('select apply_workspace_change($1,$2,$3,false)',[user.id,id(),'[{"kind":"settings","data":{"radius":65}}]']))
  }
  await reset()
  await query("update rupa_private.verified_sessions set expires_at=now()-interval '1 minute' where session_id=$1",[session_id])
  await actor(user.id,session_id)
  await assert.rejects(query('select workspace_snapshot()'),/Second factor/)
  await reset()
  await query("update rupa_private.verified_sessions set expires_at=now()+interval '1 minute' where session_id=$1",[session_id])
  await query('delete from auth.sessions where id=$1',[session_id])
  await actor(user.id,session_id)
  await assert.rejects(query('select workspace_snapshot()'),/Second factor/)
  await reset()
 })
 await t.test('locked and expired admin challenges cannot be used, resend rotates nonce',async()=>{
  await db.exec("delete from rupa_private.login_challenges")
  const {nonce}=await start(admin.email,true)
  for(let n=0;n<5;n++)assert.equal((await verify(nonce,true,'111111')).error,'code')
  assert.equal((await verify(nonce,true)).error,'limit')
  await db.exec("update rupa_private.login_challenges set sent_at=now()-interval '6 minutes'")
  assert.equal((await verify(nonce,true)).error,'expired')
  const second=await start(admin.email,true)
  await db.exec("update rupa_private.login_challenges set sent_at=now()-interval '61 seconds'")
  const next=await run({action:'resend'},true,second.nonce)
  assert.ok(next.nonce)
  assert.equal((await verify(second.nonce,true)).error,'expired')
  await db.exec("update profiles set is_active=false where role='admin'")
  assert.equal((await verify(next.nonce,true)).error,'expired')
  await db.exec("update profiles set is_active=true where role='admin'")
 })
 await t.test('unconfirmed and re-submitted technician registrations immediately reach Admin queue',async()=>{
  const unconfirmedId=id(),unconfirmedEmail='newtech@example.org'
  users[unconfirmedEmail]={id:unconfirmedId,email:unconfirmedEmail}
  // Simulate real Supabase signUp before email link click (email_confirmed_at is NULL)
  await query(
   'insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,null,$3)',
   [unconfirmedId,unconfirmedEmail,JSON.stringify({full_name:'Kiran Gurung',ward:4,phone:'9800000044',tole:'Deurali',requested_role:'technician',requested_license:'VET 901'})]
  )
  // Also simulate an unconfirmed farmer re-submitting metadata as technician (UPDATE on auth.users)
  const updatedId=id(),updatedEmail='resubmit@example.org'
  users[updatedEmail]={id:updatedId,email:updatedEmail}
  await query(
   'insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,null,$3)',
   [updatedId,updatedEmail,JSON.stringify({full_name:'Mina Thapa',ward:5,phone:'9800000055',tole:'Ramkot'})]
  )
  await query(
   'update auth.users set raw_user_meta_data=$2 where id=$1',
   [updatedId,JSON.stringify({full_name:'Mina Thapa',ward:5,phone:'9800000055',tole:'Ramkot',requested_role:'technician',requested_license:'LIC-777'})]
  )

  const adminSid=id()
  await query('insert into auth.sessions(id,user_id) values($1,$2)',[adminSid,admin.id])
  await query("insert into rupa_private.verified_sessions(session_id,actor,account_role) values($1,$2,'admin')",[adminSid,admin.id])
  await actor(admin.id,adminSid)

  const pendingApps=await query('select * from technician_applications()')
  const kiranApp=pendingApps.find(a=>a.email===unconfirmedEmail)
  const minaApp=pendingApps.find(a=>a.email===updatedEmail)
  assert.ok(kiranApp,'Expected unconfirmed technician registration to be visible to Admin')
  assert.equal(kiranApp.license,'VET-901')
  assert.equal(kiranApp.phone,'9800000044')
  assert.equal(kiranApp.tole,'Deurali')
  assert.equal(kiranApp.email_confirmed,false)
  assert.ok(minaApp,'Expected re-submitted technician registration to be visible to Admin')
  assert.equal(minaApp.license,'LIC-777')

  // Admin approval automatically confirms the technician account so they can log in immediately
  await query("select review_technician_application($1,true,'{2,4}')",[kiranApp.id])
  await reset()
  const {session,nonce}=await start('VET-901')
  assert.equal(nonce,undefined)
  assert.ok(session)

  // Ward-scoped farmer approval: Ward 2/4 technician (Kiran) cannot see/approve a Ward 7 farmer,
  // while Ward 2/4 technician CAN see and approve a Ward 4 farmer!
  const w7Res=await run({action:'register',identifier:'ward7_farmer',password,name:'Ward7 Farmer',phone:'9800000077',ward:7,tole:'Ramkot'})
  assert.equal(w7Res.registered,true)
  assert.equal(w7Res.pendingApproval,true)
  const w4Res=await run({action:'register',identifier:'ward4_farmer',password,name:'Ward4 Farmer',phone:'9800000048',ward:4,tole:'Bhadaure'})
  assert.equal(w4Res.registered,true)
  assert.equal(w4Res.pendingApproval,true)
  assert.equal((await start('ward4_farmer')).error,'pending_approval')

  const {session_id:kiranSid}=JSON.parse(Buffer.from(session.access_token.split('.')[1],'base64url'))
  await actor(kiranApp.applicant||unconfirmedId,kiranSid)
  const kiranFarmerApps=await query('select * from farmer_applications()')
  assert.ok(kiranFarmerApps.some(a=>a.username==='ward4_farmer'&&a.ward===4))
  assert.ok(!kiranFarmerApps.some(a=>a.username==='ward7_farmer'))
  const w4App=kiranFarmerApps.find(a=>a.username==='ward4_farmer')
  await reset()
  const [w7Row]=await query("select id from rupa_private.farmer_applications where username='ward7_farmer'")
  await actor(unconfirmedId,kiranSid)
  await assert.rejects(query('select review_farmer_application($1,true)',[w7Row.id]),/Ward outside technician assignment/)
  await query('select review_farmer_application($1,true)',[w4App.id])
  await reset()
  const w4Login=await start('ward4_farmer')
  assert.ok(w4Login.session,'Approved Ward 4 farmer should now log in immediately with username')
 })
})

test('Admin and Technician instant account registration skips email confirmation and enforces role boundaries',async()=>{
 const env={VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'public',VERCEL:'1'}
 const secrets=new Map([['SUPABASE_URL',env.VITE_SUPABASE_URL],['SUPABASE_PUBLISHABLE_KEYS','{"default":"public"}'],['SUPABASE_SECRET_KEYS','{"default":"server"}']])
 const createdUsers=[],upsertedProfiles=[],insertedFarmers=[],insertedAnimals=[]
 const callerRoles={'Bearer admin-jwt':{id:'admin-1',role:'admin'},'Bearer tech-jwt':{id:'tech-1',role:'technician'},'Bearer farmer-jwt':{id:'farmer-1',role:'farmer'}}

 const makeClient=(_url,key,opts)=>{
  const authHeader=opts?.global?.headers?.Authorization
  if(key==='public'&&authHeader){
   const caller=callerRoles[authHeader]
   return {
    auth:{getUser:async()=>caller?{data:{user:{id:caller.id}}}:{error:{status:401}}},
    rpc:async name=>name==='current_user_role'?{data:caller?.role??null}:{data:null}
   }
  }
  return {
   auth:{
    admin:{
     createUser:async payload=>{
      assert.equal(payload.email_confirm,true)
      const u={id:'new-'+createdUsers.length,email:payload.email}
      createdUsers.push({user:u,payload})
      return {data:{user:u}}
     },
     deleteUser:async()=>({})
    }
   },
   rpc:async name=>name==='phone_is_registered'?{data:false}:{data:null},
   from:table=>({
    select:()=>({ilike:()=>({limit:async()=>({data:[]})})}),
    upsert:async row=>{
     if(table==='profiles')upsertedProfiles.push(row)
     return {}
    },
    insert:row=>{
     if(table==='farmers'){
      const f={id:'farm-'+insertedFarmers.length,...row}
      insertedFarmers.push(f)
      return {select:()=>({single:async()=>({data:{id:f.id}})})}
     }
     if(table==='animals')insertedAnimals.push(row)
     return Promise.resolve({})
    }
   })
  }
 }

 const forward=async(url,options)=>handle(new Request(url,options),makeClient,secrets)
 const adminEndpoint=endpoint(true,env,forward)
 const commonEndpoint=endpoint(false,env,forward)
 async function post(handler,body,authorization){
  const req={method:'POST',headers:{'content-type':'application/json','x-rupa-login':'1',...(authorization?{authorization}:{})},body}
  const res={setHeader(){},end(text){this.json=JSON.parse(text)}}
  await handler(req,res)
  return res
 }

 // 1. Unauthenticated or Farmer caller is rejected
 const noAuth=await post(adminEndpoint,{action:'admin_register',role:'technician',name:'Ramesh Thapa',identifier:'ramesh@example.org',phone:'9875412421',licenseNumber:'liv 2452',wards:[1,7],password:'zxcvbnm@11',confirmPassword:'zxcvbnm@11'})
 assert.equal(noAuth.statusCode,403)
 const farmerCaller=await post(commonEndpoint,{action:'admin_register',role:'farmer',name:'Test Farmer',identifier:'f@example.org',phone:'9800001234',ward:1,tole:'Simpani',password:'Strong12',confirmPassword:'Strong12'},'Bearer farmer-jwt')
 assert.equal(farmerCaller.statusCode,403)

 // 2. Admin creates Technician (with space in license "liv 2452" & wards [1, 7]) -> instant & email-confirmed!
 const techRes=await post(adminEndpoint,{action:'admin_register',role:'technician',name:'Ramesh Thapa',nameNe:'रमेश थापा',identifier:'rameshthapa@gmail.com',phone:'9875412421',licenseNumber:'liv 2452',wards:[1,7],password:'zxcvbnm@11',confirmPassword:'zxcvbnm@11'},'Bearer admin-jwt')
 assert.equal(techRes.statusCode,200)
 assert.equal(techRes.json.registered,true)
 assert.equal(techRes.json.instant,true)
 assert.equal(techRes.json.role,'technician')
 assert.equal(upsertedProfiles[0].role,'technician')
 assert.equal(upsertedProfiles[0].license_number,'liv 2452')
 assert.deepEqual(upsertedProfiles[0].assigned_wards,[1,7])
 assert.equal(upsertedProfiles[0].is_active,true)

 // 3. Admin creates Farmer -> instant, email-confirmed, farm + animals provisioned!
 const farmRes=await post(adminEndpoint,{action:'admin_register',role:'farmer',name:'Sita Gurung',identifier:'sita@gmail.com',phone:'9812345678',ward:2,tole:'Deurali',animals:['C-01','B-01'],password:'Strong12',confirmPassword:'Strong12'},'Bearer admin-jwt')
 assert.equal(farmRes.statusCode,200)
 assert.equal(farmRes.json.registered,true)
 assert.equal(farmRes.json.instant,true)
 assert.equal(farmRes.json.farmerId,'farm-0')
 assert.equal(insertedFarmers[0].ward_no,2)
 assert.equal(insertedAnimals.length,2)
 assert.equal(upsertedProfiles[1].farmer_id,'farm-0')

 // 4. Technician can register a Farmer, but CANNOT register a Technician
 const techMakesTech=await post(commonEndpoint,{action:'admin_register',role:'technician',name:'Bad',identifier:'bad@gmail.com',phone:'9811112222',licenseNumber:'LIC 1',wards:[1],password:'Strong12',confirmPassword:'Strong12'},'Bearer tech-jwt')
 assert.equal(techMakesTech.statusCode,403)
 const techMakesFarmer=await post(commonEndpoint,{action:'admin_register',role:'farmer',name:'Hari Thapa',identifier:'hari@gmail.com',phone:'9811113333',ward:6,tole:'Akilet',password:'Strong12',confirmPassword:'Strong12'},'Bearer tech-jwt')
 assert.equal(techMakesFarmer.statusCode,200)
 assert.equal(techMakesFarmer.json.instant,true)
})

test('Admin can edit technician info, wards, license, and change technician password securely',async()=>{
 const env={VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'public',VERCEL:'1'}
 const secrets=new Map([['SUPABASE_URL',env.VITE_SUPABASE_URL],['SUPABASE_PUBLISHABLE_KEYS','{"default":"public"}'],['SUPABASE_SECRET_KEYS','{"default":"server"}']])
 const techId=id(),adminId=id()
 const profiles={[techId]:{id:techId,role:'technician',is_active:true,phone:'9816952528',license_number:'88884'},[adminId]:{id:adminId,role:'admin',is_active:true,phone:'9800000001'}}
 const authUpdates=[],profileUpdates=[]
 const callerRoles={'Bearer admin-jwt':{id:adminId,role:'admin'},'Bearer tech-jwt':{id:techId,role:'technician'}}

 const makeClient=(_url,key,opts)=>{
  const authHeader=opts?.global?.headers?.Authorization
  if(key==='public'&&authHeader){
   const caller=callerRoles[authHeader]
   return {
    auth:{getUser:async()=>caller?{data:{user:{id:caller.id}}}:{error:{status:401}}},
    rpc:async name=>name==='current_user_role'?{data:caller?.role??null}:{data:null}
   }
  }
  return {
   auth:{
    admin:{
     updateUserById:async(uid,patch)=>{authUpdates.push({uid,patch});return {data:{user:{id:uid}}}},
     listUsers:async()=>({data:{users:[]}})
    }
   },
   rpc:async()=>({data:null}),
   from:()=>({
    select:cols=>({
     eq:(_c,val)=>({maybeSingle:async()=>({data:profiles[val]||null})}),
     not:async()=>({data:Object.values(profiles)}),
     ilike:(_c,lic)=>({neq:(_c2,excl)=>({limit:async()=>({data:Object.values(profiles).filter(p=>p.id!==excl&&p.license_number?.toLowerCase()===lic.toLowerCase())})})})
    }),
    update:patch=>({
     eq:(_c,uid)=>({eq:async()=>{profileUpdates.push({uid,patch});return {}}})
    })
   })
  }
 }

 const forward=async(url,options)=>handle(new Request(url,options),makeClient,secrets)
 const adminEndpoint=endpoint(true,env,forward)
 async function post(body,authorization){
  const req={method:'POST',headers:{'content-type':'application/json','x-rupa-login':'1',...(authorization?{authorization}:{})},body}
  const res={setHeader(){},end(text){this.json=JSON.parse(text)}}
  await adminEndpoint(req,res)
  return res
 }

 // Non-admin rejected
 const techCaller=await post({action:'admin_update_technician',userId:techId,name:'Uttam Gurung',phone:'9816952528',licenseNumber:'liv 99',wards:[1,2],active:true},'Bearer tech-jwt')
 assert.equal(techCaller.statusCode,403)

 // Cannot target an admin profile
 const targetAdmin=await post({action:'admin_update_technician',userId:adminId,name:'Nope',phone:'9800000001',licenseNumber:'L1',wards:[1],active:true},'Bearer admin-jwt')
 assert.equal(targetAdmin.statusCode,403)

 // Weak password rejected
 const weakPass=await post({action:'admin_update_technician',userId:techId,name:'Uttam Gurung',phone:'9816952528',licenseNumber:'liv 99',wards:[1,2],active:true,password:'short',confirmPassword:'short'},'Bearer admin-jwt')
 assert.equal(weakPass.statusCode,400)
 assert.equal(weakPass.json.error,'weak_password')

 // Duplicate phone from another account rejected
 const dupPhone=await post({action:'admin_update_technician',userId:techId,name:'Uttam Gurung',phone:'9800000001',licenseNumber:'liv 99',wards:[1,2],active:true},'Bearer admin-jwt')
 assert.equal(dupPhone.statusCode,400)
 assert.equal(dupPhone.json.error,'duplicate_phone')

 // Edit details WITHOUT changing password
 const infoOnly=await post({action:'admin_update_technician',userId:techId,name:'Uttam Gurung',nameNe:'उत्तम गुरुङ',phone:'9816952528',licenseNumber:'liv 99',wards:[1,2,3,4,5,6,7],active:true},'Bearer admin-jwt')
 assert.equal(infoOnly.statusCode,200)
 assert.equal(infoOnly.json.updated,true)
 assert.equal(infoOnly.json.passwordChanged,false)
 assert.equal(authUpdates.length,0)
 assert.equal(profileUpdates[0].patch.full_name,'Uttam Gurung')
 assert.deepEqual(profileUpdates[0].patch.assigned_wards,[1,2,3,4,5,6,7])

 // Edit details AND change technician password
 const withPass=await post({action:'admin_update_technician',userId:techId,name:'Uttam Gurung',phone:'9816952528',licenseNumber:'liv 99',wards:[3,4],active:false,password:'NewPass2083',confirmPassword:'NewPass2083'},'Bearer admin-jwt')
 assert.equal(withPass.statusCode,200)
 assert.equal(withPass.json.updated,true)
 assert.equal(withPass.json.passwordChanged,true)
 assert.equal(authUpdates.length,1)
 assert.equal(authUpdates[0].uid,techId)
 assert.equal(authUpdates[0].patch.password,'NewPass2083')
 assert.equal(profileUpdates[1].patch.is_active,false)
})

test('Admin can edit farmer info, animals, and change farmer password securely',async()=>{
 const env={VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'public',VERCEL:'1'}
 const secrets=new Map([['SUPABASE_URL',env.VITE_SUPABASE_URL],['SUPABASE_PUBLISHABLE_KEYS','{"default":"public"}'],['SUPABASE_SECRET_KEYS','{"default":"server"}']])
 const farmerUserId=id(),farmerRowId=id(),unlinkedFarmerUserId=id(),adminId=id(),techId=id()
 const profiles={
  [farmerUserId]:{id:farmerUserId,role:'farmer',is_active:true,phone:'9864425300',farmer_id:farmerRowId},
  [unlinkedFarmerUserId]:{id:unlinkedFarmerUserId,role:'farmer',is_active:true,phone:'9706652721',farmer_id:null},
  [adminId]:{id:adminId,role:'admin',is_active:true,phone:'9800000001'},
  [techId]:{id:techId,role:'technician',is_active:true,phone:'9816952528'}
 }
 const farmers={[farmerRowId]:{id:farmerRowId,phone:'9864425300'}}
 const authUpdates=[],farmerUpdates=[],farmerInserts=[],animalInserts=[],profileUpdates=[]
 const callerRoles={'Bearer admin-jwt':{id:adminId,role:'admin'},'Bearer tech-jwt':{id:techId,role:'technician'}}

 const makeClient=(_url,key,opts)=>{
  const authHeader=opts?.global?.headers?.Authorization
  if(key==='public'&&authHeader){
   const caller=callerRoles[authHeader]
   return {
    auth:{getUser:async()=>caller?{data:{user:{id:caller.id}}}:{error:{status:401}}},
    rpc:async name=>name==='current_user_role'?{data:caller?.role??null}:{data:null}
   }
  }
  return {
   auth:{
    admin:{
     updateUserById:async(uid,patch)=>{authUpdates.push({uid,patch});return {data:{user:{id:uid}}}},
     listUsers:async()=>({data:{users:[]}})
    }
   },
   rpc:async()=>({data:null}),
   from:table=>({
    select:()=>({
     eq:(_c,val)=>({
      maybeSingle:async()=>({data:table==='profiles'?(profiles[val]||null):null}),
      ilike:()=>({maybeSingle:async()=>({data:null})})
     }),
     not:async()=>({data:table==='profiles'?Object.values(profiles):Object.values(farmers)})
    }),
    update:patch=>({
     eq:(_c,val)=>table==='farmers'
      ?Promise.resolve((farmerUpdates.push({id:val,patch}),{}))
      :{eq:async()=>{profileUpdates.push({uid:val,patch});return {}}}
    }),
    insert:row=>{
     if(table==='farmers'){
      const newFid=id()
      farmerInserts.push({id:newFid,...row})
      return {select:()=>({single:async()=>({data:{id:newFid}})})}
     }
     if(table==='animals')animalInserts.push(row)
     return Promise.resolve({})
    }
   })
  }
 }

 const forward=async(url,options)=>handle(new Request(url,options),makeClient,secrets)
 const adminEndpoint=endpoint(true,env,forward)
 async function post(body,authorization){
  const req={method:'POST',headers:{'content-type':'application/json','x-rupa-login':'1',...(authorization?{authorization}:{})},body}
  const res={setHeader(){},end(text){this.json=JSON.parse(text)}}
  await adminEndpoint(req,res)
  return res
 }

 // Non-admin rejected
 const techCaller=await post({action:'admin_update_farmer',userId:farmerUserId,farmerId:farmerRowId,name:'Gaurab',phone:'9864425300',ward:6,tole:'Akilet'},'Bearer tech-jwt')
 assert.equal(techCaller.statusCode,403)

 // Cannot target a technician or admin profile via admin_update_farmer
 const wrongRole=await post({action:'admin_update_farmer',userId:techId,name:'Nope',phone:'9816952528',ward:1,tole:'X'},'Bearer admin-jwt')
 assert.equal(wrongRole.statusCode,403)

 // Weak password rejected
 const weakPass=await post({action:'admin_update_farmer',userId:farmerUserId,farmerId:farmerRowId,name:'Gaurab',phone:'9864425300',ward:6,tole:'Akilet',password:'1234',confirmPassword:'1234'},'Bearer admin-jwt')
 assert.equal(weakPass.statusCode,400)
 assert.equal(weakPass.json.error,'weak_password')

 // Duplicate phone from another account rejected
 const dupPhone=await post({action:'admin_update_farmer',userId:farmerUserId,farmerId:farmerRowId,name:'Gaurab',phone:'9816952528',ward:6,tole:'Akilet'},'Bearer admin-jwt')
 assert.equal(dupPhone.statusCode,400)
 assert.equal(dupPhone.json.error,'duplicate_phone')

 // Edit farmer info + animals WITHOUT changing password
 const infoOnly=await post({action:'admin_update_farmer',userId:farmerUserId,farmerId:farmerRowId,name:'Gaurab Poudel',phone:'9864425300',ward:6,tole:'Akilet',animalDetails:[{tag:'C-01',species:'cow',breed:'Jersey',ageMonths:24}],active:true},'Bearer admin-jwt')
 assert.equal(infoOnly.statusCode,200)
 assert.equal(infoOnly.json.updated,true)
 assert.equal(infoOnly.json.passwordChanged,false)
 assert.equal(authUpdates.length,0)
 assert.equal(farmerUpdates[0].patch.full_name,'Gaurab Poudel')
 assert.equal(animalInserts.length,1)

 // Edit unlinked farmer account AND change password -> creates & links farm record + updates password!
 const withPass=await post({action:'admin_update_farmer',userId:unlinkedFarmerUserId,name:'Josep Gurung',phone:'9706652721',ward:2,tole:'Simpani',active:true,password:'Farmer2083',confirmPassword:'Farmer2083'},'Bearer admin-jwt')
 assert.equal(withPass.statusCode,200)
 assert.equal(withPass.json.updated,true)
 assert.equal(withPass.json.passwordChanged,true)
 assert.equal(authUpdates.length,1)
 assert.equal(authUpdates[0].uid,unlinkedFarmerUserId)
 assert.equal(authUpdates[0].patch.password,'Farmer2083')
 assert.equal(authUpdates[0].patch.email_confirm,true)
 assert.equal(farmerInserts.length,1)
 assert.equal(profileUpdates[1].patch.farmer_id,farmerInserts[0].id)
})

test('Admin can deactivate and reactivate technician and farmer IDs via admin_set_user_active',async()=>{
 const env={VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'public',VERCEL:'1'}
 const secrets=new Map([['SUPABASE_URL',env.VITE_SUPABASE_URL],['SUPABASE_PUBLISHABLE_KEYS','{"default":"public"}'],['SUPABASE_SECRET_KEYS','{"default":"server"}']])
 const adminId=id(),techId=id(),farmerId=id()
 const profiles={
  [adminId]:{id:adminId,role:'admin',is_active:true},
  [techId]:{id:techId,role:'technician',is_active:true},
  [farmerId]:{id:farmerId,role:'farmer',is_active:true}
 }
 const authUpdates=[],profileUpdates=[]
 const callerRoles={'Bearer admin-jwt':{id:adminId,role:'admin'},'Bearer tech-jwt':{id:techId,role:'technician'}}

 const makeClient=(_url,key,opts)=>{
  const authHeader=opts?.global?.headers?.Authorization
  if(key==='public'&&authHeader){
   const caller=callerRoles[authHeader]
   return {
    auth:{getUser:async()=>caller?{data:{user:{id:caller.id}}}:{error:{status:401}}},
    rpc:async name=>name==='current_user_role'?{data:caller?.role??null}:{data:null}
   }
  }
  return {
   auth:{admin:{updateUserById:async(uid,patch)=>{authUpdates.push({uid,patch});return {data:{user:{id:uid}}}}}},
   rpc:async()=>({data:null}),
   from:()=>({
    select:()=>({eq:(_c,val)=>({maybeSingle:async()=>({data:profiles[val]||null})})}),
    update:patch=>({eq:(_c,uid)=>({in:async()=>{profileUpdates.push({uid,patch});profiles[uid]={...profiles[uid],...patch};return {}}})})
   })
  }
 }

 const forward=async(url,options)=>handle(new Request(url,options),makeClient,secrets)
 const adminEndpoint=endpoint(true,env,forward)
 async function post(body,authorization){
  const req={method:'POST',headers:{'content-type':'application/json','x-rupa-login':'1',...(authorization?{authorization}:{})},body}
  const res={setHeader(){},end(text){this.json=JSON.parse(text)}}
  await adminEndpoint(req,res)
  return res
 }

 // Non-admin cannot deactivate accounts
 const denied=await post({action:'admin_set_user_active',userId:farmerId,active:false},'Bearer tech-jwt')
 assert.equal(denied.statusCode,403)

 // Admin cannot deactivate an admin account
 const noAdmin=await post({action:'admin_set_user_active',userId:adminId,active:false},'Bearer admin-jwt')
 assert.equal(noAdmin.statusCode,403)

 // Admin deactivates technician
 const offTech=await post({action:'admin_set_user_active',userId:techId,active:false},'Bearer admin-jwt')
 assert.equal(offTech.statusCode,200)
 assert.equal(offTech.json.updated,true)
 assert.equal(offTech.json.active,false)
 assert.equal(profiles[techId].is_active,false)
 assert.equal(authUpdates[0].patch.ban_duration,'876000h')

 // Admin deactivates farmer
 const offFarmer=await post({action:'admin_set_user_active',userId:farmerId,active:false},'Bearer admin-jwt')
 assert.equal(offFarmer.statusCode,200)
 assert.equal(profiles[farmerId].is_active,false)

 // Admin reactivates technician
 const onTech=await post({action:'admin_set_user_active',userId:techId,active:true},'Bearer admin-jwt')
 assert.equal(onTech.statusCode,200)
 assert.equal(profiles[techId].is_active,true)
 assert.equal(authUpdates[2].patch.ban_duration,'none')
})
