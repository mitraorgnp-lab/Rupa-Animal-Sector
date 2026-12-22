import {useState,type FormEvent} from 'react'
import {createRecovery} from '../lib/passwordRecovery'
import {supabaseKey,supabaseUrl} from '../lib/supabaseConfig'
import {PasswordField} from './PasswordField'

export function PasswordReset({admin,lang}:{admin:boolean;lang:'en'|'ne'}){
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [recovery]=useState(()=>supabaseUrl&&supabaseKey?createRecovery(supabaseUrl,supabaseKey):null)
 const [step,setStep]=useState<'send'|'verify'|'change'|'done'>('send')
 const [email,setEmail]=useState('')
 const [password,setPassword]=useState('')
 const [confirm,setConfirm]=useState('')
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const failed=tr('Unable to complete this step. Check your connection and try again.','यो चरण पूरा हुन सकेन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।')
 const passwordProps={disabled:busy,autoComplete:'new-password',showLabel:tr('Show password','पासवर्ड देखाउनुहोस्'),hideLabel:tr('Hide password','पासवर्ड लुकाउनुहोस्')}

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(busy||!recovery)return
  setError('')
  setBusy(true)
  try{
   if(step==='send'){
    const result=await recovery.send(email)
    if(result==='sent')setStep('verify')
    else if(result==='limit')setError(tr('Too many requests. Wait at least a minute and try again.','कम्तीमा एक मिनेट पर्खेर फेरि प्रयास गर्नुहोस्।'))
    else if(result==='invalid')setError(tr('Enter a valid email address.','सही इमेल लेख्नुहोस्।'))
    else setError(failed)
   }else if(step==='verify'){
    const field=event.currentTarget.elements.namedItem('proof') as HTMLInputElement
    const proof=field.value
    field.value=''
    if(await recovery.verify(proof))setStep('change')
    else setError(tr('Invalid or expired. Use the newest unopened reset link or request another email.','लिङ्क मिलेन वा म्याद सकियो। पछिल्लो नखोलेको लिङ्क प्रयोग गर्नुहोस् वा नयाँ इमेल माग्नुहोस्।'))
   }else if(step==='change'){
    if(password!==confirm){setError(tr('Passwords do not match.','पासवर्ड मिलेन।'));return}
    const result=await recovery.change(password)
    if(result==='weak')setError(tr('Use at least 8 characters with English letters and numbers, up to 72 bytes.','अङ्ग्रेजी अक्षर र अङ्कसहित कम्तीमा ८ अक्षर र बढीमा ७२ बाइट राख्नुहोस्।'))
    else if(result==='same')setError(tr('Choose a different password.','फरक पासवर्ड छान्नुहोस्।'))
    else if(result==='failed')setError(failed)
    else{
     setPassword('');setConfirm('')
     if(result==='changed')setStep('done')
     else{setStep('send');setError(tr('Verification expired. Request another email.','म्याद सकियो। नयाँ इमेल माग्नुहोस्।'))}
    }
   }
  }catch{setError(failed)}finally{setBusy(false)}
 }

 return <div className="portal-form-shell">
  <div className="portal-form-header">
   <h2>{step==='done'?tr('Password changed','पासवर्ड परिवर्तन भयो'):tr('Reset password','पासवर्ड परिवर्तन गर्नुहोस्')}</h2>
   <p className="portal-form-subtitle">
    {step==='send'&&tr('Enter the email you use for Rupa.','रूपामा दर्ता भएको इमेल लेख्नुहोस्।')}
    {step==='verify'&&tr('Check your inbox. Copy the Reset Password link without opening it. Paste it only here, or enter the code if your email contains one.','इमेलमा आएको Reset Password लिङ्क नखोली प्रतिलिपि गरेर यहाँ मात्र टाँस्नुहोस्। कोड आएको छ भने कोड लेख्नुहोस्।')}
    {step==='change'&&tr('Choose a new password for ','नयाँ पासवर्ड छान्नुहोस् · ')}
    {(step==='verify'||step==='change')&&<strong> {email}</strong>}
    {step==='done'&&tr('Sign in with your new password and the email verification code.','नयाँ पासवर्ड र इमेलमा आउने कोड प्रयोग गरी लगइन गर्नुहोस्।')}
   </p>
  </div>
  {(!recovery||error)&&<p className="portal-alert portal-alert-error" role="alert">{error||failed}</p>}
  {step!=='done'&&<form key={step} className="portal-form" method="post" onSubmit={submit}>
   {step==='send'&&<div className="portal-field">
    <label htmlFor="reset-email">{tr('Email','इमेल')}</label>
    <input id="reset-email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required disabled={busy}/>
   </div>}
   {step==='verify'&&<div className="portal-field">
    <label htmlFor="proof">{tr('Reset link or code','लिङ्क वा कोड')}</label>
    <input id="proof" name="proof" type="password" autoComplete="one-time-code" maxLength={4096} required disabled={busy}/>
   </div>}
   {step==='change'&&<>
    <PasswordField {...passwordProps} id="new-password" name="password" label={tr('New password','नयाँ पासवर्ड')} value={password} onChange={setPassword}
     hint={tr('At least 8 characters, including letters and numbers.','अक्षर र अङ्कसहित कम्तीमा ८ अक्षर।')}/>
    <PasswordField {...passwordProps} id="repeat-password" name="confirm" label={tr('Confirm new password','नयाँ पासवर्ड पुष्टि गर्नुहोस्')} value={confirm} onChange={setConfirm}/>
   </>}
   <button className="portal-submit-btn" type="submit" disabled={busy||!recovery}>
    {busy?tr('Please wait…','पर्खनुहोस्…'):step==='send'?tr('Send reset email','इमेल पठाउनुहोस्'):step==='verify'?tr('Verify email','इमेल पुष्टि गर्नुहोस्'):tr('Save new password','नयाँ पासवर्ड सुरक्षित गर्नुहोस्')}
   </button>
   {step==='verify'&&<button className="portal-switch-link" disabled={busy} type="button" onClick={()=>{setStep('send');setError('')}}>{tr('Request another email','नयाँ इमेल माग्नुहोस्')}</button>}
  </form>}
  <p className="portal-switch-row"><a className="portal-switch-link" href={admin?'/admin':'/'}>{tr('Back to login','लगइनमा फर्कनुहोस्')}</a></p>
 </div>
}
