import {useState} from 'react'
import {UserPlus} from 'lucide-react'
import {wardLabel} from '../data/records'
import {
 checkPasswordStrength,
 getPhoneError,
 normalizeLicense,
 normalizePhone,
 validateRegistrationValues,
 type RegistrationFieldErrors,
 type RegistrationFormValues,
 type RegistrationRole
} from '../lib/authValidation'
import {createCaptchaChallenge,verifyCaptchaAnswer,type CaptchaChallenge} from '../lib/captcha'
import {CaptchaField} from './CaptchaField'
import {PasswordField} from './PasswordField'
import type {Language} from './store'

interface RegisterFormProps {
 lang:Language
 busy:boolean
 serverError?:string
 serverFieldErrors?:RegistrationFieldErrors
 usernameSuggestions?:string[]
 onClearServerFieldError?:(field:keyof RegistrationFormValues)=>void
 onSubmit:(values:RegistrationFormValues)=>Promise<void>|void
 onSwitchToLogin:()=>void
}

const initialValues:RegistrationFormValues={
 fullName:'',
 email:'',
 phone:'',
 ward:'',
 tole:'',
 role:'farmer',
 password:'',
 confirmPassword:'',
 licenseNumber:''
}

export function RegisterForm({
 lang,
 busy,
 serverError='',
 serverFieldErrors,
 usernameSuggestions=[],
 onClearServerFieldError,
 onSubmit,
 onSwitchToLogin
}:RegisterFormProps){
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [values,setValues]=useState<RegistrationFormValues>(initialValues)
 const [errors,setErrors]=useState<RegistrationFieldErrors>({})
 const [captcha,setCaptcha]=useState<CaptchaChallenge>(()=>createCaptchaChallenge())
 const [captchaInput,setCaptchaInput]=useState('')
 const [captchaError,setCaptchaError]=useState('')

 function refreshCaptcha(){
  setCaptcha(createCaptchaChallenge())
  setCaptchaInput('')
  setCaptchaError('')
 }

 function updateField<K extends keyof RegistrationFormValues>(key:K,value:RegistrationFormValues[K]){
  onClearServerFieldError?.(key)
  setValues(prev=>{
   const next={...prev,[key]:value}
   if(key==='role'&&value==='farmer')next.licenseNumber=''
   if(key==='role'&&value==='technician')next.ward=''
   return next
  })
  if(key==='phone'){
   const livePhoneErr=getPhoneError(String(value),lang,true)
   setErrors(prev=>({...prev,phone:livePhoneErr}))
   return
  }
  setErrors(prev=>{
   if(!prev[key]&&!(key==='role'&&(prev.licenseNumber||prev.ward))&&!(key==='password'&&prev.confirmPassword))return prev
   const next={...prev,[key]:undefined}
   if(key==='role'&&value==='farmer')next.licenseNumber=undefined
   if(key==='role'&&value==='technician')next.ward=undefined
   if(key==='password'&&prev.confirmPassword)next.confirmPassword=undefined
   return next
  })
 }

 function validateSingleField(field:keyof RegistrationFormValues){
  const result=validateRegistrationValues(values,lang)
  setErrors(prev=>({...prev,[field]:result.errors[field]}))
 }

 function handleSubmit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  const validation=validateRegistrationValues(values,lang)
  const captchaOk=values.role==='farmer'||verifyCaptchaAnswer(captcha.code,captchaInput)
  if(!captchaOk){
   setCaptchaError(captchaInput.trim()
    ?tr('CAPTCHA code did not match. Try the new code shown.','क्याप्चा कोड मिलेन। नयाँ देखिएको कोड लेख्नुहोस्।')
    :tr('Please enter the CAPTCHA verification code.','कृपया क्याप्चा प्रमाणीकरण कोड लेख्नुहोस्।'))
   setCaptcha(createCaptchaChallenge())
   setCaptchaInput('')
  }else{
   setCaptchaError('')
  }
  if(!validation.ok||!captchaOk){
   setErrors(validation.errors)
   return
  }
  setErrors({})
  setCaptcha(createCaptchaChallenge())
  setCaptchaInput('')
  void onSubmit({
   ...values,
   fullName:values.fullName.trim(),
   email:values.email.trim(),
   phone:normalizePhone(values.phone),
   ward:values.role==='farmer'?values.ward:'',
   tole:values.tole.trim(),
   licenseNumber:values.role==='technician'?normalizeLicense(values.licenseNumber):''
  })
 }

 const strength=checkPasswordStrength(values.password)
 const isTechnician=values.role==='technician'
 const fieldError=(field:keyof RegistrationFormValues)=>errors[field]??serverFieldErrors?.[field]
 const emailError=fieldError('email')
 const phoneError=fieldError('phone')
 const passwordError=fieldError('password')

 return <div className="portal-form-shell">
  <div className="portal-form-header">
   <h2>{tr('Create Account','नयाँ खाता दर्ता गर्नुहोस्')}</h2>
   <p className="portal-form-subtitle">
    {tr('Fill in your details below to register for Rupa Livestock Services.','रूपा पशु सेवा प्रणालीमा दर्ता हुन तलका विवरण भर्नुहोस्।')}
   </p>
  </div>

  {serverError&&<div className="portal-alert portal-alert-error" role="alert">{serverError}</div>}

  <form className="portal-form portal-register-form" noValidate onSubmit={handleSubmit}>
   {/* 1. Full Name */}
   <div className={'portal-field '+(errors.fullName?'has-error':'')}>
    <label htmlFor="reg-full-name">{tr('Full Name','पूरा नाम')}</label>
    <input
     id="reg-full-name"
     name="name"
     type="text"
     autoComplete="name"
     maxLength={100}
     required
     disabled={busy}
     placeholder={tr('Enter your full name','आफ्नो पूरा नाम लेख्नुहोस्')}
     value={values.fullName}
     aria-invalid={Boolean(errors.fullName)}
     aria-describedby={errors.fullName?'reg-full-name-error':undefined}
     onChange={e=>updateField('fullName',e.target.value)}
     onBlur={()=>validateSingleField('fullName')}
    />
    {errors.fullName&&<small id="reg-full-name-error" className="field-error" role="alert">{errors.fullName}</small>}
   </div>

   {/* 2. Username or Email */}
   <div className={'portal-field '+(emailError?'has-error':'')}>
    <label htmlFor="reg-email">
     {isTechnician?tr('Email','इमेल'):tr('Username or Email','प्रयोगकर्ता नाम वा इमेल')}
    </label>
    <input
     id="reg-email"
     name="identifier"
     type={isTechnician?'email':'text'}
     autoComplete={isTechnician?'email':'username'}
     autoCapitalize="none"
     maxLength={254}
     required
     disabled={busy}
     placeholder={isTechnician
      ?tr('name@example.com','आफ्नो इमेल ठेगाना लेख्नुहोस्')
      :tr('e.g. ram_gurung or ram@gmail.com','प्रयोगकर्ता नाम वा इमेल लेख्नुहोस्')}
     value={values.email}
     aria-invalid={Boolean(emailError)}
     aria-describedby={emailError?'reg-email-error':undefined}
     onChange={e=>updateField('email',e.target.value)}
     onBlur={()=>validateSingleField('email')}
    />
    {emailError&&<small id="reg-email-error" className="field-error" role="alert">{emailError}</small>}
    {usernameSuggestions.length>0&&!isTechnician&&<div className="username-suggestions" role="region" aria-label={tr('Available username suggestions','उपलब्ध प्रयोगकर्ता नाम सुझाव')}>
     <small>{tr('Available suggestions (tap to use):','उपलब्ध सुझावहरू (छान्न थिच्नुहोस्):')}</small>
     <div className="chips">
      {usernameSuggestions.map(suggestion=><button
       type="button"
       key={suggestion}
       className="chip"
       onClick={()=>updateField('email',suggestion)}
      >{suggestion}</button>)}
     </div>
    </div>}
   </div>

   {/* 3. Phone Number */}
   <div className={'portal-field '+(phoneError?'has-error':'')}>
    <label htmlFor="reg-phone">{tr('Phone Number','फोन / मोबाइल नम्बर')}</label>
    <input
     id="reg-phone"
     name="phone"
     type="tel"
     inputMode="numeric"
     autoComplete="tel"
     maxLength={25}
     required
     disabled={busy}
     placeholder={tr('10-digit mobile number (e.g. 98XXXXXXXX)','१० अङ्कको मोबाइल नम्बर (जस्तै ९८१२३४५६७८)')}
     value={values.phone}
     aria-invalid={Boolean(phoneError)}
     aria-describedby={phoneError?'reg-phone-error':undefined}
     onChange={e=>updateField('phone',e.target.value)}
     onBlur={()=>validateSingleField('phone')}
    />
    {phoneError&&<small id="reg-phone-error" className="field-error" role="alert">{phoneError}</small>}
   </div>

   {/* 4. Ward Number (Farmer only — Technicians have wards assigned by Admin on approval) */}
   {!isTechnician?<div className={'portal-field '+(errors.ward?'has-error':'')}>
    <label htmlFor="reg-ward">{tr('Ward Number','वडा नम्बर')}</label>
    <select
     id="reg-ward"
     name="ward"
     required
     disabled={busy}
     value={values.ward}
     aria-invalid={Boolean(errors.ward)}
     aria-describedby={errors.ward?'reg-ward-error':undefined}
     onChange={e=>updateField('ward',e.target.value)}
     onBlur={()=>validateSingleField('ward')}
    >
     <option value="">{tr('Select ward (1–7)','वडा छान्नुहोस् (१–७)')}</option>
     {[1,2,3,4,5,6,7].map(n=><option key={n} value={String(n)}>{wardLabel(n,lang)}</option>)}
    </select>
    {errors.ward&&<small id="reg-ward-error" className="field-error" role="alert">{errors.ward}</small>}
   </div>:<p className="field-hint">
    {tr('Wards (individual 1–7 or All) will be assigned by Administration when approving your technician account.','तपाईंको प्राविधिक खाता स्वीकृत गर्दा प्रशासनले वडा (१–७ वा सबै) तोक्नेछ।')}
   </p>}

   {/* 5. Tole / Address */}
   <div className={'portal-field '+(errors.tole?'has-error':'')}>
    <label htmlFor="reg-tole">{tr('Tole / Address','टोल / ठेगाना')}</label>
    <input
     id="reg-tole"
     name="tole"
     type="text"
     autoComplete="street-address"
     maxLength={120}
     required
     disabled={busy}
     placeholder={tr('Enter your tole or village address','टोल वा गाउँको ठेगाना लेख्नुहोस्')}
     value={values.tole}
     aria-invalid={Boolean(errors.tole)}
     aria-describedby={errors.tole?'reg-tole-error':undefined}
     onChange={e=>updateField('tole',e.target.value)}
     onBlur={()=>validateSingleField('tole')}
    />
    {errors.tole&&<small id="reg-tole-error" className="field-error" role="alert">{errors.tole}</small>}
   </div>

   {/* 6. Role (Dropdown selection: Farmer default, Technician) */}
   <div className={'portal-field '+(errors.role?'has-error':'')}>
    <label htmlFor="reg-role">{tr('Account request','खाताको अनुरोध')}</label>
    <select
     id="reg-role"
     name="requestedRole"
     required
     disabled={busy}
     value={values.role}
     aria-invalid={Boolean(errors.role)}
     onChange={e=>updateField('role',e.target.value as RegistrationRole)}
    >
     <option value="farmer">{tr('Farmer (ward technician approval required)','किसान (वडा प्राविधिक स्वीकृति आवश्यक)')}</option>
     <option value="technician">{tr('Technician (admin approval required)','प्राविधिक (प्रशासन स्वीकृति आवश्यक)')}</option>
    </select>
    {isTechnician
     ?<small>{tr('Your license will be reviewed by Administration and your wards will be assigned upon approval.','तपाईंको लाइसेन्स प्रशासनले समीक्षा गरी स्वीकृतिसँगै वडा तोक्नेछ।')}</small>
     :<small>{tr('Any technician assigned to your selected ward will review and approve your registration before login.','लगइन अघि तपाईंले छानेको वडामा तोकिएको कुनै पनि प्राविधिकले तपाईंको दर्ता स्वीकृत गर्नेछन्।')}</small>}
    {errors.role&&<small className="field-error" role="alert">{errors.role}</small>}
   </div>

   {/* 7. Password */}
   <PasswordField
    id="reg-password"
    name="password"
    label={tr('Password','पासवर्ड')}
    value={values.password}
    placeholder={tr('At least 8 characters with letters & numbers','अक्षर र अङ्कसहित कम्तीमा ८ अक्षर')}
    autoComplete="new-password"
    disabled={busy}
    error={passwordError}
    showLabel={tr('Show password','पासवर्ड देखाउनुहोस्')}
    hideLabel={tr('Hide password','पासवर्ड लुकाउनुहोस्')}
    hint={<span className="password-rules">
     <em className={strength.minLength?'met':''}>{tr('8+ chars','८+ अक्षर')}</em>
     <em className={strength.hasLetter&&strength.hasNumber?'met':''}>{tr('Letters & numbers','अक्षर र अङ्क')}</em>
    </span>}
    onChange={val=>updateField('password',val)}
    onBlur={()=>validateSingleField('password')}
   />

   {/* 8. Confirm Password */}
   <PasswordField
    id="reg-confirm-password"
    name="confirmPassword"
    label={tr('Confirm Password','पासवर्ड पुष्टि गर्नुहोस्')}
    value={values.confirmPassword}
    placeholder={tr('Re-enter your password','पासवर्ड फेरि लेख्नुहोस्')}
    autoComplete="new-password"
    disabled={busy}
    error={errors.confirmPassword}
    showLabel={tr('Show confirm password','पुष्टि पासवर्ड देखाउनुहोस्')}
    hideLabel={tr('Hide confirm password','पुष्टि पासवर्ड लुकाउनुहोस्')}
    onChange={val=>updateField('confirmPassword',val)}
    onBlur={()=>validateSingleField('confirmPassword')}
   />

   {/* 9. License Number (Conditional field: shown & mandatory ONLY when Technician is selected) */}
   {isTechnician&&<div className={'portal-field conditional-field '+(errors.licenseNumber?'has-error':'')}>
    <label htmlFor="reg-license">{tr('License Number','इजाजतपत्र (लाइसेन्स) नम्बर')}</label>
    <input
     id="reg-license"
     name="licenseNumber"
     type="text"
     maxLength={80}
     required
     disabled={busy}
     placeholder={tr('Enter your veterinary / AI license number','आफ्नो पशु सेवा / एआई लाइसेन्स नम्बर लेख्नुहोस्')}
     value={values.licenseNumber}
     aria-invalid={Boolean(errors.licenseNumber)}
     aria-describedby={errors.licenseNumber?'reg-license-error':undefined}
     onChange={e=>updateField('licenseNumber',e.target.value)}
     onBlur={()=>validateSingleField('licenseNumber')}
    />
    {errors.licenseNumber&&<small id="reg-license-error" className="field-error" role="alert">{errors.licenseNumber}</small>}
   </div>}

   {isTechnician&&<CaptchaField
    lang={lang}
    challenge={captcha}
    value={captchaInput}
    error={captchaError}
    disabled={busy}
    onChange={val=>{setCaptchaInput(val);if(captchaError)setCaptchaError('')}}
    onRefresh={refreshCaptcha}
   />}

   <button type="submit" className="portal-submit-btn" disabled={busy}>
    <UserPlus size={18}/>
    <span>{busy?tr('Creating account…','दर्ता हुँदैछ…'):tr('Register','दर्ता गर्नुहोस्')}</span>
   </button>

   <p className="portal-switch-row">
    <span>{tr('Already have an account?','पहिले नै खाता छ?')}</span>{' '}
    <button type="button" className="portal-switch-link" disabled={busy} onClick={onSwitchToLogin}>
     {tr('Login','लगइन गर्नुहोस्')}
    </button>
   </p>
  </form>
 </div>
}
