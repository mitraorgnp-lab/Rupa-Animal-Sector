import {Buffer} from 'node:buffer'

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const phonePattern=/^[0-9]{10}$/
const licensePattern=/^[A-Za-z0-9][A-Za-z0-9./_-]{1,79}$/
const nepaliDigits={'०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9'}
const fail=error=>({error})

export function toAsciiDigits(raw){
 return String(raw??'').replace(/[०-९]/g,ch=>nepaliDigits[ch]??ch)
}

export function normalizePhone10(raw){
 if(typeof raw!=='string')return ''
 const cleaned=toAsciiDigits(raw).trim()
 return phonePattern.test(cleaned)?cleaned:''
}

// Used only to compare existing legacy database values during duplicate phone detection.
export function extractLegacyPhone10(raw){
 if(typeof raw!=='string')return ''
 const stripped=toAsciiDigits(raw).trim().replace(/[\s()-]/g,'')
 if(phonePattern.test(stripped))return stripped
 if(/^\+?977[0-9]{10}$/.test(stripped))return stripped.slice(-10)
 return ''
}

export function isValidRegistrationPassword(password){
 return typeof password==='string'&&
  password.length>=8&&
  Buffer.byteLength(password)<=72&&
  /[A-Za-z]/.test(password)&&
  /[0-9]/.test(password)
}

export function isMissingFunctionError(err){
 const code=String(err?.code||'')
 const msg=String(err?.message||'')
 return code==='PGRST202'||code==='42883'||/Could not find the function|function .* does not exist/i.test(msg)
}

export function classifyServerError(err){
 if(isMissingFunctionError(err))return 'missing_migration'
 const status=err?.status
 const code=String(err?.code||'')
 const msg=String(err?.message||'')
 if(status===401||code==='42501'||code==='PGRST301'||/invalid api key|permission denied|jwt/i.test(msg)){
  return 'invalid_key'
 }
 return 'service_error'
}

export function classifySignUpError(error){
 const status=error?.status
 const code=String(error?.code||'').toLowerCase()
 const msg=String(error?.message||'')
 if(status===429||code==='over_email_send_rate_limit')return 'cooldown'
 if(/duplicate_phone|profiles_phone/i.test(msg)||/duplicate_phone|profiles_phone/i.test(code))return 'duplicate_phone'
 if(code==='user_already_exists'||/already registered|user already exists/i.test(msg))return 'duplicate_email'
 if(code==='weak_password'||/password/i.test(msg))return 'weak_password'
 if(code==='signup_disabled'||/signups? not allowed|signup.*disabled/i.test(msg))return 'signup_disabled'
 if(/smtp|email.*send|mail/i.test(msg))return 'delivery'
 return 'registration'
}

async function isPhoneTaken(phone,rpc,fallbackPhoneCheck){
 try{
  return Boolean(await rpc('phone_is_registered',{target_phone:phone}))
 }catch(err){
  if(isMissingFunctionError(err)&&typeof fallbackPhoneCheck==='function'){
   return Boolean(await fallbackPhoneCheck(phone))
  }
  throw err
 }
}

function sessionId(token){
 const {session_id}=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString())
 if(!uuid.test(session_id))throw new Error('Missing Supabase session')
 return session_id
}

