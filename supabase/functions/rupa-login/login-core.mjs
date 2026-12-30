import {Buffer} from 'node:buffer'

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const usernamePattern=/^[a-z][a-z0-9._-]{2,31}$/
const phonePattern=/^[0-9]{10}$/
const licensePattern=/^[A-Za-z0-9][A-Za-z0-9 ./_-]{1,79}$/
const nepaliDigits={'०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9'}
const fail=error=>({error})
export const USERNAME_EMAIL_DOMAIN='id.rupa.app'

export function toAsciiDigits(raw){
 return String(raw??'').replace(/[०-९]/g,ch=>nepaliDigits[ch]??ch)
}

export function normalizeUsername(raw){
 return toAsciiDigits(raw).trim().toLowerCase()
}

export function isValidUsername(raw){
 const u=normalizeUsername(raw)
 if(!usernamePattern.test(u))return false
 if(u.includes('..')||/[._-]$/.test(u))return false
 return true
}

export function usernameToAuthEmail(username){
 return `${normalizeUsername(username)}@${USERNAME_EMAIL_DOMAIN}`
}

export function suggestAvailableUsernames(rawBase,takenIdentifiers=[],count=3){
 const suffix='@'+USERNAME_EMAIL_DOMAIN
 const taken=new Set()
 for(const item of takenIdentifiers){
  const lower=normalizeUsername(item)
  if(!lower)continue
  taken.add(lower)
  if(lower.endsWith(suffix))taken.add(lower.slice(0,-suffix.length))
 }
 let base=normalizeUsername(rawBase)
  .replace(/@.*$/,'')
  .replace(/[^a-z0-9._-]/g,'')
  .replace(/\.{2,}/g,'.')
  .replace(/^[0-9._-]+/,'')
  .replace(/[._-]+$/,'')
 if(base.length<2)base='farmer'
 if(base.length>24)base=base.slice(0,24).replace(/[._-]+$/,'')
 if(base.length<2)base='farmer'

 const suggestions=[]
 const candidateNumbers=[1,2,3,4,5,7,9,11,12,21,24,33,45,56,77,83,99,101,202,2083,2084]
 const pushIfFree=candidate=>{
  if(suggestions.length>=count)return
  if(!isValidUsername(candidate))return
  if(taken.has(candidate)||suggestions.includes(candidate))return
  suggestions.push(candidate)
 }
 for(const num of candidateNumbers)pushIfFree(`${base}${num}`)
 for(let n=100;n<9999&&suggestions.length<count;n+=17)pushIfFree(`${base}${n}`)
 return suggestions
}

async function resolveIdentifierDuplicate(authEmail,cleanUsername,options){
 if(typeof options.isIdentifierTaken==='function'){
  const takenSet=await options.isIdentifierTaken(authEmail,cleanUsername)
  if(takenSet){
   if(cleanUsername){
    const list=takenSet instanceof Set||Array.isArray(takenSet)?takenSet:[cleanUsername,authEmail]
    return {error:'duplicate_username',suggestions:suggestAvailableUsernames(cleanUsername,list,3)}
   }
   return fail('duplicate_email')
  }
 }
 return null
}

export function normalizePhone10(raw){
 if(typeof raw!=='string')return ''
 const cleaned=toAsciiDigits(raw).trim()
 return phonePattern.test(cleaned)?cleaned:''
}

