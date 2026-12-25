import {useState} from 'react'
import {ArrowUpRight,MapPin} from 'lucide-react'
import type {WardDashboardRow} from '../lib/adminDashboard'
import {useApp} from './store'

export function WardChart({
 counts,
 details,
 periodLabel,
 onViewWard
}:{
 counts:number[]
 details?:WardDashboardRow[]
 periodLabel?:string
 onViewWard?:(ward:number)=>void
}){
 const {t,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [selected,setSelected]=useState(1)
 const max=Math.max(1,...counts)
 const detail=details?.find(w=>w.ward===selected)
 const hasAny=counts.some(c=>c>0)
 return <section className="panel">
  <div className="panel-head">
   <div>
    <h2><MapPin size={19}/> {t('distribution')}</h2>
    {periodLabel&&<small className="panel-sub">{periodLabel}</small>}
   </div>
   {detail&&onViewWard&&<button type="button" className="secondary compact" onClick={()=>onViewWard(selected)}>
    {tr(`वडा ${selected} अभिलेख`,`Ward ${selected} records`)} <ArrowUpRight size={14}/>
   </button>}
  </div>
  {details&&<div className="chart-legend-row chart-legend-tight" aria-hidden="true">
   <span><i style={{background:'#17804c'}}/>{tr('स्वीकृत','Approved')}</span>
   <span><i style={{background:'#d97706'}}/>{tr('बाँकी','Pending')}</span>
   <span><i style={{background:'#c8332b'}}/>{tr('अस्वीकृत','Rejected')}</span>
  </div>}
  <div className="ward-chart">{counts.map((count,index)=>{
   const ward=index+1
   const rowDetail=details?.[index]
   const widthPct=count>0?Math.max(6,(count/max)*100):0
   return <button type="button" key={ward} className={'ward-chart-row '+(selected===ward?'selected':'')} aria-pressed={selected===ward} onClick={()=>setSelected(ward)}>
    <span>{t('ward')} {ward}</span>
    <span className="bar-track ward-stacked-track">
     {rowDetail&&count>0?<span className="ward-stack-fill" style={{width:widthPct+'%'}}>
      {rowDetail.approved>0&&<i className="ward-seg-approved" style={{width:(rowDetail.approved/count*100)+'%'}}/>}
      {rowDetail.pending>0&&<i className="ward-seg-pending" style={{width:(rowDetail.pending/count*100)+'%'}}/>}
      {rowDetail.rejected>0&&<i className="ward-seg-rejected" style={{width:(rowDetail.rejected/count*100)+'%'}}/>}
     </span>:count>0?<i style={{width:widthPct+'%'}}/>:null}
    </span>
    <b className="ward-bar-value">{count}{rowDetail&&hasAny?<small> ({rowDetail.sharePercent}%)</small>:null}</b>
   </button>
  })}</div>
  {detail?<div className="ward-inspector-grid" aria-live="polite">
   <div className="ward-inspector-cell">
    <small>{tr('स्वीकृत / बाँकी / अस्वीकृत','Approved / Pending / Rejected')}</small>
    <strong>{detail.approved} / {detail.pending} / {detail.rejected}</strong>
   </div>
   <div className="ward-inspector-cell">
    <small>{tr('दर्ता किसान','Farmers')}</small>
    <strong>{detail.farmers}</strong>
   </div>
   <div className={'ward-inspector-cell '+(detail.activeTechnicians===0?'ward-cell-warn':'')}>
    <small>{tr('सक्रिय प्राविधिक','Active technicians')}</small>
    <strong>{detail.activeTechnicians===0?tr('० (कभर छैन)','0 (Uncovered)'):detail.activeTechnicians}</strong>
   </div>
   <div className="ward-inspector-cell">
    <small>{tr('सक्रिय अनुरोध','Open requests')}</small>
    <strong>{detail.openRequests}</strong>
   </div>
  </div>:<p className="chart-caption">{t('ward')} {selected} · {counts[selected-1]||0} {t('service')}</p>}
 </section>
}
