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
 const auth={
  async signUp({email,options}){
   const user={id:id(),email}
   users[email]=user
   await query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',[user.id,email,JSON.stringify(options.data)])
   return {data:{user}}
  },
  async signInWithPassword(input){
   if(input.password!==password||!users[input.email])return {error:{status:400}}
   const user=users[input.email],session_id=id()
   await query('insert into auth.sessions(id,user_id) values($1,$2)',[session_id,user.id])
   const access_token='test.'+Buffer.from(JSON.stringify({session_id})).toString('base64url')+'.test'
   return {data:{user,session:{access_token,refresh_token:id()}}}
  },
  async signOut(){return {}},
  async signInWithOtp(){emails++;return {}},
  async verifyOtp({email,token}){
   if(token!=='123456')return {error:{status:403}}
   const user=users[email],session_id=id()
   await query('insert into auth.sessions(id,user_id) values($1,$2)',[session_id,user.id])
   const access_token='test.'+Buffer.from(JSON.stringify({session_id})).toString('base64url')+'.test'
   return {data:{user,session:{access_token,refresh_token:id()}}}
  }
 }
 const run=(body,admin=false,nonce)=>login(body,admin,nonce,auth,rpc)
 const start=(identifier,admin=false)=>run({action:'login',identifier,password},admin)
 const verify=(nonce,admin=false,code='123456')=>run({action:'verify',code},admin,nonce)
 const roles=['admin','technician','farmer']
 const phones={admin:'9800000001',technician:'9800000002',farmer:'9800000003'}
 for(const role of roles){
  const identifier=role+'@example.org'
  const extra=role==='technician'?{requestedRole:'technician',licenseNumber:'LICENSE-1'}:{}
  assert.deepEqual(await run({action:'register',identifier,password,name:role,phone:phones[role],ward:3,role:'admin',...extra}),{registered:true})
 }
 assert.equal((await run({action:'register',identifier:'dup@example.org',password:'rupa2083',phone:phones.farmer,name:'Dup',ward:3})).error,'duplicate_phone')
 assert.equal((await run({action:'register',identifier:'badphone@example.org',password:'rupa2083',phone:'98066585897',name:'Bad',ward:3})).error,'invalid_phone')
 assert.equal((await run({action:'register',identifier:'weak@example.org',password:'rupakask',phone:'9800000009',name:'Weak',ward:3})).error,'weak_password')
 await query("insert into auth.users(id,email,raw_user_meta_data) values($1,'extra@example.org',$2)",[id(),'{"role":"admin","is_super_admin":true}'])
 assert.equal((await query("select * from profiles where role<>'farmer' or is_super_admin")).length,0)
 await db.exec("update profiles set role='admin' where full_name='admin'")
 const admin=users['admin@example.org'],tech=users['technician@example.org']
 await t.test('invalid password, wrong portal and unverified API requests',async()=>{
  assert.equal((await run({action:'login',identifier:admin.email,password:'bad'},true)).error,'credentials')
  assert.equal((await start(admin.email)).error,'credentials')
  assert.equal((await start(tech.email,true)).error,'credentials')
  assert.equal(emails,0)
  await actor(admin.id,id())
  assert.deepEqual(await query('select * from profiles'),[])
  await assert.rejects(query('select workspace_snapshot()'),/Second factor/)
  await assert.rejects(query("select login_step('begin',true)"),/permission denied/)
  await assert.rejects(query("select login_address('x')"),/permission denied/)
  await assert.rejects(query("select phone_is_registered('9800000003')"),/permission denied/)
  await assert.rejects(query("select authorize_technician('x','L1','{1}')"),/Administrator required/)
  assert.deepEqual(await query('select * from technician_applications()'),[])
  await assert.rejects(query("select request_technician_access('L1',1)"),/Verified farmer/)
  await reset()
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
   await assert.rejects(query("select review_technician_application($1,true,'{8}')",[apps[0].id]),/Invalid wards/)
   await query("select review_technician_application($1,true,'{3}')",[apps[0].id])
   await assert.rejects(query("select review_technician_application($1,true,'{3}')",[apps[0].id]),/unavailable/)
   assert.deepEqual(await query('select * from technician_applications()'),[])
  }else{
   assert.equal(snapshot.users.length,1)
   if(role==='farmer'){
    assert.equal(snapshot.farmers.length,1)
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

  // Admin can approve immediately; unconfirmed user still cannot log in until email is confirmed
  await query("select review_technician_application($1,true,'{2,4}')",[kiranApp.id])
  await reset()
  assert.equal((await start(unconfirmedEmail)).error,'credentials')
  await query('update auth.users set email_confirmed_at=now() where id=$1',[unconfirmedId])
  const {session,nonce}=await start('VET-901')
  assert.equal(nonce,undefined)
  assert.ok(session)
 })
})