export function normalizeLicense(raw){
 if(typeof raw!=='string')return ''
 return toAsciiDigits(raw).trim().replace(/\s+/g,'-')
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
   const rawId=toAsciiDigits(id).trim()
   const isEmailInput=rawId.includes('@')
   const cleanUsername=!isEmailInput&&!isTechReg&&isValidUsername(rawId)?normalizeUsername(rawId):''
   const authEmail=isEmailInput?(emailPattern.test(rawId)?rawId.toLowerCase():''):(cleanUsername?usernameToAuthEmail(cleanUsername):'')
   if(admin||!authEmail||typeof name!=='string'||!name.trim()||name.length>100||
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
    cleanLicense=normalizeLicense(licenseNumber)
    if(!licensePattern.test(cleanLicense))return fail('registration')
   }
   // Fail closed if the verified-login DB migration isn't installed.
   await rpc('login_address',{identifier:''})
   // Prevent repeating emails or usernames; recommend numbered alternatives if username repeats.
   const dupId=await resolveIdentifierDuplicate(authEmail,cleanUsername,options)
   if(dupId)return dupId
   // Prevent registering two accounts with the same phone number.
   const taken=await isPhoneTaken(cleanPhone,rpc,options.fallbackPhoneCheck)
   if(taken)return fail('duplicate_phone')
   const meta={
    full_name:name.trim(),
    ...(hasValidWard&&!isTechReg?{ward,pending_farmer_approval:true}:{}),
    phone:cleanPhone,
    ...(cleanTole?{tole:cleanTole}:{}),
    ...(cleanUsername?{username:cleanUsername}:{}),
    ...(isTechReg?{requested_role:'technician',requested_license:cleanLicense}:{})
   }
   const {data,error}=isTechReg
    ?await auth.signUp({email:authEmail,password,options:{data:meta}})
    :await options.accounts.createUser({email:authEmail,password,email_confirm:true,user_metadata:meta,
      app_metadata:{farmer_self_registration:true}})
   if(data?.session)await auth.signOut({scope:'local'})
   if(error){
    let errCode=classifySignUpError(error)
    if(errCode==='registration'&&/Database error saving new user/i.test(String(error.message||''))){
     try{
      if(await isPhoneTaken(cleanPhone,rpc,options.fallbackPhoneCheck))errCode='duplicate_phone'
     }catch{/* Keep original classified error */}
    }
    if(errCode==='duplicate_email'&&cleanUsername){
     const takenList=typeof options.listTakenIdentifiers==='function'?await options.listTakenIdentifiers():[cleanUsername,authEmail]
     return {error:'duplicate_username',suggestions:suggestAvailableUsernames(cleanUsername,takenList,3)}
    }
    return fail(errCode)
   }
   if(requestedRole==='technician'&&data?.user?.id){
    try{
     await rpc('record_signup_technician_application',{
      applicant_id:data.user.id,
      license_number:cleanLicense,
      requested_ward:null
     })
    }catch(err){
     if(!isMissingFunctionError(err))throw err
    }
   }else if(!isTechReg&&data?.user?.id){
    try{
     await rpc('record_signup_farmer_application',{
      applicant_id:data.user.id,
      full_name:name.trim(),
      phone:cleanPhone,
      requested_ward:ward,
      tole:cleanTole||null,
      username:cleanUsername||null
     })
    }catch(err){
     if(!isMissingFunctionError(err))throw err
    }
   }
   return {registered:true,pendingApproval:true,...(cleanUsername?{username:cleanUsername}:{})}
  }
  const rawLoginId=toAsciiDigits(id).trim()
  let email=rawLoginId.includes('@')?rawLoginId.toLowerCase():await rpc('login_address',{identifier:rawLoginId})
  if(!email&&!rawLoginId.includes('@')&&isValidUsername(rawLoginId)){
   email=usernameToAuthEmail(rawLoginId)
  }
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
    grant=await step('direct',{
     actor_id:data.user.id,login_email:data.user.email,verified_id:sessionId(access_token)
    })
   }catch(err){
    await auth.signOut({scope:'local'})
    throw err
   }
   if(grant?.require_otp){
    // Admin signing in through the unified portal still requires email OTP second factor.
    const logout=await auth.signOut({scope:'local'})
    if(logout.error)return fail('unavailable')
    challenge=await step('begin',{actor_id:data.user.id,login_email:data.user.email})
   }else{
    if(grant?.error){
     await auth.signOut({scope:'local'})
     return grant
    }
    return {session:{access_token,refresh_token}}
   }
  }else{
   // Admin login requires email OTP second factor. Destroy the first-factor session before challenging.
   const logout=await auth.signOut({scope:'local'})
   if(logout.error)return fail('unavailable')
   challenge=await step('begin',{actor_id:data.user.id,login_email:data.user.email})
  }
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

