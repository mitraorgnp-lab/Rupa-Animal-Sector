import {useState} from 'react'
import {LogIn} from 'lucide-react'
import {validateLoginValues,type LoginFieldErrors,type LoginFormValues} from '../lib/authValidation'
import {PasswordField} from './PasswordField'
import type {Language} from './store'

interface LoginFormProps {
 lang:Language
 admin:boolean
 busy:boolean
 initialIdentifier?:string
 serverError?:string
 serverMessage?:string
 onSubmit:(values:LoginFormValues)=>Promise<void>|void
 onSwitchToRegister?:()=>void
}

export function LoginForm({
 lang,
 admin,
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
   <h2>{admin?tr('Administrator Login','प्रशासक लगइन'):tr('Login','लगइन गर्नुहोस्')}</h2>
   <p className="portal-form-subtitle">
    {admin
     ?tr('Sign in with your verified municipal administrator credentials.','आफ्नो प्रमाणित गाउँपालिका प्रशासक विवरणबाट लगइन गर्नुहोस्।')
     :tr('Enter your email or username and password to access your workspace.','आफ्नो कार्यक्षेत्र खोल्न इमेल/प्रयोगकर्ता आईडी र पासवर्ड राख्नुहोस्।')}
   </p>
  </div>

  {serverError&&<div className="portal-alert portal-alert-error" role="alert">{serverError}</div>}
  {serverMessage&&<div className="portal-alert portal-alert-success" role="status">{serverMessage}</div>}

  <form className="portal-form" noValidate onSubmit={handleSubmit}>
   <div className={'portal-field '+(fieldErrors.identifier?'has-error':'')}>
    <label htmlFor="login-identifier">{admin?tr('Email','इमेल'):tr('Username or Email','प्रयोगकर्ता नाम वा इमेल')}</label>
    <input
     id="login-identifier"
     name="identifier"
     type="text"
     autoComplete="username"
     autoCapitalize="none"
     maxLength={254}
     required
     disabled={busy}
     placeholder={admin?tr('Enter your administrator email','प्रशासक इमेल लेख्नुहोस्'):tr('Enter your username or email','प्रयोगकर्ता नाम वा इमेल लेख्नुहोस्')}
     value={identifier}
     aria-invalid={Boolean(fieldErrors.identifier)}
     aria-describedby={fieldErrors.identifier?'login-identifier-error':undefined}
     onChange={e=>{setIdentifier(e.target.value);clearFieldError('identifier')}}
    />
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
    <a className="portal-switch-link" href={admin?'/admin/reset-password':'/reset-password'}>{tr('Forgot password?','पासवर्ड बिर्सनुभयो?')}</a>
   </p>
   {!admin&&onSwitchToRegister&&<p className="portal-switch-row">
    <span>{tr("Don’t have an account?",'खाता छैन?')}</span>{' '}
    <button type="button" className="portal-switch-link" disabled={busy} onClick={onSwitchToRegister}>
     {tr('Register','दर्ता गर्नुहोस्')}
    </button>
   </p>}
  </form>
 </div>
}
