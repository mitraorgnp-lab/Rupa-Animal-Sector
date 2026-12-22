import React,{lazy,Suspense,useEffect,useState} from 'react'
import {Home,FileText,UserPlus,UserRound,LayoutDashboard,ClipboardCheck,Users,ChartNoAxesCombined,Menu,PanelLeftClose,MapPin,PhoneCall,UserCheck} from 'lucide-react'
import {StoreProvider,useApp,displayName} from './ui/store'
import {LanguageSwitch,SyncBar} from './ui/common'
import {FieldScreen} from './ui/FieldScreen'
import {AdminScreen} from './ui/AdminScreen'
import {FarmerScreen} from './ui/FarmerScreen'
import {WorkspaceStart} from './ui/WorkspaceStart'
import {localDemo} from './lib/supabaseConfig'
import {isPendingAdminApproval} from './lib/technicianRequests'
import type {WorkspaceRole} from './lib/workspaceProfiles'
import {AnimatePresence,MotionConfig,motion} from 'motion/react'
type FieldPage='home'|'logs'|'register'|'profile'
type AdminPage='overview'|'requests'|'technicians'|'queue'|'users'|'reports'
const SupabaseAccessGate=lazy(()=>import('./ui/SupabaseAccessGate').then(module=>({default:module.SupabaseAccessGate})))
const fieldNav=[['home',Home],['logs',FileText],['register',UserPlus],['profile',UserRound]] as const
const adminNav=[['overview',LayoutDashboard],['requests',PhoneCall],['technicians',UserCheck],['queue',ClipboardCheck],['users',Users],['reports',ChartNoAxesCombined]] as const
function Shell(){
 const {state,t,lang,install,activeUserId,setActiveUserId,workspaceUsers,shared}=useApp()
 const pendingApprovals=state.logs.filter(l=>l.status==='pending').length
 const activeTechRequests=(state.technicianRequests||[]).filter(r=>r.status==='pending'||r.status==='accepted'||isPendingAdminApproval(r)).length
 const pendingTechAccounts=state.users.filter(u=>u.role==='technician'&&!u.active).length
 const ownAttention=state.logs.filter(l=>l.userId===activeUserId&&l.status==='rejected').length
 const [path,setPath]=useState(location.pathname)
 const [drawer,setDrawer]=useState(false),[collapsed,setCollapsed]=useState(false)
 const profile=workspaceUsers.find(u=>u.id===activeUserId&&u.active)
 const admin=shared?profile?.role==='admin':path.startsWith('/admin')
 const farmer=shared?profile?.role==='farmer':path.startsWith('/farmer')
 const root=admin?'/admin':farmer?'/farmer':'/field'
 useEffect(()=>{
  if(shared&&profile&&path!==root&&!path.startsWith(root+'/')){
   history.replaceState({},'',root);setPath(root)
  }
 },[shared,profile,path,root])
 const segment=path.startsWith(root+'/')?path.split('/')[2]||'':''
 const resolvedAdminSegment=segment==='approvals'?'technicians':segment==='directory'?'users':segment
 const fieldPage:FieldPage=fieldNav.some(([k])=>k===segment)?segment as FieldPage:'home'
 const adminPage:AdminPage=adminNav.some(([k])=>k===resolvedAdminSegment)?resolvedAdminSegment as AdminPage:'overview'
 const navigate=(p:string)=>{history.pushState({},'',p);setPath(p);setDrawer(false);window.scrollTo(0,0)}
 const openWorkspace=(id:string,role:WorkspaceRole)=>{setActiveUserId(id);sessionStorage.setItem('rupa-workspace-opened','yes');sessionStorage.removeItem('rupa-edit-log');sessionStorage.removeItem('rupa-request-id');navigate(role==='admin'?'/admin':role==='farmer'?'/farmer':'/field')}
 useEffect(()=>{const pop=()=>setPath(location.pathname);window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[])
 const expectedRole=admin?'admin':farmer?'farmer':'technician'
 if(!shared&&(path==='/start'||profile?.role!==expectedRole||(path==='/'&&!sessionStorage.getItem('rupa-workspace-opened'))))return <WorkspaceStart onOpen={openWorkspace}/>
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const roleLabel=admin?tr('प्रशासन','Admin'):farmer?tr('किसान','Farmer'):tr('प्राविधिक','Technician')
 const wardScope=admin?tr('वडा १–७','Wards 1–7'):profile?.wards?.length?`${tr('वडा','Ward')} ${profile.wards.join(', ')}`:''
 return <div className={'app '+(admin?'admin-app':'field-app')}>
 <header className="topbar">
  <div className="brand-lockup">
   {admin&&<button className="icon-button menu-toggle" aria-label={t('menu')} onClick={()=>{if(window.innerWidth<900)setDrawer(!drawer);else setCollapsed(!collapsed)}}><Menu/></button>}
   <img src="/rupa-logo.png" alt={tr('रूपा गाउँपालिकाको लोगो','Rupa Rural Municipality logo')}/>
   <div>
    <span className="civic-kicker">{tr('कास्की · गण्डकी प्रदेश','Kaski · Gandaki Province')}</span>
    <strong>{t('brand')}</strong>
    <small>{t('subtitle')}</small>
   </div>
  </div>
  <div className="header-actions">
   {profile&&<div className={'role-context-pill role-'+expectedRole}>
    <b>{roleLabel}</b>
    <span>{displayName(profile,lang)}</span>
    {wardScope&&<small><MapPin size={12}/>{wardScope}</small>}
   </div>}
   <LanguageSwitch/>
   <button className="secondary compact" onClick={shared?shared.signOut:()=>navigate('/start')}><UserRound size={17}/><span>{shared?t('logout'):tr('कार्यक्षेत्र बदल्नुहोस्','Switch role')}</span></button>
  </div>
 </header>
 <SyncBar/>
 {admin&&<><div className={'drawer-shade '+(drawer?'show':'')} onClick={()=>setDrawer(false)}/><aside className={'admin-sidebar '+(drawer?'open ':'')+(collapsed?'collapsed':'')}><button className="collapse-button" onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={20}/><span>{t('menu')}</span></button>{adminNav.map(([key,Icon])=><button key={key} title={t(key)} className={adminPage===key?'nav-active':''} onClick={()=>navigate('/admin/'+key)}><Icon size={21}/><span>{t(key)}</span>{key==='requests'&&activeTechRequests>0&&<em className="nav-badge">{activeTechRequests}</em>}{key==='technicians'&&pendingTechAccounts>0&&<em className="nav-badge">{pendingTechAccounts}</em>}{key==='queue'&&pendingApprovals>0&&<em className="nav-badge">{pendingApprovals}</em>}</button>)}</aside></>}
 <AnimatePresence mode="wait" initial={false}><motion.main key={path} className="content" initial={{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}} transition={{duration:.18}}>
 {farmer?<FarmerScreen/>:admin?<AdminScreen page={adminPage} onNavigate={p=>navigate('/admin/'+p)}/>:<FieldScreen page={fieldPage} onLogout={shared?shared.signOut:()=>navigate('/start')} install={install}/>}
 </motion.main></AnimatePresence>
 {!admin&&!farmer&&<nav className="bottom-nav">{fieldNav.map(([key,Icon])=><button key={key} className={fieldPage===key?'nav-active':''} onClick={()=>navigate(key==='home'?'/field':'/field/'+key)}>{fieldPage===key&&<motion.i className="nav-indicator" layoutId="field-active" transition={{type:'spring',stiffness:420,damping:34}}/>}<Icon size={22}/><span>{t(key)}</span>{key==='logs'&&ownAttention>0&&<em className="nav-dot-badge">{ownAttention}</em>}</button>)}</nav>}
 <Notice/>
 </div>
}
function Notice(){const {notice}=useApp();return notice?<div className="toast" role="status">{notice}</div>:null}
export default function App(){return <MotionConfig reducedMotion="user">{!localDemo?<Suspense fallback={<main className="workspace-start" role="status">Loading secure sign-in… / सुरक्षित लगइन खुल्दैछ…</main>}><SupabaseAccessGate><Shell/></SupabaseAccessGate></Suspense>:<StoreProvider><Shell/></StoreProvider>}</MotionConfig>}
