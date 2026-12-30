import React,{useMemo,useState} from 'react'
import {
 ArrowUpRight,
 CalendarClock,
 CalendarDays,
 Camera,
 CheckCircle,
 ClipboardList,
 Clock,
 FileSpreadsheet,
 MapPin,
 PhoneCall,
 RefreshCw,
 ShieldAlert,
 ShieldCheck,
 TriangleAlert,
 UserCheck,
 UserPlus,
 Users,
 Wallet
} from 'lucide-react'
import type {Log,ServiceType} from '../data/records'
import {buildAdminDashboardStats,type DashboardPeriod} from '../lib/adminDashboard'
import {buildDemoSeedState} from '../lib/demoSeed'
import {formatBilingualDate} from '../lib/nepaliDates'
import {checkoutTime} from '../lib/checkout'
import {formatDistance,isApprovedRequest,partitionAdminRequests,type TechnicianRequest} from '../lib/technicianRequests'
import {ActivityTrendChart,ServiceDonutChart} from './AdminCharts'
import {AgriHero} from './AgriHero'
import {AnimatedNumber} from './AnimatedNumber'
import {LocalCheckouts} from './CheckoutList'
import {Empty,Status} from './common'
import {LiveVisits} from './LiveVisits'
import {RecordReviewPanel} from './RecordReviewPanel'
import {displayName,useApp} from './store'
import {usePendingTechApplicationsCount} from './TechnicianApplications'
import {useLocalToday} from './useLocalToday'
import {WardChart} from './WardChart'

type AdminPage='overview'|'probable'|'technicians'|'queue'|'users'|'reports'

export interface QueueOpenOptions {
 status?:'all'|'pending'|'approved'|'rejected'
 ward?:string
 proof?:'all'|'flagged'
 type?:'all'|ServiceType
 from?:string
 to?:string
 section?:'records'|'live'
}

interface AdminOverviewProps {
 allVerificationLogs:Log[]
 pendingVerificationLogs:Log[]
 combinedFarmersCount:number
 probableDueCount?:number
 paymentRemainingNpr?:number
 onNavigate?:(page:AdminPage)=>void
 onOpenQueue:(opts:QueueOpenOptions)=>void
 onQuickAddFarmer:()=>void
 onQuickAddTech:()=>void
 onReviewLog:(log:Log)=>void
 proofBadge:(log:Log)=>React.ReactNode
}

