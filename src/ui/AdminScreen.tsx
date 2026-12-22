import React,{useEffect,useState,lazy,Suspense} from 'react'
import {ArrowUpRight,Users,ClipboardList,Clock,UserCheck,Wallet,Plus,UserPlus,FileSpreadsheet,Printer,MapPin,ShieldCheck,Smartphone,TriangleAlert,Pencil,Camera,CheckCircle,CalendarDays,PhoneCall} from 'lucide-react'
import {useApp,displayName,id} from './store'
import {Heading,Status,Modal,Empty} from './common'
import {FarmerModal} from './FarmerModal'
import {serviceTypes,localDate,feedbackLabel,type User,type Log,type Farmer,type PaymentBatchRecord} from '../data/records'
import {integrityFlagLabel,locationSourceLabel} from '../lib/locationIntegrity'
import {formatBilingualDate} from '../lib/nepaliDates'
import {calculateTechnicianPayouts,createPaymentBatch,markBatchPaid,monthDateRange} from '../lib/payments'
import {clampHouseRadius,formatCoordinates,formatDistance,isApprovedRequest,isPendingAdminApproval,MAX_HOUSE_AREA_RADIUS_METERS,MIN_HOUSE_AREA_RADIUS_METERS,reviewCompletedRequest} from '../lib/technicianRequests'
import {MapPreview} from '../components/MapPreview'
import {SharedSuperAdminPromote,SharedRates} from './SharedAdmin'
import {TechnicianApplications} from './TechnicianApplications'
import {ServicePhoto} from './ServicePhoto'
import {LocalCheckouts} from './CheckoutList'
import {checkoutTime} from '../lib/checkout'
import {AgriHero} from './AgriHero'
import {AnimatedNumber} from './AnimatedNumber'
import {WardChart} from './WardChart'
import {LoadRates} from './LoadRates'
import {LiveVisits} from './LiveVisits'
import {ServiceAnalytics} from './ServiceAnalytics'
import {ReasonChoices} from './ReasonChoices'
import {ProfileAvatar} from './ProfileAvatar'
import {RecordReviewPanel} from './RecordReviewPanel'
import {AiDateSummary} from './AiDateSummary'
import {LocationSecurityAlertsPanel,TechnicianCallsQueue} from './TechnicianCallPanel'
import {BsMonthlyExportPanel} from './BsMonthlyExportPanel'
import {checkPasswordStrength,getPhoneError,isValidEmail,isValidLicenseNumber,normalizePhone} from '../lib/authValidation'
import {PasswordField} from './PasswordField'
import {WardSelector} from './WardSelector'
import {RegisterAccountForm} from './RegisterAccountForm'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
const HistoricalAiSummary=lazy(()=>import('./HistoricalAiSummary').then(m=>({default:m.HistoricalAiSummary})))
type Page='overview'|'requests'|'technicians'|'queue'|'users'|'reports'
export function AdminScreen({page,onNavigate}:{page:Page;onNavigate?:(p:Page)=>void}){
 const {state,setState,t,lang,notify,shared,activeUserId}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [review,setReview]=useState<Log|null>(null),[reason,setReason]=useState('')
 const [userModal,setUserModal]=useState<User|null>(null),[remove,setRemove]=useState<User|null>(null),[farmerModal,setFarmerModal]=useState<{farmer?:Farmer;user?:User}|'new'|null>(null)
 const [approvalWards,setApprovalWards]=useState<Record<string,number[]>>({})
 const [showAddTech,setShowAddTech]=useState(false),[techSearch,setTechSearch]=useState('')
 const [showAddFarmer,setShowAddFarmer]=useState(false)
 const [search,setSearch]=useState(''),[ward,setWard]=useState('all'),[tole,setTole]=useState(''),[index,setIndex]=useState(0)
 const [tech,setTech]=useState('all'),[type,setType]=useState('all'),[status,setStatus]=useState('all'),[from,setFrom]=useState(''),[to,setTo]=useState('')
 const [queueSearch,setQueueSearch]=useState(''),[proofFilter,setProofFilter]=useState<'all'|'flagged'|'photo'|'historical'>('all')
 const [month,setMonth]=useState(localDate().slice(0,7))
 const farmer=(key:string)=>displayName(state.farmers.find(f=>f.id===key),lang)
 const user=(key:string)=>displayName(state.users.find(u=>u.id===key),lang)
 const wardOf=(l:Log)=>state.farmers.find(f=>f.id===l.farmerId)?.ward||0
 const decide=(next:'approved'|'rejected')=>{
  if(!review)return
  if(next==='rejected'&&!reason.trim()){
   notify(tr('अस्वीकृत गर्न कारण लेख्नुहोस्।','Enter a reason before rejecting.'))
   return
  }
  const current=state.logs.find(l=>l.id===review.id)
  if(current){
   if(shared&&current.revision!==review.revision){
    setReview(null);setReason('')
    notify(tr('अभिलेख फेरिएको छ। फेरि समीक्षा गर्नुहोस्।','This service changed. Open it again before reviewing.'))
    return
   }
   setState(s=>({
    ...s,
    logs:s.logs.map(l=>l.id===review.id?{...l,status:next,reason:next==='rejected'?reason:''}:l),
    technicianRequests:(s.technicianRequests||[]).map(r=>
     r.id===review.requestId||r.linkedLogId===review.id
      ?{...r,approvalStatus:next,autoApproved:false,adminReviewedByUserId:activeUserId,adminReviewedAt:new Date().toISOString(),adminReviewNote:next==='rejected'?reason:''}
      :r
    )
   }))
  }else if(review.requestId){
   const targetReq=(state.technicianRequests||[]).find(r=>r.id===review.requestId)
   if(!targetReq){setReview(null);setReason('');return}
   const reviewed=reviewCompletedRequest(targetReq,activeUserId,next,reason.trim(),new Date().toISOString())
   if(!reviewed.ok){
    notify(tr('अस्वीकृत गर्न कारण लेख्नुहोस्।','Enter a reason before rejecting.'))
    return
   }
   setState(s=>({
    ...s,
    technicianRequests:(s.technicianRequests||[]).map(r=>r.id===targetReq.id?reviewed.request:r)
   }))
  }
  setReview(null);setReason('')
  notify(next==='approved'
   ?tr('सेवा म्यानुअल जाँचपछि स्वीकृत भयो।','Service approved after manual verification.')
   :tr('सेवा अस्वीकृत गरियो।','Service rejected.'))
 }
 const pendingTechnicians=state.users.filter(u=>u.role==='technician'&&!u.active)
 const approvedTechnicians=state.users.filter(u=>u.role==='technician'&&u.active)
 const techniciansList=state.users.filter(u=>u.role==='technician')
 const filteredTechnicians=techniciansList.filter(u=>[u.name,u.nameNe,u.email,u.phone,u.licenseNumber].join(' ').toLowerCase().includes(techSearch.trim().toLowerCase()))
 const farmerLinkedUserMap=new Map<string,User>()
 for(const u of state.users){
  if(u.role==='farmer'&&u.farmerId)farmerLinkedUserMap.set(u.farmerId,u)
 }
 const linkedFarmerIds=new Set(state.farmers.map(f=>f.id))
 const unlinkedFarmerUsers=state.users.filter(u=>u.role==='farmer'&&(!u.farmerId||!linkedFarmerIds.has(u.farmerId)))
 const combinedFarmers=[
  ...state.farmers.map(f=>{
   const linkedUser=farmerLinkedUserMap.get(f.id)
   return {
    key:'farmer-'+f.id,
    name:f.name,
    nameNe:f.nameNe||linkedUser?.nameNe||'',
    email:linkedUser?.email||'',
    phone:f.phone||linkedUser?.phone||'',
    ward:f.ward as number|null,
    tole:f.tole||'',
    animals:f.animals,
    active:linkedUser?linkedUser.active:true,
    farmerRecord:f as Farmer|undefined,
    userRecord:linkedUser
   }
  }),
  ...unlinkedFarmerUsers.map(u=>({
   key:'user-'+u.id,
   name:u.name,
   nameNe:u.nameNe||'',
   email:u.email||'',
   phone:u.phone||'',
   ward:(u.wards?.[0]??null) as number|null,
   tole:'',
   animals:[] as string[],
   active:u.active,
   farmerRecord:undefined as Farmer|undefined,
   userRecord:u as User|undefined
  }))
 ]
 const filteredFarmers=combinedFarmers.filter(f=>
  [f.name,f.nameNe,f.email,f.phone,f.animals.join(' ')].join(' ').toLowerCase().includes(search.toLowerCase())&&
  (ward==='all'||f.ward===Number(ward))&&
  (!tole.trim()||f.tole.toLowerCase().includes(tole.toLowerCase()))
 )
 const openRequestsCount=(state.technicianRequests||[]).filter(r=>r.status==='pending'||r.status==='accepted'||isPendingAdminApproval(r)).length
 const approveTechnician=(techUser:User)=>{
  const assigned=approvalWards[techUser.id]??techUser.wards
  if(!assigned.length){
   notify(tr('प्राविधिक स्वीकृत गर्नुअघि सबै वडा वा कम्तीमा १ वटा वडा छान्नुहोस्।','Assign All wards or at least one ward (1–7) before approving this technician.'))
   return
  }
  setState(s=>({...s,users:s.users.map(x=>x.id===techUser.id?{...x,wards:assigned,active:true}:x)}))
  broadcastWorkspaceUpdate('state')
  setApprovalWards(prev=>{const next={...prev};delete next[techUser.id];return next})
  notify(tr(`${displayName(techUser,lang)} प्राविधिक (वडा ${assigned.length===7?'सबै १–७':assigned.join(', ')}) स्वीकृत भयो।`,`Technician ${displayName(techUser,lang)} approved for ${assigned.length===7?'All wards (1–7)':'Ward '+assigned.join(', ')}.`))
 }
 const openQueueWithStatus=(nextStatus:'all'|'pending')=>{
  setStatus(nextStatus)
  onNavigate?.('queue')
 }
 const show=(l:Log)=>{setReview(l);setReason(l.reason)}
 // Project completed technicianRequests that don't have a duplicate service_logs entry into unified
 // verification records so Verification queue, Overview KPIs, and Review drawer show all live completions.
 const logIds=new Set(state.logs.map(l=>l.id))
 const linkedRequestIds=new Set(state.logs.map(l=>l.requestId).filter(Boolean))
 const requestLogs:Log[]=(state.technicianRequests||[])
  .filter(r=>r.status==='completed'&&!linkedRequestIds.has(r.id)&&(!r.linkedLogId||!logIds.has(r.linkedLogId)))
  .map(r=>{
   const approvedReq=isApprovedRequest(r)
   const reqStatus:Log['status']=approvedReq?'approved':r.approvalStatus==='rejected'?'rejected':'pending'
   const completionDate=(r.completedAt?r.completedAt.slice(0,10):r.requestedDate)||localDate()
   return {
    id:'req-log-'+r.id,
    farmerId:r.farmerId,
    userId:r.completedByUserId||r.acceptedByUserId||'',
    type:r.serviceType,
    date:completionDate,
    species:r.animalSpecies||'',
    breed:'',
    bull:'',
    symptoms:'',
    medicine:'',
    vaccine:'',
    dose:'',
    notes:r.notes||'',
    animalTag:r.animalTag,
    feedback:'completed',
    lat:r.completionLocation?.lat??null,
    lng:r.completionLocation?.lng??null,
    accuracy:r.completionLocation?.accuracy??null,
    checkedOutAt:r.completedAt,
    photo:null,
    status:reqStatus,
    reason:r.adminReviewNote||'',
    rate:state.rates[r.serviceType]??0,
    requestId:r.id,
    locationVerification:{
     applicantLat:r.applicantLocation.lat,
     applicantLng:r.applicantLocation.lng,
     distanceMeters:r.completionDistanceMeters??null,
     permittedRadiusMeters:r.permittedRadiusMeters,
     verified:approvedReq,
     status:r.completionLocationStatus,
     ...(r.completionProblemNote?{problemNote:r.completionProblemNote}:{}),
     ...(r.completionIntegrity?{integrity:r.completionIntegrity}:{})
    }
   }
  })
 const allVerificationLogs=[...state.logs,...requestLogs].sort((a,b)=>(b.checkedOutAt||b.date).localeCompare(a.checkedOutAt||a.date))
 const current=allVerificationLogs.filter(l=>l.date.startsWith(localDate().slice(0,7)))
 const approved=allVerificationLogs.filter(l=>l.status==='approved')
 const pendingVerificationLogs=allVerificationLogs.filter(l=>l.status==='pending')
 const rows=allVerificationLogs.filter(l=>{
  const f=state.farmers.find(x=>x.id===l.farmerId)
  const q=queueSearch.trim().toLowerCase()
  const matchText=!q||[f?.name,f?.nameNe,f?.phone,l.animalTag,l.historical?.reference].join(' ').toLowerCase().includes(q)
  const matchProof=proofFilter==='all'
   ||(proofFilter==='flagged'&&Boolean(l.locationVerification&&!l.locationVerification.verified))
   ||(proofFilter==='photo'&&Boolean(l.photo))
   ||(proofFilter==='historical'&&Boolean(l.historical))
  return matchText&&matchProof&&(tech==='all'||l.userId===tech)&&(ward==='all'||wardOf(l)===Number(ward))&&(type==='all'||l.type===type)&&(status==='all'||l.status===status)&&(!from||l.date>=from)&&(!to||l.date<=to)
 })
 const period=monthDateRange(month)
 const payoutSummary=calculateTechnicianPayouts(state.users,allVerificationLogs,period.startDate,period.endDate)
 const batches=(state.paymentBatches||[]).slice().sort((a,b)=>b.generatedAt.localeCompare(a.generatedAt))
 const wards=<select aria-label={t('ward')} value={ward} onChange={e=>{setWard(e.target.value);setIndex(0)}}><option value="all">{t('ward')} · {t('all')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{t('ward')} {n}</option>)}</select>
 const proofBadge=(l:Log)=><span className="inline-proof">
  {l.historical?<small className="os-badge os-web">{tr('ऐतिहासिक','Historical')}</small>
   :l.locationVerification?(l.locationVerification.verified?<small className="os-badge os-native"><ShieldCheck size={13}/>{tr('प्रमाणित','Verified')}</small>:<small className="flagged-pill"><TriangleAlert size={13}/>{tr('स्थान फरक','Flagged')}</small>)
   :l.lat!==null&&l.lng!==null?<small className="os-badge os-web"><MapPin size={13}/>GPS</small>
   :<small>—</small>}
  {l.photo&&<Camera size={14} aria-label={t('photo')}/>}
 </span>
 const table=(logs:Log[]) => <div className="table-scroll"><table><thead><tr><th>{t('farmer')}</th><th>{t('technician')}</th><th>{t('ward')}</th><th>{t('service')}</th><th>{t('date')}</th><th>{tr('प्रमाण','Proof')}</th><th>{t('status')}</th><th/></tr></thead><tbody>{logs.map(l=><tr key={l.id}><td>{farmer(l.farmerId)}{l.animalTag?<small className="block">{l.animalTag}</small>:null}</td><td>{user(l.userId)}</td><td>{wardOf(l)}</td><td>{t(l.type)}</td><td>{l.date}</td><td>{proofBadge(l)}</td><td><Status status={l.status}/></td><td><button className="secondary compact" onClick={()=>show(l)}>{t('review')}</button></td></tr>)}</tbody></table>{!logs.length&&<Empty/>}</div>
 async function importFile(file:File){
  try{const XLSX=await import('xlsx');const book=XLSX.read(await file.arrayBuffer());const data=XLSX.utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]])
  const imported:Farmer[]=data.map(r=>({id:id(),name:String(r.name||r.full_name||''),nameNe:String(r.name_ne||''),phone:String(r.phone||''),ward:Number(r.ward||r.ward_no),tole:String(r.tole||''),animals:Array.from(new Set(String(r.animals||r.animal_tags||'').split(',').map(s=>s.trim()).filter(Boolean)))}))
  if(!imported.length||imported.some(f=>!f.name||!Number.isInteger(f.ward)||f.ward<1||f.ward>7)){notify(t('invalid'));return}
  setState(s=>({...s,farmers:[...imported,...s.farmers]}));if(!shared)notify(t('imported'))
  }catch{notify(t('invalid'))}
 }
 async function exportReport(){
  const XLSX=await import('xlsx')
  const sheetRows=payoutSummary.rows.map(p=>lang==='ne'?{
   'प्राविधिक':displayName(p.user,lang),
   'AI':p.countsByType.ai,
   'PD':p.countsByType.pd,
   'खोप':p.countsByType.vaccination,
   'उपचार':p.countsByType.treatment,
   'अन्य':p.countsByType.other,
   'स्वीकृत जम्मा':p.totalCount,
   'जम्मा रकम (रु.)':p.totalNpr,
   'अवधि':`${period.startDate} – ${period.endDate}`
  }:{
   Technician:displayName(p.user,lang),
   AI:p.countsByType.ai,
   PD:p.countsByType.pd,
   Vaccination:p.countsByType.vaccination,
   Treatment:p.countsByType.treatment,
   Other:p.countsByType.other,
   Approved:p.totalCount,
   Total_NPR:p.totalNpr,
   Period:`${period.startDate} – ${period.endDate}`
  })
  const sheet=XLSX.utils.json_to_sheet(sheetRows)
  const book=XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book,sheet,lang==='ne'?'भुक्तानी':'Payout')
  XLSX.writeFile(book,`rupa-payout-${month}-${lang}.xlsx`)
 }
 function generateBatch(technicianId:string){
  const result=createPaymentBatch({
   technicianId,
   periodLabel:`${month} (${formatBilingualDate(period.startDate,lang)})`,
   startDate:period.startDate,
   endDate:period.endDate,
   generatedBy:activeUserId,
   generatedAt:new Date().toISOString()
  },state.logs,state.paymentBatches||[],id)
  if(!result.ok){
   const msg=result.reason==='overlapping_batch'
    ?tr('यो अवधिको भुक्तानी ब्याच पहिले नै बनेको छ।','A payment batch already exists for this technician and period.')
    :tr('यस अवधिमा स्वीकृत सेवा छैन।','No approved services in this period.')
   notify(msg);return
  }
  setState(s=>({...s,paymentBatches:[result.batch,...(s.paymentBatches||[])]}))
  if(!shared)notify(tr('मस्यौदा भुक्तानी ब्याच तयार भयो।','Draft payment batch created.'))
 }
 function markPaid(batch:PaymentBatchRecord){
  setState(s=>({...s,paymentBatches:(s.paymentBatches||[]).map(b=>b.id===batch.id?markBatchPaid(b):b)}))
  if(!shared)notify(tr('भुक्तानी सम्पन्न चिन्ह लगाइयो।','Payment batch marked as paid.'))
 }
 return <>{page!=='overview'&&<Heading title={page}/>}
 {page==='overview'&&<>
  <section className="role-banner admin-banner admin-strap">
   <div className="strap-row">
    <div className="strap-title-group">
     <h1>{t('overview')} · {tr('वडा १–७','Wards 1–7')}</h1>
     <p className="strap-sub">{tr('रूपा गाउँपालिका · पशु सेवा व्यवस्थापन अनुगमन कक्ष','Rupa Rural Municipality · Livestock Service Management')}</p>
    </div>
    <div className="strap-meta-group">
     <div className="role-meta-pills">
      <span><CalendarDays size={13}/> {formatBilingualDate(localDate(),lang)}</span>
      <span><ShieldCheck size={13}/> {tr(`दायरा ${clampHouseRadius(state.houseAreaRadiusMeters)} मि.`,`Range ${clampHouseRadius(state.houseAreaRadiusMeters)} m`)}</span>
     </div>
     {onNavigate&&(openRequestsCount>0||pendingTechnicians.length>0)&&<div className="strap-alerts">
      {openRequestsCount>0&&<button type="button" className="strap-alert-link" onClick={()=>onNavigate('requests')}>
       <PhoneCall size={13}/> {tr(`${openRequestsCount} प्राविधिक अनुरोध`,`${openRequestsCount} live requests`)} <ArrowUpRight size={13}/>
      </button>}
      {pendingTechnicians.length>0&&<button type="button" className="strap-alert-link strap-alert-warn" onClick={()=>onNavigate('technicians')}>
       <UserCheck size={13}/> {tr(`${pendingTechnicians.length} प्राविधिक स्वीकृति बाँकी`,`${pendingTechnicians.length} technician review`)} <ArrowUpRight size={13}/>
      </button>}
     </div>}
    </div>
   </div>
  </section>

  <div className="kpi-grid admin-kpis">
   <button type="button" className="kpi kpi-link kpi-meadow" onClick={()=>onNavigate?.('users')}>
    <div className="kpi-link-head"><Users size={20}/><ArrowUpRight size={16} className="kpi-arrow"/></div>
    <small>{t('totalFarmers')}</small>
    <strong><AnimatedNumber value={combinedFarmers.length}/></strong>
    <span className="kpi-link-foot">{tr('प्रयोगकर्ता व्यवस्थापन (किसान)','Open user management')}</span>
   </button>
   <button type="button" className="kpi kpi-link kpi-sky" onClick={()=>openQueueWithStatus('all')}>
    <div className="kpi-link-head"><ClipboardList size={20}/><ArrowUpRight size={16} className="kpi-arrow"/></div>
    <small>{t('monthServices')}</small>
    <strong><AnimatedNumber value={current.length}/></strong>
    <span className="kpi-link-foot">{tr('सबै सेवा अभिलेख हेर्नुहोस्','View service records')}</span>
   </button>
   <button type="button" className="kpi kpi-link kpi-amber" onClick={()=>openQueueWithStatus('pending')}>
    <div className="kpi-link-head"><Clock size={20}/><ArrowUpRight size={16} className="kpi-arrow"/></div>
    <small>{t('pending')}</small>
    <strong><AnimatedNumber value={pendingVerificationLogs.length}/></strong>
    <span className="kpi-link-foot">{tr('प्रमाणीकरण कक्ष खोल्नुहोस्','Review pending queue')}</span>
   </button>
   <button type="button" className="kpi kpi-link kpi-clay" onClick={()=>onNavigate?.('technicians')}>
    <div className="kpi-link-head"><UserCheck size={20}/><ArrowUpRight size={16} className="kpi-arrow"/></div>
    <small>{t('activeTech')}</small>
    <strong>{approvedTechnicians.length} / {techniciansList.length}</strong>
    <span className="kpi-link-foot">
     {pendingTechnicians.length>0
      ?tr(`${pendingTechnicians.length} समीक्षा बाँकी · प्राविधिक`,`${pendingTechnicians.length} pending · Open technician`)
      :tr('प्राविधिक प्यानल खोल्नुहोस्','Open technician panel')}
    </span>
   </button>
   <button type="button" className="kpi kpi-link kpi-gold" onClick={()=>onNavigate?.('reports')}>
    <div className="kpi-link-head"><Wallet size={20}/><ArrowUpRight size={16} className="kpi-arrow"/></div>
    <small>{t('payout')}</small>
    <strong>रु. {approved.filter(l=>!l.historical).reduce((n,l)=>n+l.rate,0)}</strong>
    <span className="kpi-link-foot">{tr('दर र वि.सं. रिपोर्ट निर्यात','Reports & BS export')}</span>
   </button>
  </div>

  <div className="chart-grid"><WardChart counts={[1,2,3,4,5,6,7].map(w=>current.filter(l=>wardOf(l)===w).length)}/><section className="panel"><h2>{t('breakdown')}</h2>{serviceTypes.map(k=><div className="summary-row" key={k}><span>{t(k)}</span><b>{current.filter(l=>l.type===k).length}</b></div>)}</section></div>
  <section className="panel"><h2>{t('queue')}</h2>{table(pendingVerificationLogs)}</section>
  <LocalCheckouts/>
  <details className="easy-secondary"><summary>{lang==='ne'?'प्राविधिक लाइसेन्स समीक्षा र चालु भ्रमण':'Technician license reviews & live visits'}</summary>{!shared&&<LiveVisits/>}<RecordReviewPanel kind="technician_license"/></details>
  <details className="easy-secondary"><summary>{lang==='ne'?'रूपा वडा १–७ दृश्य र ३D नमुना':'Rupa Ward 1–7 landscape & 3D view'}</summary><AgriHero compact/></details></>}
 {page==='requests'&&<>
  <LocationSecurityAlertsPanel/>
  <TechnicianCallsQueue mode="admin"/>
 </>}
 {page==='technicians'&&<>
  <section className="panel">
   <div className="row-between">
    <div>
     <h2><UserPlus size={20}/> {tr('प्राविधिक थप्नुहोस्','Add technician')}</h2>
     <p className="chart-caption">{tr('नयाँ प्राविधिकको विवरण, लाइसेन्स, वडा (सबै वा १–७) र पासवर्डसहित तुरुन्त दर्ता र सक्रिय गर्नुहोस्।','Register and activate a new technician immediately with full details, license number, assigned wards (All or 1–7), and password.')}</p>
    </div>
    <div className="inline-actions">
     <button type="button" className="primary compact" onClick={()=>setShowAddTech(v=>!v)}>
      <Plus size={17}/> {showAddTech?tr('फारम बन्द गर्नुहोस्','Close form'):tr('प्राविधिक थप्नुहोस्','Add technician')}
     </button>
    </div>
   </div>
   {showAddTech&&<RegisterAccountForm role="technician" onCreated={()=>setShowAddTech(false)}/>}
  </section>

  <section className="panel">
   <div className="row-between">
    <h2><UserCheck size={20}/> {tr('सबै दर्ता भएका प्राविधिकहरू','All registered technicians')} ({filteredTechnicians.length})</h2>
    <input
     type="search"
     style={{maxWidth:'280px'}}
     placeholder={tr('नाम, फोन वा लाइसेन्स खोज्नुहोस्','Search name, phone or license')}
     value={techSearch}
     onChange={e=>setTechSearch(e.target.value)}
    />
   </div>
   <div className="table-scroll">
    <table>
     <thead>
      <tr>
       <th>{t('name')}</th>
       <th>{t('phone')}</th>
       <th>{t('license')}</th>
       <th>{t('wards')}</th>
       <th>{t('status')}</th>
       <th/>
      </tr>
     </thead>
     <tbody>
      {filteredTechnicians.map(u=><tr key={u.id}>
       <td><div className="identity-cell"><ProfileAvatar role="technician" size={38}/><div>{displayName(u,lang)||tr('(नाम नलेखिएको)','(Unnamed technician)')}{u.email&&<small className="block">{u.email}</small>}</div></div></td>
       <td>{u.phone||'—'}</td>
       <td>{u.licenseNumber||t('licenseMissing')}</td>
       <td>{u.wards.length===7?tr('सबै (१–७)','All (1–7)'):u.wards.join(', ')||'—'}</td>
       <td>{!u.active?<span className="status pending">{tr('स्वीकृति बाँकी','Pending approval')}</span>:<span className="status approved">{t('active')}</span>}</td>
       <td>
        <div className="inline-actions">
         <button className="secondary compact" onClick={()=>setUserModal(u)}><Pencil size={15}/> {t('edit')}</button>
         {!shared&&<button className={!u.active?'primary compact':'secondary compact'} onClick={()=>setState(s=>({...s,users:s.users.map(x=>x.id===u.id?{...x,active:!x.active}:x)}))}>{!u.active?tr('स्वीकृत गर्नुहोस्','Accept'):t('deactivate')}</button>}
         {!shared&&<button className="danger compact" onClick={()=>setRemove(u)}>{t('remove')}</button>}
        </div>
       </td>
      </tr>)}
     </tbody>
    </table>
    {!filteredTechnicians.length&&<Empty/>}
   </div>
  </section>

  {shared?<TechnicianApplications admin/>:<section className="panel">
   <div className="row-between">
    <h2><UserCheck size={20}/> {tr('दर्ता अनुरोध समीक्षा','Review requests')} {pendingTechnicians.length>0&&<span className="flagged-pill">{pendingTechnicians.length}</span>}</h2>
   </div>
   {pendingTechnicians.length?<div className="follow-up-list">{pendingTechnicians.map(u=>{
    const selectedWards=approvalWards[u.id]??u.wards
    return <article className="follow-up-card" key={u.id}>
     <div className="row-between">
      <div className="identity-cell">
       <ProfileAvatar role="technician" size={44}/>
       <div>
        <b>{displayName(u,lang)}</b>
        <small className="block">{u.phone||'—'} · {t('license')}: {u.licenseNumber||'—'}</small>
        {u.email&&<small className="block">{u.email}</small>}
       </div>
      </div>
      <div className="inline-actions">
       <button type="button" className="primary compact" disabled={!selectedWards.length} onClick={()=>approveTechnician(u)}>{tr('स्वीकृत गर्नुहोस्','Accept')}</button>
       <button type="button" className="danger compact" onClick={()=>setRemove(u)}>{tr('अस्वीकृत गर्नुहोस्','Reject')}</button>
      </div>
     </div>
     <WardSelector
      lang={lang}
      wards={selectedWards}
      compact
      legend={tr('वडा तोक्नुहोस् (सबै वा १–७)','Assign wards (All or individual 1–7)')}
      onChange={next=>setApprovalWards(prev=>({...prev,[u.id]:next}))}
     />
    </article>
   })}</div>:<p>{tr('अहिले कुनै प्राविधिक दर्ता अनुरोध समीक्षाको प्रतीक्षामा छैन।','No pending technician registration requests awaiting review.')}</p>}
  </section>}
  {shared&&<SharedSuperAdminPromote/>}
 </>}
 {page==='queue'&&<section className="panel"><div className="filter-grid"><label>{t('search')}<input type="search" placeholder={tr('किसान, फोन वा ट्याग','Farmer, phone or tag')} value={queueSearch} onChange={e=>setQueueSearch(e.target.value)}/></label><label>{t('technician')}<select value={tech} onChange={e=>setTech(e.target.value)}><option value="all">{t('all')}</option>{state.users.filter(u=>u.role==='technician').map(u=><option key={u.id} value={u.id}>{displayName(u,lang)}</option>)}</select></label><label>{t('ward')}{wards}</label><label>{t('service')}<select value={type} onChange={e=>setType(e.target.value)}><option value="all">{t('all')}</option>{serviceTypes.map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label><label>{t('status')}<select value={status} onChange={e=>setStatus(e.target.value)}>{['all','pending','approved','rejected'].map(k=><option key={k} value={k}>{t(k as 'all')}</option>)}</select></label><label>{tr('प्रमाण फिल्टर','Proof filter')}<select value={proofFilter} onChange={e=>setProofFilter(e.target.value as 'all'|'flagged'|'photo'|'historical')}><option value="all">{t('all')}</option><option value="flagged">{tr('स्थान फरक / शंकास्पद','Flagged / mismatch')}</option><option value="photo">{tr('तस्बिरसहित','With photo')}</option><option value="historical">{tr('ऐतिहासिक AI','Historical AI')}</option></select></label><label>{t('from')}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t('to')}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>{table(rows)}</section>}
 {page==='users'&&<>
  <section className="panel">
   <div className="row-between">
    <div>
     <h2><UserPlus size={20}/> {tr('किसान थप्नुहोस्','Add farmer')}</h2>
     <p className="chart-caption">{tr('नयाँ किसानको खाता, वडा (१–७), टोल, फोन र पासवर्डसहित दर्ता गर्नुहोस् वा फार्म अभिलेख थप्नुहोस्।','Register a new farmer account with ward (1–7), address, phone, animals, and password, or add a farm record.')}</p>
    </div>
    <div className="inline-actions">
     <button type="button" className="primary compact" onClick={()=>setShowAddFarmer(v=>!v)}>
      <Plus size={17}/> {showAddFarmer?tr('फारम बन्द गर्नुहोस्','Close form'):t('addFarmer')}
     </button>
     <button type="button" className="secondary compact" onClick={()=>setFarmerModal('new')}>
      <Plus size={16}/> {tr('पशु/फार्म मात्र','Farm record only')}
     </button>
     <label className="secondary compact file-button">
      <FileSpreadsheet size={16}/> {t('import')}
      <input type="file" accept=".xlsx,.xls,.csv" onChange={e=>{const f=e.target.files?.[0];if(f)void importFile(f);e.target.value=''}}/>
     </label>
    </div>
   </div>
   {showAddFarmer&&<RegisterAccountForm role="farmer" onCreated={()=>setShowAddFarmer(false)}/>}
  </section>

  <section className="panel">
   <div className="row-between">
    <h2><Users size={20}/> {tr('सबै दर्ता भएका किसानहरू','All registered farmers')} ({filteredFarmers.length})</h2>
   </div>
   <div className="filter-grid">
    <input placeholder={t('search')} value={search} onChange={e=>{setSearch(e.target.value);setIndex(0)}}/>
    {wards}
    <input placeholder={t('tole')} value={tole} onChange={e=>{setTole(e.target.value);setIndex(0)}}/>
   </div>
   <div className="table-scroll">
    <table>
     <thead>
      <tr>
       <th>{t('farmer')}</th>
       <th>{t('ward')}</th>
       <th>{t('tole')}</th>
       <th>{t('phone')}</th>
       <th>{t('animals')}</th>
       <th>{t('status')}</th>
       <th/>
      </tr>
     </thead>
     <tbody>
      {filteredFarmers.slice(index*20,index*20+20).map(f=><tr key={f.key}>
       <td><div className="identity-cell"><ProfileAvatar role="farmer" size={38}/><div>{lang==='ne'?(f.nameNe||f.name):f.name}{f.email&&<small className="block">{f.email}</small>}</div></div></td>
       <td>{f.ward??'—'}</td>
       <td>{f.tole||'—'}</td>
       <td>{f.phone||'—'}</td>
       <td>{f.animals.join(', ')||'—'}</td>
       <td><span className={'status '+(f.active?'approved':'rejected')}>{t(f.active?'active':'inactive')}</span></td>
       <td>
        <div className="inline-actions">
         <button className="secondary compact" onClick={()=>setFarmerModal({farmer:f.farmerRecord,user:f.userRecord})}><Pencil size={15}/> {t('edit')}</button>
         {!shared&&f.userRecord&&<button className="danger compact" onClick={()=>setRemove(f.userRecord!)}>{t('remove')}</button>}
        </div>
       </td>
      </tr>)}
     </tbody>
    </table>
    {!filteredFarmers.length&&<Empty/>}
   </div>
   {filteredFarmers.length>20&&<div className="inline-actions">
    <button className="secondary compact" disabled={!index} onClick={()=>setIndex(index-1)}>{t('previous')}</button>
    <span>{index+1} / {Math.ceil(filteredFarmers.length/20)}</span>
    <button className="secondary compact" disabled={(index+1)*20>=filteredFarmers.length} onClick={()=>setIndex(index+1)}>{t('next')}</button>
   </div>}
  </section>
 </>}
 {page==='reports'&&<><BsMonthlyExportPanel/><Suspense fallback={<p>…</p>}><HistoricalAiSummary/></Suspense><ServiceAnalytics/><HouseRadiusPanel/><section className="panel"><h2>{t('rates')}</h2>{shared?<SharedRates/>:<><LoadRates/><div className="rate-grid">{serviceTypes.map(k=><label key={k}>{t(k)}<input type="number" min="0" step=".01" value={state.rates[k]??''} onChange={e=>{const n=e.target.value===''?null:Number(e.target.value);if(n===null||n>=0)setState(s=>({...s,rates:{...s.rates,[k]:n}}))}}/></label>)}</div></>}</section><section className="panel print-report"><h2>{t('payout')}</h2><p className="chart-caption">{formatBilingualDate(period.startDate,lang)} — {formatBilingualDate(period.endDate,lang)} · {tr('स्वीकृत गैर–ऐतिहासिक सेवाको दरअनुसार गणना।','Calculated from approved non-historical services at each record’s applied rate.')}</p><div className="inline-actions"><label>{t('month')}<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><button className="secondary" onClick={()=>void exportReport()}><FileSpreadsheet size={18}/>{t('export')}</button><button className="secondary" onClick={()=>window.print()}><Printer size={18}/>{t('print')}</button></div><div className="table-scroll"><table><thead><tr><th>{t('technician')}</th><th>AI</th><th>PD</th><th>{tr('खोप','Vacc')}</th><th>{tr('उपचार','Treat')}</th><th>{tr('अन्य','Other')}</th><th>{t('count')}</th><th>{t('total')} NPR</th><th/></tr></thead><tbody>{payoutSummary.rows.map(p=>{const hasBatch=batches.some(b=>b.technicianId===p.user.id&&!(b.endDate<period.startDate||b.startDate>period.endDate));return <tr key={p.user.id}><td>{displayName(p.user,lang)}</td><td>{p.countsByType.ai}</td><td>{p.countsByType.pd}</td><td>{p.countsByType.vaccination}</td><td>{p.countsByType.treatment}</td><td>{p.countsByType.other}</td><td>{p.totalCount}</td><td>{p.totalNpr.toFixed(2)}</td><td><button type="button" className="secondary compact" disabled={!p.totalCount||hasBatch} onClick={()=>generateBatch(p.user.id)}>{hasBatch?tr('ब्याच छ','Batched'):tr('ब्याच बनाउनुहोस्','Create batch')}</button></td></tr>})}</tbody><tfoot><tr><th>{tr('कुल जम्मा','Grand total')}</th><th colSpan={5}/><th>{payoutSummary.grandCount}</th><th>{payoutSummary.grandTotalNpr.toFixed(2)}</th><th/></tr></tfoot></table></div><h3>{tr('भुक्तानी ब्याच अभिलेख','Payment batches')}</h3>{batches.length?<div className="table-scroll"><table><thead><tr><th>{tr('अवधि','Period')}</th><th>{t('technician')}</th><th>{t('count')}</th><th>{t('total')} NPR</th><th>{t('status')}</th><th/></tr></thead><tbody>{batches.map(b=><tr key={b.id}><td>{b.periodLabel}</td><td>{user(b.technicianId)}</td><td>{b.totalApprovedCount}</td><td>{Number(b.totalAmountNpr).toFixed(2)}</td><td><span className={'status '+(b.status==='paid'?'approved':'pending')}>{b.status==='paid'?tr('भुक्तानी भयो','Paid'):tr('मस्यौदा','Draft')}</span></td><td>{b.status==='draft'&&<button type="button" className="primary compact" onClick={()=>markPaid(b)}><CheckCircle size={15}/> {tr('भुक्तानी चिन्ह','Mark paid')}</button>}</td></tr>)}</tbody></table></div>:<p>{tr('अहिलेसम्म कुनै भुक्तानी ब्याच तयार भएको छैन।','No payment batches generated yet.')}</p>}<div className="print-signatures"><div><span>{tr('तयार गर्ने (पशु सेवा शाखा)','Prepared by (Livestock Section)')}</span></div><div><span>{tr('प्रमाणित गर्ने (प्रमुख प्रशासकीय अधिकृत)','Approved by (Chief Administrative Officer)')}</span></div></div></section></>}
 {review&&<Modal drawer title={t('details')} onClose={()=>setReview(null)}><div className="detail-list"><Status status={review.status}/><p>{t('farmer')} · {farmer(review.farmerId)}</p><p>{t('technician')} · {user(review.userId)}</p><p>{t('ward')} · {wardOf(review)}</p><p>{t('service')} · {t(review.type)}</p><p>{t('date')} · {review.date}</p>{review.historical&&<><p>{lang==='ne'?'ऐतिहासिक सन्दर्भ':'Historical reference'} · {review.historical.reference}</p><p>{lang==='ne'?'नतिजा':'Outcome'} · {review.historical.outcome} · {review.historical.outcomeDate||'—'}</p></>}<AiDateSummary log={review} lang={lang}/>{review.feedback&&<p>{feedbackLabel(review.feedback,lang)}</p>}{(['species','breed','bull','symptoms','medicine','vaccine','dose','notes'] as const).map(k=>review[k]?<p key={k}>{t(k)} · {review[k]}</p>:null)}{review.checkedOutAt&&<p>{lang==='ne'?'चेकआउट':'Checkout'} · {checkoutTime(review.checkedOutAt,lang)}</p>}{review.photo&&<ServicePhoto value={review.photo}/>}{review.locationVerification?<>{review.locationVerification.verified?<p className="verified-note"><ShieldCheck size={17}/> {review.locationVerification.distanceMeters!=null?(lang==='ne'?`निवेदकको स्थानसँग मिलान प्रमाणित · ${formatDistance(review.locationVerification.distanceMeters,'ne')} / ${review.locationVerification.permittedRadiusMeters} मि.`:`Location verified against applicant · ${formatDistance(review.locationVerification.distanceMeters,'en')} / ${review.locationVerification.permittedRadiusMeters} m`):(lang==='ne'?'स्थान प्रमाणित':'Location verified')}{review.locationVerification.integrity?` · ${locationSourceLabel(review.locationVerification.integrity.source,lang)}`:''}</p>:<div className="flagged-complete-box"><p className="flagged-note"><TriangleAlert size={17}/> {review.locationVerification.status==='gps_unavailable_override'?(lang==='ne'?'GPS बिना समस्यासहित सम्पन्न':'Completed with GPS problem'):review.locationVerification.status==='out_of_range_override'?(lang==='ne'?`घर क्षेत्र बाहिरबाट सम्पन्न · ${review.locationVerification.distanceMeters!=null?formatDistance(review.locationVerification.distanceMeters,'ne'):'—'} / ${review.locationVerification.permittedRadiusMeters} मि.`:`Completed outside house area · ${review.locationVerification.distanceMeters!=null?formatDistance(review.locationVerification.distanceMeters,'en'):'—'} / ${review.locationVerification.permittedRadiusMeters} m`):(lang==='ne'?'शंकास्पद स्थान गतिविधि':'Suspicious location activity')}</p>{review.lat!==null&&review.lng!==null&&<p className="answered-location"><MapPin size={15}/> <b>{lang==='ne'?'सम्पन्न गरिएको स्थान':'Location marked completed'}:</b> {formatCoordinates({lat:review.lat,lng:review.lng})}{review.accuracy!==null&&` (±${Math.round(review.accuracy)} m)`}</p>}{review.locationVerification.integrity&&<p className="problem-note-line"><b>{lang==='ne'?'स्रोत':'Source'}:</b> {locationSourceLabel(review.locationVerification.integrity.source,lang)}{review.locationVerification.integrity.flags.filter(f=>f!=='web_fallback_unverified_os').length>0?` · ${review.locationVerification.integrity.flags.filter(f=>f!=='web_fallback_unverified_os').map(f=>integrityFlagLabel(f,lang)).join(' · ')}`:''}</p>}{review.locationVerification.problemNote&&<p className="problem-note-line"><b>{lang==='ne'?'समस्याको कारण':'Problem note'}:</b> {review.locationVerification.problemNote}</p>}</div>}<MapPreview lat={review.locationVerification.applicantLat} lng={review.locationVerification.applicantLng} radiusMeters={review.locationVerification.permittedRadiusMeters} primaryLabel={lang==='ne'?'निवेदकको स्थान':'Applicant location'} secondary={review.lat!==null&&review.lng!==null?{lat:review.lat,lng:review.lng,label:review.locationVerification.verified?(lang==='ne'?'प्राविधिक प्रमाणित स्थान':'Technician verified location'):(lang==='ne'?'सम्पन्न गरिएको स्थान (प्रशासन जाँच)':'Marked completed here (admin review)'),matched:review.locationVerification.verified}:null}/></>:review.lat!==null&&review.lng!==null&&<><p><MapPin size={16}/> {review.lat}, {review.lng}{review.accuracy!=null&&' · ±'+Math.ceil(review.accuracy)+' m'}</p><MapPreview lat={review.lat} lng={review.lng}/></>}{review.status==='pending'?<><ReasonChoices value={reason} onChange={setReason}/><label>{t('reason')}<textarea value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="inline-actions"><button className="primary" onClick={()=>decide('approved')}>{t('approve')}</button><button className="danger" disabled={!reason.trim()} onClick={()=>decide('rejected')}>{t('reject')}</button></div></>:<p>{review.reason}</p>}</div></Modal>}
 {userModal&&<UserModal user={userModal} onClose={()=>setUserModal(null)}/>}
 {remove&&<Modal title={t('deleteConfirm')} onClose={()=>setRemove(null)}><p>{displayName(remove,lang)}</p><div className="inline-actions"><button className="danger" onClick={()=>{setState(s=>({...s,users:s.users.filter(u=>u.id!==remove.id)}));broadcastWorkspaceUpdate('state');setRemove(null)}}>{t('confirm')}</button><button className="secondary" onClick={()=>setRemove(null)}>{t('cancel')}</button></div></Modal>}
 {farmerModal&&<FarmerModal existing={farmerModal==='new'?undefined:farmerModal.farmer} linkedUser={farmerModal==='new'?undefined:farmerModal.user} onClose={()=>setFarmerModal(null)}/>}
 </>
}
function HouseRadiusPanel(){
 const {state,setState,lang,notify}=useApp()
 const current=clampHouseRadius(state.houseAreaRadiusMeters)
 const [draft,setDraft]=useState(String(current))
 useEffect(()=>{setDraft(String(current))},[current])
 const apply=(raw:number)=>{
  const clamped=clampHouseRadius(raw)
  setDraft(String(clamped))
  setState(s=>({...s,houseAreaRadiusMeters:clamped}))
  notify(lang==='ne'?`घर क्षेत्र दायरा ${clamped} मि. सुरक्षित भयो।`:`House-area radius set to ${clamped} m.`)
 }
 const commitDraft=()=>{const n=Number(draft);apply(Number.isFinite(n)&&draft.trim()!==''?n:current)}
 return <section className="panel">
  <h2><MapPin size={19}/> {lang==='ne'?'स्थान प्रमाणीकरण दायरा (घर क्षेत्र)':'Location verification range (house area)'}</h2>
  <p className="chart-caption">{lang==='ne'?`किसानको GPS स्थानबाट प्राविधिक ${current} मि. भित्रै सम्पन्न गरेमा स्वतः स्वीकृत हुन्छ; ${current} मि. बाहिर सम्पन्न गरेमा प्रशासनको म्यानुअल स्वीकृतिमा जान्छ (${MIN_HOUSE_AREA_RADIUS_METERS}–${MAX_HOUSE_AREA_RADIUS_METERS} मि.)।`:`Completions within ${current} m of the farmer's GPS are auto-approved; completions outside ${current} m go to Administration as pending for manual review (${MIN_HOUSE_AREA_RADIUS_METERS}–${MAX_HOUSE_AREA_RADIUS_METERS} m).`}</p>
  <div className="chips">
   {[10,20,35,50,100].map(m=><button type="button" key={m} className={current===m?'chip chosen':'chip'} onClick={()=>apply(m)}>{m} m</button>)}
  </div>
  <div className="rate-grid">
   <label>
    {lang==='ne'?'अनुमति दायरा (मिटर)':'Permitted radius (meters)'}
    <input
     type="number"
     min={MIN_HOUSE_AREA_RADIUS_METERS}
     max={MAX_HOUSE_AREA_RADIUS_METERS}
     step="5"
     value={draft}
     onChange={e=>setDraft(e.target.value)}
     onBlur={commitDraft}
     onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();commitDraft()}}}
    />
   </label>
  </div>
  <div className="policy-toggle-box">
   <div>
    <b><Smartphone size={17}/> {lang==='ne'?'Android एप अनिवार्य गर्नुहोस् (OS-level नक्कली GPS जाँच)':'Require Android App wrapper (OS-level mock check)'}</b>
    <p className="chart-caption">
     {lang==='ne'
      ?'सक्रिय गरेमा प्राविधिकले वेब ब्राउजरबाट होइन, Android एप (Capacitor/WebView) बाट मात्र अनुरोध सम्पन्न चिन्ह लगाउन पाउनेछन्।'
      :'When enabled, technicians must use the Rupa Android App wrapper so Android OS mock-location detection runs on every completion.'}
    </p>
   </div>
   <button
    type="button"
    role="switch"
    aria-checked={Boolean(state.requireAndroidAppForCompletion)}
    className={state.requireAndroidAppForCompletion?'primary compact':'secondary compact'}
    onClick={()=>{
     const next=!state.requireAndroidAppForCompletion
     setState(s=>({...s,requireAndroidAppForCompletion:next}))
     notify(next
      ?(lang==='ne'?'Android एप अनिवार्य नीति सक्रिय भयो।':'Android App requirement enabled.')
      :(lang==='ne'?'वेब र Android दुवैबाट अनुमति दिइयो।':'Web and Android completion allowed.'))
    }}
   >
    {state.requireAndroidAppForCompletion?(lang==='ne'?'सक्रिय (Android मात्र)':'ON (Android only)'):(lang==='ne'?'निष्क्रिय (वेब + Android)':'OFF (Web + Android)')}
   </button>
  </div>
 </section>
}
function UserModal({user,onClose}:{user?:User;onClose:()=>void}){
 const {state,setState,t,notify,lang,shared,client}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [name,setName]=useState(user?.name||'')
 const [nameNe,setNameNe]=useState(user?.nameNe||'')
 const [phone,setPhone]=useState(user?.phone||'')
 const [phoneError,setPhoneError]=useState<string|undefined>(undefined)
 const [email,setEmail]=useState(user?.email||'')
 const [license,setLicense]=useState(user?.licenseNumber||'')
 const [wards,setWards]=useState<number[]>(user?.wards||[])
 const [active,setActive]=useState<boolean>(user?.active??true)
 const [password,setPassword]=useState('')
 const [confirmPassword,setConfirmPassword]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const strength=checkPasswordStrength(password)

 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(busy)return
  setError('')

  const cleanName=name.trim()
  if(cleanName.length<2||cleanName.length>100){
   setError(tr('पूरा नाम कम्तीमा २ अक्षरको लेख्नुहोस्।','Enter a full name (2–100 characters).'))
   return
  }

  const pErr=getPhoneError(phone,lang,false)
  if(pErr){
   setPhoneError(pErr)
   setError(pErr)
   return
  }
  const cleanPhone=normalizePhone(phone)
  if(state.users.some(x=>x.id!==user?.id&&normalizePhone(x.phone)===cleanPhone)){
   const dup=tr('यो मोबाइल नम्बर अर्को खातामा पहिले नै दर्ता छ।','This phone number is already registered to another account.')
   setPhoneError(dup)
   setError(dup)
   return
  }

  const cleanEmail=email.trim().toLowerCase()
  if(cleanEmail&&!isValidEmail(cleanEmail)){
   setError(tr('मान्य इमेल ठेगाना लेख्नुहोस् वा पुरानै राख्न खाली छोड्नुहोस्।','Enter a valid email address, or leave blank to keep the current email.'))
   return
  }

  const cleanLicense=license.trim()
  if(!cleanLicense||!isValidLicenseNumber(cleanLicense)){
   setError(tr('मान्य लाइसेन्स नम्बर लेख्नुहोस् (कम्तीमा २ अक्षर/अङ्क)।','Enter a valid license number (2–80 characters, letters/numbers).'))
   return
  }
  if(state.users.some(x=>x.id!==user?.id&&x.licenseNumber?.toLowerCase()===cleanLicense.toLowerCase())){
   setError(tr('यो लाइसेन्स नम्बर पहिले नै अर्को प्राविधिकको नाममा दर्ता छ।','This license number is already registered to another technician.'))
   return
  }
  if(!wards.length){
   setError(tr('सबै वडा वा कम्तीमा १ वटा वडा छान्नुहोस्।','Select All or at least one ward (1–7).'))
   return
  }

  if(password.length>0||confirmPassword.length>0){
   if(!strength.valid){
    setError(tr('नयाँ पासवर्ड अक्षर र अङ्कसहित कम्तीमा ८ अक्षरको हुनुपर्छ।','New password must be at least 8 characters with both letters and numbers.'))
    return
   }
   if(password!==confirmPassword){
    setError(tr('नयाँ पासवर्ड र पुष्टि पासवर्ड मिलेन।','Confirm password does not match new password.'))
    return
   }
  }

  if(shared&&user){
   setBusy(true)
   try{
    const sessionToken=client?(await client.auth.getSession()).data.session?.access_token:''
    const headers:Record<string,string>={'Content-Type':'application/json','X-Rupa-Login':'1'}
    if(sessionToken)headers.Authorization='Bearer '+sessionToken
    const response=await fetch('/api/admin',{
     method:'POST',
     headers,
     body:JSON.stringify({
      action:'admin_update_technician',
      userId:user.id,
      name:cleanName,
      nameNe:nameNe.trim()||'',
      phone:cleanPhone,
      ...(cleanEmail?{email:cleanEmail}:{}),
      licenseNumber:cleanLicense,
      wards,
      active,
      ...(password?{password,confirmPassword}:{})
     })
    })
    const result=await response.json()
    if(result.error){
     const errMap:Record<string,string>={
      duplicate_phone:tr('यो मोबाइल नम्बर अर्को खातामा पहिले नै दर्ता छ।','This phone number is already registered to another account.'),
      invalid_phone:tr('फोन नम्बर ठीक १० अङ्कको हुनुपर्छ।','Phone number must be exactly 10 digits.'),
      duplicate_license:tr('यो लाइसेन्स नम्बर अर्को प्राविधिकको नाममा दर्ता छ।','This license number is already registered to another technician.'),
      invalid_license:tr('मान्य लाइसेन्स नम्बर लेख्नुहोस्।','Enter a valid license number.'),
      duplicate_email:tr('यो इमेल ठेगाना पहिले नै अर्को खातामा दर्ता छ।','This email address is already registered to another account.'),
      weak_password:tr('नयाँ पासवर्ड अक्षर र अङ्कसहित कम्तीमा ८ अक्षरको हुनुपर्छ।','New password must be at least 8 characters with letters and numbers.'),
      denied:tr('प्रशासक सत्र प्रमाणित भएन। कृपया पुनः लगइन गर्नुहोस्।','Admin session could not be verified. Please sign in again.'),
      expired:tr('प्राविधिक सम्पादन र पासवर्ड परिवर्तनका लागि Supabase को rupa-login Edge Function पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable technician editing and password updates.'),
      credentials:tr('प्राविधिक सम्पादन र पासवर्ड परिवर्तनका लागि Supabase को rupa-login Edge Function पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable technician editing and password updates.')
     }
     const msg=errMap[result.error]||tr('विवरण अद्यावधिक हुन सकेन। विवरण र सर्भर सेटअप जाँच्नुहोस्।','Could not update technician details. Check inputs and backend setup.')
     if(result.error==='duplicate_phone'||result.error==='invalid_phone')setPhoneError(msg)
     setError(msg)
     return
    }
    await shared.refresh()
    notify(result.passwordChanged
     ?tr('प्राविधिकको विवरण र पासवर्ड सफलतापूर्वक अद्यावधिक भयो।','Technician details and password updated successfully.')
     :tr('प्राविधिकको विवरण सफलतापूर्वक अद्यावधिक भयो।','Technician details updated successfully.'))
    onClose()
    return
   }catch{
    setError(tr('सर्भरसँग जोडिन सकिएन।','Could not reach the server to save changes.'))
    return
   }finally{
    setBusy(false)
   }
  }

  const u:User={
   id:user?.id||id(),
   name:cleanName,
   nameNe:nameNe.trim()||cleanName,
   phone:cleanPhone,
   email:cleanEmail||user?.email||'',
   role:'technician',
   licenseNumber:cleanLicense,
   wards,
   active
  }
  setState(s=>({...s,users:user?s.users.map(x=>x.id===user.id?u:x):[...s.users,u]}))
  broadcastWorkspaceUpdate('state')
  notify(password
   ?tr('प्राविधिकको विवरण र पासवर्ड सुरक्षित भयो।','Technician details and password saved.')
   :t('saved'))
  onClose()
 }

 return <Modal title={tr('प्राविधिक विवरण र पासवर्ड सम्पादन','Edit technician & password')} onClose={onClose}>
  <form className="form-grid" noValidate onSubmit={e=>void save(e)}>
   <label>
    {t('name')}
    <input required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder={tr('जस्तै: Ram Gurung','e.g. Ram Gurung')}/>
   </label>
   <label>
    {t('nameNe')}
    <input maxLength={100} value={nameNe} onChange={e=>setNameNe(e.target.value)} placeholder={tr('जस्तै: राम गुरुङ','e.g. राम गुरुङ')}/>
   </label>
   <label>
    {tr('मोबाइल नम्बर (ठीक १० अङ्क)','Phone number (exact 10 digits)')}
    <input
     type="tel"
     inputMode="numeric"
     maxLength={25}
     required
     value={phone}
     onChange={e=>{setPhone(e.target.value);setPhoneError(getPhoneError(e.target.value,lang,true))}}
     onBlur={()=>setPhoneError(getPhoneError(phone,lang,false))}
     placeholder={tr('१० अङ्क (जस्तै ९८XXXXXXXX)','10 digits (e.g. 98XXXXXXXX)')}
    />
    {phoneError&&<small className="field-error" role="alert">{phoneError}</small>}
   </label>
   <label>
    {shared?tr('इमेल (परिवर्तन नगर्ने भए खाली छोड्नुहोस्)','Email (leave blank to keep current)'):t('email')}
    <input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder={shared?tr('पुरानै इमेल कायम रहन्छ','Keep current email'):'tech@example.com'}/>
   </label>
   <label>
    {t('license')}
    <input required maxLength={80} value={license} onChange={e=>setLicense(e.target.value)} placeholder={tr('जस्तै: LIC-RUPA-05','e.g. LIC-RUPA-05')}/>
   </label>
   <label>
    {t('status')}
    <select value={active?'active':'inactive'} onChange={e=>setActive(e.target.value==='active')}>
     <option value="active">{t('active')}</option>
     <option value="inactive">{t('inactive')}</option>
    </select>
   </label>
   <div className="full">
    <WardSelector lang={lang} wards={wards} onChange={setWards} legend={t('wards')}/>
   </div>
   <fieldset className="full">
    <legend>{tr('पासवर्ड परिवर्तन गर्नुहोस् (ऐच्छिक)','Change password (optional)')}</legend>
    <p className="chart-caption" style={{margin:'0 0 .65rem'}}>
     {tr('पासवर्ड नबदल्ने भए खाली छोड्नुहोस्। नयाँ पासवर्ड राखेमा तुरुन्त लागू हुनेछ।','Leave blank to keep the existing password. Entering a new password updates it immediately.')}
    </p>
    <div className="form-grid">
     <PasswordField
      id="edit-tech-password"
      name="newPassword"
      label={tr('नयाँ पासवर्ड','New password')}
      value={password}
      placeholder={tr('अक्षर र अङ्कसहित कम्तीमा ८ अक्षर','At least 8 characters with letters & numbers')}
      autoComplete="new-password"
      showLabel={tr('पासवर्ड देखाउनुहोस्','Show password')}
      hideLabel={tr('पासवर्ड लुकाउनुहोस्','Hide password')}
      hint={password?<span className="password-rules">
       <em className={strength.minLength?'met':''}>{tr('८+ अक्षर','8+ chars')}</em>
       <em className={strength.hasLetter&&strength.hasNumber?'met':''}>{tr('अक्षर र अङ्क','Letters & numbers')}</em>
      </span>:undefined}
      onChange={setPassword}
     />
     <PasswordField
      id="edit-tech-confirm"
      name="confirmNewPassword"
      label={tr('नयाँ पासवर्ड पुष्टि','Confirm new password')}
      value={confirmPassword}
      placeholder={tr('नयाँ पासवर्ड पुनः लेख्नुहोस्','Re-enter new password')}
      autoComplete="new-password"
      showLabel={tr('पुष्टि पासवर्ड देखाउनुहोस्','Show confirm password')}
      hideLabel={tr('पुष्टि पासवर्ड लुकाउनुहोस्','Hide confirm password')}
      onChange={setConfirmPassword}
     />
    </div>
   </fieldset>
   {error&&<p className="reason full" role="alert">{error}</p>}
   <button className="primary full" type="submit" disabled={busy}>
    {busy?tr('सुरक्षित हुँदैछ…','Saving…'):t('save')}
   </button>
  </form>
 </Modal>
}
