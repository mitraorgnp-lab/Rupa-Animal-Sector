import {useEffect,useState} from 'react'
import {KeyRound,Mail} from 'lucide-react'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {Language} from './store'

export function AccountSignIn({client,lang,admin}:{client:SupabaseClient;lang:Language;admin:boolean}){
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [mode,setMode]=useState<'login'|'register'|'verify'>('login')
 const [identifier,setIdentifier]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')
 const [seconds,setSeconds]=useState(0)
 const register=mode==='register',verify=mode==='verify'
 useEffect(()=>{
  if(seconds<=0)return
  const timer=window.setTimeout(()=>setSeconds(s=>s-1),1000)
  return()=>clearTimeout(timer)
 },[seconds])
 const errors:Record<string,string>={
  credentials:tr('Check your ID or email and password, and confirm your email before signing in.','आईडी वा इमेल र पासवर्ड जाँच्नुहोस् र इमेल पुष्टि गर्नुहोस्।'),
  registration:tr('Could not register. Check your details and password.','दर्ता गर्न सकिएन। विवरण र पासवर्ड जाँच्नुहोस्।'),
  cooldown:tr('Please wait at least a minute before trying again.','फेरि प्रयास गर्न कम्तीमा एक मिनेट पर्खनुहोस्।'),
  delivery:tr('Email could not be sent. Try again later.','इमेल पठाउन सकिएन। पछि फेरि प्रयास गर्नुहोस्।'),
  code:tr('Incorrect or expired code. Check the latest email.','कोड गलत छ वा म्याद सकियो। पछिल्लो इमेल हेर्नुहोस्।'),
  expired:tr('Verification expired. Sign in again.','प्रमाणीकरणको म्याद सकियो। फेरि लगइन गर्नुहोस्।'),
  limit:tr('Too many attempts. Wait a minute and sign in again.','धेरै प्रयास भयो। एक मिनेटपछि फेरि लगइन गर्नुहोस्।'),
  unavailable:tr('Sign-in is unavailable. Check your connection or contact the service office.','लगइन उपलब्ध छैन। इन्टरनेट जाँच्नुहोस् वा सेवा कार्यालयमा सम्पर्क गर्नुहोस्।')
 }
 function change(next:typeof mode){
  setError('');setMessage('');setMode(next)
 }
 async function send(action:string,form?:HTMLFormElement){
  if(busy)return
  setBusy(true);setError('');setMessage('')
  const fields=form?Object.fromEntries(new FormData(form)):{}
  if(action==='verify'&&form)form.reset()
  try{
   const response=await fetch(admin?'/api/admin':'/api/auth',{
    method:'POST',headers:{'Content-Type':'application/json','X-Rupa-Login':'1'},
    body:JSON.stringify({...fields,action,ward:register?Number(fields.ward):undefined})
   })
   const result=await response.json()
   if(result.error){
    if(['expired','limit'].includes(result.error))setMode('login')
    if(result.error==='cooldown')setSeconds(60)
    setError(errors[result.error]||errors.unavailable)
   }else if(result.registered){
    change('login')
    setMessage(tr('Check your email for a confirmation link, then sign in with your password.','इमेलमा आएको लिङ्कबाट पुष्टि गरी पासवर्डले लगइन गर्नुहोस्।'))
   }else if(result.sent){
    change('verify');setSeconds(60)
    setMessage(tr('A code was sent to your registered email.','दर्ता भएको इमेलमा कोड पठाइयो।'))
   }else if(result.session){
    const {error}=await client.auth.setSession(result.session)
    if(error)setError(errors.unavailable)
   }else if(action==='cancel')change('login')
   else setError(errors.unavailable)
  }catch{setError(errors.unavailable)}
  finally{setBusy(false)}
 }
 return <>
  <h2>{verify?tr('Check your email','इमेल जाँच्नुहोस्'):register?tr('Create a farmer account','किसान खाता खोल्नुहोस्'):admin?tr('Administrator sign-in','प्रशासक लगइन'):tr('Sign in to your workspace','आफ्नो कार्यक्षेत्रमा लगइन गर्नुहोस्')}</h2>
  <p className="auth-subtitle">{verify?tr('Enter the six-digit code within 5 minutes. You have up to 5 attempts.','५ मिनेटभित्र ६ अङ्कको कोड राख्नुहोस्। ५ पटकसम्म प्रयास गर्न सकिन्छ।'):register?tr('Use an email you can open to confirm your account.','खाता पुष्टि गर्न आफूले प्रयोग गर्ने इमेल राख्नुहोस्।'):tr('Enter your credentials to receive a verification code by email.','इमेलमा प्रमाणीकरण कोड पाउन आफ्नो विवरण राख्नुहोस्।')}</p>
  <form key={mode} className="workspace-form" onSubmit={e=>{e.preventDefault();void send(mode,e.currentTarget)}}>
   {verify?<label>{tr('Email code','इमेल कोड')}<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required placeholder="000000"/></label>:<>
    {register&&<>
     <label>{tr('Full name','पूरा नाम')}<input name="name" autoComplete="name" maxLength={100} required/></label>
     <label>{tr('Ward','वडा')}<select name="ward" required defaultValue=""><option value="">{tr('Choose ward','वडा छान्नुहोस्')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n}>{n}</option>)}</select></label>
    </>}
    <label>{register?tr('Email','इमेल'):tr('Registered ID or email','दर्ता भएको आईडी वा इमेल')}<input name="identifier" type={register?'email':'text'} autoComplete="username" autoCapitalize="none" required maxLength={254} value={identifier} onChange={e=>setIdentifier(e.target.value)}/></label>
    <label>{tr('Password','पासवर्ड')}<input name="password" type="password" required minLength={register?12:1} autoComplete={register?'new-password':'current-password'}/>{register&&<small>{tr('At least 12 characters, up to 72 bytes.','कम्तीमा १२ अक्षर, बढीमा ७२ बाइट।')}</small>}</label>
   </>}
   {error&&<p role="alert" className="workspace-error">{error}</p>}
   {message&&<p role="status" className="workspace-success">{message}</p>}
   <button className="primary" disabled={busy}>{verify?<KeyRound size={17}/>:<Mail size={17}/>}{busy?tr('Please wait…','पर्खनुहोस्…'):verify?tr('Verify and sign in','प्रमाणित गरी प्रवेश गर्नुहोस्'):register?tr('Create account','खाता खोल्नुहोस्'):tr('Send email code','इमेल कोड पठाउनुहोस्')}</button>
   {verify&&<button className="secondary" type="button" disabled={busy||seconds>0} onClick={()=>void send('resend')}>{tr('Resend code','कोड फेरि पठाउनुहोस्')}{seconds>0?' ('+seconds+'s)':''}</button>}
   {(verify||!admin)&&<button className="secondary" type="button" disabled={busy} onClick={()=>verify?void send('cancel'):change(register?'login':'register')}>{register||verify?tr('Back to sign-in','लगइनमा फर्कनुहोस्'):tr('Create a farmer account','किसान खाता खोल्नुहोस्')}</button>}
  </form>
 </>
}
