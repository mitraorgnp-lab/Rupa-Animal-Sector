import {createClient,type VerifyOtpParams} from '@supabase/supabase-js'
import {checkPasswordStrength,isValidEmail} from './authValidation'

// Treat the link as proof only. Never open it or follow its redirect_to parameter.
export function recoveryProof(project:string,email:string,input:string):VerifyOtpParams|null{
 const value=input.trim()
 if(/^\d{6,10}$/.test(value))return {type:'recovery',email,token:value}
 try{
  const url=new URL(value)
  if(url.protocol!=='https:'||url.origin!==new URL(project).origin||url.username||url.password||
     url.pathname!=='/auth/v1/verify'||url.searchParams.get('type')!=='recovery')return null
  const token=url.searchParams.get('token')
  return token&&/^[A-Za-z0-9_-]{20,256}$/.test(token)?{type:'recovery',token_hash:token}:null
 }catch{return null}
}

export function createRecovery(project:string,key:string){
 // Recovery credentials must never become a workspace session.
 const auth=createClient(project,key,{auth:{
  storageKey:'rupa-recovery',persistSession:false,detectSessionInUrl:false,autoRefreshToken:false
 }}).auth
 let email=''
 let verifiedId=''
 async function close(){
  verifiedId=''
  await auth.signOut({scope:'local'}).catch(()=>{})
 }
 return {
  async send(address:string){
   email=''
   if(verifiedId)await close()
   const target=address.trim().toLowerCase()
   if(!isValidEmail(target))return 'invalid'
   const {error}=await auth.resetPasswordForEmail(target)
   if(error)return error.status===429?'limit':'failed'
   email=target
   return 'sent'
  },
  async verify(input:string){
   const proof=recoveryProof(project,email,input)
   if(!email||!proof||verifiedId)return false
   const {data,error}=await auth.verifyOtp(proof)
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
   await close()
   return 'changed'
  }
 }
}