// Authenticated Admin/Technician provisioning: creates email-confirmed accounts immediately
// with role, assigned wards, license, and farmer/animal records ready on first sign-in.
export async function adminRegister(body,caller,rpc,options={}){
 if(!caller||!['admin','technician'].includes(caller.role))return fail('denied')
 const {role,identifier,password,confirmPassword,name,nameNe,phone,ward,wards,tole,animals,licenseNumber}=body
 if(role!=='farmer'&&role!=='technician')return fail('registration')
 if(caller.role==='technician'&&role!=='farmer')return fail('denied')
 if(typeof identifier!=='string'||!identifier.trim()||identifier.length>254)return fail('registration')
 const rawId=toAsciiDigits(identifier).trim()
 const isEmailInput=rawId.includes('@')
 const cleanUsername=!isEmailInput&&role==='farmer'&&isValidUsername(rawId)?normalizeUsername(rawId):''
 const id=isEmailInput?(emailPattern.test(rawId)?rawId.toLowerCase():''):(cleanUsername?usernameToAuthEmail(cleanUsername):'')
 if(!id)return fail('registration')
 if(typeof name!=='string'||name.trim().length<2||name.trim().length>100)return fail('registration')
 const cleanName=name.trim()
 const cleanNameNe=typeof nameNe==='string'?nameNe.trim().slice(0,100):''
 if(!isValidRegistrationPassword(password))return fail('weak_password')
 if(confirmPassword!==undefined&&(typeof confirmPassword!=='string'||confirmPassword!==password))return fail('registration')
 const cleanPhone=normalizePhone10(phone)
 if(!cleanPhone)return fail('invalid_phone')

 let cleanWard=null
 let cleanWards=[]
 let cleanTole=''
 let cleanAnimals=[]
 let cleanLicense=''

 if(role==='farmer'){
  if(!Number.isInteger(ward)||ward<1||ward>7)return fail('registration')
  cleanWard=ward
  if(typeof tole!=='string'||!tole.trim()||tole.trim().length>120)return fail('registration')
  cleanTole=tole.trim()
  if(Array.isArray(animals)){
   cleanAnimals=Array.from(new Set(animals.map(a=>String(a||'').trim()).filter(Boolean))).slice(0,50)
  }
 }else{
  if(typeof licenseNumber!=='string')return fail('invalid_license')
  cleanLicense=licenseNumber.trim()
  if(!licensePattern.test(cleanLicense))return fail('invalid_license')
  if(!Array.isArray(wards))return fail('registration')
  cleanWards=Array.from(new Set(wards.filter(w=>Number.isInteger(w)&&w>=1&&w<=7))).sort((a,b)=>a-b)
  if(!cleanWards.length)return fail('registration')
 }

 // Fail closed if verified-login DB functions aren't installed.
 await rpc('login_address',{identifier:''})
 const dupId=await resolveIdentifierDuplicate(id,cleanUsername,options)
 if(dupId)return dupId
 if(await isPhoneTaken(cleanPhone,rpc,options.fallbackPhoneCheck))return fail('duplicate_phone')
 if(role==='technician'&&typeof options.isLicenseTaken==='function'&&await options.isLicenseTaken(cleanLicense)){
  return fail('duplicate_license')
 }

 const meta={
  full_name:cleanName,
  ...(cleanNameNe?{full_name_ne:cleanNameNe}:{}),
  phone:cleanPhone,
  ...(cleanUsername?{username:cleanUsername}:{}),
  ...(role==='farmer'?{ward:cleanWard,tole:cleanTole}:{})
 }
 const {data,error}=await options.accounts.createUser({
  email:id,
  password,
  email_confirm:true,
  user_metadata:meta,
  app_metadata:{
   provisioned_by:caller.id,
   provisioned_role:role
  }
 })
 if(error||!data?.user?.id){
  let errCode=classifySignUpError(error)
  if(errCode==='registration'&&/Database error saving new user/i.test(String(error?.message||''))){
   try{
    if(await isPhoneTaken(cleanPhone,rpc,options.fallbackPhoneCheck))errCode='duplicate_phone'
   }catch{/* keep original classified error */}
  }
  if(errCode==='duplicate_email'&&cleanUsername){
   const takenList=typeof options.listTakenIdentifiers==='function'?await options.listTakenIdentifiers():[cleanUsername,id]
   return {error:'duplicate_username',suggestions:suggestAvailableUsernames(cleanUsername,takenList,3)}
  }
  return fail(errCode)
 }
 try{
  const provisioned=typeof options.provision==='function'
   ?await options.provision({
     userId:data.user.id,
     role,
     name:cleanName,
     nameNe:cleanNameNe,
     phone:cleanPhone,
     username:cleanUsername||null,
     ward:cleanWard,
     wards:cleanWards,
     tole:cleanTole,
     animals:cleanAnimals,
     licenseNumber:cleanLicense,
     createdBy:caller.id
    })
   :{}
  return {
   registered:true,
   instant:true,
   role,
   userId:data.user.id,
   ...(cleanUsername?{username:cleanUsername}:{}),
   ...(provisioned?.farmerId?{farmerId:provisioned.farmerId}:{})
  }
 }catch(err){
  try{await options.accounts.deleteUser?.(data.user.id)}catch{/* best-effort rollback */}
  const msg=String(err?.message||'')
  if(/license/i.test(msg)&&/unique|duplicate/i.test(msg))return fail('duplicate_license')
  if(/phone/i.test(msg)&&/unique|duplicate/i.test(msg))return fail('duplicate_phone')
  if(/username/i.test(msg)&&/unique|duplicate/i.test(msg)&&cleanUsername){
   const takenList=typeof options.listTakenIdentifiers==='function'?await options.listTakenIdentifiers():[cleanUsername,id]
   return {error:'duplicate_username',suggestions:suggestAvailableUsernames(cleanUsername,takenList,3)}
  }
  throw err
 }
}

