import {classifyServerError,extractLegacyPhone10,login} from './login-core.mjs'
export {login}
const clientOptions={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}
const fail=error=>({error})

async function fallbackPhoneCheck(db,targetPhone){
 const {data:profiles,error:profileError}=await db.from('profiles').select('phone').not('phone','is',null)
 if(profileError)throw profileError
 if(Array.isArray(profiles)&&profiles.some(row=>extractLegacyPhone10(row.phone)===targetPhone))return true
 for(let page=1;page<=50;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:1000})
  if(error)throw error
  const users=data?.users||[]
  if(users.some(u=>extractLegacyPhone10(u.user_metadata?.phone)===targetPhone||extractLegacyPhone10(u.phone)===targetPhone)){
   return true
  }
  if(users.length<1000)break
 }
 return false
}

// Public pre-login entry point. Never pass caller headers to the service client.
export async function handle(request,createClient,env){
 const reply=(result,status)=>Response.json(result,{status,headers:{'Cache-Control':'private, no-store'}})
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/json')
  return reply(fail('denied'),403)
 try{
  const raw=await request.text()
  if(raw.length>8192)return reply(fail('denied'),413)
  const {portal,body,nonce}=JSON.parse(raw)
  if(!['admin','common'].includes(portal)||!body||typeof body.action!=='string')return reply(fail('denied'),400)
  const url=env.get('SUPABASE_URL')
  const key=JSON.parse(env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}')?.default||env.get('SUPABASE_ANON_KEY')
  const secret=JSON.parse(env.get('SUPABASE_SECRET_KEYS')||'{}')?.default||env.get('SUPABASE_SERVICE_ROLE_KEY')
  if(!url||!key||!secret)return reply(fail('unavailable'),503)
  const db=createClient(url,secret,clientOptions)
  const auth=createClient(url,key,clientOptions).auth
  const rpc=async(name,args)=>{
   const {data,error}=await db.rpc(name,args)
   if(error)throw error
   return data
  }
  const result=await login(body,portal==='admin',nonce,auth,rpc,{
   fallbackPhoneCheck:phone=>fallbackPhoneCheck(db,phone),
   accounts:db.auth?.admin
  })
  return reply(result,result.error?(result.error==='cooldown'?429:400):200)
 }catch(error){
  // Never log bodies, tokens or provider messages.
  console.error('Rupa login failed',error?.code||'unavailable')
  return reply({error:'unavailable',reason:classifyServerError(error)},503)
 }
}
