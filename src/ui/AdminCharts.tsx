import {useEffect,useMemo,useState} from 'react'
import {ArrowUpRight,BarChart3,PieChart} from 'lucide-react'
import type {ServiceType} from '../data/records'
import type {DailyTrendPoint,ServiceBreakdownRow} from '../lib/adminDashboard'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {useApp} from './store'

const SERVICE_COLORS:Record<ServiceType,string>={
 ai:'#17804c',
 pd:'#1e74bd',
 vaccination:'#d97706',
 treatment:'#c95930',
 other:'#0f766e'
}

export function ActivityTrendChart({
 points,
 periodLabel,
 onViewDate
}:{
 points:DailyTrendPoint[]
 periodLabel:string
 onViewDate?:(date:string)=>void
}){
 const {lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en

 const defaultDate=useMemo(()=>{
  for(let i=points.length-1;i>=0;i--){
   if(points[i].total>0||points[i].requests>0)return points[i].date
  }
  return points[points.length-1]?.date||''
 },[points])

 const [selectedDate,setSelectedDate]=useState(defaultDate)
 useEffect(()=>{
  if(!points.some(p=>p.date===selectedDate))setSelectedDate(defaultDate)
 },[points,selectedDate,defaultDate])

 const selected=points.find(p=>p.date===selectedDate)||points[points.length-1]
 const maxVal=Math.max(1,...points.map(p=>p.total))
 const formatNpr=(value:number)=>value.toLocaleString(lang==='ne'?'ne-NP':'en-US',{maximumFractionDigits:value%1===0?0:2})

 return <section className="panel">
  <div className="panel-head">
   <div>
    <h2><BarChart3 size={19}/> {tr('दैनिक सेवा र अनुरोध प्रवृत्ति','Daily service & request trend')}</h2>
    <small className="panel-sub">{periodLabel} · {tr('कुनै दिनमा क्लिक गरी विवरण हेर्नुहोस्','Click any day bar to inspect details')}</small>
   </div>
   <div className="chart-legend-row" aria-hidden="true">
    <span><i style={{background:'#17804c'}}/>{tr('स्वीकृत','Approved')}</span>
    <span><i style={{background:'#d97706'}}/>{tr('बाँकी','Pending')}</span>
    <span><i style={{background:'#c8332b'}}/>{tr('अस्वीकृत','Rejected')}</span>
    <span><i style={{background:'#1e74bd',borderRadius:'50%'}}/>{tr('अनुरोध','Requests')}</span>
   </div>
  </div>

  <div className="trend-chart-wrap">
   <div className="trend-yaxis" aria-hidden="true">
    <span>{maxVal}</span>
    <span>{maxVal>1?Math.ceil(maxVal/2):''}</span>
    <span>0</span>
   </div>
   <div className="trend-bars" role="group" aria-label={tr('दैनिक सेवा चार्ट','Daily services bar chart')}>
    {points.map(pt=>{
     const isSelected=selected?.date===pt.date
     const totalPct=pt.total>0?Math.max(8,(pt.total/maxVal)*100):0
     const appPct=pt.total>0?(pt.approved/pt.total)*100:0
     const penPct=pt.total>0?(pt.pending/pt.total)*100:0
     const rejPct=pt.total>0?(pt.rejected/pt.total)*100:0
     const dayNum=pt.date.slice(8)
     const monthNum=pt.date.slice(5,7)
     return <button
      type="button"
      key={pt.date}
      className={'trend-col '+(isSelected?'selected':'')}
      aria-pressed={isSelected}
      aria-label={`${pt.date}: ${pt.total} services, ${pt.requests} requests`}
      onClick={()=>setSelectedDate(pt.date)}
     >
      <span className="trend-bar-top">
       {pt.requests>0&&<i className="trend-req-dot" title={`${pt.requests} request${pt.requests>1?'s':''}`}/>}
       {pt.total>0&&<small className="trend-count-num">{pt.total}</small>}
      </span>
      <span className="trend-track">
       {pt.total>0&&<span className="trend-stack" style={{height:`${totalPct}%`}}>
        {pt.rejected>0&&<i className="trend-seg-rejected" style={{height:`${rejPct}%`}}/>}
        {pt.pending>0&&<i className="trend-seg-pending" style={{height:`${penPct}%`}}/>}
        {pt.approved>0&&<i className="trend-seg-approved" style={{height:`${appPct}%`}}/>}
       </span>}
      </span>
      <span className="trend-day-label">
       {lang==='ne'?toNepaliDigits(`${monthNum}/${dayNum}`):`${monthNum}/${dayNum}`}
      </span>
     </button>
    })}
   </div>
  </div>

  {selected&&<div className="trend-inspector" aria-live="polite">
   <div className="trend-inspector-main">
    <strong>{formatBilingualDate(selected.date,lang)}</strong>
    <div className="trend-inspector-metrics">
     <span><b>{selected.total}</b> {tr('सेवा','services')}</span>
     <span className="t-approved">{selected.approved} {tr('स्वीकृत','approved')}</span>
     <span className="t-pending">{selected.pending} {tr('बाँकी','pending')}</span>
     <span className="t-rejected">{selected.rejected} {tr('अस्वीकृत','rejected')}</span>
     <span className="t-requests">{selected.requests} {tr('अनुरोध','requests')}</span>
     {selected.payoutNpr>0&&<span className="t-payout">{tr('रु.','NPR')} {formatNpr(selected.payoutNpr)}</span>}
    </div>
   </div>
   {onViewDate&&selected.total>0&&<button type="button" className="secondary compact" onClick={()=>onViewDate(selected.date)}>
    {tr('यो दिनका अभिलेख','View day records')} <ArrowUpRight size={14}/>
   </button>}
  </div>}
 </section>
}

export function ServiceDonutChart({
 rows,
 totalServices,
 approvalRate,
 gpsRate,
 autoApprovedCount,
 servicesApproved,
 servicesPending,
 servicesRejected,
 historicalCount,
 periodLabel,
 onFilterService,
 onFilterStatus
}:{
 rows:ServiceBreakdownRow[]
 totalServices:number
 approvalRate:number
 gpsRate:number
 autoApprovedCount:number
 servicesApproved:number
 servicesPending:number
 servicesRejected:number
 historicalCount:number
 periodLabel:string
 onFilterService?:(type:ServiceType)=>void
 onFilterStatus?:(status:'approved'|'pending'|'rejected')=>void
}){
 const {t,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [selected,setSelected]=useState<ServiceType|null>(null)

 const radius=62
 const circumference=2*Math.PI*radius
 let cumulative=0
 const slices=rows.map(row=>{
  const fraction=totalServices>0?row.count/totalServices:0
  const dash=fraction*circumference
  const offset=-cumulative
  cumulative+=dash
  return {row,dash,offset,color:SERVICE_COLORS[row.type]}
 })

 const activeRow=selected?rows.find(r=>r.type===selected)||null:null
 const toggle=(type:ServiceType)=>setSelected(prev=>prev===type?null:type)
 const formatNpr=(value:number)=>value.toLocaleString(lang==='ne'?'ne-NP':'en-US',{maximumFractionDigits:value%1===0?0:2})

 const statusTotal=servicesApproved+servicesPending+servicesRejected
 const statusPct=(n:number)=>statusTotal>0?(n/statusTotal)*100:0

 return <section className="panel">
  <div className="panel-head">
   <div>
    <h2><PieChart size={19}/> {t('breakdown')}</h2>
    <small className="panel-sub">{periodLabel} · {tr('चार्ट वा सूचीमा क्लिक गर्नुहोस्','Click a slice or row to inspect')}</small>
   </div>
   {historicalCount>0&&<span className="os-badge os-web">
    {tr(`${historicalCount} ऐतिहासिक एआई`,`${historicalCount} historical AI`)}
   </span>}
  </div>

  <div className="donut-layout">
   <div className="donut-svg-wrap">
    <svg viewBox="0 0 180 180" className="donut-svg" role="img" aria-label={tr('सेवा अनुपात डोनट चार्ट','Service mix donut chart')}>
     <circle cx="90" cy="90" r={radius} fill="none" stroke="#eae6da" strokeWidth="26"/>
     {totalServices>0&&slices.map(({row,dash,offset,color})=>{
      if(row.count<=0)return null
      const isSelected=selected===row.type
      const isDimmed=selected!==null&&!isSelected
      return <circle
       key={row.type}
       cx="90"
       cy="90"
       r={radius}
       fill="none"
       stroke={color}
       strokeWidth={isSelected?32:26}
       strokeDasharray={`${Math.max(1,dash)} ${circumference}`}
       strokeDashoffset={offset}
       transform="rotate(-90 90 90)"
       opacity={isDimmed?0.35:1}
       className="donut-slice"
       onClick={()=>toggle(row.type)}
      >
       <title>{t(row.type)}: {row.count} ({row.sharePercent}%)</title>
      </circle>
     })}
    </svg>
    <div className="donut-center">
     <strong>{activeRow?activeRow.count:totalServices}</strong>
     <small>{activeRow?`${activeRow.sharePercent}%`:tr('जम्मा सेवा','Total')}</small>
    </div>
   </div>

   <div className="service-legend-list">
    {rows.map(row=>{
     const isSelected=selected===row.type
     return <button
      type="button"
      key={row.type}
      className={'service-legend-btn '+(isSelected?'selected':'')}
      aria-pressed={isSelected}
      onClick={()=>toggle(row.type)}
     >
      <span className="service-legend-left">
       <i className="service-color-dot" style={{background:SERVICE_COLORS[row.type]}}/>
       <span>{t(row.type)}</span>
      </span>
      <b>{row.count}<small>{totalServices>0?` · ${row.sharePercent}%`:''}</small></b>
     </button>
    })}
   </div>
  </div>

  {activeRow?<div className="service-inspector" aria-live="polite">
   <div>
    <div className="service-inspector-title">
     <i className="service-color-dot" style={{background:SERVICE_COLORS[activeRow.type]}}/>
     <strong>{t(activeRow.type)}</strong>
    </div>
    <small>
     {tr(`${activeRow.approved} स्वीकृत · ${activeRow.pending} बाँकी · ${activeRow.rejected} अस्वीकृत`,`${activeRow.approved} approved · ${activeRow.pending} pending · ${activeRow.rejected} rejected`)}
     {activeRow.topWard?` · ${tr(`शीर्ष वडा ${activeRow.topWard}`,`Top: Ward ${activeRow.topWard}`)}`:''}
     {activeRow.payoutNpr>0?` · ${tr('रु.','NPR')} ${formatNpr(activeRow.payoutNpr)}`:''}
    </small>
   </div>
   {onFilterService&&<button type="button" className="secondary compact" onClick={()=>onFilterService(activeRow.type)}>
    {tr('अभिलेख हेर्नुहोस्','View records')} <ArrowUpRight size={14}/>
   </button>}
  </div>:null}

  <div className="status-split-wrap">
   <div className="status-split-bar" aria-hidden="true">
    {statusTotal>0?<>
     {servicesApproved>0&&<i className="seg-approved" style={{width:`${statusPct(servicesApproved)}%`}}/>}
     {servicesPending>0&&<i className="seg-pending" style={{width:`${statusPct(servicesPending)}%`}}/>}
     {servicesRejected>0&&<i className="seg-rejected" style={{width:`${statusPct(servicesRejected)}%`}}/>}
    </>:<i className="seg-empty" style={{width:'100%'}}/>}
   </div>
   <div className="status-split-actions">
    <button type="button" className="status-chip-btn chip-approved" onClick={()=>onFilterStatus?.('approved')}>
     <i/> {tr('स्वीकृत','Approved')} <b>{servicesApproved}</b>
    </button>
    <button type="button" className="status-chip-btn chip-pending" onClick={()=>onFilterStatus?.('pending')}>
     <i/> {tr('बाँकी','Pending')} <b>{servicesPending}</b>
    </button>
    <button type="button" className="status-chip-btn chip-rejected" onClick={()=>onFilterStatus?.('rejected')}>
     <i/> {tr('अस्वीकृत','Rejected')} <b>{servicesRejected}</b>
    </button>
   </div>
  </div>

  <div className="health-mini-strip">
   <div className="health-mini-box">
    <small>{tr('स्वीकृति दर','Approval rate')}</small>
    <strong>{approvalRate}%</strong>
   </div>
   <div className="health-mini-box">
    <small>{tr('जीपीएस प्रमाण','GPS coverage')}</small>
    <strong>{gpsRate}%</strong>
   </div>
   <div className="health-mini-box">
    <small>{tr('स्वतः स्वीकृत ≤१०० मि.','Auto ≤100m')}</small>
    <strong>{autoApprovedCount}</strong>
   </div>
  </div>
 </section>
}
