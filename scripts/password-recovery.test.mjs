import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'

test('Supabase recovery is restricted to the requested account and cannot grant a workspace login',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},logLevel:'error'})
 t.after(()=>server.close())
 const {createRecovery}=await server.ssrLoadModule('/src/lib/passwordRecovery.ts')
 const project='https://project.example.org'
 const email='person@example.org'
 const token='012345'

 const calls=[]
 const user={email,id:'account'}
 let mismatch=true
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  const {origin,pathname}=new URL(url)
  assert.equal(origin,project)
  const method=init.method+' '+pathname
  calls.push(method)
  const body=init.body?JSON.parse(init.body):{}
  if(method==='POST /auth/v1/otp'){
   assert.equal(body.email,email)
   assert.equal(body.create_user,false)
   return Response.json({})
  }
  if(method==='POST /auth/v1/verify'){
   assert.equal(body.type,'email')
   assert.equal(body.email,email)
   if(body.token==='000000')return Response.json({message:'Expired'},{status:403})
   assert.equal(body.token,token)
   return Response.json({user:mismatch?{...user,email:'other@example.org'}:user,access_token:'test',refresh_token:'test',expires_in:3600,token_type:'bearer'})
  }
  if(method==='GET /auth/v1/user')return Response.json(user)
  if(method==='PUT /auth/v1/user'){
   assert.equal(body.password,'Example123')
   assert.equal(body.data,undefined)
   return Response.json(user)
  }
  if(method==='POST /auth/v1/logout')return new Response(null,{status:204})
  throw new Error('Unexpected request '+method)
 })
 const recovery=createRecovery(project,'test-key')
 assert.equal(await recovery.change('Example123'),'expired')
 assert.equal(await recovery.send(email),'sent')
 for(const bad of ['123','abcdef','1234567','https://example.org/reset'])assert.equal(await recovery.verify(bad),false)
 assert.equal(await recovery.verify('000000'),false)
 assert.equal(await recovery.verify(token),false)
 assert.equal(await recovery.change('Example123'),'expired')
 mismatch=false
 assert.equal(await recovery.verify(token),true)
 assert.equal(await recovery.change('short'),'weak')
 assert.equal(await recovery.change('Example123'),'changed')
 assert.equal(await recovery.change('Example123'),'expired')
 assert.deepEqual(calls,[
  'POST /auth/v1/otp','POST /auth/v1/verify','POST /auth/v1/verify','POST /auth/v1/logout',
  'POST /auth/v1/verify','GET /auth/v1/user','PUT /auth/v1/user','POST /auth/v1/logout'
 ])
})
