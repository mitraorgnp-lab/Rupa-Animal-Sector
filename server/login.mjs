// Only the same-origin challenge cookie lives here. Supabase checks credentials and roles.
const uuidPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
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

export function endpoint(admin,env=process.env,sendRequest=fetch){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('Content-Type','application/json')
  res.setHeader('X-Content-Type-Options','nosniff')
  function send(status,result){res.statusCode=status;res.end(JSON.stringify(result))}
  const contentType=req.headers['content-type']?.split(';')[0]?.trim().toLowerCase()
  if(req.method!=='POST'||contentType!=='application/json'||
    req.headers['x-rupa-login']!=='1'||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))
   return send(403,fail('denied'))
  const origin=req.headers.origin
  const host=req.headers['x-forwarded-host']||req.headers.host
  if(origin&&host){
   try{
    if(new URL(origin).host!==String(host).split(',')[0].trim())return send(403,fail('denied'))
   }catch{return send(403,fail('denied'))}
  }
  const url=(env.VITE_SUPABASE_URL||env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL||'').trim()
  const key=(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY||env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'').trim()
  if(!url||!key){
   const missing=[
    !url&&'VITE_SUPABASE_URL',
    !key&&'VITE_SUPABASE_PUBLISHABLE_KEY'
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
   if(typeof body.action!=='string')return send(400,fail('denied'))
   const callerAuth=(body.action==='admin_register'||body.action==='admin_update_technician'||body.action==='admin_update_farmer'||body.action==='admin_set_user_active')&&typeof req.headers.authorization==='string'?req.headers.authorization:undefined
   const response=await sendRequest(new URL('/functions/v1/rupa-login',url),{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json',apikey:key},
    body:JSON.stringify({portal:admin?'admin':'common',nonce,body,...(callerAuth?{callerAuth}:{})})
   })
   if(response.status===404)return send(503,{error:'unavailable',reason:'missing_function'})
   const result=await response.json()
   if(!response.ok&&!result.error)return send(503,fail('unavailable'))
   if(result.nonce){
    if(typeof result.nonce!=='string'||!uuidPattern.test(result.nonce))return send(503,fail('unavailable'))
    setCookie(result.nonce);return send(200,{sent:true})
   }
   if(result.session||['expired','limit'].includes(result.error))setCookie('')
   if(result.error)return send(response.status,{error:result.error,reason:result.reason,...(Array.isArray(result.suggestions)?{suggestions:result.suggestions}:{})})
   if(result.registered||result.updated||result.session)return send(200,result)
   send(503,fail('unavailable'))
  }catch{return send(503,fail('unavailable'))}
 }
}
