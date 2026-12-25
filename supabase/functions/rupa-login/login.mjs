import {
 USERNAME_EMAIL_DOMAIN,
 adminRegister,
 adminSetUserActive,
 adminUpdateFarmer,
 adminUpdateTechnician,
 classifyServerError,
 extractLegacyPhone10,
 login,
 normalizeUsername
} from './login-core.mjs'
export {adminRegister,adminSetUserActive,adminUpdateFarmer,adminUpdateTechnician,login}
const clientOptions={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}
const fail=error=>({error})
const escapeLikePattern=value=>String(value??'').replace(/[\\%_]/g,'\\$&')

async function listTakenIdentifiers(db){
 const taken=new Set()
 const suffix='@'+USERNAME_EMAIL_DOMAIN
 try{
  const {data:profs,error:pErr}=await db.from('profiles').select('username').not('username','is',null)
  if(!pErr&&Array.isArray(profs)){
   for(const row of profs){
    const u=normalizeUsername(row.username)
    if(u){taken.add(u);taken.add(u+suffix)}
   }
  }
 }catch{/* username column may not exist on pre-migration DBs */}
 if(db.auth?.admin&&typeof db.auth.admin.listUsers==='function'){
  for(let page=1;page<=50;page++){
   const {data,error}=await db.auth.admin.listUsers({page,perPage:1000})
   if(error)break
   const users=data?.users||[]
   for(const u of users){
    const em=String(u.email||'').trim().toLowerCase()
    if(em){
     taken.add(em)
     if(em.endsWith(suffix))taken.add(em.slice(0,-suffix.length))
    }
    const metaUser=normalizeUsername(u.user_metadata?.username)
    if(metaUser){taken.add(metaUser);taken.add(metaUser+suffix)}
   }
   if(users.length<1000)break
  }
 }
 return taken
}

async function checkIdentifierTaken(db,authEmail,cleanUsername){
 const taken=await listTakenIdentifiers(db)
 const lowerEmail=String(authEmail||'').trim().toLowerCase()
 if(taken.has(lowerEmail)||(cleanUsername&&taken.has(cleanUsername)))return taken
 return null
}

async function fallbackPhoneCheck(db,targetPhone,excludeUserId=''){
 const {data:profiles,error:profileError}=await db.from('profiles').select('id,phone').not('phone','is',null)
 if(profileError)throw profileError
 if(Array.isArray(profiles)&&profiles.some(row=>row.id!==excludeUserId&&extractLegacyPhone10(row.phone)===targetPhone))return true
 for(let page=1;page<=50;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:1000})
  if(error)throw error
  const users=data?.users||[]
  if(users.some(u=>u.id!==excludeUserId&&(extractLegacyPhone10(u.user_metadata?.phone)===targetPhone||extractLegacyPhone10(u.phone)===targetPhone))){
   return true
  }
  if(users.length<1000)break
 }
 return false
}

async function provisionAccount(db,input){
 if(input.role==='technician'){
  const {error}=await db.from('profiles').upsert({
   id:input.userId,
   role:'technician',
   full_name:input.name,
   full_name_ne:input.nameNe||null,
   phone:input.phone,
   license_number:input.licenseNumber,
   assigned_wards:input.wards,
   farmer_id:null,
   is_active:true
  },{onConflict:'id'})
  if(error)throw error
  return {}
 }
 const {data:farm,error:farmError}=await db.from('farmers').insert({
  full_name:input.name,
  full_name_ne:input.nameNe||null,
  ward_no:input.ward,
  tole:input.tole,
  phone:input.phone,
  created_by:input.createdBy
 }).select('id').single()
 if(farmError)throw farmError
 for(const tag of input.animals||[]){
  await db.from('animals').insert({farmer_id:farm.id,tag_no:tag,species:'other',species_pending:true})
 }
 const baseFarmerProfile={
  id:input.userId,
  role:'farmer',
  full_name:input.name,
  full_name_ne:input.nameNe||null,
  phone:input.phone,
  farmer_id:farm.id,
  is_active:true
 }
 const {error:profileError}=await db.from('profiles').upsert(
  input.username?{...baseFarmerProfile,username:input.username}:baseFarmerProfile,
  {onConflict:'id'}
 )
 if(profileError){
  if(input.username&&/username|column/i.test(String(profileError.message||''))){
   const {error:retryErr}=await db.from('profiles').upsert(baseFarmerProfile,{onConflict:'id'})
   if(retryErr)throw retryErr
  }else{
   throw profileError
  }
 }
 return {farmerId:farm.id}
}

