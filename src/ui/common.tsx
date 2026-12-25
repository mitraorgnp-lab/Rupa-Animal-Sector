import React,{useEffect,useState} from 'react'
import {X,Wifi,WifiOff,ListChecks,RefreshCw,Maximize2,Minimize2} from 'lucide-react'
import {useApp} from './store'
import type {LogStatus} from '../data/records'
import type {Change} from '../lib/workspaceChanges'
import type {Word} from './strings'
import {motion} from 'motion/react'
export function Modal({title,children,onClose,drawer=false,expandable=false,defaultExpanded=false}:{title:string;children:React.ReactNode;onClose:()=>void;drawer?:boolean;expandable?:boolean;defaultExpanded?:boolean}){
 const {t,lang}=useApp()
 const [expanded,setExpanded]=useState(defaultExpanded)
 const toggleLabel=expanded?(lang==='ne'?'सङ्कुचित गर्नुहोस्':'Collapse'):(lang==='ne'?'विस्तार गर्नुहोस्':'Expand')
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[onClose])
 const modalClass='modal '+(drawer?'review-drawer'+(expanded?' review-drawer-expanded':''):(expanded?'modal-expanded':''))
 return <motion.div className={'backdrop '+(drawer?'drawer-backdrop':'')} initial={{opacity:0}} animate={{opacity:1}} transition={{duration:.18}} onMouseDown={onClose}><motion.section className={modalClass} initial={drawer?{x:70,opacity:0}:{y:10,opacity:0}} animate={{x:0,y:0,opacity:1}} transition={{duration:.23,ease:'easeOut'}} role="dialog" aria-modal="true" aria-label={title} onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><div className="modal-head-actions">{expandable&&<button type="button" className="icon-button modal-expand-btn" aria-label={toggleLabel} aria-pressed={expanded} title={toggleLabel} onClick={()=>setExpanded(v=>!v)}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>}<button className="icon-button" aria-label={t('close')} onClick={onClose}><X/></button></div></div>{children}</motion.section></motion.div>
}
export function Status({status}:{status:LogStatus}){const {t}=useApp();return <span className={'status '+status}>{t(status)}</span>}
function changeLabel(kind:Change['kind'],lang:'ne'|'en'):string{
 const map:Record<Change['kind'],[string,string]>={
  farmer:['नयाँ किसान दर्ता','New farmer registration'],
  farmer_update:['किसान र पशु अद्यावधिक','Farmer & animal update'],
  farmer_livestock:['पशु संख्या अद्यावधिक','Livestock counts update'],
  rate:['सेवा दर अद्यावधिक','Service rate update'],
  service:['सेवा अभिलेख','Service visit'],
  decision:['स्वीकृति निर्णय','Approval decision'],
  call:['प्राविधिक अनुरोध','Technician call'],
  response:['फलोअप जवाफ','Follow-up response'],
  read:['सूचना पढियो','Read status'],
  review:['विवरण समीक्षा','Record review'],
  alert:['सुरक्षा चेतावनी','Security alert'],
  payment_batch:['भुक्तानी ब्याच','Payment batch'],
  settings:['सेटिङ अद्यावधिक','Settings update']
 }
 return map[kind][lang==='ne'?0:1]
}
export function HeaderSyncControl(){
 const {online,t,lang,shared}=useApp()
 const [showQueue,setShowQueue]=useState(false)
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 if(shared){
  const syncedText=shared.lastSyncedAt
   ?new Date(shared.lastSyncedAt).toLocaleTimeString(lang==='ne'?'ne-NP':'en-GB',{timeZone:'Asia/Kathmandu',hour:'2-digit',minute:'2-digit'})
   :null
  return <><div className="header-sync-mini" role="status" aria-label={tr('सिङ्क स्थिति','Sync status')}>
   <div className="header-sync-top">
    <span className={'mini-conn-pill '+(online?'connected':'disconnected')}>
     {online?<Wifi size={11}/>:<WifiOff size={11}/>}
     <span>{t(online?'online':'offline')}</span>
    </span>
    <button
     type="button"
     className="mini-sync-btn"
     disabled={shared.busy||!online}
     onClick={shared.refresh}
     title={t('sync')}
     aria-label={t('sync')}
    >
     <RefreshCw size={11} className={shared.busy?'spin':''}/>
     <span>{shared.busy?'…':tr('सिङ्क','Sync')}</span>
    </button>
   </div>
   <div className="header-sync-meta">
    {syncedText&&<span>{syncedText}</span>}
    {shared.pending>0&&<button type="button" className="mini-queue-link" onClick={()=>setShowQueue(true)}>
     <ListChecks size={11}/> {shared.pending}
    </button>}
    {shared.error&&shared.pending===0&&<button type="button" className="mini-queue-link mini-queue-err" onClick={()=>setShowQueue(true)}>!</button>}
   </div>
  </div>
  {showQueue&&<Modal title={tr('अफलाइन सिङ्क सूची','Offline sync queue')} onClose={()=>setShowQueue(false)}>
   <div className="detail-list">
    <p>{online?tr('इन्टरनेट जडान छ। बाँकी परिवर्तनहरू क्रमशः पठाइँदैछन्।','Online. Queued items are sent in order.'):tr('अफलाइन मोड: विवरण यस उपकरणमा सुरक्षित छन् र इन्टरनेट आएपछि स्वतः सिङ्क हुन्छन्।','Offline mode: changes are safely cached on this device and will sync automatically once reconnected.')}</p>
    {syncedText&&<p><small>{tr('अन्तिम सफल सिङ्क (नेपाल समय)','Last successful sync (Nepal time)')}: {syncedText}</small></p>}
    {shared.error&&<p className="reason" role="alert">{shared.error}</p>}
    {shared.queuedBatches.length?<div className="follow-up-list">
     {shared.queuedBatches.map((batch,idx)=>{
      const labels=Array.from(new Set(batch.commands.map(c=>changeLabel(c.kind,lang)))).join(' · ')
      return <article className="follow-up-card" key={batch.key??batch.operation}>
       <div className="row-between"><b>#{idx+1} · {labels}</b><small>{batch.offline?tr('अफलाइन','Offline'):tr('बाँकी','Queued')}</small></div>
       <small>{batch.commands.length} {tr('परिवर्तन','change(s)')}{batch.queuedAt?` · ${new Date(batch.queuedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`:''}</small>
      </article>
     })}
    </div>:<p>{tr('पठाउन बाँकी कुनै परिवर्तन छैन।','All changes are synced.')}</p>}
    <div className="inline-actions">
     <button type="button" className="primary" disabled={shared.busy||!online} onClick={()=>{shared.refresh();setShowQueue(false)}}>{t('sync')}</button>
     {shared.pending>0&&shared.error&&<button type="button" className="danger" disabled={shared.busy||!online} onClick={()=>{shared.discard();setShowQueue(false)}}>{tr('असफल परिवर्तन त्याग्नुहोस्','Discard failed submission')}</button>}
    </div>
   </div>
  </Modal>}</>
 }
 return <div className="header-sync-mini" role="status">
  <span className={'mini-conn-pill '+(online?'connected':'disconnected')}>
   {online?<Wifi size={11}/>:<WifiOff size={11}/>}
   <span>{t(online?'online':'offline')}</span>
  </span>
  <span className="header-sync-meta">{lang==='ne'?'स्थानीय':'Demo'}</span>
 </div>
}
export function SyncBar(){
 const {online,lang,shared}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 if(!shared?.error)return null
 return <div className="sync-bar sync-error-strip" role="alert">
  <span className="workspace-error">{shared.error}</span>
  {shared.pending>0&&<button type="button" className="danger compact" disabled={shared.busy||!online} onClick={shared.discard}>{tr('असफल हटाउनुहोस्','Discard failed')}</button>}
 </div>
}
export function Heading({title,action}:{title:Word;action?:React.ReactNode}){const {t}=useApp();return <div className="page-heading"><div><span className="eyebrow">{t('brand')}</span><h1>{t(title)}</h1></div>{action}</div>}
export function Empty(){const {t}=useApp();return <p className="empty">{t('noData')}</p>}
export function LanguageSwitch(){const {lang,setLang}=useApp();return <div className="language-switch" aria-label="Language"><button className={lang==='ne'?'selected':''} onClick={()=>setLang('ne')}>ने</button><button className={lang==='en'?'selected':''} onClick={()=>setLang('en')}>EN</button></div>}
