import {useEffect,useEffectEvent,useState} from 'react'
import {MapPin,ShieldCheck} from 'lucide-react'
import type {Session} from '@supabase/supabase-js'
import {clearStoredAuthSession,supabase} from '../lib/supabaseClient'
import {isOfflineOrNetworkError} from '../lib/sessionStorage'
import {clearOwnerSnapshot,loadSnapshot,saveCachedProfile,type CachedProfile} from '../lib/sharedDatabase'
import {clearSessionShownNotices} from '../lib/notices'
import {roleDisplayLabel} from '../data/records'
import {SharedCheckoutForm,SharedCheckoutHistory} from './SharedCheckouts'
import {sharedWorkspace,supabaseUrl} from '../lib/supabaseConfig'
import {SharedWorkspace} from './SharedWorkspace'
import {AccountSignIn} from './AccountSignIn'
import {PasswordReset} from './PasswordReset'
import {PortalCreditFooter} from './PortalCreditFooter'
import {InstallAppButton} from './InstallAppButton'
import './workspace-start.css'

type AccessProfile={id:string;role:'admin'|'technician'|'farmer';is_active:boolean;full_name:string|null;wards:number[]}
type AccessStatus='loading'|'signed_out'|'authenticated'
function isAccessRole(value:unknown):value is AccessProfile['role']{
 return value==='admin'||value==='technician'||value==='farmer'
}

