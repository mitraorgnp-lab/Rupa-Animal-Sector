// Run only on a trusted operator's machine. No stored or predetermined passwords.
import {randomBytes} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'

const {VITE_SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:secret,VITE_SUPABASE_PUBLISHABLE_KEY:key}=process.env
const [farmer,technician,wardInput]=process.argv.slice(2)
const ward=Number(wardInput)
if(!url||!secret||!key)throw new Error('Set the three Supabase settings in .env.phase1.local first.')
if(![farmer,technician].every(v=>/^[^@\s]+@[^@\s]+$/.test(v))||farmer.toLowerCase()===technician.toLowerCase()||
 !Number.isInteger(ward)||ward<1||ward>7)throw new Error('Pass distinct farmer and technician emails and a ward (1–7).')
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}
const db=createClient(url,secret,opts)
const mail=createClient(url,key,opts)
const {error:missing}=await db.rpc('login_address',{identifier:''})
if(missing)throw new Error('Server key invalid or verified-login.sql missing. No accounts created.')
for(const [email,role] of [[farmer,'farmer'],[technician,'technician']]){
 const password=randomBytes(20).toString('base64url')+'!5aA'
 const {data:{user},error}=await db.auth.admin.createUser({
  email,password,email_confirm:false,user_metadata:{full_name:'Test '+role,ward}
 })
 if(error||!user){
  console.error(role,'not created. Existing accounts are never reset.',error?.code)
  process.exitCode=1
  continue
 }
 const license='TEST-'+user.id.slice(0,12)
 console.log(role,email,'ID',user.id,'Password (shown once)',password)
 if(role==='technician'){
  const {error:failed}=await db.from('profiles').update({
   role,assigned_wards:[ward],license_number:license
  }).eq('id',user.id).eq('role','farmer').eq('is_super_admin',false).select('id').single()
  if(failed){
   console.error('Profile promotion failed. Check the account before sending confirmation.')
   process.exitCode=1
   continue
  }
  console.log('Test license',license)
 }
 const {error:sendError}=await mail.auth.resend({type:'signup',email})
 if(sendError){
  console.error(role,'confirmation could not be sent. Resend it in Supabase Auth.',sendError.code)
  process.exitCode=1
 }
}
