import React,{lazy,Suspense,useEffect,useState} from 'react'
import {Home,ClipboardPlus,FileText,UserRound,LayoutDashboard,ClipboardCheck,Users,Contact,ChartNoAxesCombined,Menu,PanelLeftClose} from 'lucide-react'
import {StoreProvider,useApp} from './ui/store'
import {LanguageSwitch,SyncBar} from './ui/common'
import {FieldScreen} from './ui/FieldScreen'
import {AdminScreen} from './ui/AdminScreen'
import {FarmerScreen} from './ui/FarmerScreen'
import {WorkspaceStart} from './ui/WorkspaceStart'
import {supabaseEnabled,sharedWorkspace} from './lib/supabaseConfig'
import type {WorkspaceRole} from './lib/workspaceProfiles'
import {AnimatePresence,MotionConfig,motion} from 'motion/react'
type FieldPage='home'|'log'|'logs'|'profile'|'history'
type AdminPage='overview'|'queue'|'users'|'directory'|'reports'
const SupabaseAccessGate=lazy(()=>import('./ui/SupabaseAccessGate').then(module=>({default:module.SupabaseAccessGate})))
const fieldNav=[['home',Home],['log',ClipboardPlus],['logs',FileText],['profile',UserRound]] as const
const adminNav=[['overview',LayoutDashboard],['queue',ClipboardCheck],['users',Users],['directory',Contact],['reports',ChartNoAxesCombined]] as const
function Shell(){
 const {state,t,lang,install,activeUserId,setActiveUserId,workspaceUsers,shared}=useApp()
 const pendingApprovals=state.logs.filter(l=>l.status==='pending').length
 const [path,setPath]=useState(location.pathname)
 const [drawer,setDrawer]=useState(false),[collapsed,setCollapsed]=useState(false)
 const profile=workspaceUsers.find(u=>u.id===activeUserId&&u.active)
 const admin=shared?profile?.role==='admin':path.startsWith('/admin')
 const farmer=shared?profile?.role==='farmer':path.startsWith('/farmer')
 const root=admin?'/admin':farmer?'/farmer':'/field'
 const segment=path.startsWith(root+'/')?path.split('/')[2]||'':''
 const fieldPage:FieldPage=segment==='history'?'history':fieldNav.some(([k])=>k===segment)?segment as FieldPage:'home'
 const adminPage:AdminPage=adminNav.some(([k])=>k===segment)?segment as AdminPage:'overview'
 const navigate=(p:string)=>{history.pushState({},'',p);setPath(p);setDrawer(false);window.scrollTo(0,0)}
 const openWorkspace=(id:string,role:WorkspaceRole)=>{setActiveUserId(id);sessionStorage.setItem('rupa-workspace-opened','yes');sessionStorage.removeItem('rupa-edit-log');sessionStorage.removeItem('rupa-request-id');navigate(role==='admin'?'/admin':role==='farmer'?'/farmer':'/field')}
 useEffect(()=>{const pop=()=>setPath(location.pathname);window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[])
 const expectedRole=admin?'admin':farmer?'farmer':'technician'
 if(!shared&&(path==='/start'||profile?.role!==expectedRole||(path==='/'&&!sessionStorage.getItem('rupa-workspace-opened'))))return <WorkspaceStart onOpen={openWorkspace}/>
 return <div className={'app '+(admin?'admin-app':'field-app')}>
 <header className="topbar"><div className="brand-lockup">{admin&&<button className="icon-button menu-toggle" aria-label={t('menu')} onClick={()=>{if(window.innerWidth<900)setDrawer(!drawer);else setCollapsed(!collapsed)}}><Menu/></button>}<img src="/icon.svg" alt=""/><div><strong>{t('brand')}</strong><small>{t('subtitle')}</small></div></div><div className="header-actions"><LanguageSwitch/><button className="secondary compact" onClick={shared?shared.signOut:()=>navigate('/start')}><UserRound size={17}/>{shared?t('logout'):lang==='ne'?'कार्य क्षेत्र बदल्नुहोस्':'Change workspace'}</button></div></header>
 <SyncBar/>
 {admin&&<><div className={'drawer-shade '+(drawer?'show':'')} onClick={()=>setDrawer(false)}/><aside className={'admin-sidebar '+(drawer?'open ':'')+(collapsed?'collapsed':'')}><button className="collapse-button" onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={20}/><span>{t('menu')}</span></button>{adminNav.map(([key,Icon])=><button key={key} title={t(key)} className={adminPage===key?'nav-active':''} onClick={()=>navigate('/admin/'+key)}><Icon size={21}/><span>{t(key)}</span>{key==='queue'&&pendingApprovals>0&&<em className="nav-badge">{pendingApprovals}</em>}</button>)}</aside></>}
 <AnimatePresence mode="wait" initial={false}><motion.main key={path} className="content" initial={{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}} transition={{duration:.18}}>
 {farmer?<FarmerScreen/>:admin?<AdminScreen page={adminPage}/>:<FieldScreen page={fieldPage} navigate={p=>navigate('/field/'+p)} onLogout={shared?shared.signOut:()=>navigate('/start')} install={install}/>}
 </motion.main></AnimatePresence>
 {!admin&&!farmer&&<nav className="bottom-nav">{fieldNav.map(([key,Icon])=><button key={key} className={fieldPage===key?'nav-active':''} onClick={()=>{if(key==='log'&&fieldPage!=='log'){sessionStorage.removeItem('rupa-edit-log');sessionStorage.removeItem('rupa-request-id')}navigate(key==='home'?'/field':'/field/'+key)}}>{fieldPage===key&&<motion.i className="nav-indicator" layoutId="field-active" transition={{type:'spring',stiffness:420,damping:34}}/>}<Icon size={22}/><span>{t(key)}</span></button>)}</nav>}
 <Notice/>
 </div>
}
function Notice(){const {notice}=useApp();return notice?<div className="toast" role="status">{notice}</div>:null}
export default function App(){return <MotionConfig reducedMotion="user">{supabaseEnabled||sharedWorkspace?<Suspense fallback={<main className="workspace-start" role="status">Loading secure sign-in… / सुरक्षित लगइन खुल्दैछ…</main>}><SupabaseAccessGate><Shell/></SupabaseAccessGate></Suspense>:<StoreProvider><Shell/></StoreProvider>}</MotionConfig>}
