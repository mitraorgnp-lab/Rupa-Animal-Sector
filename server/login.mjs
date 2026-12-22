import {createClient} from '@supabase/supabase-js'
import {classifyServerError,extractLegacyPhone10,login} from './login-core.mjs'

export {login}

const clientOptions={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}
const fail=error=>({error})

async function parseRequestBody(req){
 let body=req.body
 if(body===undefined){
  let raw=''
  for await(const chunk of req){
   raw+=chunk
   if(raw.length>4096)return {tooLarge:true}
  }
  body=raw
 }
 if(typeof body==='string'||Buffer.isBuffer(body)){
  const text=body.toString()
  if(text.length>4096)return {tooLarge:true}
  body=JSON.parse(text)
 }
 if(!body||typeof body!=='object'||Array.isArray(body))return {invalid:true}
 return {body}
}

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

export function endpoint(admin,env=process.env){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Content-Type','application/json')
  function send(status,result){res.statusCode=status;res.end(JSON.stringify(result))}
  const contentType=req.headers['content-type']?.split(';')[0]?.trim().toLowerCase()
  if(req.method!=='POST'||contentType!=='application/json'||
    req.headers['x-rupa-login']!=='1'||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))
   return send(403,fail('denied'))
  const url=(env.VITE_SUPABASE_URL||env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL||'').trim()
  const key=(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY||env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'').trim()
  const secret=(env.SUPABASE_SERVICE_ROLE_KEY||env.SUPABASE_SECRET_KEY||'').trim()
  if(!url||!key||!secret){
   const missing=[
    !url&&'VITE_SUPABASE_URL',
    !key&&'VITE_SUPABASE_PUBLISHABLE_KEY',
    !secret&&'SUPABASE_SERVICE_ROLE_KEY'
   ].filter(Boolean)
   console.error('[rupa-auth] missing server env vars:',missing.join(', '))
   return send(503,{error:'unavailable',reason:'missing_env',missing})
  }
  const cookie=admin?'rupa_admin_challenge':'rupa_challenge'
  const nonce=req.headers.cookie?.split(/;\s*/).find(v=>v.startsWith(cookie+'='))?.split('=')[1]
  const setCookie=value=>res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/api; SameSite=Strict; HttpOnly; Max-Age='+(value?300:0)+(env.VERCEL||req.socket?.encrypted?'; Secure':''))
  try{
   const parsed=await parseRequestBody(req)
   if(parsed.tooLarge)return send(413,fail('denied'))
   if(parsed.invalid)return send(400,fail('credentials'))
   const {body}=parsed
   if(body.action==='cancel'){setCookie('');return send(200,{})}
   const db=createClient(url,secret,clientOptions)
   const auth=createClient(url,key,clientOptions).auth
   const rpc=async(name,args)=>{
    const {data,error}=await db.rpc(name,args)
    if(error)throw error
    return data
   }
   const result=await login(body,admin,nonce,auth,rpc,{
    fallbackPhoneCheck:targetPhone=>fallbackPhoneCheck(db,targetPhone)
   })
   if(result.nonce){setCookie(result.nonce);return send(200,{sent:true})}
   if(result.session||['expired','limit'].includes(result.error))setCookie('')
   send(result.error?(result.error==='cooldown'?429:400):200,result)
  }catch(err){
   console.error('[rupa-auth] endpoint failure:',{
    code:err?.code,
    status:err?.status,
    message:String(err?.message||'unknown error').slice(0,200)
   })
   return send(503,{error:'unavailable',reason:classifyServerError(err)})
  }
 }
}
