import {useMemo,useState} from 'react'
import {CalendarDays,ClipboardList,MapPin,PhoneCall,Stethoscope,UserRound} from 'lucide-react'
import {historicalOutcomeLabel,wardLabel,type Farmer} from '../data/records'
import {animalDisplayLabel,buildFarmerAnimalHistory,livestockDisplayEntries} from '../lib/farmerLivestock'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {buildTelHref} from '../lib/technicianRequests'
import {Empty,Modal} from './common'
import {displayName,useApp} from './store'

export function FarmerAnimalHistoryModal({
 farmer,
 initialTag,
 defaultExpanded=false,
 onClose
}:{
 farmer:Farmer
 initialTag?:string
 defaultExpanded?:boolean
 onClose:()=>void
}){
 const {state,t,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en

 const history=useMemo(
  ()=>buildFarmerAnimalHistory(farmer,state.logs,state.technicianRequests||[],state.users),
  [farmer,state.logs,state.technicianRequests,state.users]
 )

 const [selectedKey,setSelectedKey]=useState<string>(()=>{
  if(initialTag){
   const found=history.animals.find(a=>a.tag.toLowerCase()===initialTag.trim().toLowerCase())
   if(found)return found.tag.toLowerCase()
  }
  return 'all'
 })

 const farmerTel=buildTelHref(farmer.phone)
 const livestockEntries=livestockDisplayEntries(farmer)
 const activeAnimal=selectedKey!=='all'&&selectedKey!=='untagged'
  ?history.animals.find(a=>a.tag.toLowerCase()===selectedKey)
  :undefined

 const visibleEntries=selectedKey==='all'
  ?history.allEntries
  :selectedKey==='untagged'
  ?history.untaggedEntries
  :(activeAnimal?.entries||[])

 const formatCount=(n:number)=>lang==='ne'?toNepaliDigits(String(n)):String(n)
 const techDisplay=(techId?:string,fallback?:string)=>{
  if(techId){
   const u=state.users.find(x=>x.id===techId)
   if(u)return displayName(u,lang)
  }
  return fallback||'—'
 }

 return <Modal
  drawer
  expandable
  defaultExpanded={defaultExpanded}
  title={`${displayName(farmer,lang)} · ${tr('पशु विवरण र इतिहास','Animals & history')}`}
  onClose={onClose}
 >
  <div className="detail-list">
   <div className="req-party-card party-farmer">
    <span className="party-kicker"><UserRound size={14}/> {tr('किसान विवरण','Farmer overview')}</span>
    <div className="req-compact-head">
     <div className="req-farmer-identity">
      <b>{displayName(farmer,lang)}</b>
      <span className="ward-tech-badge ward-badge-soft">
       <MapPin size={11}/> {wardLabel(farmer.ward,lang)}{farmer.tole?` · ${farmer.tole}`:''}
      </span>
     </div>
     {farmerTel&&farmer.phone&&<a className="call-action-pill" href={farmerTel}>
      <PhoneCall size={13}/> <span>{farmer.phone}</span>
     </a>}
    </div>
    {livestockEntries.length>0&&<div className="ward-farmer-livestock">
     {livestockEntries.map(entry=><span className="livestock-mini-pill" key={entry.key}>
      <img src={'/animals/'+entry.species+'.svg'} alt="" aria-hidden="true"/>
      <span>{entry.customName||animalDisplayLabel({species:entry.species},lang)}: <b>{formatCount(entry.count)}</b></span>
     </span>)}
    </div>}
   </div>

   <div className="chips" role="tablist" aria-label={tr('पशु छान्नुहोस्','Select animal')}>
    <button
     type="button"
     role="tab"
     aria-selected={selectedKey==='all'}
     className={selectedKey==='all'?'chip chosen':'chip'}
     onClick={()=>setSelectedKey('all')}
    >
     {tr('सबै इतिहास','All history')} ({formatCount(history.allEntries.length)})
    </button>
    {history.animals.map(animal=>{
     const key=animal.tag.toLowerCase()
     const label=animal.species?animalDisplayLabel({species:animal.species,breed:animal.breed},lang):''
     return <button
      type="button"
      role="tab"
      key={key}
      aria-selected={selectedKey===key}
      className={selectedKey===key?'chip chosen':'chip'}
      onClick={()=>setSelectedKey(key)}
     >
      {animal.tag}{label?` · ${label}`:''} ({formatCount(animal.serviceCount)})
     </button>
    })}
    {history.untaggedEntries.length>0&&<button
     type="button"
     role="tab"
     aria-selected={selectedKey==='untagged'}
     className={selectedKey==='untagged'?'chip chosen':'chip'}
     onClick={()=>setSelectedKey('untagged')}
    >
     {tr('ट्याग बिना','Untagged')} ({formatCount(history.untaggedEntries.length)})
    </button>}
   </div>

   {activeAnimal&&<section className="animal-profile-banner" aria-label={tr('पशु विवरण','Animal details')}>
    <div className="animal-profile-head">
     <img
      src={'/animals/'+(activeAnimal.species||'other')+'.svg'}
      alt=""
      aria-hidden="true"
      className="animal-profile-icon"
     />
     <div>
      <h3>{activeAnimal.tag}</h3>
      <small>{animalDisplayLabel({species:activeAnimal.species,breed:activeAnimal.breed},lang)}{activeAnimal.breed&&activeAnimal.species!=='other'?` · ${activeAnimal.breed}`:''}</small>
     </div>
    </div>
    <div className="history-detail-grid">
     <div>
      <small>{tr('जम्मा सेवा','Total visits')}</small>
      <strong>{formatCount(activeAnimal.serviceCount)}</strong>
     </div>
     {activeAnimal.ageMonths!=null&&<div>
      <small>{tr('उमेर','Age')}</small>
      <strong>{formatCount(activeAnimal.ageMonths)} {tr('महिना','mo')}</strong>
     </div>}
     <div>
      <small>{tr('पछिल्लो सेवा','Last service')}</small>
      <strong>{activeAnimal.lastServiceDate?formatBilingualDate(activeAnimal.lastServiceDate,lang):'—'}</strong>
     </div>
     {activeAnimal.lastServiceType&&<div>
      <small>{tr('पछिल्लो प्रकार','Last type')}</small>
      <strong>{t(activeAnimal.lastServiceType)}</strong>
     </div>}
    </div>
   </section>}

   <div className="history-section-head">
    <h3><Stethoscope size={17}/> {tr('सेवा तथा उपचार इतिहास','Service & medical history')}</h3>
    <small>{formatCount(visibleEntries.length)} {tr('अभिलेख','record(s)')}</small>
   </div>

   {visibleEntries.length>0?<div className="history-timeline">
    {visibleEntries.map(entry=>{
     const detailPairs:[string,string][]=[
      ...(entry.symptoms?[[tr('लक्षण','Symptoms'),entry.symptoms] as [string,string]]:[]),
      ...(entry.medicine?[[tr('औषधी','Medicine'),entry.medicine] as [string,string]]:[]),
      ...(entry.vaccine?[[tr('खोप','Vaccine'),entry.vaccine] as [string,string]]:[]),
      ...(entry.dose?[[tr('मात्रा','Dose'),entry.dose] as [string,string]]:[]),
      ...(entry.bull?[[tr('बहर / सिमेन','Bull / semen'),entry.bull] as [string,string]]:[]),
      ...(entry.breed&&entry.species!=='other'?[[tr('जात','Breed'),entry.breed] as [string,string]]:[]),
      ...(entry.historicalOutcome?[[tr('नतिजा','Outcome'),historicalOutcomeLabel(entry.historicalOutcome,lang)] as [string,string]]:[]),
      ...(entry.nonReturnCheckDate?[[tr('२१ दिन जाँच','21-day check'),formatBilingualDate(entry.nonReturnCheckDate,lang)] as [string,string]]:[]),
      ...(entry.expectedCalvingDate?[[tr('सम्भावित ब्याउने मिति','Est. calving'),formatBilingualDate(entry.expectedCalvingDate,lang)] as [string,string]]:[])
     ]
     return <article className="history-event-card" key={entry.id}>
      <div className="row-between">
       <div className="history-event-title">
        <span className="eyebrow">{t(entry.serviceType)}</span>
        {entry.isHistorical&&<span className="os-badge os-web">{tr('ऐतिहासिक','Historical')}</span>}
       </div>
      </div>
      <div className="history-event-meta">
       <span><CalendarDays size={13}/> {entry.date?formatBilingualDate(entry.date,lang):'—'}</span>
       {entry.animalTag&&<span className="ward-tech-badge">{entry.animalTag}</span>}
      </div>
      {detailPairs.length>0&&<dl className="history-detail-grid">
       {detailPairs.map(([label,value])=><div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
       </div>)}
      </dl>}
      {entry.notes&&<p className="history-event-note"><ClipboardList size={13}/> <span>{entry.notes}</span></p>}
      <small className="history-event-tech">{tr('प्राविधिक','Handled by')}: {techDisplay(entry.technicianId,entry.technicianName)}</small>
     </article>
    })}
   </div>:<Empty/>}
  </div>
 </Modal>
}