export function SupabaseAccessGate({children}:{children:React.ReactNode}){
 const client=supabase
 const resetting=/^\/(?:admin\/)?reset-password\/?$/.test(location.pathname)
 const [lang,setLang]=useState<'ne'|'en'>(()=>{
  try{
   const saved=localStorage.getItem('rupa-language')
   return saved==='ne'||saved==='en'?saved:'en'
  }catch{return 'en'}
 })
 const [status,setStatus]=useState<AccessStatus>(()=>client?'loading':'signed_out')
 const [profile,setProfile]=useState<AccessProfile|null>(null)
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const en=lang==='en'
 const text=(english:string,nepali:string)=>en?english:nepali
 const sessionText=useEffectEvent(text)
 useEffect(()=>{
  document.documentElement.lang=lang
  document.title=lang==='ne'?'रूपा गाउँपालिका · पशु सेवा व्यवस्थापन':'Rupa Rural Municipality · Livestock Services'
  try{localStorage.setItem('rupa-language',lang)}catch{/* ignore */}
 },[lang])

 useEffect(()=>{
  if(resetting)return
  if(!client){setStatus('signed_out');return}
  let mounted=true
  let request=0
  let currentUser=''
  const loadProfile=async(session:Session|null)=>{
   if(!mounted)return
   const version=++request
   if(!session){currentUser='';setProfile(null);setStatus('signed_out');return}
   const opening=currentUser!==session.user.id
   if(opening)setStatus('loading')
   currentUser=session.user.id
   const ownerKey=supabaseUrl+'|'+session.user.id
   const tryOfflineResume=async(err:unknown):Promise<boolean>=>{
    if(!isOfflineOrNetworkError(err))return false
    const cached=await loadSnapshot(ownerKey)
    if(!mounted||version!==request)return true
    if(cached?.profile&&cached.profile.id===session.user.id&&cached.profile.is_active===true&&isAccessRole(cached.profile.role)){
     setError('')
     const home=cached.profile.role==='admin'?'/admin':cached.profile.role==='farmer'?'/farmer':'/field'
     if(location.pathname!==home&&!location.pathname.startsWith(home+'/'))history.replaceState({},'',home)
     setProfile(cached.profile)
     setStatus('authenticated')
     return true
    }
    return false
   }
   let role:unknown=null
   let denied:unknown=null
   try{
    const res=await client.rpc('verified_role')
    role=res.data
    denied=res.error
   }catch(err){
    denied=err
   }
   if(!mounted||version!==request)return
   if(denied||!isAccessRole(role)){
    if(denied&&await tryOfflineResume(denied))return
    setProfile(null);setStatus('signed_out')
    setError(sessionText('Sign in again to verify your session.','सत्र प्रमाणित गर्न फेरि लगइन गर्नुहोस्।'))
    return
   }
   let data:any=null
   let profileError:unknown=null
   try{
    const res=await client.from('profiles').select('id,role,is_active,full_name,assigned_wards').eq('id',session.user.id).maybeSingle()
    data=res.data
    profileError=res.error
   }catch(err){
    profileError=err
   }
   if(!mounted||version!==request)return
   if(profileError){
    if(await tryOfflineResume(profileError))return
    setError(sessionText('Unable to verify your account. Check the database setup or contact an administrator.','तपाईंको खाता प्रमाणित गर्न सकिएन। डाटाबेस सेटअप जाँच्नुहोस् वा प्रशासकलाई सम्पर्क गर्नुहोस्।'));setStatus('signed_out');return
   }
   if(!data||typeof data.id!=='string'||data.is_active!==true||data.role!==role||!isAccessRole(data.role)){
    setError(sessionText('This account is not active in this workspace. Contact an administrator.','यो खाता कार्यक्षेत्रमा सक्रिय छैन। प्रशासकलाई सम्पर्क गर्नुहोस्।'))
    await clearOwnerSnapshot(ownerKey)
    await client.auth.signOut({scope:'local'})
    if(mounted)setStatus('signed_out')
    return
   }
   setError('')
   const wards:number[]=Array.isArray(data.assigned_wards)?data.assigned_wards.filter((n:unknown)=>typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=7):[]
   const verifiedProfile:CachedProfile={id:data.id,role:data.role,is_active:true,full_name:typeof data.full_name==='string'?data.full_name:null,wards}
   if(sharedWorkspace){
    if(opening){
     const existing=await loadSnapshot(ownerKey)
     if(existing?.profile&&existing.profile.role!==verifiedProfile.role){
      await clearOwnerSnapshot(ownerKey)
     }
    }
    await saveCachedProfile(ownerKey,verifiedProfile)
   }
   if(!mounted||version!==request)return
   const home=role==='admin'?'/admin':role==='farmer'?'/farmer':'/field'
   if(location.pathname!==home&&!location.pathname.startsWith(home+'/'))history.replaceState({},'',home)
   setProfile(verifiedProfile)
   setStatus('authenticated')
  }
  const onOnline=()=>{
   void client.auth.getSession().then(({data})=>{
    if(mounted&&data.session)void loadProfile(data.session)
   })
  }
  window.addEventListener('online',onOnline)
  const {data:{subscription}}=client.auth.onAuthStateChange((_event,session)=>{
   window.setTimeout(()=>{void loadProfile(session)},0)
  })
  void client.auth.getSession().then(({data,error:sessionError})=>{
   if(!mounted||request)return
   if(sessionError){setError(sessionText('Unable to restore your sign-in session. Please try again.','लगइन सत्र पुनःस्थापना गर्न सकिएन। फेरि प्रयास गर्नुहोस्।'));setStatus('signed_out');return}
   void loadProfile(data.session)
  })
  return()=>{mounted=false;subscription.unsubscribe();window.removeEventListener('online',onOnline)}
 },[client,resetting])

 async function signOut(){
  if(!client)return
  const owner=profile&&supabaseUrl+'|'+profile.id
  history.replaceState({},'','/')
  sessionStorage.removeItem('rupa-edit-log')
  sessionStorage.removeItem('rupa-request-id')
  clearSessionShownNotices()
  setProfile(null);setStatus('signed_out')
  setBusy(true);setError('')
  const {error:authError}=await client.auth.signOut({scope:'local'}).catch(()=>({error:true}))
  clearStoredAuthSession()
  if(owner)await clearOwnerSnapshot(owner)
  setBusy(false)
  if(authError){
   location.reload()
  }
 }

 if(!resetting&&sharedWorkspace&&client&&status==='authenticated'&&profile){
  return <SharedWorkspace key={profile.id+profile.role} client={client} actor={profile.id} lang={lang} setLang={setLang} signOut={()=>void signOut()}>{children}</SharedWorkspace>
 }

 return <main className="portal-page">
  <header className="portal-masthead">
   <div className="portal-masthead-inner">
    <a href="/" className="portal-brand-top portal-brand-link" aria-label={text('Go to login home page','लगइन गृहपृष्ठमा जानुहोस्')} title={text('Go to login home page','लगइन गृहपृष्ठमा जानुहोस्')}>
     <img className="portal-logo" src="/rupa-logo.png" alt={text('Rupa Rural Municipality logo','रूपा गाउँपालिकाको लोगो')}/>
     <div>
      <span className="portal-kicker">{text('Rupa Rural Municipality · Kaski','रूपा गाउँपालिका · कास्की')}</span>
      <strong className="portal-brand-title">{text('Rupa Livestock Services','रूपा पशु सेवा व्यवस्थापन')}</strong>
     </div>
    </a>
     <div className="portal-topbar-controls">
      <div className="language-switch" aria-label={text('Language','भाषा')}>
       <button type="button" className={lang==='en'?'selected':''} aria-pressed={lang==='en'} onClick={()=>setLang('en')}>EN</button>
       <button type="button" className={lang==='ne'?'selected':''} aria-pressed={lang==='ne'} onClick={()=>setLang('ne')}>ने</button>
      </div>
     </div>
   </div>
  </header>
  <div className="portal-container">
   <section className="portal-left-panel" aria-label={text('Project branding and welcome','परियोजना परिचय र स्वागत')}>
    <img className="portal-photo" src="/animals/cow-photo.jpg" fetchPriority="high" alt="" aria-hidden="true"/>
    <div className="portal-welcome-copy">
     <h1>{text('Welcome to the Municipal Livestock Portal','गाउँपालिका पशु सेवा पोर्टलमा स्वागत छ')}</h1>
     <p>
      {text(
       'Access ward-level veterinary care, artificial insemination schedules, and verified field technician services across Wards 1–7.',
       'वडा १ देखि ७ सम्म पशु स्वास्थ्य सेवा, कृत्रिम गर्भाधान तालिका र प्रमाणित प्राविधिक सेवाको एकीकृत डिजिटल पोर्टल।'
      )}
     </p>
     <div className="portal-brand-badges">
      <span><MapPin size={14}/> {text('Wards 1–7 · Kaski','वडा १–७ · कास्की')}</span>
      <span><ShieldCheck size={14}/> {text('Verified Role Access','प्रमाणित भूमिका प्रवेश')}</span>
     </div>
    </div>
   </section>

   {/* Right Section: Clean Login & Registration Form Area */}
   <section className="portal-right-panel" aria-live="polite">
    <div className="portal-right-topbar">
     <span className="portal-mode-tag">
      {text('Livestock Portal','पशु सेवा पोर्टल')}
     </span>
    </div>

    {resetting?<PasswordReset lang={lang}/>:status==='loading'?<div className="portal-loading-box" role="status">
     <p>{text('Checking your session…','तपाईंको सत्र जाँच हुँदैछ…')}</p>
    </div>:status==='signed_out'?<>
     {error&&<div className="portal-alert portal-alert-error" role="alert">{error}</div>}
     <AccountSignIn client={client} lang={lang}/>
    </>:client?<>
     <div className="portal-form-shell">
      <div className="portal-form-header">
       <h2>{text('You are signed in','तपाईं लगइन हुनुभयो')}</h2>
       <p className="portal-form-subtitle">{profile?.full_name||text('Your account','तपाईंको खाता')} · {roleDisplayLabel(profile?.role,lang)}</p>
      </div>
      {profile?.role==='technician'&&<SharedCheckoutForm key={profile.id} client={client} lang={lang} wards={profile.wards} userId={profile.id}/>}
      {profile?.role==='admin'&&<SharedCheckoutHistory key={profile.id} client={client} lang={lang}/>}
      <div className="auth-notice" role="status">
       <strong>{text('Standalone checkout pilot active','चेकआउट पाइलट मोड सक्रिय छ')}</strong>
       <p>{text('Only technician GPS checkouts are connected in standalone mode. Enable VITE_SHARED_WORKSPACE=true for full workspace synchronization.','अहिले प्राविधिक जीपीएस चेकआउट मात्र जोडिएको छ। पूर्ण कार्यक्षेत्र सिङ्कका लागि साझा कार्यक्षेत्र सेटिङ सक्रिय गर्नुहोस्।')}</p>
      </div>
      {error&&<div className="portal-alert portal-alert-error" role="alert">{error}</div>}
      <button className="secondary" disabled={busy} onClick={()=>void signOut()}>{text('Sign out','लगआउट')}</button>
     </div>
    </>:null}
   </section>
  </div>
  <PortalCreditFooter lang={lang}/>
  <InstallAppButton lang={lang} floating/>
 </main>
}