async function updateFarmerRecords(db,input){
 let fid=input.farmerId
 if(fid){
  const {error}=await db.from('farmers').update({
   full_name:input.name,
   full_name_ne:input.nameNe||null,
   phone:input.phone,
   ward_no:input.ward,
   tole:input.tole||null
  }).eq('id',fid)
  if(error)throw error
 }else{
  const {data:farm,error}=await db.from('farmers').insert({
   full_name:input.name,
   full_name_ne:input.nameNe||null,
   phone:input.phone,
   ward_no:input.ward,
   tole:input.tole||null,
   created_by:input.updatedBy
  }).select('id').single()
  if(error)throw error
  fid=farm.id
 }
 for(const animal of input.animalDetails||[]){
  const {data:existing}=await db.from('animals').select('id').eq('farmer_id',fid).ilike('tag_no',escapeLikePattern(animal.tag)).maybeSingle()
  if(existing?.id){
   const {error:updErr}=await db.from('animals').update({
    species:animal.species,
    breed:animal.breed||null,
    age_months:animal.ageMonths,
    species_pending:false
   }).eq('id',existing.id)
   if(updErr)throw updErr
  }else{
   const {error:insErr}=await db.from('animals').insert({
    farmer_id:fid,
    tag_no:animal.tag,
    species:animal.species,
    breed:animal.breed||null,
    age_months:animal.ageMonths,
    species_pending:false
   })
   if(insErr)throw insErr
  }
 }
 if(input.userId){
  const {error:profErr}=await db.from('profiles').update({
   full_name:input.name,
   full_name_ne:input.nameNe||null,
   phone:input.phone,
   farmer_id:fid,
   is_active:input.active
  }).eq('id',input.userId).eq('role','farmer')
  if(profErr)throw profErr
 }
 return {farmerId:fid}
}

