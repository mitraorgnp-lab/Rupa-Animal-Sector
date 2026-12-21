import React,{useEffect} from 'react'
import {X,Wifi,WifiOff} from 'lucide-react'
import {useApp} from './store'
import type {LogStatus} from '../data/records'
import type {Word} from './strings'
import {motion} from 'motion/react'
export function Modal({title,children,onClose,drawer=false}:{title:string;children:React.ReactNode;onClose:()=>void;drawer?:boolean}){
 const {t}=useApp()
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[onClose])
 return <motion.div className={'backdrop '+(drawer?'drawer-backdrop':'')} initial={{opacity:0}} animate={{opacity:1}} transition={{duration:.18}} onMouseDown={onClose}><motion.section className={'modal '+(drawer?'review-drawer':'')} initial={drawer?{x:70,opacity:0}:{y:10,opacity:0}} animate={{x:0,y:0,opacity:1}} transition={{duration:.23,ease:'easeOut'}} role="dialog" aria-modal="true" aria-label={title} onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label={t('close')} onClick={onClose}><X/></button></div>{children}</motion.section></motion.div>
}
export function Status({status}:{status:LogStatus}){const {t}=useApp();return <span className={'status '+status}>{t(status)}</span>}
export function SyncBar(){const {online,t,lang,shared}=useApp()
 if(shared)return <div className="sync-bar shared-sync">
  <span role="status">{online?<Wifi size={16}/>:<WifiOff size={16}/>}{t(online?'online':'offline')} · {lang==='ne'?'साझा कार्यक्षेत्र':'Shared workspace'} · {shared.pending} {lang==='ne'?'पठाउन बाँकी':'pending sync'}</span>
  <button className="secondary compact" disabled={shared.busy||!online} onClick={shared.refresh}>{shared.busy?'…':t('sync')}</button>
  {shared.error&&<><span className="workspace-error" role="alert">{shared.error}</span>{shared.pending>0&&<button className="secondary compact" disabled={shared.busy||!online} onClick={shared.discard}>{lang==='ne'?'असफल परिवर्तन त्याग्नुहोस्':'Discard failed submission'}</button>}</>}
 </div>
 return <div className="sync-bar"><span className={'connection-pill '+(online?'connected':'disconnected')}>{online?<Wifi size={16}/>:<WifiOff size={16}/>} {t(online?'online':'offline')}</span><span>{lang==='ne'?'स्थानीय कार्यक्षेत्र · साझा डाटाबेस जोडिएको छैन':'Local workspace · shared database not connected'}</span></div>}
export function Heading({title,action}:{title:Word;action?:React.ReactNode}){const {t}=useApp();return <div className="page-heading"><div><span className="eyebrow">{t('brand')}</span><h1>{t(title)}</h1></div>{action}</div>}
export function Empty(){const {t}=useApp();return <p className="empty">{t('noData')}</p>}
export function LanguageSwitch(){const {lang,setLang}=useApp();return <div className="language-switch" aria-label="Language"><button className={lang==='ne'?'selected':''} onClick={()=>setLang('ne')}>ने</button><button className={lang==='en'?'selected':''} onClick={()=>setLang('en')}>EN</button></div>}
