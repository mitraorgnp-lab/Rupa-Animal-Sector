import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID as id} from 'node:crypto'
import {createServer} from 'vite'
import {endpoint} from '../server/login.mjs'
import {handle} from '../supabase/functions/rupa-login/login.mjs'
import {neutralizeSpreadsheetFormula,sanitizeSheetRows} from '../src/lib/spreadsheetSafe.ts'
import {rowsToCsvLines} from '../src/lib/bsExport.ts'
import {buildMunicipalReport,buildTechnicianReportCsv} from '../src/lib/reports.ts'
import {csvLine} from '../src/lib/historicalAi.ts'

test('vercel.json includes baseline HTTP security headers and API no-store caching',()=>{
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'))
 assert.ok(Array.isArray(config.headers))
 const globalRule=config.headers.find(rule=>rule.source==='/(.*)')
 assert.ok(globalRule)
 const globalMap=Object.fromEntries(globalRule.headers.map(h=>[h.key,h.value]))
 assert.equal(globalMap['X-Content-Type-Options'],'nosniff')
 assert.equal(globalMap['X-Frame-Options'],'DENY')
 assert.equal(globalMap['Referrer-Policy'],'strict-origin-when-cross-origin')
 assert.match(globalMap['Permissions-Policy'],/geolocation=\(self\)/)
 assert.match(globalMap['Strict-Transport-Security'],/max-age=31536000/)
 const apiRule=config.headers.find(rule=>rule.source==='/api/(.*)')
 assert.ok(apiRule)
 const apiMap=Object.fromEntries(apiRule.headers.map(h=>[h.key,h.value]))
 assert.equal(apiMap['Cache-Control'],'private, no-store')
})

test('server login endpoint enforces Origin vs Host, validates nonce UUID, and sets nosniff',async()=>{
 const env={VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'public',VERCEL:'1'}
 const makeRes=()=>({
  headers:{},
  setHeader(k,v){this.headers[k]=v},
  end(text){this.json=JSON.parse(text)}
 })

 // Mismatched Origin vs Host rejected even without Sec-Fetch-Site
 const crossOriginReq={
  method:'POST',
  headers:{'content-type':'application/json','x-rupa-login':'1',origin:'https://evil.example',host:'rupa.vercel.app'},
  body:{action:'cancel'}
 }
 const crossOriginRes=makeRes()
 await endpoint(false,env)(crossOriginReq,crossOriginRes)
 assert.equal(crossOriginRes.statusCode,403)
 assert.equal(crossOriginRes.headers['X-Content-Type-Options'],'nosniff')
 assert.equal(crossOriginRes.headers['Cache-Control'],'private, no-store')

 // Matching Origin vs Host accepted
 const sameOriginReq={
  method:'POST',
  headers:{'content-type':'application/json','x-rupa-login':'1',origin:'https://rupa.vercel.app',host:'rupa.vercel.app'},
  body:{action:'cancel'}
 }
 const sameOriginRes=makeRes()
 await endpoint(false,env)(sameOriginReq,sameOriginRes)
 assert.equal(sameOriginRes.statusCode,200)

 // Invalid Origin URL rejected
 const badOriginReq={
  method:'POST',
  headers:{'content-type':'application/json','x-rupa-login':'1',origin:'not-a-url',host:'rupa.vercel.app'},
  body:{action:'cancel'}
 }
 const badOriginRes=makeRes()
 await endpoint(false,env)(badOriginReq,badOriginRes)
 assert.equal(badOriginRes.statusCode,403)

 // Malformed/injected nonce from upstream rejected without setting cookie
 const injectedForward=async()=>Response.json({nonce:'abc; Path=/; Evil=1'})
 const badNonceReq={
  method:'POST',
  headers:{'content-type':'application/json','x-rupa-login':'1',origin:'https://rupa.vercel.app',host:'rupa.vercel.app'},
  body:{action:'login',identifier:'admin@example.org',password:'Secret123'}
 }
 const badNonceRes=makeRes()
 await endpoint(true,env,injectedForward)(badNonceReq,badNonceRes)
 assert.equal(badNonceRes.statusCode,503)
 assert.equal(badNonceRes.headers['Set-Cookie'],undefined)
 assert.equal(badNonceRes.json.error,'unavailable')
})

