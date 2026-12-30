import {useState} from 'react'
import {LogIn,UserRound} from 'lucide-react'
import {validateLoginValues,type LoginFieldErrors,type LoginFormValues} from '../lib/authValidation'
import {PasswordField} from './PasswordField'
import type {Language} from './store'

interface LoginFormProps {
 lang:Language
 admin?:boolean
 busy:boolean
 initialIdentifier?:string
 serverError?:string
 serverMessage?:string
 onSubmit:(values:LoginFormValues)=>Promise<void>|void
 onSwitchToRegister?:()=>void
}

export function LoginForm({
 lang,
 busy,
 initialIdentifier='',
 serverError='',
 serverMessage='',
 onSubmit,
 onSwitchToRegister
}:LoginFormProps){
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [identifier,setIdentifier]=useState(initialIdentifier)
 const [password,setPassword]=useState('')
 const [fieldErrors,setFieldErrors]=useState<LoginFieldErrors>({})

 function clearFieldError(field:keyof LoginFormValues){
  if(fieldErrors[field])setFieldErrors(prev=>({...prev,[field]:undefined}))
 }

 function handleSubmit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  const validation=validateLoginValues({identifier,password},lang)
  if(!validation.ok){
   setFieldErrors(validation.errors)
   return
  }
  setFieldErrors({})
  void onSubmit({identifier:identifier.trim(),password})
 }

 return <div className="portal-form-shell">
  <div className="portal-form-header">
   <h2>{tr('Login','लगइन गर्नुहोस्')}</h2>
   <p className="portal-form-subtitle">
    {tr('Sign in as Farmer, Technician, or Administrator using your email, username, or ID.','किसान, प्राविधिक वा प्रशासकको रूपमा इमेल, प्रयोगकर्ता नाम वा आईडी र पासवर्डबाट लगइन गर्नुहोस्।')}
   </p>
  </div>

  {serverError&&<div className="portal-alert portal-alert-error" role="alert">{serverError}</div>}
  {serverMessage&&<div className="portal-alert portal-alert-success" role="status">{serverMessage}</div>}

  <form className="portal-form" noValidate onSubmit={handleSubmit}>
   <div className={'portal-field '+(fieldErrors.identifier?'has-error':'')}>
    <label htmlFor="login-identifier">{tr('Username, Email, or ID','प्रयोगकर्ता नाम, इमेल वा आईडी')}</label>
    <div className="identifier-input-wrap">
     <UserRound size={18} aria-hidden="true"/>
    <input
     id="login-identifier"
     name="identifier"
     type="text"
     autoComplete="username"
     autoCapitalize="none"
     maxLength={254}
     required
     disabled={busy}
     placeholder={tr('Enter your email, username, or ID','इमेल, प्रयोगकर्ता नाम वा आईडी लेख्नुहोस्')}
     value={identifier}
     aria-invalid={Boolean(fieldErrors.identifier)}
     aria-describedby={fieldErrors.identifier?'login-identifier-error':undefined}
     onChange={e=>{setIdentifier(e.target.value);clearFieldError('identifier')}}
    />
    </div>
    {fieldErrors.identifier&&<small id="login-identifier-error" className="field-error" role="alert">{fieldErrors.identifier}</small>}
   </div>

   <PasswordField
    id="login-password"
    name="password"
    label={tr('Password','पासवर्ड')}
    value={password}
    placeholder={tr('Enter your password','आफ्नो पासवर्ड लेख्नुहोस्')}
    autoComplete="current-password"
    disabled={busy}
    error={fieldErrors.password}
    showLabel={tr('Show password','पासवर्ड देखाउनुहोस्')}
    hideLabel={tr('Hide password','पासवर्ड लुकाउनुहोस्')}
    onChange={val=>{setPassword(val);clearFieldError('password')}}
   />

   <button type="submit" className="portal-submit-btn" disabled={busy}>
    <LogIn size={18}/>
    <span>{busy?tr('Signing in…','लगइन हुँदैछ…'):tr('Login','लगइन')}</span>
   </button>

   <p className="portal-switch-row">
    <a className="portal-switch-link" href="/reset-password">{tr('Forgot password?','पासवर्ड बिर्सनुभयो?')}</a>
   </p>
   {onSwitchToRegister&&<p className="portal-switch-row">
    <span>{tr("Don’t have an account?",'खाता छैन?')}</span>{' '}
    <button type="button" className="portal-switch-link" disabled={busy} onClick={onSwitchToRegister}>
     {tr('Register','दर्ता गर्नुहोस्')}
    </button>
   </p>}
  </form>
 </div>
}