export function AdminOverview({
 allVerificationLogs,
 pendingVerificationLogs,
 combinedFarmersCount,
 probableDueCount=0,
 paymentRemainingNpr,
 onNavigate,
 onOpenQueue,
 onQuickAddFarmer,
 onQuickAddTech,
 onReviewLog,
 proofBadge
}:AdminOverviewProps){
 const {state,setState,setActiveUserId,t,lang,shared,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=useLocalToday()
 const pendingTechApps=usePendingTechApplicationsCount(Boolean(shared))
 const [period,setPeriod]=useState<DashboardPeriod>('bs_this_month')
 const [pendingFilter,setPendingFilter]=useState<'all'|'flagged'>('all')
 const [reqView,setReqView]=useState<'all'|'pending'|'completed'>('all')
 const [demoVariant,setDemoVariant]=useState(1)

 const requestBuckets=useMemo(()=>partitionAdminRequests(state.technicianRequests||[]),[state.technicianRequests])

 const stats=useMemo(()=>buildAdminDashboardStats({
  farmers:state.farmers,
  users:state.users,
  logs:allVerificationLogs,
  technicianRequests:state.technicianRequests||[],
  locationAlerts:state.locationAlerts||[],
  todayAd:today,
  period,
  pendingTechAppsCount:pendingTechApps,
  totalFarmersCount:combinedFarmersCount
 }),[
  state.farmers,
  state.users,
  allVerificationLogs,
  state.technicianRequests,
  state.locationAlerts,
  today,
  period,
  pendingTechApps,
  combinedFarmersCount
 ])

 const farmerMap=useMemo(()=>new Map(state.farmers.map(f=>[f.id,f])),[state.farmers])
 const userMap=useMemo(()=>new Map(state.users.map(u=>[u.id,u])),[state.users])
 const farmerName=(key:string)=>displayName(farmerMap.get(key),lang)
 const userName=(key:string)=>displayName(userMap.get(key),lang)
 const wardOf=(farmerId:string)=>farmerMap.get(farmerId)?.ward||0

 const filteredPending=useMemo(()=>pendingVerificationLogs.filter(l=>
  pendingFilter==='all'||Boolean(l.locationVerification&&!l.locationVerification.verified)
 ),[pendingVerificationLogs,pendingFilter])

 const periodLabel=lang==='ne'
  ?`${stats.periodInfo.labelNe} · ${stats.periodInfo.rangeNe}`
  :`${stats.periodInfo.labelEn} · ${stats.periodInfo.rangeEn}`

 const formatNpr=(value:number)=>
  value.toLocaleString(lang==='ne'?'ne-NP':'en-US',{maximumFractionDigits:value%1===0?0:2})

 const loadSampleData=()=>{
  const next=buildDemoSeedState(today,demoVariant)
  setState(next)
  setActiveUserId('demo-admin-1')
  setDemoVariant(v=>v+1)
  notify(tr('नमुना परीक्षण डाटा अपडेट गरियो (स्थानीय डेमो)।','Loaded fresh sample test data (local demo).'))
 }

 const reqStatusBadge=(req:TechnicianRequest)=>{
  if(req.status==='pending')return <span className="status pending">{tr('बाँकी · प्रतीक्षामा','Pending · Waiting')}</span>
  if(req.status==='accepted')return <span className="status in-progress">{tr('बाँकी · जिम्मा लिइएको','Pending · Assigned')}</span>
  if(isApprovedRequest(req))return <span className="status approved">{req.autoApproved?tr('सम्पन्न · स्वतः स्वीकृत','Completed · Auto-approved'):tr('सम्पन्न · स्वीकृत','Completed · Approved')}</span>
  if(req.approvalStatus==='rejected')return <span className="status rejected">{tr('सम्पन्न · अस्वीकृत','Completed · Rejected')}</span>
  return <span className="status pending">{tr('सम्पन्न · समीक्षा बाँकी','Completed · Needs review')}</span>
 }

 const reqToneClass=(req:TechnicianRequest)=>{
  if(req.status==='pending')return ' recent-req-waiting'
  if(req.status==='accepted')return ' recent-req-assigned'
  if(isApprovedRequest(req))return ' recent-req-completed'
  if(req.approvalStatus==='rejected')return ' recent-req-rejected'
  return ' recent-req-review'
 }

 const shownRecentRequests=reqView==='pending'
  ?requestBuckets.pending.slice(0,6)
  :reqView==='completed'
  ?requestBuckets.completed.slice(0,6)
  :stats.requests.recentRequests

 const attentionItems=[
  stats.requests.waitingNow>0&&{
   key:'waiting',
   tone:'info',
   icon:<PhoneCall size={14}/>,
   text:tr(`${stats.requests.waitingNow} अनुरोध स्वीकार बाँकी`,`${stats.requests.waitingNow} waiting request${stats.requests.waitingNow>1?'s':''}`),
   onClick:()=>onOpenQueue({status:'all',proof:'all',ward:'all',section:'live'})
  },
  probableDueCount>0&&{
   key:'probable',
   tone:'info',
   icon:<CalendarClock size={14}/>,
   text:tr(`${probableDueCount} सम्भावित जाँच`,`${probableDueCount} probable check${probableDueCount>1?'s':''}`),
   onClick:()=>onNavigate?.('probable')
  },
  stats.requests.flaggedPendingLogsNow>0&&{
   key:'flagged',
   tone:'danger',
   icon:<TriangleAlert size={14}/>,
   text:tr(`${stats.requests.flaggedPendingLogsNow} स्थान फरक / शंकास्पद`,`${stats.requests.flaggedPendingLogsNow} flagged / out-of-range`),
   onClick:()=>onOpenQueue({status:'pending',proof:'flagged',ward:'all'})
  },
  pendingVerificationLogs.length>0&&{
   key:'queue',
   tone:'warn',
   icon:<Clock size={14}/>,
   text:tr(`${pendingVerificationLogs.length} सेवा प्रमाणीकरण बाँकी`,`${pendingVerificationLogs.length} pending verification`),
   onClick:()=>onOpenQueue({status:'pending',proof:'all',ward:'all'})
  },
  stats.totals.pendingTechnicianTotal>0&&{
   key:'techs',
   tone:'warn',
   icon:<UserCheck size={14}/>,
   text:tr(`${stats.totals.pendingTechnicianTotal} प्राविधिक आवेदन बाँकी`,`${stats.totals.pendingTechnicianTotal} technician review${stats.totals.pendingTechnicianTotal>1?'s':''}`),
   onClick:()=>onNavigate?.('technicians')
  },
  stats.requests.securityAlertsInPeriod>0&&{
   key:'alerts',
   tone:'danger',
   icon:<ShieldAlert size={14}/>,
   text:tr(`${stats.requests.securityAlertsInPeriod} GPS सुरक्षा चेतावनी`,`${stats.requests.securityAlertsInPeriod} security alert${stats.requests.securityAlertsInPeriod>1?'s':''}`),
   onClick:()=>onOpenQueue({status:'all',proof:'flagged',ward:'all',section:'records'})
  },
  stats.totals.uncoveredWards.length>0&&{
   key:'wards',
   tone:'warn',
   icon:<MapPin size={14}/>,
   text:tr(`वडा ${stats.totals.uncoveredWards.join(', ')} मा सक्रिय प्राविधिक छैन`,`No active tech in Ward ${stats.totals.uncoveredWards.join(', ')}`),
   onClick:()=>onNavigate?.('technicians')
  }
 ].filter(Boolean) as {key:string;tone:string;icon:React.ReactNode;text:string;onClick:()=>void}[]

 const periodChoices:{key:DashboardPeriod;ne:string;en:string}[]=[
  {key:'today',ne:'आज',en:'Today'},
  {key:'bs_this_month',ne:'यो महिना (वि.सं.)',en:'This BS month'},
  {key:'bs_last_month',ne:'गत महिना',en:'Last BS month'},
  {key:'all',ne:'सबै अवधि',en:'All time'}
 ]

 return <div className="admin-dashboard-stack">
  <section className="role-banner admin-banner admin-strap">
   <div className="strap-row">
    <div className="strap-title-group">
     <h1>{t('overview')} · {tr('वडा १–७','Wards 1–7')}</h1>
     <p className="strap-sub">{tr('रूपा गाउँपालिका · पशु सेवा व्यवस्थापन अनुगमन कक्ष','Rupa Rural Municipality · Livestock Service Management')}</p>
    </div>
    <div className="strap-meta-group">
     <div className="role-meta-pills">
      <span><CalendarDays size={13}/> {formatBilingualDate(today,lang)}</span>
      <span><ShieldCheck size={13}/> {tr('स्वीकृति दायरा ±१०० मि.','Acceptance range ±100 m')}</span>
     </div>
    </div>
   </div>
   <div className="admin-toolbar">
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
    <div className="admin-quick-actions">
     <button type="button" className="primary compact" onClick={onQuickAddFarmer}>
      <UserPlus size={15}/> {tr('किसान थप्नुहोस्','Add farmer')}
     </button>
     <button type="button" className="secondary compact" onClick={onQuickAddTech}>
      <UserCheck size={15}/> {tr('प्राविधिक थप्नुहोस्','Add technician')}
     </button>
     <button type="button" className="secondary compact" onClick={()=>onOpenQueue({status:'pending',proof:'all',ward:'all',section:'records'})}>
      <Clock size={15}/> {t('queue')}
     </button>
     {onNavigate&&<button type="button" className="secondary compact" onClick={()=>onNavigate('reports')}>
      <FileSpreadsheet size={15}/> {tr('वि.सं. रिपोर्ट','BS export')}
     </button>}
     {!shared&&<button type="button" className="secondary compact" onClick={loadSampleData}>
      <RefreshCw size={15}/> {tr('नमुना डाटा फेरबदल','Shuffle sample data')}
     </button>}
    </div>
   </div>
  </section>

  <section className="attention-strip" aria-label={tr('तत्काल ध्यान दिनुपर्ने कार्यहरू','Items needing attention')}>
   {attentionItems.length>0?attentionItems.map(item=><button
    type="button"
    key={item.key}
    className={`attention-pill attention-${item.tone}`}
    onClick={item.onClick}
   >
    {item.icon}<span>{item.text}</span><ArrowUpRight size={13}/>
   </button>):<div className="attention-pill attention-ok" role="status">
    <CheckCircle size={15}/><span>{tr('सबै ठीक छ — तत्काल कार्य बाँकी छैन।','All clear — no urgent items waiting.')}</span>
   </div>}
  </section>

  <div className="kpi-grid admin-kpis">
   <button type="button" className="kpi kpi-link kpi-meadow" onClick={()=>onNavigate?.('users')}>
    <div className="kpi-link-head"><Users size={19}/><ArrowUpRight size={15} className="kpi-arrow"/></div>
    <small>{t('totalFarmers')}</small>
    <strong><AnimatedNumber value={stats.totals.farmersCount}/></strong>
    <span className="kpi-link-foot">
     {tr(`${stats.totals.totalAnimalsCount} दर्ता पशु · व्यवस्थापन`,`${stats.totals.totalAnimalsCount} animals · Open users`)}
    </span>
   </button>

   <button type="button" className="kpi kpi-link kpi-sky" onClick={()=>onOpenQueue({status:'all',ward:'all',proof:'all'})}>
    <div className="kpi-link-head"><ClipboardList size={19}/><ArrowUpRight size={15} className="kpi-arrow"/></div>
    <small>{period==='bs_this_month'?t('monthServices'):tr(`${stats.periodInfo.labelNe}का सेवा`,`Services (${stats.periodInfo.labelEn})`)}</small>
    <strong><AnimatedNumber value={stats.totals.servicesTotal}/></strong>
    <span className="kpi-link-foot">
     {tr(`${stats.totals.servicesApproved} स्वीकृत · ${stats.totals.servicesPending} बाँकी`,`${stats.totals.servicesApproved} approved · ${stats.totals.servicesPending} pending`)}
    </span>
   </button>

   <button type="button" className="kpi kpi-link kpi-teal" onClick={()=>onOpenQueue({status:'all',ward:'all',proof:'all',section:'live'})}>
    <div className="kpi-link-head"><PhoneCall size={19}/><ArrowUpRight size={15} className="kpi-arrow"/></div>
    <small>{tr('बाँकी किसान अनुरोध','Pending farmer requests')}</small>
    <strong><AnimatedNumber value={stats.requests.waitingNow+stats.requests.assignedNow}/></strong>
    <span className="kpi-link-foot">
     {tr(`${stats.requests.waitingNow} प्रतीक्षा · ${stats.requests.assignedNow} खटिएका · प्रमाणीकरण कक्ष`,`${stats.requests.waitingNow} waiting · ${stats.requests.assignedNow} assigned · Open queue`)}
    </span>
   </button>

   <button type="button" className="kpi kpi-link kpi-amber" onClick={()=>onOpenQueue({status:'pending',ward:'all',proof:'all'})}>
    <div className="kpi-link-head"><Clock size={19}/><ArrowUpRight size={15} className="kpi-arrow"/></div>
    <small>{t('pending')}</small>
    <strong><AnimatedNumber value={pendingVerificationLogs.length}/></strong>
    <span className="kpi-link-foot">
     {stats.requests.flaggedPendingLogsNow>0
      ?tr(`${stats.requests.flaggedPendingLogsNow} स्थान फरक · जाँच गर्नुहोस्`,`${stats.requests.flaggedPendingLogsNow} flagged · Review queue`)
      :tr('प्रमाणीकरण कक्ष खोल्नुहोस्','Review pending queue')}
    </span>
   </button>

   <button type="button" className="kpi kpi-link kpi-clay" onClick={()=>onNavigate?.('technicians')}>
    <div className="kpi-link-head"><UserCheck size={19}/><ArrowUpRight size={15} className="kpi-arrow"/></div>
    <small>{t('activeTech')}</small>
    <strong>{stats.totals.activeTechnicians} / {stats.totals.totalTechnicians}</strong>
    <span className="kpi-link-foot">
     {tr(`${stats.totals.coveredWardsCount}/7 वडा कभर · प्राविधिक`,`${stats.totals.coveredWardsCount}/7 wards covered · Open panel`)}
    </span>
   </button>

   <button type="button" className="kpi kpi-link kpi-gold" onClick={()=>onNavigate?.('reports')}>
    <div className="kpi-link-head"><Wallet size={19}/><ArrowUpRight size={15} className="kpi-arrow"/></div>
    <small>{paymentRemainingNpr!==undefined?tr('भुक्तानी बाँकी','Payment remaining'):`${t('payout')} (${lang==='ne'?stats.periodInfo.labelNe:stats.periodInfo.labelEn})`}</small>
    <strong>{tr('रु.','NPR')} {formatNpr(paymentRemainingNpr!==undefined?paymentRemainingNpr:stats.totals.approvedPayoutNpr)}</strong>
    <span className="kpi-link-foot">
     {paymentRemainingNpr!==undefined
      ?tr(`${stats.totals.approvedBillableCount} स्वीकृत सेवा · भुक्तानी खाता`,`${stats.totals.approvedBillableCount} billable · Payout ledger`)
      :tr(`${stats.totals.approvedBillableCount} स्वीकृत सेवा · वि.सं. रिपोर्ट`,`${stats.totals.approvedBillableCount} billable · Reports & export`)}
    </span>
   </button>
  </div>

  <ActivityTrendChart
   points={stats.dailyTrend}
   periodLabel={periodLabel}
   onViewDate={date=>onOpenQueue({status:'all',ward:'all',proof:'all',from:date,to:date})}
  />

  <div className="chart-grid admin-analytics-grid">
   <WardChart
    counts={stats.byWard.map(w=>w.services)}
    details={stats.byWard}
    periodLabel={periodLabel}
    onViewWard={w=>onOpenQueue({status:'all',ward:String(w),proof:'all'})}
   />
   <ServiceDonutChart
    rows={stats.byService}
    totalServices={stats.totals.servicesTotal}
    approvalRate={stats.totals.approvalRatePercent}
    gpsRate={stats.totals.gpsRatePercent}
    autoApprovedCount={stats.requests.autoApprovedInPeriod}
    servicesApproved={stats.totals.servicesApproved}
    servicesPending={stats.totals.servicesPending}
    servicesRejected={stats.totals.servicesRejected}
    historicalCount={stats.totals.servicesHistorical}
    periodLabel={periodLabel}
    onFilterService={type=>onOpenQueue({status:'all',ward:'all',proof:'all',type})}
    onFilterStatus={status=>onOpenQueue({status,ward:'all',proof:'all'})}
   />
  </div>

  <div className="chart-grid admin-ops-grid">
   <section className="panel">
    <div className="panel-head">
     <div>
      <h2><PhoneCall size={19}/> {tr('पछिल्ला किसान अनुरोधहरू','Recent farmer requests')}</h2>
      <small className="panel-sub">{tr('नवीनतम ६ अनुरोधहरू','Latest 6 requests')}</small>
     </div>
     <button type="button" className="secondary compact" onClick={()=>onOpenQueue({status:'all',ward:'all',proof:'all',section:'live'})}>
      {tr('प्रमाणीकरण कक्षमा हेर्नुहोस्','Open in queue')} <ArrowUpRight size={14}/>
     </button>
    </div>
    <div className="recent-req-controls">
     <div className="admin-period-chips" role="group" aria-label={tr('अनुरोध फिल्टर','Request filter')}>
      <button type="button" className={reqView==='all'?'chip chosen':'chip'} aria-pressed={reqView==='all'} onClick={()=>setReqView('all')}>
       {tr('सबै','All')}
      </button>
      <button type="button" className={reqView==='pending'?'chip chosen':'chip'} aria-pressed={reqView==='pending'} onClick={()=>setReqView('pending')}>
       {tr('बाँकी','Pending')} ({requestBuckets.counts.pendingTotal})
      </button>
      <button type="button" className={reqView==='completed'?'chip chosen':'chip'} aria-pressed={reqView==='completed'} onClick={()=>setReqView('completed')}>
       {tr('सम्पन्न','Completed')} ({requestBuckets.counts.completedTotal})
      </button>
     </div>
    </div>
    {shownRecentRequests.length?<div className="recent-req-list">
     {shownRecentRequests.map(req=>{
      const assignedTech=req.completedByUserId||req.acceptedByUserId
      const matchedLog=req.status==='completed'
       ?allVerificationLogs.find(l=>l.requestId===req.id||(req.linkedLogId&&l.id===req.linkedLogId))
       :undefined
      return <article className={'recent-req-item'+reqToneClass(req)} key={req.id}>
       <div className="recent-req-main">
        <div className="recent-req-title">
         <strong>{farmerName(req.farmerId)}</strong>
         <small>{t('ward')} {wardOf(req.farmerId)||'—'}</small>
         {req.completionPhoto&&<small className="os-badge os-native"><Camera size={12}/> {tr('तस्बिर','Photo')}</small>}
        </div>
        <p>{t(req.serviceType)}{req.animalTag?` · ${req.animalTag}`:''}{assignedTech?` · ${userName(assignedTech)}`:''}</p>
        <small>
         {checkoutTime(req.requestedAt,lang)}
         {req.completionDistanceMeters!=null?` · ${formatDistance(req.completionDistanceMeters,lang)}`:''}
        </small>
       </div>
       <div className="recent-req-side">
        {reqStatusBadge(req)}
        {matchedLog&&<button type="button" className="secondary compact" onClick={()=>onReviewLog(matchedLog)}>{t('review')}</button>}
       </div>
      </article>
     })}
    </div>:<Empty/>}
   </section>

   <section className="panel">
    <div className="panel-head">
     <div>
      <h2><UserCheck size={19}/> {tr('प्राविधिक कार्यप्रगति','Technician activity')}</h2>
      <small className="panel-sub">{periodLabel}</small>
     </div>
     {onNavigate&&<button type="button" className="secondary compact" onClick={()=>onNavigate('technicians')}>
      {tr('प्राविधिक व्यवस्थापन','Manage')} <ArrowUpRight size={14}/>
     </button>}
    </div>
    {stats.technicianRows.length?<div className="table-scroll dashboard-table">
     <table>
      <thead>
       <tr>
        <th>{t('technician')}</th>
        <th>{t('wards')}</th>
        <th>{tr('सेवा','Services')}</th>
        <th>{tr('अनुरोध','Calls')}</th>
        <th>{t('pending')}</th>
        <th>{tr('भत्ता','NPR')}</th>
       </tr>
      </thead>
      <tbody>
       {stats.technicianRows.map(row=><tr key={row.user.id}>
        <td>
         <strong>{displayName(row.user,lang)}</strong>
         {!row.user.active&&<small className="block">{tr('स्वीकृति बाँकी','Pending')}</small>}
        </td>
        <td>{row.user.wards.length===7?tr('सबै','All'):row.user.wards.join(', ')||'—'}</td>
        <td>{row.services}</td>
        <td>{row.callsCompleted}</td>
        <td>{row.pending}</td>
        <td>{formatNpr(row.payoutNpr)}</td>
       </tr>)}
      </tbody>
     </table>
    </div>:<Empty/>}
   </section>
  </div>

  <section className="panel">
   <div className="panel-head">
    <div>
     <h2><Clock size={19}/> {t('queue')} <span className="inline-count-pill">{pendingVerificationLogs.length}</span></h2>
     <small className="panel-sub">{tr('प्रमाणीकरण बाँकी रहेका ताजा अभिलेखहरू','Latest pending records awaiting review')}</small>
    </div>
    <div className="inline-actions" style={{margin:0}}>
     <button type="button" className={pendingFilter==='all'?'chip chosen':'chip'} onClick={()=>setPendingFilter('all')}>
      {tr('सबै बाँकी','All pending')} ({pendingVerificationLogs.length})
     </button>
     <button type="button" className={pendingFilter==='flagged'?'chip chosen':'chip'} onClick={()=>setPendingFilter('flagged')}>
      {tr('स्थान फरक मात्र','Flagged only')} ({stats.requests.flaggedPendingLogsNow})
     </button>
     <button type="button" className="secondary compact" onClick={()=>onOpenQueue({status:'pending',proof:pendingFilter,ward:'all'})}>
      {tr('पूर्ण कक्ष','Open queue')} <ArrowUpRight size={14}/>
     </button>
    </div>
   </div>
   <div className="table-scroll dashboard-table">
    <table>
     <thead>
      <tr>
       <th>{t('farmer')}</th>
       <th>{t('technician')}</th>
       <th>{t('ward')}</th>
       <th>{t('service')}</th>
       <th>{t('date')}</th>
       <th>{tr('प्रमाण','Proof')}</th>
       <th>{t('status')}</th>
       <th/>
      </tr>
     </thead>
     <tbody>
      {filteredPending.slice(0,8).map(l=><tr key={l.id}>
       <td>{farmerName(l.farmerId)}{l.animalTag?<small className="block">{l.animalTag}</small>:null}</td>
       <td>{userName(l.userId)}</td>
       <td>{wardOf(l.farmerId)}</td>
       <td>{t(l.type)}</td>
       <td>{l.date}</td>
       <td>{proofBadge(l)}</td>
       <td><Status status={l.status}/></td>
       <td><button type="button" className="secondary compact" onClick={()=>onReviewLog(l)}>{t('review')}</button></td>
      </tr>)}
     </tbody>
    </table>
    {!filteredPending.length&&<Empty/>}
   </div>
   {filteredPending.length>8&&<button type="button" className="secondary compact" onClick={()=>onOpenQueue({status:'pending',proof:pendingFilter,ward:'all'})}>
    {tr(`सबै ${filteredPending.length} बाँकी अभिलेख हेर्नुहोस्`,`View all ${filteredPending.length} pending records`)} <ArrowUpRight size={14}/>
   </button>}
  </section>

  <LocalCheckouts/>
  <details className="easy-secondary"><summary>{lang==='ne'?'प्राविधिक लाइसेन्स समीक्षा र चालु भ्रमण':'Technician license reviews & live visits'}</summary>{!shared&&<LiveVisits/>}<RecordReviewPanel kind="technician_license"/></details>
  <details className="easy-secondary"><summary>{lang==='ne'?'रूपा वडा १–७ दृश्य र ३D नमुना':'Rupa Ward 1–7 landscape & 3D view'}</summary><AgriHero compact/></details>
 </div>
}