// Authenticated Admin-only technician editor: updates profile info, wards, license, active status,
// optional email, and optional password immediately in Supabase Auth + public.profiles.
export async function adminUpdateTechnician(body,caller,options={}){
 if(!caller||caller.role!=='admin')return fail('denied')
 const {userId,name,nameNe,phone,email,licenseNumber,wards,active,password,confirmPassword}=body
 if(typeof userId!=='string'||!uuid.test(userId))return fail('registration')
 const target=typeof options.getTargetProfile==='function'?await options.getTargetProfile(userId):null
 if(!target||target.role!=='technician')return fail('denied')

 if(typeof name!=='string'||name.trim().length<2||name.trim().length>100)return fail('registration')
 const cleanName=name.trim()
 const cleanNameNe=typeof nameNe==='string'?nameNe.trim().slice(0,100):''
 const cleanPhone=normalizePhone10(phone)
 if(!cleanPhone)return fail('invalid_phone')

 let cleanEmail=''
 if(email!==undefined&&email!==null&&String(email).trim()!==''){
  const candidate=String(email).trim().toLowerCase()
  if(candidate.length>254||!emailPattern.test(candidate))return fail('registration')
  cleanEmail=candidate
 }

 if(typeof licenseNumber!=='string')return fail('invalid_license')
 const cleanLicense=licenseNumber.trim()
 if(!licensePattern.test(cleanLicense))return fail('invalid_license')

 if(!Array.isArray(wards))return fail('registration')
 const cleanWards=Array.from(new Set(wards.filter(w=>Number.isInteger(w)&&w>=1&&w<=7))).sort((a,b)=>a-b)
 if(!cleanWards.length)return fail('registration')

 const cleanActive=typeof active==='boolean'?active:Boolean(target.is_active??true)

 let newPassword=''
 if(password!==undefined&&password!==null&&String(password).length>0){
  if(!isValidRegistrationPassword(password))return fail('weak_password')
  if(confirmPassword!==undefined&&(typeof confirmPassword!=='string'||confirmPassword!==password))return fail('registration')
  newPassword=password
 }

 if(typeof options.isPhoneTakenByOther==='function'&&await options.isPhoneTakenByOther(cleanPhone,userId)){
  return fail('duplicate_phone')
 }
 if(typeof options.isLicenseTakenByOther==='function'&&await options.isLicenseTakenByOther(cleanLicense,userId)){
  return fail('duplicate_license')
 }

 if(newPassword||cleanEmail){
  const authPatch={}
  if(newPassword)authPatch.password=newPassword
  if(cleanEmail){
   authPatch.email=cleanEmail
   authPatch.email_confirm=true
  }
  const {error:authError}=await options.accounts.updateUserById(userId,authPatch)
  if(authError)return fail(classifySignUpError(authError))
 }

 try{
  if(typeof options.updateProfile==='function'){
   await options.updateProfile(userId,{
    full_name:cleanName,
    full_name_ne:cleanNameNe||null,
    phone:cleanPhone,
    license_number:cleanLicense,
    assigned_wards:cleanWards,
    is_active:cleanActive
   })
  }
 }catch(err){
  const msg=String(err?.message||'')
  if(/license/i.test(msg)&&/unique|duplicate/i.test(msg))return fail('duplicate_license')
  if(/phone/i.test(msg)&&/unique|duplicate/i.test(msg))return fail('duplicate_phone')
  throw err
 }

 return {updated:true,userId,passwordChanged:Boolean(newPassword)}
}

