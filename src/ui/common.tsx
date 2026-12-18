import React,{useEffect} from 'react'
import {X,Wifi,WifiOff} from 'lucide-react'
import {useApp} from './store'
import type {LogStatus} from '../data/mockData'
import type {Word} from './strings'
export function Modal({title,children,onClose}:{title:string;children:React.ReactNode;onClose:()=>void}){
 const {t}=useApp()
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[onClose])
 return <div className="backdrop" onMouseDown={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label={t('close')} onClick={onClose}><X/></button></div>{children}</section></div>
}
export function Status({status}:{status:LogStatus}){const {t}=useApp();return <span className={'status '+status}>{t(status)}</span>}
export function SyncBar(){const {online,t,notify}=useApp();return <div className="sync-bar"><span className={'connection-pill '+(online?'connected':'disconnected')}>{online?<Wifi size={16}/>:<WifiOff size={16}/>} {t(online?'online':'offline')}</span><span>0 {t('waiting')}</span><button className="text-button" onClick={()=>notify(t('syncInfo'))}>{t('sync')}</button></div>}
export function Heading({title,action}:{title:Word;action?:React.ReactNode}){const {t}=useApp();return <div className="page-heading"><div><span className="eyebrow">{t('brand')}</span><h1>{t(title)}</h1></div>{action}</div>}
export function Empty(){const {t}=useApp();return <p className="empty">{t('noData')}</p>}
export function LanguageSwitch(){const {lang,setLang}=useApp();return <div className="language-switch" aria-label="Language"><button className={lang==='ne'?'selected':''} onClick={()=>setLang('ne')}>ने</button><button className={lang==='en'?'selected':''} onClick={()=>setLang('en')}>EN</button></div>}
