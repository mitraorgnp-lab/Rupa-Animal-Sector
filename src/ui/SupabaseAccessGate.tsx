import {useEffect,useEffectEvent,useState} from 'react'
import {CalendarDays,ClipboardPlus,Landmark,MapPin,ShieldCheck,Tractor,WifiOff} from 'lucide-react'
import type {Session} from '@supabase/supabase-js'
import {localDate,wardLabel} from '../data/records'
import {formatBilingualDate} from '../lib/nepaliDates'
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

 const pillars=[
  {art:'/services/ai.svg',title:text('AI & Breeding Calendar','कृत्रिम गर्भाधान र प्रजनन पात्रो'),desc:text('21-day heat watch, 56-day non-return, cow/buffalo calving dates in BS & AD, plus FY 2083/84 historical registry.','२१-दिन हिट जाँच, ५६-दिन गर्भ फलोअप, गाई/भैंसी ब्याउने वि.सं./ई.सं. मिति र आ.व. २०८३/८४ ऐतिहासिक अभिलेख।')},
  {art:'/services/pd.svg',title:text('GPS-Verified Home Calls','GPS प्रमाणित घरदैलो सेवा'),desc:text('Farmers request technicians with live coordinates; visits verify 50 m house-area checkout & anti-spoofing.','किसानले GPS सहित प्राविधिक बोलाउने र सेवा स्थलमै ५० मिटर क्षेत्रभित्र प्रमाणित चेकआउट।')},
  {art:'/services/vaccination.svg',title:text('Vaccination & Treatment','खोप तथा पशु उपचार अभिलेख'),desc:text('Guided mobile visit wizard with animal tags, compressed photo proof and offline-capable field sync queue.','पशु ट्याग, कम्प्रेस गरिएको तस्बिर प्रमाण र अफलाइनमा पनि सुरक्षित हुने मैदानी सिङ्क।')},
  {art:'/services/treatment.svg',title:text('Ward 1–7 Review & Payouts','वडा १–७ अनुगमन र भुक्तानी'),desc:text('Ward-scoped registry, administrative verification queue, live map audit and printable technician payout batches.','वडागत किसान दर्ता, प्रमाणीकरण कक्ष, नक्सा जाँच र प्रिन्टयोग्य प्राविधिक भत्ता प्रतिवेदन।')}
 ]

 return <main className="workspace-start">
  <header className="workspace-brand">
   <div className="brand-lockup">
    <img src="/icon.svg" alt=""/>
    <div>
     <span className="civic-kicker">{text('Kaski District · Gandaki Province','कास्की जिल्ला · गण्डकी प्रदेश')}</span>
     <strong>{text('Rupa Rural Municipality','रूपा गाउँपालिका')}</strong>
     <small>{text('Livestock Service Management Section','पशु सेवा शाखा · डिजिटल सेवा व्यवस्थापन')}</small>
    </div>
   </div>
   <div className="portal-top-meta">
    <span className="portal-date-pill"><CalendarDays size={15}/> {formatBilingualDate(localDate(),lang)}</span>
    <div className="language-switch" aria-label="Language">
     <button className={lang==='ne'?'selected':''} aria-pressed={lang==='ne'} onClick={()=>setLang('ne')}>ने</button>
     <button className={lang==='en'?'selected':''} aria-pressed={lang==='en'} onClick={()=>setLang('en')}>EN</button>
    </div>
   </div>
  </header>

  <div className="portal-grid">
   <section className="portal-showcase" aria-label={text('Municipal service overview','गाउँपालिका पशु सेवा परिचय')}>
    <div className="portal-hero-card">
     <div className="portal-hero-copy">
      <span className="workspace-badge">{text('Bilingual Municipal Livestock Workspace','द्विभाषिक गाउँपालिका पशु सेवा पोर्टल')}</span>
      <h1>{text(' Ward-level veterinary & AI services from farm doorstep to municipal review','घरदैलो पशु सेवा, कृत्रिम गर्भाधान र वडा १–७ को एकीकृत डिजिटल अभिलेख')}</h1>
      <p>{text('Installable field-ready PWA connecting farmers, licensed veterinary technicians and municipal administration across all 7 wards of Rupa Rural Municipality.','रूपा गाउँपालिकाका सातै वडाका किसान, इजाजतप्राप्त प्राविधिक र पशु सेवा शाखालाई जोड्ने मोबाइल तथा कम्प्युटरमै चल्ने एकीकृत प्रणाली।')}</p>
      <div className="portal-role-strip">
       <span><Tractor size={15}/> {text('Farmer Portal','किसान पोर्टल')}</span>
       <span><ClipboardPlus size={15}/> {text('Field Technician','प्राविधिक कार्यक्षेत्र')}</span>
       <span><Landmark size={15}/> {text('Administration','प्रशासन र प्रतिवेदन')}</span>
      </div>
     </div>
     <div className="portal-hero-art">
      <img src="/rupa-landscape.svg" alt={text('Terraced hills and livestock farms of Rupa','रूपाका पहाड र पशुपालन फार्मको चित्र')}/>
     </div>
    </div>

    <div className="portal-pillars">
     {pillars.map(p=><article className="portal-pillar" key={p.title}>
      <img src={p.art} alt="" aria-hidden="true"/>
      <div>
       <h2>{p.title}</h2>
       <p>{p.desc}</p>
      </div>
     </article>)}
    </div>

    <div className="portal-wards-bar">
     <span className="portal-wards-title"><MapPin size={15}/> {text('Service coverage','सेवा क्षेत्र')}:</span>
     <div className="portal-ward-pills">
      {[1,2,3,4,5,6,7].map(n=><span className="portal-ward-pill" key={n}>{wardLabel(n,lang)}</span>)}
     </div>
    </div>
   </section>

   <section className="auth-card" aria-live="polite">
    <div className="auth-card-head">
     <span className="workspace-badge"><ShieldCheck size={14}/> {text('Invite-only secure access','निमन्त्रित सुरक्षित प्रवेश')}</span>
     <span className="offline-ready-pill"><WifiOff size={13}/> {text('Offline-ready PWA','अफलाइन मैत्री PWA')}</span>
    </div>
    {!client?<>
     <h2>{text('Secure sign-in is not configured','सुरक्षित लगइन सेटअप गरिएको छैन')}</h2>
     <p role="alert">{text('Set both the Supabase project URL and publishable key to enable sign-in. The app will not fall back to local workspaces while a Supabase setting is present.','लगइन सुरु गर्न Supabase प्रोजेक्ट URL र publishable key दुवै सेट गर्नुहोस्। Supabase सेटिङमध्ये कुनै एक दिइएको अवस्थामा एप स्थानीय कार्यक्षेत्रमा फर्कँदैन।')}</p>
    </>:status==='loading'?<p className="auth-loading">{text('Checking your session…','तपाईंको सत्र जाँच हुँदैछ…')}</p>:status==='signed_out'?<>
     <h2>{text('Sign in to your workspace','आफ्नो कार्यक्षेत्रमा लगइन गर्नुहोस्')}</h2>
     <p className="auth-subtitle">{text('Use your municipal account (Farmer, Technician or Administrator) via 6-digit email code or password.','प्रशासनले तोकेको किसान, प्राविधिक वा प्रशासक खाताबाट ६ अङ्कको इमेल कोड वा पासवर्ड प्रयोग गरी प्रवेश गर्नुहोस्।')}</p>
     <AccountSignIn client={client} lang={lang}>
      <form className="workspace-form" onSubmit={sendSignInLink}>
       <label>{text('Invited email address','निमन्त्रित इमेल ठेगाना')}<input type="email" autoComplete="email" placeholder="name@example.org" required maxLength={254} value={email} disabled={codeSent||busy} onChange={event=>setEmail(event.target.value)} /></label>
       {codeSent&&<label>{text('Six-digit verification code','६ अङ्कको प्रमाणीकरण कोड')}<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" required value={otp} onChange={event=>setOtp(event.target.value.replace(/\D/g,'').slice(0,6))} /></label>}
       {error&&<p role="alert" className="workspace-error">{error}</p>}
       {message&&<p role="status" className="workspace-success">{message}</p>}
       <button className="primary" disabled={busy||(codeSent&&otp.trim().length!==6)}>{busy?text('Please wait…','कृपया पर्खनुहोस्…'):codeSent?text('Verify & open workspace','कोड प्रमाणित गरी खोल्नुहोस्'):text('Send 6-digit verification code','६ अङ्कको कोड पठाउनुहोस्')}</button>
       {codeSent&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setCodeSent(false);setOtp('');setMessage('');setError('')}}>{text('Use a different email','अर्को इमेल प्रयोग गर्नुहोस्')}</button>}
      </form>
     </AccountSignIn>
     <div className="auth-role-hint">
      <small>{text('Role & ward permissions are automatically loaded from your verified municipal profile after sign-in.','लगइन भएपछि तपाईंको भूमिका (किसान / प्राविधिक / प्रशासक) र तोकिएको वडा स्वतः खुल्नेछ।')}</small>
     </div>
    </>:<>
     <h2>{text('You are signed in','तपाईं लगइन हुनुभयो')}</h2>
     <p>{profile?.full_name||text('Your account','तपाईंको खाता')} · {profile?.role}</p>
     {profile?.role==='technician'&&<SharedCheckoutForm key={profile.id} client={client} lang={lang} wards={profile.wards} userId={profile.id}/>}
     {profile?.role==='admin'&&<SharedCheckoutHistory key={profile.id} client={client} lang={lang}/>}
     <div className="auth-notice" role="status">
      <strong>{text('Standalone checkout pilot active','चेकआउट पाइलट मोड सक्रिय छ')}</strong>
      <p>{text('Only technician GPS checkouts are connected in standalone mode. Enable VITE_SHARED_WORKSPACE=true for full farmer, service log, follow-up and payout synchronization.','अहिले प्राविधिक GPS चेकआउट मात्र जोडिएको छ। पूर्ण किसान, सेवा अभिलेख र भुक्तानी सिङ्कका लागि VITE_SHARED_WORKSPACE=true सक्रिय गर्नुहोस्।')}</p>
     </div>
     {error&&<p role="alert" className="workspace-error">{error}</p>}
     <button className="secondary" disabled={busy} onClick={()=>void signOut()}>{text('Sign out','लगआउट')}</button>
    </>}
   </section>
  </div>
 </main>
}
