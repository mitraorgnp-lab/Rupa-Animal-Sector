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
 const [usernameSuggestions,setUsernameSuggestions]=useState<string[]>([])
 const [message,setMessage]=useState('')
 const [seconds,setSeconds]=useState(0)

 useEffect(()=>{
  if(seconds<=0)return
  const timer=window.setTimeout(()=>setSeconds(s=>s-1),1000)
  return()=>clearTimeout(timer)
 },[seconds])

 const errors:Record<string,string>={
  credentials:tr('Check your email or registered ID and password.','इमेल वा दर्ता आईडी र पासवर्ड जाँच्नुहोस्।'),
  pending_approval:tr('Your registration is awaiting approval. Farmer accounts are approved by any technician assigned to your ward; technician accounts are approved by Administration.','तपाईंको खाता स्वीकृतिको प्रतीक्षामा छ। किसान खाता तपाईंको वडाको कुनै पनि प्राविधिकले र प्राविधिक खाता प्रशासनले स्वीकृत गरेपछि लगइन गर्न मिल्छ।'),
  rejected_approval:tr('Your registration request was declined. Please contact your ward technician or the Livestock Section.','तपाईंको दर्ता अनुरोध अस्वीकृत भयो। कृपया आफ्नो वडा प्राविधिक वा पशु सेवा शाखामा सम्पर्क गर्नुहोस्।'),
  confirmation:tr('This account still needs email confirmation. Open the confirmation email and then return here to sign in.','यो खाताको इमेल पुष्टि गर्न बाँकी छ। इमेलबाट पुष्टि गरेर यहाँ फर्की लगइन गर्नुहोस्।'),
  registration:tr('Could not complete registration. Check your details, email, and password.','दर्ता पूरा हुन सकेन। आफ्नो विवरण, इमेल र पासवर्ड जाँच्नुहोस्।'),
  duplicate_phone:tr('This phone number is already registered to another account. Each phone number can register only one account.','यो मोबाइल नम्बरबाट पहिले नै अर्को खाता दर्ता भइसकेको छ। एउटा फोन नम्बरबाट एउटा मात्र खाता दर्ता गर्न मिल्छ।'),
  invalid_phone:tr('Phone number must be exactly 10 digits (one number only, no spaces or country code).','फोन नम्बर ठीक १० अङ्कको एउटा मात्र नम्बर हुनुपर्छ (खाली ठाउँ वा देश कोड नराख्नुहोस्)।'),
  duplicate_email:tr('This email address is already registered. Please use another email or log in.','यो इमेल ठेगानाबाट पहिले नै खाता दर्ता भइसकेको छ। अर्को इमेल प्रयोग गर्नुहोस् वा लगइन गर्नुहोस्।'),
  duplicate_username:tr('This username is already taken. Choose one of the numbered suggestions below or try another username.','यो प्रयोगकर्ता नाम पहिले नै लिइसकिएको छ। तलका अङ्कसहितका सुझावमध्ये एउटा छान्नुहोस्।'),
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
  missing_env:tr('The website is missing its Supabase connection settings. Contact the service office.','वेबसाइटमा Supabase जडान सेटिङ छैन। सेवा शाखामा सम्पर्क गर्नुहोस्।'),
  missing_function:tr('The hosted login service is not deployed yet. Contact the service office.','होस्ट गरिएको लगइन सेवा तयार भएको छैन। सेवा शाखामा सम्पर्क गर्नुहोस्।'),
  missing_migration:tr('The login database update is pending. Contact the service office.','लगइन डाटाबेस अद्यावधिक हुन बाँकी छ। सेवा शाखामा सम्पर्क गर्नुहोस्।'),
  invalid_key:tr('Supabase rejected the login service credentials. Contact the service office.','Supabase ले लगइन सेवाको प्रमाण स्वीकार गरेन। सेवा शाखामा सम्पर्क गर्नुहोस्।')
 }

 function switchMode(next:AuthViewMode){
  setError('')
  setFieldErrors({})
  setUsernameSuggestions([])
  setMessage('')
  setOtpCode('')
  setMode(next)
 }

 async function postAuth(payload:Record<string,unknown>){
  if(busy)return
  setBusy(true);setError('');setFieldErrors({});setUsernameSuggestions([]);setMessage('')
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
    if(result.error==='duplicate_email'||result.error==='duplicate_username'){
     setFieldErrors({email:msg})
    }
    if(result.error==='duplicate_username'&&Array.isArray(result.suggestions)){
     setUsernameSuggestions(result.suggestions.filter((s:unknown):s is string=>typeof s==='string'))
    }
   }else if(result.registered){
    const techSubmitted=payload.requestedRole==='technician'
    setIdentifier(String(payload.identifier||''))
    setMode('login')
    setMessage(techSubmitted
     ?tr('Technician application sent to Administration for review! You can log in once an administrator approves your account.','तपाईंको प्राविधिक आवेदन प्रशासनमा समीक्षाका लागि पठाइयो! प्रशासकले स्वीकृत गरेपछि लगइन गर्न सक्नुहुनेछ।')
     :result.pendingApproval===false
     ?tr('Your farmer account is ready. Enter your password to sign in.','किसान खाता तयार भयो। लगइन गर्न पासवर्ड राख्नुहोस्।')
     :tr(
      `Farmer registration submitted for Ward ${payload.ward||''}! Any technician assigned to your ward can approve your account, after which you can log in with your password.`,
      `वडा ${payload.ward||''} को किसान दर्ता अनुरोध पठाइयो! तपाईंको वडामा तोकिएको कुनै पनि प्राविधिकले स्वीकृत गरेपछि पासवर्डले लगइन गर्न सक्नुहुनेछ।`
     ))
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
   usernameSuggestions={usernameSuggestions}
   onClearServerFieldError={field=>{
    setFieldErrors(prev=>({...prev,[field]:undefined}))
    if(field==='email')setUsernameSuggestions([])
   }}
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