test('Edge Function login.mjs escapes LIKE wildcards in .ilike queries and sets nosniff',async()=>{
 const secrets=new Map([
  ['SUPABASE_URL','https://example.supabase.co'],
  ['SUPABASE_PUBLISHABLE_KEYS','{"default":"public"}'],
  ['SUPABASE_SECRET_KEYS','{"default":"server"}']
 ])
 const adminId=id(),techId=id(),farmerUserId=id(),farmerRowId=id()
 const profiles={
  [adminId]:{id:adminId,role:'admin',is_active:true,phone:'9800000001'},
  [techId]:{id:techId,role:'technician',is_active:true,phone:'9800000002',license_number:'L-1'},
  [farmerUserId]:{id:farmerUserId,role:'farmer',is_active:true,phone:'9800000003',farmer_id:farmerRowId}
 }
 const ilikeCalls=[]
 const makeClient=(_url,key,opts)=>{
  const authHeader=opts?.global?.headers?.Authorization
  if(key==='public'&&authHeader==='Bearer admin-jwt'){
   return {
    auth:{getUser:async()=>({data:{user:{id:adminId}}})},
    rpc:async name=>name==='current_user_role'?{data:'admin'}:{data:null}
   }
  }
  return {
   auth:{
    admin:{
     createUser:async({email})=>({data:{user:{id:id(),email}}}),
     deleteUser:async()=>({}),
     listUsers:async()=>({data:{users:[]}})
    }
   },
   rpc:async name=>name==='phone_is_registered'?{data:false}:{data:null},
   from:table=>({
    select:()=>({
     eq:(_c,val)=>({
      maybeSingle:async()=>({data:table==='profiles'?(profiles[val]||null):null}),
      ilike:(col,pattern)=>{
       ilikeCalls.push({table,col,pattern})
       return {maybeSingle:async()=>({data:null})}
      }
     }),
     not:async()=>({data:table==='profiles'?Object.values(profiles):[{id:farmerRowId,phone:'9800000003'}]}),
     ilike:(col,pattern)=>{
      ilikeCalls.push({table,col,pattern})
      return {
       limit:async()=>({data:[]}),
       neq:()=>({limit:async()=>({data:[]})})
      }
     }
    }),
    upsert:async()=>({}),
    update:()=>({eq:()=>({eq:async()=>({})})}),
    insert:()=>Promise.resolve({})
   })
  }
 }

 const send=async body=>{
  const req=new Request('https://example.supabase.co/functions/v1/rupa-login',{
   method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({portal:'admin',callerAuth:'Bearer admin-jwt',body})
  })
  return handle(req,makeClient,secrets)
 }

 // 1. admin_register escapes LIKE wildcard "_" allowed by licensePattern
 const r1=await send({
  action:'admin_register',role:'technician',name:'Tech One',identifier:'t1@example.org',
  phone:'9811111111',licenseNumber:'AB_1',wards:[1],password:'Strong123',confirmPassword:'Strong123'
 })
 assert.equal(r1.status,200)
 assert.equal(r1.headers.get('X-Content-Type-Options'),'nosniff')
 assert.deepEqual(ilikeCalls.at(-1),{table:'profiles',col:'license_number',pattern:'AB\\_1'})

 // 2. admin_update_technician escapes LIKE wildcard "_" allowed by licensePattern
 const r2=await send({
  action:'admin_update_technician',userId:techId,name:'Tech One',phone:'9800000002',
  licenseNumber:'L_2',wards:[1],active:true
 })
 assert.equal(r2.status,200)
 assert.equal(r2.headers.get('X-Content-Type-Options'),'nosniff')
 assert.deepEqual(ilikeCalls.at(-1),{table:'profiles',col:'license_number',pattern:'L\\_2'})

 // 3. admin_update_farmer escapes animal tag wildcards (%, _, \)
 const r3=await send({
  action:'admin_update_farmer',userId:farmerUserId,farmerId:farmerRowId,name:'Farmer One',
  phone:'9800000003',ward:1,tole:'Simpani',animalDetails:[{tag:'C_%\\9',species:'cow',breed:'',ageMonths:null}],active:true
 })
 assert.equal(r3.status,200)
 assert.equal(r3.headers.get('X-Content-Type-Options'),'nosniff')
 assert.deepEqual(ilikeCalls.at(-1),{table:'animals',col:'tag_no',pattern:'C\\_\\%\\\\9'})
})

