import {createClient} from '@supabase/supabase-js'

const clientOptions={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const fail=error=>({error})
const authFailure=(error,fallback)=>fail(error?.status===429?'cooldown':fallback)

// Only sessions returned directly by Supabase after email verification are released.
export async function login(body,admin,nonce,auth,rpc){
 const {action,identifier,password,code,name,ward}=body
 const step=(step,fields={})=>rpc('login_step',{step,admin_portal:admin,...fields})
 let challenge
 if(action==='login'||action==='register'){
  if(typeof identifier!=='string'||!identifier.trim()||identifier.length>254||
   typeof password!=='string'||!password.length||password.length>1024)return fail('credentials')
  const id=identifier.trim()
  if(action==='register'){
   if(admin||!id.includes('@')||typeof name!=='string'||!name.trim()||name.length>100||
    !Number.isInteger(ward)||ward<1||ward>7||password.length<12||Buffer.byteLength(password)>72)return fail('registration')
   // Fail closed if the new DB migration isn't installed.
   await rpc('login_address',{identifier:''})
   const {data,error}=await auth.signUp({email:id,password,options:{data:{full_name:name.trim(),ward}}})
   if(data.session)await auth.signOut({scope:'local'})
   return error?authFailure(error,'registration'):{registered:true}
  }
  const email=id.includes('@')?id:await rpc('login_address',{identifier:id})
  if(!email)return fail('credentials')
  const {data,error}=await auth.signInWithPassword({email,password})
  if(error||!data.session||!data.user?.email)return authFailure(error,'credentials')
  // Destroy the first-factor session. Neither token is ever given to the browser.
  const logout=await auth.signOut({scope:'local'})
  if(logout.error)return fail('unavailable')
  challenge=await step('begin',{actor_id:data.user.id,login_email:data.user.email})
 }else{
  if(!uuid.test(nonce))return fail('expired')
  if(action==='resend')challenge=await step('resend',{challenge:nonce})
  else if(action==='verify'){
   if(typeof code!=='string'||!/^\d{6}$/.test(code))return fail('code')
   const c=await step('attempt',{challenge:nonce})
   if(c.error)return c
   const {data,error}=await auth.verifyOtp({email:c.email,token:code,type:'email'})
   if(error||!data.session)return authFailure(error,'code')
   const {access_token,refresh_token}=data.session
   const {session_id}=JSON.parse(Buffer.from(access_token.split('.')[1],'base64url').toString())
   const grant=await step('complete',{actor_id:data.user.id,login_email:data.user.email,verified_id:session_id,challenge:nonce})
   if(grant.error){
    await auth.signOut({scope:'local'})
    return grant
   }
   return {session:{access_token,refresh_token}}
  }else return fail('credentials')
 }
 if(challenge.error)return challenge
 const {error}=await auth.signInWithOtp({email:challenge.email,options:{shouldCreateUser:false}})
 return error?authFailure(error,'delivery'):{nonce:challenge.nonce}
}

export function endpoint(admin,env=process.env){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Content-Type','application/json')
  function send(status,result){res.statusCode=status;res.end(JSON.stringify(result))}
  if(req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json'||
    req.headers['x-rupa-login']!=='1'||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))
   return send(403,fail('denied'))
  const url=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY
  const secret=env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!key||!secret)return send(503,fail('unavailable'))
  const cookie=admin?'rupa_admin_challenge':'rupa_challenge'
  const nonce=req.headers.cookie?.split(/;\s*/).find(v=>v.startsWith(cookie+'='))?.split('=')[1]
  const setCookie=value=>res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/api; SameSite=Strict; HttpOnly; Max-Age='+(value?300:0)+(env.VERCEL||req.socket.encrypted?'; Secure':''))
  try{
   let body=req.body
   if(body===undefined){
    let raw=''
    for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(413,fail('denied'))}
    body=JSON.parse(raw)
   }
   if(body?.action==='cancel'){setCookie('');return send(200,{})}
   const db=createClient(url,secret,clientOptions)
   const auth=createClient(url,key,clientOptions).auth
   const rpc=async(name,args)=>{
    const {data,error}=await db.rpc(name,args)
    if(error)throw error
    return data
   }
   const result=await login(body,admin,nonce,auth,rpc)
   if(result.nonce){setCookie(result.nonce);return send(200,{sent:true})}
   if(result.session||['expired','limit'].includes(result.error))setCookie('')
   send(result.error?(result.error==='cooldown'?429:400):200,result)
  }catch{return send(503,fail('unavailable'))}
 }
}
