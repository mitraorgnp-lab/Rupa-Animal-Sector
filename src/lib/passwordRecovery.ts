import {createClient} from '@supabase/supabase-js'
import {checkPasswordStrength,isValidEmail} from './authValidation'

export function createRecovery(project:string,key:string){
 // Recovery credentials must never become a workspace session.
 const auth=createClient(project,key,{auth:{
  storageKey:'rupa-recovery',persistSession:false,detectSessionInUrl:false,autoRefreshToken:false
 }}).auth
 let email=''
 let verifiedId=''
 async function close(scope:'local'|'global'='local'){
  verifiedId=''
  await auth.signOut({scope}).catch(()=>{})
 }
 return {
  async send(address:string){
   email=''
   if(verifiedId)await close()
   const target=address.trim().toLowerCase()
   if(!isValidEmail(target))return 'invalid'
   // Use the project's numeric email template. Never create accounts on this path.
   const {error}=await auth.signInWithOtp({email:target,options:{shouldCreateUser:false}})
   if(error?.status===429)return 'limit'
   if(error&&error.code!=='otp_disabled'&&error.code!=='user_not_found')return 'failed'
   email=target
   return 'sent'
  },
  async verify(input:string){
   const token=input.trim()
   if(!email||!/^\d{6}$/.test(token)||verifiedId)return false
   const {data,error}=await auth.verifyOtp({type:'email',email,token})
   if(error||!data.session||!data.user?.id||data.user.email?.toLowerCase()!==email){
    if(data.session)await close()
    return false
   }
   verifiedId=data.user.id
   return true
  },
  async change(password:string){
   if(!checkPasswordStrength(password).valid)return 'weak'
   if(!verifiedId)return 'expired'
   const {data,error}=await auth.getUser()
   if(error||data.user?.id!==verifiedId||data.user?.email?.toLowerCase()!==email){
    await close()
    return 'expired'
   }
   const update=await auth.updateUser({password})
   if(update.error)return update.error.code==='same_password'?'same':'failed'
   email=''
   await close('global')
   return 'changed'
  }
 }
}