test('spreadsheet formula injection is neutralized across CSV and XLSX helpers',()=>{
 const dangerous=["=CMD|' /C calc'!A0",'+1+1','-2+3','@SUM(A1:A2)','\t=1+1']
 for(const value of dangerous){
  assert.equal(neutralizeSpreadsheetFormula(value),`'${value}`)
 }
 assert.equal(neutralizeSpreadsheetFormula(''),'')
 assert.equal(neutralizeSpreadsheetFormula('Sita Gurung'),'Sita Gurung')
 assert.equal(neutralizeSpreadsheetFormula('सीता गुरुङ'),'सीता गुरुङ')
 assert.equal(neutralizeSpreadsheetFormula('—'),'—')
 assert.equal(neutralizeSpreadsheetFormula('-12.5'),'-12.5')
 assert.equal(neutralizeSpreadsheetFormula('250'),'250')

 const sanitized=sanitizeSheetRows([{Note:'=1+1',Count:250,Temp:'-12.5',Name:'सीता'}])
 assert.deepEqual(sanitized,[{Note:"'=1+1",Count:250,Temp:'-12.5',Name:'सीता'}])

 const bsLines=rowsToCsvLines([{Notes:"=CMD|' /C calc'!A0",Amount:250}])
 assert.equal(bsLines[1],"'=CMD|' /C calc'!A0,250")

 const report=buildMunicipalReport(
  [{id:'f1',name:'Farmer',nameNe:'किसान',phone:'9800000001',ward:1,tole:'Simpani',animals:[]}],
  [{id:'t1',name:'=EVIL()',nameNe:'=EVIL()',phone:'9800000002',email:'',role:'technician',wards:[1],active:true}],
  [],
  [],
  [],
  {from:'2026-01-01',to:'2026-12-31',ward:'all'}
 )
 const techCsv=buildTechnicianReportCsv(report,'en',u=>u.name)
 assert.ok(techCsv[1].startsWith("'=EVIL(),"),`Unexpected row: ${techCsv[1]}`)

 const histCsv=csvLine(['@HYPERLINK("http://evil")','normal','+2+2'])
 assert.equal(histCsv,'"\'@HYPERLINK(""http://evil"")","normal","\'+2+2"')
})

test('passwordRecovery revokes all sessions globally after password change and locally on mismatch',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},logLevel:'error'})
 t.after(()=>server.close())
 const {createRecovery}=await server.ssrLoadModule('/src/lib/passwordRecovery.ts')
 const project='https://project.example.org'
 const email='person@example.org'
 const token='012345'
 const logoutScopes=[]
 let mismatch=true
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  const {pathname}=new URL(url)
  const method=init.method+' '+pathname
  if(method==='POST /auth/v1/otp')return Response.json({})
  if(method==='POST /auth/v1/verify'){
   return Response.json({
    user:{email:mismatch?'other@example.org':email,id:'account'},
    access_token:'test',refresh_token:'test',expires_in:3600,token_type:'bearer'
   })
  }
  if(method==='GET /auth/v1/user')return Response.json({email,id:'account'})
  if(method==='PUT /auth/v1/user')return Response.json({email,id:'account'})
  if(method==='POST /auth/v1/logout'){
   logoutScopes.push(new URL(url).searchParams.get('scope'))
   return new Response(null,{status:204})
  }
  throw new Error('Unexpected request '+method)
 })

 const recovery=createRecovery(project,'test-key')
 assert.equal(await recovery.send(email),'sent')
 assert.equal(await recovery.verify(token),false)
 mismatch=false
 assert.equal(await recovery.verify(token),true)
 assert.equal(await recovery.change('Example123'),'changed')
 assert.deepEqual(logoutScopes,['local','global'])
})
