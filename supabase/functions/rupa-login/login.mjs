import {adminRegister,adminUpdateTechnician,classifyServerError,extractLegacyPhone10,login} from './login-core.mjs'
export {adminRegister,adminUpdateTechnician,login}
const clientOptions={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}
const fail=error=>({error})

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
 const {error:profileError}=await db.from('profiles').upsert({
  id:input.userId,
  role:'farmer',
  full_name:input.name,
  full_name_ne:input.nameNe||null,
  phone:input.phone,
  farmer_id:farm.id,
  is_active:true
 },{onConflict:'id'})
 if(profileError)throw profileError
 return {farmerId:farm.id}
}

// Public pre-login entry point + verified staff provisioning. Never pass caller headers to the service client.
export async function handle(request,createClient,env){
 const reply=(result,status)=>Response.json(result,{status,headers:{'Cache-Control':'private, no-store'}})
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
  if(body.action==='admin_register'||body.action==='admin_update_technician'){
   if(typeof callerAuth!=='string'||!callerAuth.startsWith('Bearer '))return reply(fail('denied'),403)
   const callerClient=createClient(url,key,{...clientOptions,global:{headers:{Authorization:callerAuth}}})
   const {data:userData,error:userErr}=await callerClient.auth.getUser()
   const {data:callerRole,error:roleErr}=await callerClient.rpc('current_user_role')
   if(userErr||!userData?.user?.id||roleErr||!['admin','technician'].includes(callerRole)){
    return reply(fail('denied'),403)
   }
   if(portal==='admin'&&callerRole!=='admin')return reply(fail('denied'),403)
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
      const {data:rows,error:licErr}=await db.from('profiles').select('id').ilike('license_number',lic).neq('id',excludeId).limit(1)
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
    isLicenseTaken:async lic=>{
     const {data:rows,error:licErr}=await db.from('profiles').select('id').ilike('license_number',lic).limit(1)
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
   accounts:db.auth?.admin
  })
  return reply(result,result.error?(result.error==='cooldown'?429:400):200)
 }catch(error){
  // Never log bodies, tokens or provider messages.
  console.error('Rupa login failed',error?.code||'unavailable')
  return reply({error:'unavailable',reason:classifyServerError(error)},503)
 }
}
