import React,{useEffect,useState} from 'react'
import {Home,ClipboardPlus,FileText,UserRound,LayoutDashboard,ClipboardCheck,Users,Contact,ChartNoAxesCombined,Menu,PanelLeftClose,Download,LogOut} from 'lucide-react'
import {StoreProvider,useApp,displayName} from './ui/store'
import {LanguageSwitch,SyncBar,Heading} from './ui/common'
import {FieldScreen} from './ui/FieldScreen'
import {AdminScreen} from './ui/AdminScreen'
import type {Word} from './ui/strings'
import {AnimatePresence,MotionConfig,motion} from 'motion/react'
type FieldPage='home'|'log'|'logs'|'profile'
type AdminPage='overview'|'queue'|'users'|'directory'|'reports'
const fieldNav=[['home',Home],['log',ClipboardPlus],['logs',FileText],['profile',UserRound]] as const
const adminNav=[['overview',LayoutDashboard],['queue',ClipboardCheck],['users',Users],['directory',Contact],['reports',ChartNoAxesCombined]] as const
function Shell(){
 const {t,lang,install,state}=useApp()
 const [path,setPath]=useState(location.pathname)
 const [drawer,setDrawer]=useState(false),[collapsed,setCollapsed]=useState(false),[closed,setClosed]=useState(false)
 const admin=path.startsWith('/admin')
 const segment=path.split('/')[2]||''
 const fieldPage:FieldPage=fieldNav.some(([k])=>k===segment)?segment as FieldPage:'home'
 const adminPage:AdminPage=adminNav.some(([k])=>k===segment)?segment as AdminPage:'overview'
 const navigate=(p:string)=>{history.pushState({},'',p);setPath(p);setDrawer(false);setClosed(false);window.scrollTo(0,0)}
 useEffect(()=>{const pop=()=>setPath(location.pathname);window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[])
 const tech=state.users.find(u=>u.id==='tech-1')
 return <div className={'app '+(admin?'admin-app':'field-app')}>
 <header className="topbar"><div className="brand-lockup">{admin&&<button className="icon-button menu-toggle" aria-label={t('menu')} onClick={()=>{if(window.innerWidth<900)setDrawer(!drawer);else setCollapsed(!collapsed)}}><Menu/></button>}<img src="/icon.svg" alt=""/><div><strong>{t('brand')}</strong><small>{t('subtitle')}</small></div></div><div className="header-actions"><LanguageSwitch/><button className="header-link" onClick={()=>navigate(admin?'/field':'/admin')}>{t(admin?'field':'admin')}</button></div></header>
 <SyncBar/>
 {admin&&<><div className={'drawer-shade '+(drawer?'show':'')} onClick={()=>setDrawer(false)}/><aside className={'admin-sidebar '+(drawer?'open ':'')+(collapsed?'collapsed':'')}><button className="collapse-button" onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={20}/><span>{t('menu')}</span></button>{adminNav.map(([key,Icon])=><button key={key} title={t(key)} className={adminPage===key?'nav-active':''} onClick={()=>navigate('/admin/'+key)}><Icon size={21}/><span>{t(key)}</span></button>)}</aside></>}
 <AnimatePresence mode="wait" initial={false}><motion.main key={path} className="content" initial={{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}} transition={{duration:.18}}>
 {closed?<section className="panel"><Heading title="demo"/><button className="primary" onClick={()=>setClosed(false)}>{t('login')}</button></section>:admin?<AdminScreen page={adminPage}/>:<FieldScreen page={fieldPage} navigate={p=>navigate('/field/'+p)} onLogout={()=>setClosed(true)} install={install}/>}
 </motion.main></AnimatePresence>
 {!admin&&!closed&&<nav className="bottom-nav">{fieldNav.map(([key,Icon])=><button key={key} className={fieldPage===key?'nav-active':''} onClick={()=>navigate(key==='home'?'/field':'/field/'+key)}>{fieldPage===key&&<motion.i className="nav-indicator" layoutId="field-active" transition={{type:'spring',stiffness:420,damping:34}}/>}<Icon size={22}/><span>{t(key)}</span></button>)}</nav>}
 <Notice/>
 </div>
}
function Notice(){const {notice}=useApp();return notice?<div className="toast" role="status">{notice}</div>:null}
export default function App(){return <MotionConfig reducedMotion="user"><StoreProvider><Shell/></StoreProvider></MotionConfig>}
