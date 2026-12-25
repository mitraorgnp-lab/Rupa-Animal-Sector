import React,{useEffect,useMemo,useState} from 'react'
import {
 AlertTriangle,
 ArrowUpRight,
 Award,
 BellRing,
 CalendarDays,
 CheckCircle,
 Clock,
 Download,
 MapPin,
 PhoneCall,
 RefreshCw,
 UserCheck,
 Wallet
} from 'lucide-react'
import {type Log,type ServiceType,type User} from '../data/records'
import {buildDemoSeedState} from '../lib/demoSeed'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import type {TechnicianPaymentBalance} from '../lib/payments'
import {buildTechnicianDashboardStats,type TechDashboardPeriod} from '../lib/technicianDashboard'
import {ActivityTrendChart,ServiceDonutChart} from './AdminCharts'
import {usePendingFarmerApplicationsCount} from './FarmerApplications'
import {ProbableHistoryPanel} from './ProbableHistoryPanel'
import {displayName,useApp} from './store'
import {TechnicianCallsQueue} from './TechnicianCallPanel'
import {useLocalToday} from './useLocalToday'

type FieldPage='home'|'logs'|'register'|'profile'

interface TechnicianOverviewProps {
 user:User|undefined
 ownLogs:Log[]
 paymentBalance?:TechnicianPaymentBalance|null
 onOpenLogs:(status?:'all'|'pending'|'approved'|'rejected',dateFilter?:string,typeFilter?:'all'|ServiceType)=>void
 onNavigate?:(page:FieldPage)=>void
}

