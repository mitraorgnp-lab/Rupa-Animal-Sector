import {useState} from 'react'
import {KeyRound,Mail,Smartphone} from 'lucide-react'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {Language} from './store'

type Method='email'|'password'|'sms'
export function AccountSignIn({client,lang,children}:{client:SupabaseClient;lang:Language;children:React.ReactNode}){
 const [method,choose]=useState<Method>('email')
 const [phone,setPhone]=useState('')
 const [sent,setSent]=useState(false)
 const [busy,setBusy]=useState(false)
 const [failed,setFailed]=useState(false)
 const ne=lang==='ne'
 const options:Method[]=['email','password']
 if(import.meta.env.VITE_PHONE_OTP==='true')options.push('sms')
 const labels={email:ne?'इमेल कोड':'Email code',password:ne?'पासवर्ड':'Password',sms:ne?'मोबाइल कोड':'SMS code'}
 const icons={email:Mail,password:KeyRound,sms:Smartphone}
 async function login(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  const fields=new FormData(event.currentTarget)
  setBusy(true);setFailed(false)
  try{
   const number=phone.trim()
   const response=method==='password'
    ?await client.auth.signInWithPassword({email:String(fields.get('email')).trim(),password:String(fields.get('password'))})
    :sent?await client.auth.verifyOtp({phone:number,token:String(fields.get('otp')).trim(),type:'sms'})
    :await client.auth.signInWithOtp({phone:number,options:{shouldCreateUser:false}})
   if(response.error)throw response.error
   if(method==='sms')setSent(true)
  }catch{setFailed(true)}finally{setBusy(false)}
 }
 return <>
  <div className="auth-methods" role="tablist" aria-label={ne?'लगइन माध्यम':'Sign-in method'}>
   {options.map(key=>{
    const Icon=icons[key]
    return <button type="button" role="tab" className={'auth-method-tab '+(method===key?'active':'')}
     key={key} disabled={busy} aria-selected={method===key} aria-pressed={method===key}
     onClick={()=>{choose(key);setSent(false);setFailed(false)}}>
     <Icon size={16}/><span>{labels[key]}</span>
    </button>
   })}
  </div>
  {method==='email'?children:<form key={method} className="workspace-form" onSubmit={login}>
   {method==='password'?<>
    <label>{ne?'इमेल ठेगाना':'Email address'}<input name="email" type="email" autoComplete="username" placeholder="name@example.org" required/></label>
    <label>{labels.password}<input name="password" type="password" autoComplete="current-password" placeholder="••••••••" required/></label>
   </>:<>
    <label>{ne?'देशको कोड सहित मोबाइल नम्बर':'Phone with country code'}<input type="tel" required autoComplete="tel" placeholder="+977…" pattern="[+][1-9][0-9]{6,14}" value={phone} disabled={sent||busy} onChange={e=>setPhone(e.target.value)}/></label>
    {sent&&<label>{labels.sms}<input name="otp" inputMode="numeric" autoComplete="one-time-code" required/></label>}
    {sent&&<button type="button" className="secondary" disabled={busy} onClick={()=>setSent(false)}>{ne?'नम्बर बदल्नुहोस्':'Change number or resend'}</button>}
   </>}
   {failed&&<p role="alert" className="workspace-error">{ne?'लगइन हुन सकेन। विवरण जाँच्नुहोस्।':'Sign-in failed. Check your details and try again.'}</p>}
   <button className="primary" disabled={busy}>{busy?'…':method==='sms'&&!sent?(ne?'कोड पठाउनुहोस्':'Send code'):(ne?'कार्यक्षेत्र खोल्नुहोस्':'Sign in to workspace')}</button>
  </form>}
 </>
}