// Release a Supabase session only after the database binds it to the appropriate role.
export async function login(body,admin,nonce,auth,rpc,options={}){
 const {action,identifier,password,confirmPassword,code,name,phone,ward,tole,requestedRole,licenseNumber}=body
 const step=(step,fields={})=>rpc('login_step',{step,admin_portal:admin,...fields})
 let challenge
 if(action==='login'||action==='register'){
  if(typeof identifier!=='string'||!identifier.trim()||identifier.length>254||
   typeof password!=='string'||!password.length||password.length>1024)return fail('credentials')
  const id=identifier.trim()
  if(action==='register'){
   const isTechReg=requestedRole==='technician'
   const hasValidWard=Number.isInteger(ward)&&ward>=1&&ward<=7
   if(admin||!emailPattern.test(id)||typeof name!=='string'||!name.trim()||name.length>100||
    (!isTechReg&&!hasValidWard))return fail('registration')
   if(!isValidRegistrationPassword(password))return fail('weak_password')
   if(confirmPassword!==undefined&&(typeof confirmPassword!=='string'||confirmPassword!==password))return fail('registration')
   const cleanPhone=normalizePhone10(phone)
   if(!cleanPhone)return fail('invalid_phone')
   let cleanTole=''
   if(tole!==undefined){
    if(typeof tole!=='string')return fail('registration')
    cleanTole=tole.trim()
    if(!cleanTole||cleanTole.length>120)return fail('registration')
   }
   if(requestedRole!==undefined&&requestedRole!=='farmer'&&requestedRole!=='technician')return fail('registration')
   let cleanLicense=''
   if(requestedRole==='technician'){
    if(typeof licenseNumber!=='string')return fail('registration')
    cleanLicense=licenseNumber.trim()
    if(!licensePattern.test(cleanLicense))return fail('registration')
   }
   // Fail closed if the verified-login DB migration isn't installed.
   await rpc('login_address',{identifier:''})
   // Prevent registering two accounts with the same phone number.
   const taken=await isPhoneTaken(cleanPhone,rpc,options.fallbackPhoneCheck)
   if(taken)return fail('duplicate_phone')
   const meta={
    full_name:name.trim(),
    ...(hasValidWard&&!isTechReg?{ward}:{}),
    phone:cleanPhone,
    ...(cleanTole?{tole:cleanTole}:{}),
    ...(isTechReg?{requested_role:'technician',requested_license:cleanLicense}:{})
   }
   const {data,error}=isTechReg
    ?await auth.signUp({email:id,password,options:{data:meta}})
    :await options.accounts.createUser({email:id,password,email_confirm:true,user_metadata:meta,
      app_metadata:{farmer_self_registration:true}})
   if(data?.session)await auth.signOut({scope:'local'})
   if(error){
    let errCode=classifySignUpError(error)
    if(errCode==='registration'&&/Database error saving new user/i.test(String(error.message||''))){
     try{
      if(await isPhoneTaken(cleanPhone,rpc,options.fallbackPhoneCheck))errCode='duplicate_phone'
     }catch{/* Keep original classified error */}
    }
    return fail(errCode)
   }
   return {registered:true}
  }
  const email=id.includes('@')?id:await rpc('login_address',{identifier:id})
  if(!email)return fail('credentials')
  let {data,error}=await auth.signInWithPassword({email,password})
  if(!admin&&error?.code==='email_not_confirmed'){
   const pending=await rpc('pending_farmer_id',{login_email:email})
   if(!pending)return fail('confirmation')
   const activated=await options.accounts.updateUserById(pending,{
    email_confirm:true,app_metadata:{farmer_self_registration:true}
   })
   if(activated.error)return fail('unavailable')
   const retry=await auth.signInWithPassword({email,password})
   data=retry.data
   error=retry.error
   if(data?.session&&data.user?.id!==pending){
    await auth.signOut({scope:'local'})
    return fail('credentials')
   }
  }
  if(error||!data?.session||!data.user?.email)return fail(error?.status===429?'cooldown':'credentials')
  if(!admin){
   const {access_token,refresh_token}=data.session
   let grant
   try{
    grant=await rpc('farmer_password_login',{
     actor_id:data.user.id,login_email:data.user.email,verified_id:sessionId(access_token)
    })
   }catch(err){
    await auth.signOut({scope:'local'})
    throw err
   }
   if(grant?.role==='farmer')return {session:{access_token,refresh_token}}
   if(grant?.otp!==true){
    await auth.signOut({scope:'local'})
    return fail('credentials')
   }
  }
  // Privileged roles must complete a separate OTP challenge.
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
   if(error||!data?.session)return fail(error?.status===429?'cooldown':'code')
   const {access_token,refresh_token}=data.session
   const grant=await step('complete',{actor_id:data.user.id,login_email:data.user.email,verified_id:sessionId(access_token),challenge:nonce})
   if(grant.error){
    await auth.signOut({scope:'local'})
    return grant
   }
   return {session:{access_token,refresh_token}}
  }else return fail('credentials')
 }
 if(challenge.error)return challenge
 const {error}=await auth.signInWithOtp({email:challenge.email,options:{shouldCreateUser:false}})
 return error?fail(error?.status===429?'cooldown':'delivery'):{nonce:challenge.nonce}
}