export function TechnicianOverview({
 user,
 ownLogs,
 paymentBalance,
 onOpenLogs,
 onNavigate
}:TechnicianOverviewProps){
 const {state,setState,setActiveUserId,t,lang,shared,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=useLocalToday()
 const [period,setPeriod]=useState<TechDashboardPeriod>('bs_this_month')
 const [selectedWard,setSelectedWard]=useState<number>(()=>user?.wards?.[0]||1)
 const [demoVariant,setDemoVariant]=useState(1)

 useEffect(()=>{
  if(user?.wards?.length&&!user.wards.includes(selectedWard)){
   setSelectedWard(user.wards[0])
  }
 },[user?.wards,selectedWard])

 const stats=useMemo(()=>buildTechnicianDashboardStats({
  user,
  farmers:state.farmers,
  logs:state.logs,
  technicianRequests:state.technicianRequests||[],
  rates:state.rates,
  todayAd:today,
  period,
  aiProbableRange:state.aiProbableRange
 }),[
  user,
  state.farmers,
  state.logs,
  state.technicianRequests,
  state.rates,
  today,
  period,
  state.aiProbableRange
 ])

 const rejectedTotal=ownLogs.filter(l=>l.status==='rejected').length
 const pendingFarmerApps=usePendingFarmerApplicationsCount(Boolean(user?.role==='technician'),user?.wards)
 const periodLabel=lang==='ne'
  ?`${stats.periodInfo.labelNe} · ${stats.periodInfo.rangeNe}`
  :`${stats.periodInfo.labelEn} · ${stats.periodInfo.rangeEn}`

 const formatNpr=(value:number)=>
  value.toLocaleString(lang==='ne'?'ne-NP':'en-US',{maximumFractionDigits:value%1===0?0:2})

 const scrollTo=(id:string)=>{
  document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'})
 }

 const loadSampleData=()=>{
  const next=buildDemoSeedState(today,demoVariant)
  setState(next)
  setActiveUserId('demo-tech-1')
  setDemoVariant(v=>v+1)
  notify(tr('नमुना परीक्षण डाटा अपडेट गरियो (स्थानीय डेमो)।','Loaded fresh sample test data (local demo).'))
 }

 const attentionItems=[
  pendingFarmerApps>0&&{
   key:'farmer-apps',
   tone:'warn',
   icon:<UserCheck size={14}/>,
   text:tr(`${pendingFarmerApps} किसान दर्ता स्वीकृति बाँकी`,`${pendingFarmerApps} farmer signup${pendingFarmerApps>1?'s':''} to approve`),
   onClick:()=>onNavigate?.('register')
  },
  stats.calls.waitingInMyWardsToday>0&&{
   key:'waiting',
   tone:'info',
   icon:<PhoneCall size={14}/>,
   text:tr(`${stats.calls.waitingInMyWardsToday} आजका अनुरोध स्वीकार बाँकी`,`${stats.calls.waitingInMyWardsToday} waiting call${stats.calls.waitingInMyWardsToday>1?'s':''} today`),
   onClick:()=>scrollTo('tech-ward-calls')
  },
  stats.calls.assignedToMeToday>0&&{
   key:'assigned',
   tone:'warn',
   icon:<Clock size={14}/>,
   text:tr(`${stats.calls.assignedToMeToday} तपाईंले लिएका काम बाँकी`,`${stats.calls.assignedToMeToday} assigned call${stats.calls.assignedToMeToday>1?'s':''} to complete`),
   onClick:()=>scrollTo('tech-ward-calls')
  },
  stats.probable.inWindowCount>0&&{
   key:'probable',
   tone:'warn',
   icon:<BellRing size={14}/>,
   text:tr(`${stats.probable.inWindowCount} सम्भावित AI जाँच`,`${stats.probable.inWindowCount} probable AI check${stats.probable.inWindowCount>1?'s':''}`),
   onClick:()=>scrollTo('probable-history')
  },
  rejectedTotal>0&&{
   key:'rejected',
   tone:'danger',
   icon:<AlertTriangle size={14}/>,
   text:tr(`${rejectedTotal} अस्वीकृत अभिलेख हेर्नुहोस्`,`${rejectedTotal} rejected record${rejectedTotal>1?'s':''}`),
   onClick:()=>onOpenLogs('rejected')
  },
  stats.retention.inGraceWindow&&{
   key:'grace',
   tone:'info',
   icon:<Download size={14}/>,
   text:tr(`गत महिना निर्यात · ${toNepaliDigits(String(stats.retention.graceDaysRemaining))} दिन बाँकी`,`Export last month · ${stats.retention.graceDaysRemaining}d left`),
   onClick:()=>onOpenLogs('approved')
  }
 ].filter(Boolean) as {key:string;tone:string;icon:React.ReactNode;text:string;onClick:()=>void}[]

 const periodChoices:{key:TechDashboardPeriod;ne:string;en:string}[]=[
  {key:'today',ne:'आज',en:'Today'},
  {key:'last_7_days',ne:'७ दिन',en:'7 days'},
  {key:'bs_this_month',ne:'यो महिना',en:'BS month'},
  {key:'retention',ne:'३५ दिन',en:'35 days'}
 ]

 const maxWardServices=Math.max(1,...stats.byAssignedWard.map(w=>w.services))
 const activeWardRow=stats.byAssignedWard.find(w=>w.ward===selectedWard)||stats.byAssignedWard[0]

 return <div className="tech-dashboard-stack">
  <section className="role-banner tech-banner admin-strap tech-banner-compact">
   <div className="farmer-compact-head">
    <h1>{t('welcome')} · {displayName(user,lang)}</h1>
    {user?.wards?.length?<span className="meta-pill-ward"><MapPin size={12}/> <span>{user.wards.map(w=>`${t('ward')} ${lang==='ne'?toNepaliDigits(String(w)):w}`).join(', ')}</span></span>:null}
   </div>
   <div className="farmer-compact-sub">
    <span className="meta-pill-date"><CalendarDays size={12}/> <span>{formatBilingualDate(today,lang)}</span></span>
    {user?.licenseNumber&&<span className="meta-pill-phone"><Award size={12}/> <span>{user.licenseNumber}</span></span>}
   </div>
   <div className="admin-toolbar tech-period-toolbar">
    <div className="admin-period-chips" role="group" aria-label={tr('ड्यासबोर्ड अवधि','Dashboard period')}>
     {periodChoices.map(choice=><button
      type="button"
      key={choice.key}
      className={period===choice.key?'chip chosen':'chip'}
      aria-pressed={period===choice.key}
      onClick={()=>setPeriod(choice.key)}
     >
      {lang==='ne'?choice.ne:choice.en}
     </button>)}
    </div>
    {!shared&&<div className="admin-quick-actions">
     <button type="button" className="secondary compact" onClick={loadSampleData}>
      <RefreshCw size={14}/> {tr('नमुना डाटा','Sample data')}
     </button>
    </div>}
   </div>
  </section>

  <div id="tech-ward-calls">
   <TechnicianCallsQueue mode="technician"/>
  </div>

  <section className="attention-strip" aria-label={tr('तत्काल ध्यान दिनुपर्ने कार्यहरू','Items needing attention')}>
   {attentionItems.length>0?attentionItems.map(item=><button
    type="button"
    key={item.key}
    className={`attention-pill attention-${item.tone}`}
    onClick={item.onClick}
   >
    {item.icon}<span>{item.text}</span><ArrowUpRight size={13}/>
   </button>):<div className="attention-pill attention-ok" role="status">
    <CheckCircle size={15}/><span>{tr('सबै ठीक छ — तत्काल काम बाँकी छैन।','All clear — no urgent items waiting.')}</span>
   </div>}
  </section>

  <ActivityTrendChart
   points={stats.dailyTrend}
   periodLabel={periodLabel}
   onViewDate={date=>onOpenLogs('all',date)}
  />

  <div className="chart-grid tech-analytics-grid">
   <ServiceDonutChart
    rows={stats.byService}
    totalServices={stats.totals.servicesTotal}
    approvalRate={stats.totals.approvalRatePercent}
    gpsRate={stats.totals.gpsRatePercent}
    autoApprovedCount={stats.calls.autoApprovedByMeInPeriod}
    servicesApproved={stats.totals.servicesApproved}
    servicesPending={stats.totals.servicesPending}
    servicesRejected={stats.totals.servicesRejected}
    historicalCount={stats.totals.servicesHistorical}
    periodLabel={periodLabel}
    onFilterService={type=>onOpenLogs('all',undefined,type)}
    onFilterStatus={status=>onOpenLogs(status)}
   />

   <section className="panel">
    <div className="panel-head">
     <div>
      <h2><MapPin size={19}/> {tr('मेरा तोकिएका वडाहरू','My assigned wards')}</h2>
      <small className="panel-sub">{periodLabel} · {tr(`${stats.totals.assignedFarmersCount} किसान`,`${stats.totals.assignedFarmersCount} farmers`)}</small>
     </div>
    </div>
    {stats.byAssignedWard.length?<>
     <div className="chart-legend-row chart-legend-tight" aria-hidden="true">
      <span><i style={{background:'#17804c'}}/>{tr('स्वीकृत','Approved')}</span>
      <span><i style={{background:'#d97706'}}/>{tr('बाँकी','Pending')}</span>
      <span><i style={{background:'#c8332b'}}/>{tr('अस्वीकृत','Rejected')}</span>
     </div>
     <div className="ward-chart">
      {stats.byAssignedWard.map(row=>{
       const widthPct=row.services>0?Math.max(8,(row.services/maxWardServices)*100):0
       const isSel=activeWardRow?.ward===row.ward
       return <button
        type="button"
        key={row.ward}
        className={'ward-chart-row '+(isSel?'selected':'')}
        aria-pressed={isSel}
        onClick={()=>setSelectedWard(row.ward)}
       >
        <span>{t('ward')} {row.ward}</span>
        <span className="bar-track ward-stacked-track">
         {row.services>0&&<span className="ward-stack-fill" style={{width:widthPct+'%'}}>
          {row.approved>0&&<i className="ward-seg-approved" style={{width:(row.approved/row.services*100)+'%'}}/>}
          {row.pending>0&&<i className="ward-seg-pending" style={{width:(row.pending/row.services*100)+'%'}}/>}
          {row.rejected>0&&<i className="ward-seg-rejected" style={{width:(row.rejected/row.services*100)+'%'}}/>}
         </span>}
        </span>
        <b className="ward-bar-value">{row.services}{stats.totals.servicesTotal>0?<small> ({row.sharePercent}%)</small>:null}</b>
       </button>
      })}
     </div>
     {activeWardRow&&<div className="ward-inspector-grid" aria-live="polite">
      <div className="ward-inspector-cell">
       <small>{tr('स्वीकृत / बाँकी / अस्वीकृत','Approved / Pending / Rejected')}</small>
       <strong>{activeWardRow.approved} / {activeWardRow.pending} / {activeWardRow.rejected}</strong>
      </div>
      <div className="ward-inspector-cell">
       <small>{tr('वडाका किसान','Farmers in ward')}</small>
       <strong>{activeWardRow.farmers}</strong>
      </div>
      <div className="ward-inspector-cell">
       <small>{tr('आजका खुला अनुरोध','Open calls today')}</small>
       <strong>{activeWardRow.openCallsToday}</strong>
      </div>
      <div className="ward-inspector-cell">
       <small>{tr('स्वीकृत भत्ता','Allowance')}</small>
       <strong>{tr('रु.','NPR')} {formatNpr(activeWardRow.payoutNpr)}</strong>
      </div>
     </div>}
    </>:<p className="chart-caption">{tr('अहिले कुनै वडा तोकिएको छैन।','No wards assigned yet.')}</p>}
   </section>
  </div>

  {paymentBalance&&<section className="panel">
   <div className="row-between">
    <h2><Wallet size={19}/> {tr('भुक्तानी बाँकी सारांश','Payment remaining summary')}</h2>
    {paymentBalance.lastPaidDate&&<small>{tr('पछिल्लो भुक्तानी','Last paid')}: <b>{formatBilingualDate(paymentBalance.lastPaidDate,lang)}</b></small>}
   </div>
   <div className="payment-balance-bar">
    <div className="balance-chip balance-remaining">
     <small>{tr('भुक्तानी बाँकी','Payment remaining')}</small>
     <strong>{tr('रु.','NPR')} {formatNpr(paymentBalance.remainingNpr)}</strong>
    </div>
    <div className="balance-chip">
     <small>{tr('जम्मा स्वीकृत कमाई','Total earned')}</small>
     <strong>{tr('रु.','NPR')} {formatNpr(paymentBalance.totalEarnedNpr)}</strong>
    </div>
    <div className="balance-chip balance-paid">
     <small>{tr('भुक्तानी प्राप्त','Total paid')}</small>
     <strong>{tr('रु.','NPR')} {formatNpr(paymentBalance.totalPaidNpr)}</strong>
    </div>
   </div>
  </section>}

  <ProbableHistoryPanel mode="technician"/>
 </div>
}
