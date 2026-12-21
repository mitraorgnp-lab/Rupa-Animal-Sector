import {useEffect,useEffectEvent,useState} from 'react'
import type {Session} from '@supabase/supabase-js'
import {supabase} from '../lib/supabaseClient'
import {clearOwnerSnapshot,loadSnapshot,saveCachedProfile,type CachedProfile} from '../lib/sharedDatabase'
import {SharedCheckoutForm,SharedCheckoutHistory} from './SharedCheckouts'
import {sharedWorkspace,supabaseUrl} from '../lib/supabaseConfig'
import {SharedWorkspace} from './SharedWorkspace'
import {AccountSignIn} from './AccountSignIn'
import './workspace-start.css'

type AccessProfile={id:string;role:'admin'|'technician'|'farmer';is_active:boolean;full_name:string|null;wards:number[]}
type AccessStatus='loading'|'signed_out'|'authenticated'
function isAccessRole(value:unknown):value is AccessProfile['role']{
 return value==='admin'||value==='technician'||value==='farmer'
}

export function SupabaseAccessGate({children}:{children:React.ReactNode}){
 const [lang,setLang]=useState<'ne'|'en'>('ne')
 const [status,setStatus]=useState<AccessStatus>('loading')
 const [profile,setProfile]=useState<AccessProfile|null>(null)
 const [email,setEmail]=useState('')
 const [otp,setOtp]=useState('')
 const [codeSent,setCodeSent]=useState(false)
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const en=lang==='en'
 const text=(english:string,nepali:string)=>en?english:nepali
 const sessionText=useEffectEvent(text)
 const client=supabase
 useEffect(()=>{document.documentElement.lang=lang},[lang])

 useEffect(()=>{
  if(!client)return
  let mounted=true
  let request=0
  let currentUser=''
  const loadProfile=async(session:Session|null)=>{
   if(!mounted)return
   const version=++request
   if(!session){currentUser='';setProfile(null);setStatus('signed_out');return}
   if(currentUser!==session.user.id)setStatus('loading')
   currentUser=session.user.id
   const {data,error:profileError}=await client.from('profiles').select('id,role,is_active,full_name,assigned_wards').eq('id',session.user.id).maybeSingle()
   if(!mounted||version!==request)return
   const ownerKey=supabaseUrl+'|'+session.user.id
   if(profileError){
    if(sharedWorkspace&&!navigator.onLine){
     const cached=await loadSnapshot(ownerKey)
     if(mounted&&version===request&&cached?.profile&&cached.profile.id===session.user.id&&cached.state){
      setError('')
      setProfile(cached.profile)
      setStatus('authenticated')
      return
     }
    }
    setError(sessionText('Unable to verify your account. Check the database setup or contact an administrator.','तपाईंको खाता प्रमाणित गर्न सकिएन। डाटाबेस सेटअप जाँच्नुहोस् वा प्रशासकलाई सम्पर्क गर्नुहोस्।'));setStatus('signed_out');return
   }
   if(!data||typeof data.id!=='string'||data.is_active!==true||!isAccessRole(data.role)){
    setError(sessionText('This account is not active in this workspace. Contact an administrator.','यो खाता कार्यक्षेत्रमा सक्रिय छैन। प्रशासकलाई सम्पर्क गर्नुहोस्।'))
    await clearOwnerSnapshot(ownerKey)
    await client.auth.signOut()
    if(mounted)setStatus('signed_out')
    return
   }
   setError('')
   const wards:number[]=Array.isArray(data.assigned_wards)?data.assigned_wards.filter(n=>Number.isInteger(n)&&n>=1&&n<=7):[]
   const verifiedProfile:CachedProfile={id:data.id,role:data.role,is_active:true,full_name:typeof data.full_name==='string'?data.full_name:null,wards}
   if(sharedWorkspace)await saveCachedProfile(ownerKey,verifiedProfile)
   setProfile(verifiedProfile)
   setStatus('authenticated')
  }
  const {data:{subscription}}=client.auth.onAuthStateChange((_event,session)=>{
   window.setTimeout(()=>{void loadProfile(session)},0)
  })
  void client.auth.getSession().then(({data,error:sessionError})=>{
   if(!mounted||request)return
   if(sessionError){setError(sessionText('Unable to restore your sign-in session. Please try again.','लगइन सत्र पुनःस्थापना गर्न सकिएन। फेरि प्रयास गर्नुहोस्।'));setStatus('signed_out');return}
   void loadProfile(data.session)
  })
  return()=>{mounted=false;subscription.unsubscribe()}
 },[client])

 async function sendSignInLink(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!client)return
  setBusy(true);setError('');setMessage('')
  if(!codeSent){
   const {error:authError}=await client.auth.signInWithOtp({
    email:email.trim(),
    options:{shouldCreateUser:false}
   })
   setBusy(false)
   if(authError){
    const detail=authError.message.toLowerCase()
    if(detail.includes('user not found')||detail.includes('signup is disabled')||detail.includes('not allowed')){
     setError(text('This email is not registered or has not been invited. Please contact the Super Admin.','यो इमेल दर्ता भएको छैन वा निमन्त्रणा गरिएको छैन। कृपया सुपर एडमिनलाई सम्पर्क गर्नुहोस्।'))
    }else setError(text('Could not send the verification code. Check your connection and try again.','प्रमाणीकरण कोड पठाउन सकिएन। इन्टरनेट जडान जाँचेर फेरि प्रयास गर्नुहोस्।'))
    return
   }
   setCodeSent(true)
   setMessage(text('Enter the six-digit code sent to your email.','तपाईंको इमेलमा पठाइएको ६ अङ्कको कोड राख्नुहोस्।'))
   return
  }
  const {error:verifyError}=await client.auth.verifyOtp({
   email:email.trim(),
   token:otp.trim(),
   type:'email'
  })
  setBusy(false)
  if(verifyError){
   setError(text('The code is invalid or expired. Please try again.','कोड मिलेन वा यसको म्याद सकियो। कृपया फेरि प्रयास गर्नुहोस्।'))
   return
  }
  setOtp('')
 }
 async function signOut(){
  if(!client)return
  if(profile)await clearOwnerSnapshot(supabaseUrl+'|'+profile.id)
  sessionStorage.removeItem('rupa-edit-log')
  sessionStorage.removeItem('rupa-request-id')
  setProfile(null);setStatus('signed_out')
  setBusy(true);setError('')
  const {error:authError}=await client.auth.signOut({scope:'local'})
  setBusy(false)
  if(authError)setError(text('Sign-out failed. Please retry.','लगआउट भएन। फेरि प्रयास गर्नुहोस्।'))
 }

 if(sharedWorkspace&&client&&status==='authenticated'&&profile){
  return <SharedWorkspace key={profile.id+profile.role} client={client} actor={profile.id} lang={lang} setLang={setLang} signOut={()=>void signOut()}>{children}</SharedWorkspace>
 }

 return <main className="workspace-start"><div className="workspace-brand"><div className="brand-lockup"><img src="/icon.svg" alt=""/><div><strong>{text('Rupa Rural Municipality','रूपा गाउँपालिका')}</strong><small>{text('Livestock services','पशु सेवा व्यवस्थापन')}</small></div></div><div className="language-switch" aria-label="Language"><button className={lang==='ne'?'selected':''} aria-pressed={lang==='ne'} onClick={()=>setLang('ne')}>ने</button><button className={lang==='en'?'selected':''} aria-pressed={lang==='en'} onClick={()=>setLang('en')}>EN</button></div></div>
  <section className="workspace-body auth-card" aria-live="polite">
   <span className="workspace-badge">{text('Secure sign-in','सुरक्षित लगइन')}</span>
   {!client?<><h1>{text('Secure sign-in is not configured','सुरक्षित लगइन सेटअप गरिएको छैन')}</h1><p role="alert">{text('Set both the Supabase project URL and publishable key to enable sign-in. The app will not fall back to local workspaces while a Supabase setting is present.','लगइन सुरु गर्न Supabase प्रोजेक्ट URL र publishable key दुवै सेट गर्नुहोस्। Supabase सेटिङमध्ये कुनै एक दिइएको अवस्थामा एप स्थानीय कार्यक्षेत्रमा फर्कँदैन।')}</p></>:status==='loading'?<p>{text('Checking your session…','तपाईंको सत्र जाँच हुँदैछ…')}</p>:status==='signed_out'?<>
    <h1>{text('Sign in to your workspace','आफ्नो कार्यक्षेत्रमा लगइन गर्नुहोस्')}</h1>
    <p>{text('Use the account assigned by your administrator.','प्रशासनले दिएको खाता प्रयोग गर्नुहोस्।')}</p>
    <AccountSignIn client={client} lang={lang}>
    <form className="workspace-form" onSubmit={sendSignInLink}>
     <label>{text('Email address','इमेल ठेगाना')}<input type="email" autoComplete="email" required maxLength={254} value={email} disabled={codeSent||busy} onChange={event=>setEmail(event.target.value)} /></label>
     {codeSent&&<label>{text('Six-digit verification code','६ अङ्कको प्रमाणीकरण कोड')}<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={event=>setOtp(event.target.value.replace(/\\D/g,'').slice(0,6))} /></label>}
     {error&&<p role="alert" className="workspace-error">{error}</p>}
     {message&&<p role="status" className="workspace-success">{message}</p>}
     <button className="primary" disabled={busy|| (codeSent&&otp.trim().length!==6)}>{busy?text('Please wait…','कृपया पर्खनुहोस्…'):codeSent?text('Verify code','कोड प्रमाणित गर्नुहोस्'):text('Send code','कोड पठाउनुहोस्')}</button>
     {codeSent&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setCodeSent(false);setOtp('');setMessage('');setError('')}}>{text('Use a different email','अर्को इमेल प्रयोग गर्नुहोस्')}</button>}
    </form>
    </AccountSignIn>
   </>:<>
    <h1>{text('You are signed in','तपाईं लगइन हुनुभयो')}</h1>
    <p>{profile?.full_name||text('Your account','तपाईंको खाता')} · {profile?.role}</p>
    {profile?.role==='technician'&&<SharedCheckoutForm key={profile.id} client={client} lang={lang} wards={profile.wards} userId={profile.id}/>}
    {profile?.role==='admin'&&<SharedCheckoutHistory key={profile.id} client={client} lang={lang}/>}
    <div className="auth-notice" role="status">
     <strong>{text('Shared workspace in testing','साझा कार्यक्षेत्र परीक्षणमा छ')}</strong>
     <p>{text('Only technician checkouts are connected. Farmer records, service logs and payments are separate. Use test data only.','प्राविधिक चेकआउट मात्र जोडिएको छ। किसान विवरण, सेवा अभिलेख र भुक्तानी छुट्टै छन्। परीक्षणका लागि मात्र प्रयोग गर्नुहोस्।')}</p>
    </div>
    {error&&<p role="alert" className="workspace-error">{error}</p>}
    <button className="secondary" disabled={busy} onClick={()=>void signOut()}>{text('Sign out','लगआउट')}</button>
   </>}
  </section>
 </main>
}
