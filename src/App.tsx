import React,{lazy,Suspense,useEffect,useState} from 'react'
import {Home,FileText,Users,UserRound,LayoutDashboard,ClipboardCheck,ChartNoAxesCombined,Menu,PanelLeftClose,MapPin,UserCheck,CalendarClock,Download,PawPrint,Stethoscope} from 'lucide-react'
import {StoreProvider,useApp,displayName,id as newId} from './ui/store'
import {HeaderSyncControl,LanguageSwitch,Modal,SyncBar} from './ui/common'
import {ErrorBoundary} from './ui/ErrorBoundary'
import type {FarmerPage} from './ui/FarmerScreen'
import {usePendingFarmerApplicationsCount} from './ui/FarmerApplications'
import {usePendingTechApplicationsCount} from './ui/TechnicianApplications'
import {localDemo} from './lib/supabaseConfig'
import {buildProbableHistoryEntries} from './lib/probableHistory'
import {detectInstallPlatform,hasNativeInstallPrompt,isStandaloneApp,subscribePwaInstall,triggerNativeInstallPrompt} from './lib/pwaInstall'
import {isPendingAdminApproval} from './lib/technicianRequests'
import {collectTechnicianLogs,isWithinTechnicianLogRetention} from './lib/technicianRetention'
import {createWorkspaceProfile,type WorkspaceRole} from './lib/workspaceProfiles'
import {TechnicianWardAlerts} from './ui/TechnicianWardAlerts'
import {useLocalToday} from './ui/useLocalToday'
import {AnimatePresence,MotionConfig,motion} from 'motion/react'
type FieldPage='home'|'logs'|'register'|'profile'
type AdminPage='overview'|'probable'|'technicians'|'queue'|'users'|'reports'
const SupabaseAccessGate=lazy(()=>import('./ui/SupabaseAccessGate').then(module=>({default:module.SupabaseAccessGate})))
const FieldScreen=lazy(()=>import('./ui/FieldScreen').then(m=>({default:m.FieldScreen})))
const AdminScreen=lazy(()=>import('./ui/AdminScreen').then(m=>({default:m.AdminScreen})))
const FarmerScreen=lazy(()=>import('./ui/FarmerScreen').then(m=>({default:m.FarmerScreen})))
const WorkspaceStart=lazy(()=>import('./ui/WorkspaceStart').then(m=>({default:m.WorkspaceStart})))
const fieldNav=[['home',Home],['logs',FileText],['register',Users],['profile',UserRound]] as const
const farmerNav=[['home',Home,'home'],['animals',PawPrint,'myHerd'],['technicians',Stethoscope,'wardTechs'],['profile',UserRound,'profile']] as const
const adminNav=[['overview',LayoutDashboard],['queue',ClipboardCheck],['probable',CalendarClock],['technicians',UserCheck],['users',Users],['reports',ChartNoAxesCombined]] as const
function Shell(){
 const {state,setState,t,lang,activeUserId,setActiveUserId,workspaceUsers,shared}=useApp()
 const linkedReqIds=new Set(state.logs.map(l=>l.requestId).filter(Boolean))
 const logIdSet=new Set(state.logs.map(l=>l.id))
 const pendingCompletedRequests=(state.technicianRequests||[]).filter(r=>isPendingAdminApproval(r)&&!linkedReqIds.has(r.id)&&(!r.linkedLogId||!logIdSet.has(r.linkedLogId))).length
 const pendingApprovals=state.logs.filter(l=>l.status==='pending').length+pendingCompletedRequests
 const pendingTechAccounts=state.users.filter(u=>u.role==='technician'&&!u.active).length
 const today=useLocalToday()
 const probableDueCount=buildProbableHistoryEntries({
  logs:state.logs,
  technicianRequests:state.technicianRequests,
  farmers:state.farmers,
  users:state.users,
  range:state.aiProbableRange,
  todayAd:today,
  scopeRole:'admin'
 }).filter(item=>item.status==='in_window').length
 const ownAttention=collectTechnicianLogs(state.logs,state.technicianRequests,activeUserId,state.rates)
  .filter(l=>l.status==='rejected'&&isWithinTechnicianLogRetention(l.date,today)).length
 const [path,setPath]=useState(location.pathname)
 const [drawer,setDrawer]=useState(false),[collapsed,setCollapsed]=useState(false)
 const [standalone,setStandalone]=useState(()=>isStandaloneApp())
 const [canPromptInstall,setCanPromptInstall]=useState(()=>hasNativeInstallPrompt())
 const [installGuideOpen,setInstallGuideOpen]=useState(false)
 useEffect(()=>subscribePwaInstall(()=>{
  setStandalone(isStandaloneApp())
  setCanPromptInstall(hasNativeInstallPrompt())
 }),[])
 async function handleInstallClick(){
  const outcome=await triggerNativeInstallPrompt()
  if(outcome==='accepted'){
   setStandalone(true)
   setCanPromptInstall(false)
   return
  }
  if(outcome==='unavailable'){
   setInstallGuideOpen(true)
  }
 }
 const profile=workspaceUsers.find(u=>u.id===activeUserId&&u.active)
 const admin=shared?profile?.role==='admin':path.startsWith('/admin')
 const farmer=shared?profile?.role==='farmer':path.startsWith('/farmer')
 const pendingTechApps=usePendingTechApplicationsCount(Boolean(shared&&admin))
 const pendingFarmerApps=usePendingFarmerApplicationsCount(
  Boolean(admin||(!admin&&!farmer&&profile?.role==='technician')),
  !admin&&!farmer?profile?.wards:undefined
 )
 const root=admin?'/admin':farmer?'/farmer':'/field'
 useEffect(()=>{
  if(shared&&profile&&path!==root&&!path.startsWith(root+'/')){
   history.replaceState({},'',root);setPath(root)
  }
 },[shared,profile,path,root])
 const segment=path.startsWith(root+'/')?path.split('/')[2]||'':''
 const resolvedAdminSegment=segment==='approvals'?'technicians':segment==='directory'?'users':segment==='requests'?'queue':segment
 const fieldPage:FieldPage=fieldNav.some(([k])=>k===segment)?segment as FieldPage:'home'
 const farmerPage:FarmerPage=farmerNav.some(([k])=>k===segment)?segment as FarmerPage:'home'
 const adminPage:AdminPage=adminNav.some(([k])=>k===resolvedAdminSegment)?resolvedAdminSegment as AdminPage:'overview'
 const navigate=(p:string)=>{history.pushState({},'',p);setPath(p);setDrawer(false);window.scrollTo(0,0)}
 const openWorkspace=(id:string,role:WorkspaceRole)=>{setActiveUserId(id);try{localStorage.setItem('rupa-workspace-opened','yes')}catch{/* ignore */}sessionStorage.setItem('rupa-workspace-opened','yes');sessionStorage.removeItem('rupa-edit-log');sessionStorage.removeItem('rupa-request-id');navigate(role==='admin'?'/admin':role==='farmer'?'/farmer':'/field')}
 const leaveLocalWorkspace=()=>{try{localStorage.removeItem('rupa-workspace-opened')}catch{/* ignore */}sessionStorage.removeItem('rupa-workspace-opened');navigate('/start')}
 useEffect(()=>{const pop=()=>setPath(location.pathname);window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[])
 const expectedRole:WorkspaceRole=admin?'admin':farmer?'farmer':'technician'
 const directDemoRoute=localDemo&&!shared&&(path.startsWith('/farmer')||path.startsWith('/field')||path.startsWith('/admin'))
 useEffect(()=>{
  if(!directDemoRoute||profile?.role===expectedRole)return
  const match=state.users.find(u=>u.role===expectedRole&&u.active)
  if(match){
   try{localStorage.setItem('rupa-workspace-opened','yes')}catch{/* ignore */}
   sessionStorage.setItem('rupa-workspace-opened','yes')
   setActiveUserId(match.id)
   return
  }
  const preset=expectedRole==='farmer'
   ?{role:'farmer' as const,name:'Sita Adhikari',phone:'9846012345',ward:2,tole:'Thumki Deurali',license:'',wards:[2],tags:'C-204, B-109'}
   :expectedRole==='technician'
   ?{role:'technician' as const,name:'Bikash Gurung',phone:'9856022334',ward:2,tole:'',license:'DEMO-VET-01',wards:[2,3],tags:''}
   :{role:'admin' as const,name:'Rupa Admin',phone:'9846000001',ward:1,tole:'',license:'',wards:[1,2,3,4,5,6,7],tags:''}
  const created=createWorkspaceProfile(preset,state.users,state.farmers,newId)
  if(created.ok){
   setState(s=>({...s,users:[...s.users,created.user],farmers:created.farmer?[created.farmer,...s.farmers]:s.farmers}))
   try{localStorage.setItem('rupa-workspace-opened','yes')}catch{/* ignore */}
   sessionStorage.setItem('rupa-workspace-opened','yes')
   setActiveUserId(created.user.id)
  }
 },[directDemoRoute,expectedRole,profile?.role,setActiveUserId,setState,state.farmers,state.users])
 const workspaceOpened=(()=>{try{return Boolean(localStorage.getItem('rupa-workspace-opened')||sessionStorage.getItem('rupa-workspace-opened'))}catch{return Boolean(sessionStorage.getItem('rupa-workspace-opened'))}})()
 if(!shared&&(path==='/start'||(profile?.role!==expectedRole&&!directDemoRoute)||(path==='/'&&!workspaceOpened)))return <Suspense fallback={<main className="workspace-start" role="status">Loading workspace… / कार्यक्षेत्र खुल्दैछ…</main>}><WorkspaceStart onOpen={openWorkspace}/></Suspense>
 if(directDemoRoute&&profile?.role!==expectedRole)return <main className="workspace-start" role="status">Opening {expectedRole} workspace…</main>
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const roleLabel=admin?tr('प्रशासन','Admin'):farmer?tr('किसान','Farmer'):tr('प्राविधिक','Technician')
 const wardScope=admin?tr('वडा १–७','Wards 1–7'):profile?.wards?.length?`${tr('वडा','Ward')} ${profile.wards.join(', ')}`:''
 return <div className={'app '+(admin?'admin-app':'field-app')}>
 <header className="topbar">
  <div className="topbar-brand-row">
   <div className="brand-lockup">
    {admin&&<button className="icon-button menu-toggle" aria-label={t('menu')} onClick={()=>{if(window.innerWidth<900)setDrawer(!drawer);else setCollapsed(!collapsed)}}><Menu/></button>}
    <img src="/rupa-logo.png" alt={tr('रूपा गाउँपालिकाको लोगो','Rupa Rural Municipality logo')}/>
    <div>
     <span className="civic-kicker">{tr('कास्की · गण्डकी प्रदेश','Kaski · Gandaki Province')}</span>
     <strong>{t('brand')}</strong>
     <small>{t('subtitle')}</small>
    </div>
   </div>
   <HeaderSyncControl/>
  </div>
  <div className="header-actions">
   {profile?<div className={'role-context-pill role-'+expectedRole}>
    <b>{roleLabel}</b>
    <span>{displayName(profile,lang)}</span>
    {wardScope&&<small><MapPin size={12}/>{wardScope}</small>}
   </div>:<span aria-hidden="true"/>}
   <LanguageSwitch/>
   <div className="header-right-btns">
    {!standalone&&<button className="secondary compact header-install-btn" onClick={()=>void handleInstallClick()} title={tr('कम्प्युटर वा मोबाइलमा एप इन्स्टल गर्नुहोस्','Install app on Windows / Mobile')}>
     <Download size={15}/><span>{tr('इन्स्टल','Install')}</span>
    </button>}
    <button className="secondary compact header-auth-btn" onClick={shared?shared.signOut:leaveLocalWorkspace} title={shared?t('logout'):tr('कार्यक्षेत्र बदल्नुहोस्','Switch role')}><UserRound size={15}/><span>{shared?tr('लगआउट','Log out'):tr('भूमिका','Switch')}</span></button>
   </div>
  </div>
 </header>
 <SyncBar/>
 {admin&&<><div className={'drawer-shade '+(drawer?'show':'')} onClick={()=>setDrawer(false)}/><aside className={'admin-sidebar '+(drawer?'open ':'')+(collapsed?'collapsed':'')}><button className="collapse-button" onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={20}/><span>{t('menu')}</span></button>{adminNav.map(([key,Icon])=><button key={key} title={t(key)} className={adminPage===key?'nav-active':''} onClick={()=>navigate('/admin/'+key)}><Icon size={21}/><span>{t(key)}</span>{key==='probable'&&probableDueCount>0&&<em className="nav-badge">{probableDueCount}</em>}{key==='technicians'&&(pendingTechAccounts+pendingTechApps)>0&&<em className="nav-badge">{pendingTechAccounts+pendingTechApps}</em>}{key==='users'&&pendingFarmerApps>0&&<em className="nav-badge">{pendingFarmerApps}</em>}{key==='queue'&&pendingApprovals>0&&<em className="nav-badge">{pendingApprovals}</em>}</button>)}{!standalone&&<button type="button" title={t('install')} onClick={()=>void handleInstallClick()}><Download size={21}/><span>{t('install')}</span></button>}</aside></>}
 {!admin&&!farmer&&<TechnicianWardAlerts onOpenRequests={()=>navigate('/field')} showOpenButton={fieldPage!=='home'}/>}
 <AnimatePresence mode="wait" initial={false}><motion.main key={path} className="content" initial={{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}} transition={{duration:.18}}>
 <ErrorBoundary key={path} lang={lang} compact><Suspense fallback={<div className="screen-loading" role="status">{tr('पृष्ठ खुल्दैछ…','Loading view…')}</div>}>
 {farmer?<FarmerScreen page={farmerPage} onNavigate={p=>navigate(p==='home'?'/farmer':'/farmer/'+p)} onLogout={shared?shared.signOut:leaveLocalWorkspace} install={handleInstallClick}/>:admin?<AdminScreen page={adminPage} onNavigate={p=>navigate('/admin/'+p)}/>:<FieldScreen page={fieldPage} onLogout={shared?shared.signOut:leaveLocalWorkspace} install={handleInstallClick} onNavigate={p=>navigate(p==='home'?'/field':'/field/'+p)}/>}
 </Suspense></ErrorBoundary>
 </motion.main></AnimatePresence>
 {farmer&&<nav className="bottom-nav" aria-label={tr('किसान नेभिगेसन','Farmer navigation')}>{farmerNav.map(([key,Icon,labelKey])=><button key={key} className={farmerPage===key?'nav-active':''} onClick={()=>navigate(key==='home'?'/farmer':'/farmer/'+key)}>{farmerPage===key&&<motion.i className="nav-indicator" layoutId="farmer-active" transition={{type:'spring',stiffness:420,damping:34}}/>}<Icon size={22}/><span>{t(labelKey)}</span></button>)}</nav>}
 {!admin&&!farmer&&<nav className="bottom-nav" aria-label={tr('प्राविधिक नेभिगेसन','Technician navigation')}>{fieldNav.map(([key,Icon])=><button key={key} className={fieldPage===key?'nav-active':''} onClick={()=>navigate(key==='home'?'/field':'/field/'+key)}>{fieldPage===key&&<motion.i className="nav-indicator" layoutId="field-active" transition={{type:'spring',stiffness:420,damping:34}}/>}<Icon size={22}/><span>{t(key)}</span>{key==='logs'&&ownAttention>0&&<em className="nav-dot-badge">{ownAttention}</em>}{key==='register'&&pendingFarmerApps>0&&<em className="nav-dot-badge">{pendingFarmerApps}</em>}</button>)}</nav>}
 {installGuideOpen&&(()=>{
  const platform=detectInstallPlatform()
  return <Modal title={tr('एप इन्स्टल गर्नुहोस् (Windows / मोबाइल)','Install App (Windows / Mobile)')} onClose={()=>setInstallGuideOpen(false)}>
   <div className="detail-list">
    {platform==='ios'
     ?<p>{t('installGuide')}</p>
     :platform==='android'
     ?<p>{tr('Android Chrome मा माथि दायाँपट्टिको ⋮ मेनु खोलेर "Add to Home screen" वा "Install app" थिच्नुहोस्।','In Android Chrome, open the top-right ⋮ menu and tap "Install app" or "Add to Home screen".')}</p>
     :<>
      <p><b>{tr('Windows (Chrome / Microsoft Edge) मा प्रशासन एप इन्स्टल गर्ने तरिका:','How to install the Admin app on Windows (Chrome / Microsoft Edge):')}</b></p>
      <p>1. {tr('ब्राउजरको माथि एड्रेस बारको दायाँ छेउमा देखिने Install आइकन (⊕ / कम्प्युटर आइकन) थिच्नुहोस्।','Click the Install icon (computer / ⊕ icon) on the right side of the browser address bar.')}</p>
      <p>2. {tr('वा माथि दायाँपट्टिको मेनु (⋮ Chrome / ⋯ Edge) → Apps / Cast, save, and share → "Install Rupa Livestock Services" छान्नुहोस्।','Or open the top-right browser menu (⋮ in Chrome / ⋯ in Edge) → Apps / Cast, save, and share → "Install Rupa Livestock Services".')}</p>
      <p><small>{tr('इन्स्टल भएपछि डेस्कटप र Start Menu मा सिधै प्रशासन प्यानल खोल्ने एप आइकन बन्नेछ।','Once installed, it appears in your Windows Start Menu and Desktop as a standalone desktop app.')}</small></p>
     </>}
    {canPromptInstall&&<button type="button" className="primary" onClick={()=>{setInstallGuideOpen(false);void handleInstallClick()}}><Download size={17}/> {t('install')}</button>}
    <button type="button" className="secondary" onClick={()=>setInstallGuideOpen(false)}>{t('close')}</button>
   </div>
  </Modal>
 })()}
 <Notice/>
 </div>
}
function Notice(){const {notice}=useApp();return notice?<div className="toast" role="status">{notice}</div>:null}
export default function App(){return <ErrorBoundary><MotionConfig reducedMotion="user">{!localDemo?<Suspense fallback={<main className="workspace-start" role="status">Loading secure sign-in… / सुरक्षित लगइन खुल्दैछ…</main>}><SupabaseAccessGate><Shell/></SupabaseAccessGate></Suspense>:<StoreProvider><Shell/></StoreProvider>}</MotionConfig></ErrorBoundary>}