// Authenticated Admin-only farmer editor: updates farmer record, animals, profile info,
// active status, optional email, and optional password immediately in Supabase Auth + DB.
export async function adminUpdateFarmer(body,caller,options={}){
 if(!caller||caller.role!=='admin')return fail('denied')
 const {userId,farmerId,name,nameNe,phone,email,ward,tole,animalDetails,active,password,confirmPassword}=body
 const hasUserId=typeof userId==='string'&&uuid.test(userId)
 const hasFarmerId=typeof farmerId==='string'&&uuid.test(farmerId)
 if(!hasUserId&&!hasFarmerId)return fail('registration')

 let target=null
 if(hasUserId){
  target=typeof options.getTargetProfile==='function'?await options.getTargetProfile(userId):null
  if(!target||target.role!=='farmer')return fail('denied')
 }

 if(typeof name!=='string'||name.trim().length<2||name.trim().length>100)return fail('registration')
 const cleanName=name.trim()
 const cleanNameNe=typeof nameNe==='string'?nameNe.trim().slice(0,100):''
 const cleanPhone=normalizePhone10(phone)
 if(!cleanPhone)return fail('invalid_phone')

 if(!Number.isInteger(ward)||ward<1||ward>7)return fail('registration')
 const cleanTole=typeof tole==='string'?tole.trim().slice(0,120):''

 let cleanEmail=''
 if(email!==undefined&&email!==null&&String(email).trim()!==''){
  if(!hasUserId)return fail('no_account')
  const candidate=String(email).trim().toLowerCase()
  if(candidate.length>254||!emailPattern.test(candidate))return fail('registration')
  cleanEmail=candidate
 }

 let newPassword=''
 if(password!==undefined&&password!==null&&String(password).length>0){
  if(!hasUserId)return fail('no_account')
  if(!isValidRegistrationPassword(password))return fail('weak_password')
  if(confirmPassword!==undefined&&(typeof confirmPassword!=='string'||confirmPassword!==password))return fail('registration')
  newPassword=password
 }

 const cleanActive=typeof active==='boolean'?active:Boolean(target?.is_active??true)

 const cleanAnimals=[]
 if(Array.isArray(animalDetails)){
  const seen=new Set()
  for(const item of animalDetails){
   const tag=String(item?.tag||'').trim()
   if(!tag||seen.has(tag.toLowerCase()))continue
   seen.add(tag.toLowerCase())
   const sp=['cow','buffalo','goat','other'].includes(item?.species)?item.species:'other'
   const breed=typeof item?.breed==='string'?item.breed.trim().slice(0,80):''
   const age=Number.isInteger(item?.ageMonths)&&item.ageMonths>=0?item.ageMonths:null
   cleanAnimals.push({tag,species:sp,breed,ageMonths:age})
  }
 }

 if(typeof options.isPhoneTakenByOther==='function'&&await options.isPhoneTakenByOther(cleanPhone,hasUserId?userId:'',hasFarmerId?farmerId:'')){
  return fail('duplicate_phone')
 }

 if(hasUserId&&(newPassword||cleanEmail)){
  const authPatch={}
  if(newPassword){
   authPatch.password=newPassword
   authPatch.email_confirm=true
  }
  if(cleanEmail){
   authPatch.email=cleanEmail
   authPatch.email_confirm=true
  }
  const {error:authError}=await options.accounts.updateUserById(userId,authPatch)
  if(authError)return fail(classifySignUpError(authError))
 }

 let savedFarmerId=hasFarmerId?farmerId:(target?.farmer_id||null)
 try{
  if(typeof options.updateFarmer==='function'){
   const res=await options.updateFarmer({
    userId:hasUserId?userId:null,
    farmerId:savedFarmerId,
    name:cleanName,
    nameNe:cleanNameNe,
    phone:cleanPhone,
    ward,
    tole:cleanTole,
    animalDetails:cleanAnimals,
    active:cleanActive,
    updatedBy:caller.id
   })
   if(res?.farmerId)savedFarmerId=res.farmerId
  }
 }catch(err){
  const msg=String(err?.message||'')
  if(/phone/i.test(msg)&&/unique|duplicate/i.test(msg))return fail('duplicate_phone')
  if(/tag_no|animal_tag/i.test(msg)&&/unique|duplicate/i.test(msg))return fail('duplicate_tag')
  throw err
 }

 return {updated:true,userId:hasUserId?userId:null,farmerId:savedFarmerId,passwordChanged:Boolean(newPassword)}
}

// Authenticated Admin-only account toggle: deactivates or reactivates any technician or farmer ID.
export async function adminSetUserActive(body,caller,options={}){
 if(!caller||caller.role!=='admin')return fail('denied')
 const {userId,active}=body
 if(typeof userId!=='string'||!uuid.test(userId)||typeof active!=='boolean')return fail('registration')

 const target=typeof options.getTargetProfile==='function'?await options.getTargetProfile(userId):null
 if(!target||(target.role!=='technician'&&target.role!=='farmer'))return fail('denied')

 if(typeof options.setProfileActive==='function'){
  await options.setProfileActive(userId,active)
 }

 if(options.accounts&&typeof options.accounts.updateUserById==='function'){
  try{
   await options.accounts.updateUserById(userId,{ban_duration:active?'none':'876000h'})
  }catch{/* profiles.is_active remains the authoritative access gate */}
 }

 return {updated:true,userId,role:target.role,active}
}
