import {useMemo,useState} from 'react'
import {CalendarDays,Camera,ClipboardList,MapPin,PhoneCall,Search,ShieldCheck,TriangleAlert,UserCheck} from 'lucide-react'
import {historicalOutcomeLabel,serviceTypes,wardLabel,type Log,type ServiceType,type User} from '../data/records'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {calculateSingleTechnicianBalance} from '../lib/payments'
import {buildTelHref} from '../lib/technicianRequests'
import {Empty,Modal,Status} from './common'
import {ServicePhoto} from './ServicePhoto'
import {displayName,useApp} from './store'

export function TechnicianWorkHistoryModal({
 technician,
 logs,
 onReviewLog,
 onClose
}:{
 technician:User
 logs:Log[]
 onReviewLog:(log:Log)=>void
 onClose:()=>void
}){
 const {state,t,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en

 const [statusFilter,setStatusFilter]=useState<'all'|'approved'|'pending'|'rejected'>('all')
 const [typeFilter,setTypeFilter]=useState<'all'|ServiceType>('all')
 const [search,setSearch]=useState('')

 const balance=useMemo(
  ()=>calculateSingleTechnicianBalance(technician,logs,state.paymentBatches||[]),
  [technician,logs,state.paymentBatches]
 )

 const counts=useMemo(()=>({
  all:logs.length,
  approved:logs.filter(l=>l.status==='approved').length,
  pending:logs.filter(l=>l.status==='pending').length,
  rejected:logs.filter(l=>l.status==='rejected').length
 }),[logs])

 const filtered=useMemo(()=>{
  const q=search.trim().toLowerCase()
  return logs.filter(l=>{
   if(statusFilter!=='all'&&l.status!==statusFilter)return false
   if(typeFilter!=='all'&&l.type!==typeFilter)return false
   if(!q)return true
   const f=state.farmers.find(x=>x.id===l.farmerId)
   return [
    f?.name,
    f?.nameNe,
    f?.phone,
    l.animalTag,
    t(l.type),
    l.notes,
    l.locationVerification?.problemNote,
    l.symptoms,
    l.medicine,
    l.vaccine,
    l.reason
   ].some(v=>String(v||'').toLowerCase().includes(q))
  })
 },[logs,statusFilter,typeFilter,search,state.farmers,t])

 const fmt=(n:number)=>lang==='ne'?toNepaliDigits(String(n)):String(n)
 const techTel=buildTelHref(technician.phone)
 const techDisplayName=displayName(technician,lang)||tr('(नाम नलेखिएको)','(Unnamed technician)')
 const wardText=technician.wards.length===7
  ?tr('सबै वडा (१–७)','All wards (1–7)')
  :technician.wards.length
  ?technician.wards.map(w=>wardLabel(w,lang)).join(', ')
  :'—'

 return <Modal
  drawer
  expandable
  defaultExpanded
  title={`${techDisplayName} · ${tr('विगतको कार्य इतिहास','Past work history')}`}
  onClose={onClose}
 >
  <div className="detail-list">
   <div className="req-party-card party-tech">
    <span className="party-kicker"><UserCheck size={14}/> {tr('प्राविधिक विवरण','Technician overview')}</span>
    <div className="req-compact-head">
     <div className="req-farmer-identity">
      <b>{techDisplayName}</b>
      <span className="ward-tech-badge ward-badge-soft">
       <MapPin size={11}/> {wardText}
      </span>
      <span className={'status '+(technician.active?'approved':'rejected')}>
       {t(technician.active?'active':'inactive')}
      </span>
     </div>
     {techTel&&technician.phone&&<a className="call-action-pill" href={techTel}>
      <PhoneCall size={13}/> <span>{technician.phone}</span>
     </a>}
    </div>
    <small>{t('license')}: <b>{technician.licenseNumber||t('licenseMissing')}</b>{technician.email?` · ${technician.email}`:''}</small>
    <div className="history-detail-grid" style={{marginTop:'.35rem'}}>
     <div>
      <small>{tr('जम्मा कार्य','Completed works')}</small>
      <strong>{fmt(counts.all)}</strong>
     </div>
     <div>
      <small>{t('approved')}</small>
      <strong>{fmt(counts.approved)}</strong>
     </div>
     <div>
      <small>{t('pending')}</small>
      <strong>{fmt(counts.pending)}</strong>
     </div>
     <div>
      <small>{t('rejected')}</small>
      <strong>{fmt(counts.rejected)}</strong>
     </div>
     <div>
      <small>{tr('जम्मा कमाई','Total earned')}</small>
      <strong>{tr('रु.','NPR')} {balance.totalEarnedNpr.toFixed(2)}</strong>
     </div>
     <div>
      <small>{tr('बाँकी भुक्तानी','Payment remaining')}</small>
      <strong>{tr('रु.','NPR')} {balance.remainingNpr.toFixed(2)}</strong>
     </div>
    </div>
   </div>

   <div className="chips" role="tablist" aria-label={tr('कार्य स्थिति फिल्टर','Filter work status')}>
    {(['all','approved','pending','rejected'] as const).map(k=><button
     type="button"
     role="tab"
     key={k}
     aria-selected={statusFilter===k}
     className={statusFilter===k?'chip chosen':'chip'}
     onClick={()=>setStatusFilter(k)}
    >
     {t(k)} ({fmt(counts[k])})
    </button>)}
   </div>

   <div className="inline-actions" style={{marginTop:0}}>
    <div className="ward-farmer-search" style={{flex:'1 1 260px',marginTop:0}}>
     <Search size={16} aria-hidden="true"/>
     <input
      type="search"
      aria-label={tr('किसान, पशु ट्याग, सेवा वा टिपोट खोज्नुहोस्','Search farmer, animal tag, service or notes')}
      value={search}
      onChange={e=>setSearch(e.target.value)}
      placeholder={tr('किसान, पशु ट्याग, सेवा वा टिपोट खोज्नुहोस्','Search farmer, animal tag, service or notes')}
     />
    </div>
    <select
     aria-label={t('service')}
     style={{width:'auto',minWidth:'165px'}}
     value={typeFilter}
     onChange={e=>setTypeFilter(e.target.value as 'all'|ServiceType)}
    >
     <option value="all">{t('service')} · {t('all')}</option>
     {serviceTypes.map(k=><option key={k} value={k}>{t(k)}</option>)}
    </select>
   </div>

   <div className="history-section-head">
    <h3>{tr('विगतका कार्य अभिलेख','Past work records')}</h3>
    <small>{fmt(filtered.length)} {tr('अभिलेख','record(s)')}</small>
   </div>

   {filtered.length>0?<div className="history-timeline">
    {filtered.map(log=>{
     const farmerObj=state.farmers.find(f=>f.id===log.farmerId)
     const noteText=(log.locationVerification?.problemNote||log.notes||'').trim()
     const detailPairs:[string,string][]=[
      ...(log.symptoms?[[tr('लक्षण','Symptoms'),log.symptoms] as [string,string]]:[]),
      ...(log.medicine?[[tr('औषधी','Medicine'),log.medicine] as [string,string]]:[]),
      ...(log.vaccine?[[tr('खोप','Vaccine'),log.vaccine] as [string,string]]:[]),
      ...(log.dose?[[tr('मात्रा','Dose'),log.dose] as [string,string]]:[]),
      ...(log.bull?[[tr('बहर / सिमेन','Bull / semen'),log.bull] as [string,string]]:[]),
      ...(log.breed&&log.species!=='other'?[[tr('जात','Breed'),log.breed] as [string,string]]:[]),
      ...(log.historical?.outcome?[[tr('नतिजा','Outcome'),historicalOutcomeLabel(log.historical.outcome,lang)] as [string,string]]:[]),
      ...(log.nonReturnCheckDate?[[tr('२१ दिन जाँच','21-day check'),formatBilingualDate(log.nonReturnCheckDate,lang)] as [string,string]]:[]),
      ...(log.expectedCalvingDate?[[tr('सम्भावित ब्याउने मिति','Est. calving'),formatBilingualDate(log.expectedCalvingDate,lang)] as [string,string]]:[])
     ]
     return <article className="history-event-card" key={log.id}>
      <div className="row-between">
       <div className="history-event-title">
        <span className="eyebrow">{t(log.type)}</span>
        {log.historical&&<span className="os-badge os-web">{tr('ऐतिहासिक','Historical')}</span>}
       </div>
       <Status status={log.status}/>
      </div>
      <div className="history-event-meta">
       <span><CalendarDays size={13}/> {log.date?formatBilingualDate(log.date,lang):'—'}</span>
       <span><b>{displayName(farmerObj,lang)}</b>{farmerObj?` · ${wardLabel(farmerObj.ward,lang)}`:''}</span>
       {log.animalTag&&<span className="ward-tech-badge">{log.animalTag}</span>}
       {!log.historical&&log.locationVerification
        ?(log.locationVerification.verified
          ?<small className="os-badge os-native"><ShieldCheck size={12}/>{tr('प्रमाणित','Verified')}</small>
          :<small className="flagged-pill"><TriangleAlert size={12}/>{tr('स्थान फरक','Flagged')}</small>)
        :(!log.historical&&log.lat!==null&&log.lng!==null?<small className="os-badge os-web"><MapPin size={12}/>{tr('जीपीएस','GPS')}</small>:null)}
      </div>
      {log.status==='approved'&&!log.historical&&typeof log.rate==='number'&&Number.isFinite(log.rate)&&<span className="log-earning-badge">{tr('कमाई','Earning')}: {tr('रु.','NPR')} {log.rate.toFixed(2)}</span>}
      {detailPairs.length>0&&<dl className="history-detail-grid">
       {detailPairs.map(([label,value])=><div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
       </div>)}
      </dl>}
      {noteText&&<p className="history-event-note"><ClipboardList size={13}/> <span>{noteText}</span></p>}
      {log.reason&&<p className={log.status==='rejected'?'reason':'history-event-note'} style={{margin:0}}>{tr('प्रशासन कैफियत','Admin note')}: {log.reason}</p>}
      {log.photo&&<div className="review-photo-card">
       <div className="completion-photo-head">
        <strong><Camera size={14}/> {tr('प्रमाण तस्बिर · किसान, नागरिकता र पशु','Combined proof photo · Farmer, citizenship & animal')}</strong>
       </div>
       <ServicePhoto value={log.photo}/>
      </div>}
      <div className="inline-actions" style={{margin:'.1rem 0 0'}}>
       <button type="button" className="secondary compact" onClick={()=>onReviewLog(log)}>
        {t('review')}
       </button>
      </div>
     </article>
    })}
   </div>:<Empty/>}
  </div>
 </Modal>
}