// Public pre-login entry point + verified staff provisioning. Never pass caller headers to the service client.
export async function handle(request,createClient,env){
 const reply=(result,status)=>Response.json(result,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/json')
  return reply(fail('denied'),403)
 try{
  const raw=await request.text()
  if(raw.length>8192)return reply(fail('denied'),413)
  const {portal,body,nonce,callerAuth}=JSON.parse(raw)
  if(!['admin','common'].includes(portal)||!body||typeof body.action!=='string')return reply(fail('denied'),400)
  const url=env.get('SUPABASE_URL')
  const key=JSON.parse(env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}')?.default||env.get('SUPABASE_ANON_KEY')
  const secret=JSON.parse(env.get('SUPABASE_SECRET_KEYS')||'{}')?.default||env.get('SUPABASE_SERVICE_ROLE_KEY')
  if(!url||!key||!secret)return reply(fail('unavailable'),503)
  const db=createClient(url,secret,clientOptions)
  const rpc=async(name,args)=>{
   const {data,error}=await db.rpc(name,args)
   if(error)throw error
   return data
  }
  if(body.action==='admin_register'||body.action==='admin_update_technician'||body.action==='admin_update_farmer'||body.action==='admin_set_user_active'){
   if(typeof callerAuth!=='string'||!callerAuth.startsWith('Bearer '))return reply(fail('denied'),403)
   const callerClient=createClient(url,key,{...clientOptions,global:{headers:{Authorization:callerAuth}}})
   const {data:userData,error:userErr}=await callerClient.auth.getUser()
   const {data:callerRole,error:roleErr}=await callerClient.rpc('current_user_role')
   if(userErr||!userData?.user?.id||roleErr||!['admin','technician'].includes(callerRole)){
    return reply(fail('denied'),403)
   }
   if(portal==='admin'&&callerRole!=='admin')return reply(fail('denied'),403)
   if(body.action==='admin_set_user_active'){
    if(callerRole!=='admin')return reply(fail('denied'),403)
    const result=await adminSetUserActive(body,{id:userData.user.id,role:callerRole},{
     accounts:db.auth?.admin,
     getTargetProfile:async targetId=>{
      const {data:row,error:profErr}=await db.from('profiles').select('id,role,is_active').eq('id',targetId).maybeSingle()
      if(profErr)throw profErr
      return row
     },
     setProfileActive:async(targetId,nextActive)=>{
      const {error:updErr}=await db.from('profiles').update({is_active:nextActive}).eq('id',targetId).in('role',['technician','farmer'])
      if(updErr)throw updErr
     }
    })
    return reply(result,result.error?(result.error==='denied'?403:result.error==='cooldown'?429:400):200)
   }
   if(body.action==='admin_update_farmer'){
    if(callerRole!=='admin')return reply(fail('denied'),403)
    const result=await adminUpdateFarmer(body,{id:userData.user.id,role:callerRole},{
     accounts:db.auth?.admin,
     getTargetProfile:async targetId=>{
      const {data:row,error:profErr}=await db.from('profiles').select('id,role,is_active,farmer_id').eq('id',targetId).maybeSingle()
      if(profErr)throw profErr
      return row
     },
     isPhoneTakenByOther:async(phone,excludeUserId,excludeFarmerId)=>{
      if(await fallbackPhoneCheck(db,phone,excludeUserId))return true
      const {data:farms,error:fErr}=await db.from('farmers').select('id,phone').not('phone','is',null)
      if(fErr)throw fErr
      return Array.isArray(farms)&&farms.some(row=>row.id!==excludeFarmerId&&extractLegacyPhone10(row.phone)===phone)
     },
     updateFarmer:input=>updateFarmerRecords(db,input)
    })
    return reply(result,result.error?(result.error==='denied'?403:result.error==='cooldown'?429:400):200)
   }
   if(body.action==='admin_update_technician'){
    if(callerRole!=='admin')return reply(fail('denied'),403)
    const result=await adminUpdateTechnician(body,{id:userData.user.id,role:callerRole},{
     accounts:db.auth?.admin,
     getTargetProfile:async targetId=>{
      const {data:row,error:profErr}=await db.from('profiles').select('id,role,is_active').eq('id',targetId).maybeSingle()
      if(profErr)throw profErr
      return row
     },
     isPhoneTakenByOther:(phone,excludeId)=>fallbackPhoneCheck(db,phone,excludeId),
     isLicenseTakenByOther:async(lic,excludeId)=>{
      const {data:rows,error:licErr}=await db.from('profiles').select('id').ilike('license_number',escapeLikePattern(lic)).neq('id',excludeId).limit(1)
      if(licErr)throw licErr
      return Boolean(rows&&rows.length>0)
     },
     updateProfile:async(targetId,patch)=>{
      const {error:updErr}=await db.from('profiles').update(patch).eq('id',targetId).eq('role','technician')
      if(updErr)throw updErr
     }
    })
    return reply(result,result.error?(result.error==='denied'?403:result.error==='cooldown'?429:400):200)
   }
   const result=await adminRegister(body,{id:userData.user.id,role:callerRole},rpc,{
    fallbackPhoneCheck:phone=>fallbackPhoneCheck(db,phone),
    isIdentifierTaken:(email,uname)=>checkIdentifierTaken(db,email,uname),
    listTakenIdentifiers:()=>listTakenIdentifiers(db),
    isLicenseTaken:async lic=>{
     const {data:rows,error:licErr}=await db.from('profiles').select('id').ilike('license_number',escapeLikePattern(lic)).limit(1)
     if(licErr)throw licErr
     return Boolean(rows&&rows.length>0)
    },
    accounts:db.auth?.admin,
    provision:input=>provisionAccount(db,input)
   })
   return reply(result,result.error?(result.error==='denied'?403:result.error==='cooldown'?429:400):200)
  }
  const auth=createClient(url,key,clientOptions).auth
  const result=await login(body,portal==='admin',nonce,auth,rpc,{
   fallbackPhoneCheck:phone=>fallbackPhoneCheck(db,phone),
   isIdentifierTaken:(email,uname)=>checkIdentifierTaken(db,email,uname),
   listTakenIdentifiers:()=>listTakenIdentifiers(db),
   accounts:db.auth?.admin
  })
  return reply(result,result.error?(result.error==='cooldown'?429:400):200)
 }catch(error){
  // Never log bodies, tokens or provider messages.
  console.error('Rupa login failed',error?.code||'unavailable')
  return reply({error:'unavailable',reason:classifyServerError(error)},503)
 }
}
