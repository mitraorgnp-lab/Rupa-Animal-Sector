import {useEffect,useState} from 'react'
import {KeyRound} from 'lucide-react'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {LoginFormValues,RegistrationFieldErrors,RegistrationFormValues} from '../lib/authValidation'
import {LoginForm} from './LoginForm'
import {RegisterForm} from './RegisterForm'
import type {Language} from './store'

export type AuthViewMode='login'|'register'|'verify'

export function AccountSignIn({
 client,
 lang,
 admin,
 initialMode='login'
}:{
 client:SupabaseClient|null
 lang:Language
 admin:boolean
 initialMode?:AuthViewMode
}){
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [mode,setMode]=useState<AuthViewMode>(admin&&initialMode==='register'?'login':initialMode)
 const [identifier,setIdentifier]=useState('')
 const [otpCode,setOtpCode]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [fieldErrors,setFieldErrors]=useState<RegistrationFieldErrors>({})
 const [message,setMessage]=useState('')
 const [seconds,setSeconds]=useState(0)

 useEffect(()=>{
  if(seconds<=0)return
  const timer=window.setTimeout(()=>setSeconds(s=>s-1),1000)
  return()=>clearTimeout(timer)
 },[seconds])

 const errors:Record<string,string>={
  credentials:tr('Invalid email/username or password, or your email has not been confirmed yet.','इमेल/आईडी वा पासवर्ड मिलेन, वा तपाईंको इमेल अझै पुष्टि भएको छैन।'),
  registration:tr('Could not complete registration. Check your details, email, and password.','दर्ता पूरा हुन सकेन। आफ्नो विवरण, इमेल र पासवर्ड जाँच्नुहोस्।'),
  duplicate_phone:tr('This phone number is already registered to another account. Each phone number can register only one account.','यो मोबाइल नम्बरबाट पहिले नै अर्को खाता दर्ता भइसकेको छ। एउटा फोन नम्बरबाट एउटा मात्र खाता दर्ता गर्न मिल्छ।'),
  invalid_phone:tr('Phone number must be exactly 10 digits (one number only, no spaces or country code).','फोन नम्बर ठीक १० अङ्कको एउटा मात्र नम्बर हुनुपर्छ (खाली ठाउँ वा देश कोड नराख्नुहोस्)।'),
  duplicate_email:tr('This email address is already registered. Please log in instead.','यो इमेल ठेगानाबाट पहिले नै खाता दर्ता भइसकेको छ। कृपया लगइन गर्नुहोस्।'),
  weak_password:tr('Password must be at least 8 characters and include both letters and numbers.','पासवर्ड अक्षर र अङ्कसहित कम्तीमा ८ अक्षरको हुनुपर्छ।'),
  signup_disabled:tr('New account registration is currently disabled in the backend configuration.','नयाँ खाता दर्ता हाल ब्याकएन्ड सेटिङमा बन्द छ।'),
  cooldown:tr('Please wait at least a minute before requesting another code.','अर्को कोड माग्न कम्तीमा एक मिनेट पर्खनुहोस्।'),
  delivery:tr('Verification or confirmation email could not be sent. Check SMTP settings and try again later.','प्रमाणीकरण इमेल पठाउन सकिएन। SMTP सेटिङ जाँची केही समयपछि प्रयास गर्नुहोस्।'),
  code:tr('Incorrect or expired verification code. Check your latest email.','कोड गलत छ वा म्याद सकियो। पछिल्लो इमेल हेर्नुहोस्।'),
  expired:tr('Verification session expired. Please log in again.','प्रमाणीकरणको म्याद सकियो। कृपया फेरि लगइन गर्नुहोस्।'),
  limit:tr('Too many attempts. Wait one minute and log in again.','धेरै प्रयास भयो। एक मिनेटपछि फेरि लगइन गर्नुहोस्।'),
  unavailable:tr('Authentication service is currently unavailable. Check your connection or backend configuration.','प्रमाणीकरण सेवा उपलब्ध छैन। इन्टरनेट वा सर्भर सेटअप जाँच्नुहोस्।')
 }
 const unavailableReasons:Record<string,string>={
  missing_env:tr(
   'Authentication backend keys are missing on the server. Add VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables and redeploy.',
   'सर्भरमा प्रमाणीकरण कुञ्जीहरू सेट गरिएका छैनन्। Vercel Environment Variables मा VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY र SUPABASE_SERVICE_ROLE_KEY राखी पुन: डिप्लोइ गर्नुहोस्।'
  ),
  missing_migration:tr(
   'Database authentication functions are not installed yet. Run supabase/verified-login.sql in the Supabase SQL Editor.',
   'डाटाबेस प्रमाणीकरण फङ्सन स्थापना भएको छैन। Supabase SQL Editor मा supabase/verified-login.sql चलाउनुहोस्।'
  ),
  invalid_key:tr(
   'Server Supabase key was rejected. Ensure SUPABASE_SERVICE_ROLE_KEY uses the Service Role / Secret key (not the publishable key) and redeploy.',
   'सर्भर Supabase कुञ्जी अस्वीकृत भयो। SUPABASE_SERVICE_ROLE_KEY मा Service Role / Secret कुञ्जी राखिएको सुनिश्चित गरी पुन: डिप्लोइ गर्नुहोस्।'
  )
 }

 function switchMode(next:AuthViewMode){
  setError('')
  setFieldErrors({})
  setMessage('')
  setOtpCode('')
  setMode(next)
 }

 async function postAuth(payload:Record<string,unknown>){
  if(busy)return
  setBusy(true);setError('');setFieldErrors({});setMessage('')
  try{
   const response=await fetch(admin?'/api/admin':'/api/auth',{
    method:'POST',
    headers:{'Content-Type':'application/json','X-Rupa-Login':'1'},
    body:JSON.stringify(payload)
   })
   const result=await response.json()
   if(result.error){
    if(['expired','limit'].includes(result.error))setMode('login')
    if(result.error==='cooldown')setSeconds(60)
    const missingList=result.error==='unavailable'&&result.reason==='missing_env'&&Array.isArray(result.missing)
     ?result.missing.filter((v:unknown)=>typeof v==='string').join(', ')
     :''
    const msg=missingList
     ?tr(
      `Missing Vercel server environment variable(s): ${missingList}. Add them in Vercel Project Settings → Environment Variables and redeploy.`,
      `Vercel सर्भरमा आवश्यक Environment Variable(s) छैनन्: ${missingList}। Vercel Settings → Environment Variables मा थपेर पुन: डिप्लोइ गर्नुहोस्।`
     )
     :result.error==='unavailable'&&typeof result.reason==='string'
     ?(unavailableReasons[result.reason]||errors.unavailable)
     :(errors[result.error]||errors.unavailable)
    setError(msg)
    if(result.error==='duplicate_phone'||result.error==='invalid_phone'){
     setFieldErrors({phone:msg})
    }
   }else if(result.registered){
    const techSubmitted=payload.requestedRole==='technician'
    setIdentifier(String(payload.identifier||''))
    setMode('login')
    setMessage(techSubmitted
     ?tr('Registration submitted! Confirm your email via the link sent to your inbox, then log in. Technician license access activates once verified by Administration.','दर्ता सफल भयो! इमेलमा पठाइएको लिङ्कबाट पुष्टि गरी लगइन गर्नुहोस्। प्रशासनबाट लाइसेन्स जाँच भएपछि प्राविधिक अधिकार सक्रिय हुनेछ।')
     :tr('Account created! Check your email for a confirmation link, then log in with your password.','खाता दर्ता भयो! इमेलमा आएको लिङ्कबाट पुष्टि गरी पासवर्डले लगइन गर्नुहोस्।'))
   }else if(result.sent){
    setMode('verify')
    setOtpCode('')
    setSeconds(60)
    setMessage(tr('A 6-digit verification code was sent to your registered email.','तपाईंको दर्ता इमेलमा ६ अङ्कको प्रमाणीकरण कोड पठाइयो।'))
   }else if(result.session){
    if(!client){
     setError(errors.unavailable)
     return
    }
    const {error:sessionError}=await client.auth.setSession(result.session)
    if(sessionError)setError(errors.unavailable)
   }else if(payload.action==='cancel'){
    switchMode('login')
   }else{
    setError(errors.unavailable)
   }
  }catch{
   setError(errors.unavailable)
  }finally{
   setBusy(false)
  }
 }

 async function handleLogin(values:LoginFormValues){
  setIdentifier(values.identifier)
  await postAuth({
   action:'login',
   identifier:values.identifier,
   password:values.password
  })
 }

 async function handleRegister(values:RegistrationFormValues){
  await postAuth({
   action:'register',
   name:values.fullName,
   identifier:values.email,
   phone:values.phone,
   ward:values.role==='farmer'?Number(values.ward):undefined,
   tole:values.tole,
   requestedRole:values.role,
   password:values.password,
   confirmPassword:values.confirmPassword,
   licenseNumber:values.role==='technician'?values.licenseNumber:undefined
  })
 }

 if(mode==='verify'){
  return <div className="portal-form-shell">
   <div className="portal-form-header">
    <h2>{tr('Verify Email Code','इमेल कोड प्रमाणित गर्नुहोस्')}</h2>
    <p className="portal-form-subtitle">
     {tr('Enter the 6-digit verification code sent to your email within 5 minutes.','५ मिनेटभित्र आफ्नो इमेलमा आएको ६ अङ्कको कोड राख्नुहोस्।')}
    </p>
   </div>
   {error&&<div className="portal-alert portal-alert-error" role="alert">{error}</div>}
   {message&&<div className="portal-alert portal-alert-success" role="status">{message}</div>}
   <form className="portal-form" onSubmit={e=>{e.preventDefault();if(/^\d{6}$/.test(otpCode))void postAuth({action:'verify',code:otpCode})}}>
    <div className="portal-field">
     <label htmlFor="verify-otp-code">{tr('6-Digit Verification Code','६ अङ्कको प्रमाणीकरण कोड')}</label>
     <input
      id="verify-otp-code"
      name="code"
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      required
      disabled={busy}
      placeholder="000000"
      value={otpCode}
      onChange={e=>setOtpCode(e.target.value.replace(/\D/g,'').slice(0,6))}
     />
    </div>
    <button type="submit" className="portal-submit-btn" disabled={busy||otpCode.length!==6}>
     <KeyRound size={18}/>
     <span>{busy?tr('Verifying…','प्रमाणित हुँदैछ…'):tr('Verify & Sign In','प्रमाणित गरी प्रवेश गर्नुहोस्')}</span>
    </button>
    <div className="portal-verify-actions">
     <button type="button" className="secondary" disabled={busy||seconds>0} onClick={()=>void postAuth({action:'resend'})}>
      {tr('Resend code','कोड फेरि पठाउनुहोस्')}{seconds>0?` (${seconds}s)`:''}
     </button>
     <button type="button" className="secondary" disabled={busy} onClick={()=>void postAuth({action:'cancel'})}>
      {tr('Back to Login','लगइनमा फर्कनुहोस्')}
     </button>
    </div>
   </form>
  </div>
 }

 if(mode==='register'&&!admin){
  return <RegisterForm
   lang={lang}
   busy={busy}
   serverError={error}
   serverFieldErrors={fieldErrors}
   onClearServerFieldError={field=>setFieldErrors(prev=>({...prev,[field]:undefined}))}
   onSubmit={handleRegister}
   onSwitchToLogin={()=>switchMode('login')}
  />
 }

 return <LoginForm
  lang={lang}
  admin={admin}
  busy={busy}
  initialIdentifier={identifier}
  serverError={error}
  serverMessage={message}
  onSubmit={handleLogin}
  onSwitchToRegister={admin?undefined:()=>switchMode('register')}
 />
}
