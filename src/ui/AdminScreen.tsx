import React,{useState} from 'react'
import {Users,UserCheck,Plus,UserPlus,FileSpreadsheet,Printer,MapPin,ShieldCheck,Smartphone,TriangleAlert,Pencil,Camera,CheckCircle,UserX,Wallet,PhoneCall,History,PawPrint} from 'lucide-react'
import {useApp,displayName,id} from './store'
import {Heading,Status,Modal,Empty} from './common'
import {FarmerModal} from './FarmerModal'
import {serviceTypes,localDate,feedbackLabel,historicalOutcomeLabel,type User,type Log,type Farmer,type PaymentBatchRecord} from '../data/records'
import {integrityFlagLabel,locationSourceLabel} from '../lib/locationIntegrity'
import {formatBilingualDate} from '../lib/nepaliDates'
import {
 buildPaidPaymentSheetRows,
 buildServicePayoutSheetRows,
 calculateTechnicianPaymentBalances,
 calculateTechnicianPayouts,
 createPayableEntry,
 createPaymentBatch,
 getPaidPaymentExportRows,
 getServicePayoutExportRows,
 markBatchPaid,
 monthDateRange,
 recordDirectPayment,
 type TechnicianPaymentBalance
} from '../lib/payments'
import {DEFAULT_HOUSE_AREA_RADIUS_METERS,buildTelHref,cleanRequestDisplayNote,formatDistance,isApprovedRequest,isFlaggedCompletion,partitionAdminRequests,reviewCompletedRequest,updateApprovedRequestEarning,type TechnicianRequest} from '../lib/technicianRequests'
import {MapPreview} from '../components/MapPreview'
import {SharedSuperAdminPromote} from './SharedAdmin'
import {TechnicianApplications} from './TechnicianApplications'
import {FarmerApplications} from './FarmerApplications'
import {animalDisplayLabel,buildFarmerAnimalHistory,livestockSpeciesBreakdown,totalLivestockHeadcount} from '../lib/farmerLivestock'
import {FarmerAnimalHistoryModal} from './FarmerAnimalHistoryModal'
import {TechnicianWorkHistoryModal} from './TechnicianWorkHistoryModal'
import {ServicePhoto} from './ServicePhoto'
import {LocalCheckouts} from './CheckoutList'
import {checkoutTime} from '../lib/checkout'
import {AdminOverview,type QueueOpenOptions} from './AdminOverview'
import {matchesPaymentBatchTechnicianFilter,matchesPendingRequestFilter,matchesTechnicianFilter} from '../lib/adminDashboard'
import {ServiceAnalytics} from './ServiceAnalytics'
import {ReasonChoices} from './ReasonChoices'
import {ProfileAvatar} from './ProfileAvatar'
import {AiDateSummary} from './AiDateSummary'
import {LocationSecurityAlertsPanel} from './TechnicianCallPanel'
import {ProbableHistoryPanel} from './ProbableHistoryPanel'
import {BsMonthlyExportPanel} from './BsMonthlyExportPanel'
import {buildProbableHistoryEntries} from '../lib/probableHistory'
import {useLocalToday} from './useLocalToday'
import {checkPasswordStrength,getPhoneError,isValidEmail,isValidLicenseNumber,normalizePhone} from '../lib/authValidation'
import {PasswordField} from './PasswordField'
import {WardSelector} from './WardSelector'
import {RegisterAccountForm} from './RegisterAccountForm'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {AdminNotices} from './AdminNotices'
type Page='overview'|'probable'|'technicians'|'queue'|'users'|'reports'|'notices'
export function AdminScreen({page,onNavigate}:{page:Page;onNavigate?:(p:Page)=>void}){
 const {state,setState,t,lang,notify,shared,client,activeUserId}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=useLocalToday()
 const [review,setReview]=useState<Log|null>(null),[reason,setReason]=useState(''),[rejectReasonChoice,setRejectReasonChoice]=useState(''),[earnedAmount,setEarnedAmount]=useState('')
 const [reviewPendingReq,setReviewPendingReq]=useState<TechnicianRequest|null>(null)
 const [queueSection,setQueueSection]=useState<'records'|'live'>('records')
 const [liveFilter,setLiveFilter]=useState<'all'|'waiting'|'assigned'>('all')
 const [liveSearch,setLiveSearch]=useState('')
 const [liveWard,setLiveWard]=useState('all')
 const [liveType,setLiveType]=useState('all')
 const [liveFrom,setLiveFrom]=useState('')
 const [liveTo,setLiveTo]=useState('')
 const [userModal,setUserModal]=useState<User|null>(null),[remove,setRemove]=useState<User|null>(null),[farmerModal,setFarmerModal]=useState<{farmer?:Farmer;user?:User}|'new'|null>(null)
 const [techHistoryUser,setTechHistoryUser]=useState<User|null>(null)
 const [farmerHistory,setFarmerHistory]=useState<Farmer|null>(null)
 const [toggleAccount,setToggleAccount]=useState<{user:User;nextActive:boolean}|null>(null)
 const [togglingId,setTogglingId]=useState<string|null>(null)
 const [payModal,setPayModal]=useState<
  |{kind:'direct';balance:TechnicianPaymentBalance}
  |{kind:'batch';batch:PaymentBatchRecord}
  |null
 >(null)
 const [payDate,setPayDate]=useState(()=>localDate())
 const [payAmount,setPayAmount]=useState('')
 const [payNote,setPayNote]=useState('')
 const [payError,setPayError]=useState('')
 const [approvalWards,setApprovalWards]=useState<Record<string,number[]>>({})
 const [showAddTech,setShowAddTech]=useState(false),[techSearch,setTechSearch]=useState(''),[techWard,setTechWard]=useState('all')
 const [showAddFarmer,setShowAddFarmer]=useState(false)
 const [search,setSearch]=useState(''),[ward,setWard]=useState('all'),[tole,setTole]=useState(''),[index,setIndex]=useState(0)
 const [tech,setTech]=useState('all'),[type,setType]=useState('all'),[status,setStatus]=useState('all'),[from,setFrom]=useState(''),[to,setTo]=useState('')
 const [queueSearch,setQueueSearch]=useState(''),[proofFilter,setProofFilter]=useState<'all'|'flagged'|'photo'|'historical'>('all')
 const [month,setMonth]=useState(localDate().slice(0,7))
 const [batchTechSearch,setBatchTechSearch]=useState('')
 const [batchTechId,setBatchTechId]=useState('all')
 const farmer=(key:string)=>displayName(state.farmers.find(f=>f.id===key),lang)
 const user=(key:string)=>displayName(state.users.find(u=>u.id===key),lang)
 const wardOf=(l:Log)=>state.farmers.find(f=>f.id===l.farmerId)?.ward||0
 const parseEarnedAmount=():number|null=>{
  const raw=earnedAmount.trim()
  if(raw==='')return null
  const num=Number(raw)
  if(!Number.isFinite(num)||num<0)return Number.NaN
  return Math.round(num*100)/100
 }
 const decide=(next:'approved'|'rejected')=>{
  if(!review)return
  const trimmedRemarks=reason.trim()
  const chosenReject=rejectReasonChoice.trim()
  if(next==='rejected'&&!chosenReject){
   notify(tr('अस्वीकृत गर्नुअघि सूचीबाट एउटा कारण छान्नुहोस्।','Select a rejection reason from the dropdown before rejecting.'))
   return
  }
  const finalRejectReason=next==='rejected'?(trimmedRemarks?`${chosenReject} — ${trimmedRemarks}`:chosenReject):''
  const parsedAmount=next==='approved'&&!review.historical?parseEarnedAmount():null
  if(next==='approved'&&!review.historical&&(parsedAmount===null||Number.isNaN(parsedAmount))){
   notify(tr('स्वीकृत गर्नुअघि प्राविधिकले पाउने रकम (रु.) लेख्नुहोस्।','Enter the earning amount (NPR) before approving.'))
   return
  }
  const current=state.logs.find(l=>l.id===review.id)
  if(current){
   if(shared&&current.revision!==review.revision){
    setReview(null);setReason('');setRejectReasonChoice('');setEarnedAmount('')
    notify(tr('अभिलेख फेरिएको छ। फेरि समीक्षा गर्नुहोस्।','This service changed. Open it again before reviewing.'))
    return
   }
   setState(s=>({
    ...s,
    logs:s.logs.map(l=>l.id===review.id?{...l,status:next,reason:next==='rejected'?finalRejectReason:'',...(next==='approved'&&!review.historical&&parsedAmount!==null?{rate:parsedAmount}:{})}:l),
    technicianRequests:(s.technicianRequests||[]).map(r=>
     r.id===review.requestId||r.linkedLogId===review.id
      ?{...r,approvalStatus:next,autoApproved:false,adminReviewedByUserId:activeUserId,adminReviewedAt:new Date().toISOString(),adminReviewNote:next==='rejected'?finalRejectReason:'',...(next==='approved'&&!review.historical&&parsedAmount!==null?{earnedAmountNpr:parsedAmount}:{})}
      :r
    )
   }))
  }else if(review.requestId){
   const targetReq=(state.technicianRequests||[]).find(r=>r.id===review.requestId)
   if(!targetReq){setReview(null);setReason('');setRejectReasonChoice('');setEarnedAmount('');return}
   const reviewed=reviewCompletedRequest(targetReq,activeUserId,next,finalRejectReason,new Date().toISOString(),next==='approved'&&parsedAmount!==null?parsedAmount:undefined)
   if(!reviewed.ok)return
   setState(s=>({
    ...s,
    technicianRequests:(s.technicianRequests||[]).map(r=>r.id===targetReq.id?reviewed.request:r)
   }))
  }
  broadcastWorkspaceUpdate('state')
  setReview(null);setReason('');setRejectReasonChoice('');setEarnedAmount('')
  notify(next==='approved'
   ?(parsedAmount!==null
     ?tr(`सेवा स्वीकृत भयो — प्राविधिक कमाई रु. ${parsedAmount.toFixed(2)} दर तथा प्रतिवेदनमा अद्यावधिक भयो।`,`Service approved — earning NPR ${parsedAmount.toFixed(2)} reflected in Rates & reports.`)
     :tr('सेवा म्यानुअल जाँचपछि स्वीकृत भयो।','Service approved after manual verification.'))
   :tr('सेवा अस्वीकृत गरियो। प्राविधिकले आवश्यक विवरण सुधार गरी पुनः पठाउन सक्छन्।','Service rejected. The technician can update details and resubmit.'))
 }
 const saveApprovedEarning=()=>{
  if(!review||review.status!=='approved'||review.historical)return
  const parsed=parseEarnedAmount()
  if(parsed===null||Number.isNaN(parsed)){
   notify(tr('कृपया मान्य कमाई रकम (० वा त्योभन्दा बढी) लेख्नुहोस्।','Please enter a valid earning amount (0 or higher).'))
   return
  }
  const current=state.logs.find(l=>l.id===review.id)
  if(current){
   if(shared&&current.revision!==review.revision){
    setReview(null);setReason('');setEarnedAmount('')
    notify(tr('अभिलेख फेरिएको छ। फेरि समीक्षा गर्नुहोस्।','This service changed. Open it again before updating.'))
    return
   }
   setState(s=>({
    ...s,
    logs:s.logs.map(l=>l.id===review.id?{...l,rate:parsed}:l),
    technicianRequests:(s.technicianRequests||[]).map(r=>
     r.id===review.requestId||r.linkedLogId===review.id
      ?{...r,earnedAmountNpr:parsed,adminReviewedByUserId:activeUserId,adminReviewedAt:new Date().toISOString()}
      :r
    )
   }))
  }else if(review.requestId){
   const targetReq=(state.technicianRequests||[]).find(r=>r.id===review.requestId)
   if(!targetReq)return
   const updated=updateApprovedRequestEarning(targetReq,activeUserId,parsed,new Date().toISOString())
   if(!updated.ok){
    notify(tr('कृपया मान्य कमाई रकम (० वा त्योभन्दा बढी) लेख्नुहोस्।','Please enter a valid earning amount (0 or higher).'))
    return
   }
   setState(s=>({
    ...s,
    technicianRequests:(s.technicianRequests||[]).map(r=>r.id===targetReq.id?updated.request:r)
   }))
  }
  setReview(prev=>prev?{...prev,rate:parsed}:null)
  broadcastWorkspaceUpdate('state')
  notify(tr(
   `रु. ${parsed.toFixed(2)} सुरक्षित भयो — दर तथा प्रतिवेदनमा अद्यावधिक भयो।`,
   `Saved NPR ${parsed.toFixed(2)} — updated in Rates & reports.`
  ))
 }
 const pendingTechnicians=state.users.filter(u=>u.role==='technician'&&!u.active)
 const techniciansList=state.users.filter(u=>u.role==='technician')
 const filteredTechnicians=techniciansList.filter(u=>matchesTechnicianFilter(u,techSearch,techWard))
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
 const probableDueCount=buildProbableHistoryEntries({
  logs:state.logs,
  technicianRequests:state.technicianRequests,
  farmers:state.farmers,
  users:state.users,
  range:state.aiProbableRange,
  todayAd:today,
  scopeRole:'admin'
 }).filter(item=>item.status==='in_window').length

 async function confirmToggleAccountActive(){
  if(!toggleAccount||togglingId)return
  const {user:targetUser,nextActive}=toggleAccount
  setTogglingId(targetUser.id)
  try{
   if(shared&&client){
    let succeeded=false
    const {data,error}=await client.rpc('set_account_active',{target_user_id:targetUser.id,next_active:nextActive})
    if(!error&&data&&(data as {ok?:boolean}).ok){
     succeeded=true
    }else{
     const errCode=String(error?.code||'')
     const errMsg=String(error?.message||'')
     const missingRpc=errCode==='PGRST202'||errCode==='42883'||/Could not find the function|does not exist/i.test(errMsg)
     if(missingRpc){
      const sessionToken=(await client.auth.getSession()).data.session?.access_token||''
      const headers:Record<string,string>={'Content-Type':'application/json','X-Rupa-Login':'1'}
      if(sessionToken)headers.Authorization='Bearer '+sessionToken
      const res=await fetch('/api/admin',{
       method:'POST',
       headers,
       body:JSON.stringify({action:'admin_set_user_active',userId:targetUser.id,active:nextActive})
      })
      const payload=await res.json()
      if(!payload.error&&payload.updated)succeeded=true
     }
    }
    if(!succeeded){
     notify(tr(
      'खाता अवस्था परिवर्तन गर्न सकिएन। कृपया डाटाबेस अपडेट चलाउनुहोस् वा लगइन सेवा डिप्लोइ गर्नुहोस्।',
      'Could not update account status. Run supabase/request-acceptance-lock.sql or deploy rupa-login on Supabase.'
     ))
     return
    }
    shared.notifyPeers?.()
    await shared.refresh()
    setToggleAccount(null)
    notify(nextActive
     ?tr(`${displayName(targetUser,lang)} को खाता सक्रिय गरियो।`,`${displayName(targetUser,lang)} account activated.`)
     :tr(`${displayName(targetUser,lang)} को खाता निष्क्रिय गरियो।`,`${displayName(targetUser,lang)} account deactivated.`))
    return
   }

   setState(s=>({...s,users:s.users.map(x=>x.id===targetUser.id?{...x,active:nextActive}:x)}))
   broadcastWorkspaceUpdate('state')
   setToggleAccount(null)
   notify(nextActive
    ?tr(`${displayName(targetUser,lang)} को खाता सक्रिय गरियो।`,`${displayName(targetUser,lang)} account activated.`)
    :tr(`${displayName(targetUser,lang)} को खाता निष्क्रिय गरियो।`,`${displayName(targetUser,lang)} account deactivated.`))
  }catch{
   notify(tr('सर्भरसँग जोडिन सकिएन।','Could not reach the server.'))
  }finally{
   setTogglingId(null)
  }
 }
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
 const openQueueWithOptions=(opts:QueueOpenOptions)=>{
  setQueueSection(opts.section??'records')
  setStatus(opts.status??'all')
  setWard(opts.ward??'all')
  setProofFilter(opts.proof??'all')
  setQueueSearch('')
  setTech('all')
  setType(opts.type??'all')
  setFrom(opts.from??'')
  setTo(opts.to??'')
  setLiveFilter('all')
  setLiveSearch('')
  setLiveWard(opts.ward??'all')
  setLiveType(opts.type??'all')
  setLiveFrom(opts.from??'')
  setLiveTo(opts.to??'')
  onNavigate?.('queue')
 }
 const show=(l:Log)=>{
  setReview(l)
  setReason(l.status==='pending'?'':l.reason)
  setRejectReasonChoice('')
  if(l.historical)setEarnedAmount('0')
  else if(l.status==='approved')setEarnedAmount(String(Number.isFinite(l.rate)?l.rate:0))
  else setEarnedAmount('')
 }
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
    photo:r.completionPhoto||null,
    status:reqStatus,
    reason:r.adminReviewNote||'',
    ...(r.previousRejectionReason?{previousRejectionReason:r.previousRejectionReason}:{}),
    ...(r.previousCompletionNote?{previousNote:r.previousCompletionNote}:{}),
    ...(r.resubmittedAt?{resubmittedAt:r.resubmittedAt}:{}),
    rate:typeof r.earnedAmountNpr==='number'&&Number.isFinite(r.earnedAmountNpr)&&r.earnedAmountNpr>=0?r.earnedAmountNpr:(state.rates[r.serviceType]??0),
    requestId:r.id,
    locationVerification:{
     applicantLat:r.applicantLocation.lat,
     applicantLng:r.applicantLocation.lng,
     distanceMeters:r.completionDistanceMeters??null,
     permittedRadiusMeters:r.permittedRadiusMeters,
     verified:!isFlaggedCompletion(r),
     status:r.completionLocationStatus,
     ...(r.completionProblemNote?{problemNote:r.completionProblemNote}:{}),
     ...(r.completionIntegrity?{integrity:r.completionIntegrity}:{})
    }
   }
  })
 const requestById=new Map((state.technicianRequests||[]).map(r=>[r.id,r]))
 const hydratedLogs=state.logs.map(l=>{
  if(l.photo||!l.requestId)return l
  const reqPhoto=requestById.get(l.requestId)?.completionPhoto
  return reqPhoto?{...l,photo:reqPhoto}:l
 })
 const allVerificationLogs=[...hydratedLogs,...requestLogs].sort((a,b)=>(b.checkedOutAt||b.date).localeCompare(a.checkedOutAt||a.date))
 const techWorkCounts=new Map<string,number>()
 for(const l of allVerificationLogs){
  if(l.userId)techWorkCounts.set(l.userId,(techWorkCounts.get(l.userId)||0)+1)
 }
 const farmerHistoryCounts=new Map<string,number>()
 for(const f of state.farmers){
  farmerHistoryCounts.set(f.id,buildFarmerAnimalHistory(f,state.logs,state.technicianRequests||[],state.users).allEntries.length)
 }
 const pendingVerificationLogs=allVerificationLogs.filter(l=>l.status==='pending')
 const approvedVerificationLogsCount=allVerificationLogs.filter(l=>l.status==='approved').length
 const rejectedVerificationLogsCount=allVerificationLogs.filter(l=>l.status==='rejected').length
 const requestBuckets=partitionAdminRequests(state.technicianRequests||[])
 const farmerById=new Map(state.farmers.map(f=>[f.id,f]))
 const livePendingBase=requestBuckets.pending.filter(r=>
  matchesPendingRequestFilter(r,farmerById.get(r.farmerId),{
   search:liveSearch,
   ward:liveWard,
   serviceType:liveType,
   status:'all',
   from:liveFrom,
   to:liveTo
  })
 )
 const liveWaitingCount=livePendingBase.filter(r=>r.status==='pending').length
 const liveAssignedCount=livePendingBase.filter(r=>r.status==='accepted').length
 const livePendingRows=livePendingBase.filter(r=>{
  if(liveFilter==='waiting')return r.status==='pending'
  if(liveFilter==='assigned')return r.status==='accepted'
  return true
 })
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
 const paymentBalances=calculateTechnicianPaymentBalances(state.users,allVerificationLogs,state.paymentBatches||[])
 const batches=(state.paymentBatches||[]).slice().sort((a,b)=>(b.paidDate||b.generatedAt).localeCompare(a.paidDate||a.generatedAt))
 const userById=new Map(state.users.map(u=>[u.id,u]))
 const filteredBatches=batches.filter(b=>matchesPaymentBatchTechnicianFilter(b,userById.get(b.technicianId),batchTechSearch,batchTechId))
 const filteredPaidBatches=filteredBatches.filter(b=>b.status==='paid')
 const filteredBatchTotalNpr=filteredBatches.reduce((sum,b)=>sum+(Number.isFinite(Number(b.totalAmountNpr))?Number(b.totalAmountNpr):0),0)
 const wards=<select aria-label={t('ward')} value={ward} onChange={e=>{setWard(e.target.value);setIndex(0)}}><option value="all">{t('ward')} · {t('all')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{t('ward')} {n}</option>)}</select>
 const proofBadge=(l:Log)=><span className="inline-proof">
  {l.historical?<small className="os-badge os-web">{tr('ऐतिहासिक','Historical')}</small>
   :l.locationVerification?(l.locationVerification.verified?<small className="os-badge os-native"><ShieldCheck size={13}/>{tr('प्रमाणित','Verified')}</small>:<small className="flagged-pill"><TriangleAlert size={13}/>{tr('स्थान फरक','Flagged')}</small>)
   :l.lat!==null&&l.lng!==null?<small className="os-badge os-web"><MapPin size={13}/>{tr('जीपीएस','GPS')}</small>
   :<small>—</small>}
 </span>
 const table=(logs:Log[]) => <div className="table-scroll"><table><thead><tr><th>{t('farmer')}</th><th>{t('technician')}</th><th>{t('ward')}</th><th>{t('service')}</th><th>{t('date')}</th><th>{tr('प्रमाण','Proof')}</th><th>{t('status')}</th><th/></tr></thead><tbody>{logs.map(l=><tr key={l.id}><td>{farmer(l.farmerId)}{l.animalTag?<small className="block">{l.animalTag}</small>:null}</td><td>{user(l.userId)}</td><td>{wardOf(l)}</td><td>{t(l.type)}{!l.historical&&l.status==='approved'&&<small className="block">{tr('कमाई','Earning')}: {tr('रु.','NPR')} {(Number.isFinite(l.rate)?l.rate:0).toFixed(2)}</small>}{!l.historical&&l.status==='pending'&&<small className="block">{tr('कमाई: स्वीकृति बाँकी','Earning: pending')}</small>}</td><td>{l.date}</td><td>{proofBadge(l)}</td><td><Status status={l.status}/>{l.status==='pending'&&(l.resubmittedAt||l.previousRejectionReason)&&<small className="resubmitted-pill block">{tr('पुनः अनुरोध','Re-requested')}</small>}</td><td><button className="secondary compact" onClick={()=>show(l)}>{t('review')}</button></td></tr>)}</tbody></table>{!logs.length&&<Empty/>}</div>
 async function importFile(file:File){
  try{const XLSX=await import('xlsx');const book=XLSX.read(await file.arrayBuffer());const data=XLSX.utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]])
  const imported:Farmer[]=data.map(r=>({id:id(),name:String(r.name||r.full_name||''),nameNe:String(r.name_ne||''),phone:String(r.phone||''),ward:Number(r.ward||r.ward_no),tole:String(r.tole||''),animals:Array.from(new Set(String(r.animals||r.animal_tags||'').split(',').map(s=>s.trim()).filter(Boolean)))}))
  if(!imported.length||imported.some(f=>!f.name||!Number.isInteger(f.ward)||f.ward<1||f.ward>7)){notify(t('invalid'));return}
  setState(s=>({...s,farmers:[...imported,...s.farmers]}));if(!shared)notify(t('imported'))
  }catch{notify(t('invalid'))}
 }
 function slugifyFilePart(text:string,fallback:string){
  const slug=text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')
  return slug||fallback
 }
 function sanitizeSheetName(text:string,fallback:string){
  const cleaned=text.replace(/[:\\/?*[\]]/g,' ').trim().slice(0,31)
  return cleaned||fallback
 }
 async function exportReport(technicianUser?:User,customBatches?:PaymentBatchRecord[],fileScopeLabel?:string){
  const sourceBatches=customBatches??(state.paymentBatches||[])
  const {items,totalNpr}=getPaidPaymentExportRows({
   users:state.users,
   batches:sourceBatches,
   technicianId:technicianUser?.id,
   ...(customBatches?{}:{startDate:period.startDate,endDate:period.endDate}),
   nameOf:u=>displayName(u,lang)
  })
  if(!items.length){
   notify(technicianUser
    ?tr(`${displayName(technicianUser,lang)} का लागि निर्यात गर्ने भुक्तानी अभिलेख छैन।`,`No paid payment records found for ${displayName(technicianUser,lang)}.`)
    :tr('निर्यात गर्नका लागि यो अवधिमा भुक्तानी अभिलेख छैन।','No paid payment records found to export for this period.'))
   return
  }
  const XLSX=await import('xlsx')
  const sheetRows=buildPaidPaymentSheetRows(
   items,
   totalNpr,
   lang,
   d=>formatBilingualDate(d,lang),
   technicianUser?tr('जम्मा','Total'):tr('कुल जम्मा','Grand Total')
  )
  const sheet=XLSX.utils.json_to_sheet(sheetRows)
  const book=XLSX.utils.book_new()
  const sheetName=sanitizeSheetName(technicianUser?displayName(technicianUser,lang):(lang==='ne'?'भुक्तानी विवरण':'Paid Payments'),'Paid Payments')
  XLSX.utils.book_append_sheet(book,sheet,sheetName)
  const scope=fileScopeLabel||month
  const fileName=technicianUser
   ?`rupa-paid-${slugifyFilePart(technicianUser.name,technicianUser.id.slice(0,8))}-${scope}-${lang}.xlsx`
   :`rupa-paid-${scope}-${lang}.xlsx`
  XLSX.writeFile(book,fileName)
 }
 async function exportServiceReport(technicianUser?:User){
  const {items,totalEarnedNpr,totalPaidNpr,totalUnpaidNpr}=getServicePayoutExportRows({
   users:state.users,
   farmers:state.farmers,
   logs:allVerificationLogs,
   batches:state.paymentBatches||[],
   technicianId:technicianUser?.id,
   startDate:period.startDate,
   endDate:period.endDate,
   nameOfUser:u=>displayName(u,lang),
   nameOfFarmer:f=>displayName(f,lang)
  })
  if(!items.length){
   notify(technicianUser
    ?tr(`${displayName(technicianUser,lang)} का लागि यो महिनामा स्वीकृत सेवा छैन।`,`No approved services found for ${displayName(technicianUser,lang)} in this month.`)
    :tr('निर्यात गर्नका लागि यो अवधिमा स्वीकृत सेवा छैन।','No approved services found to export for this period.'))
   return
  }
  const XLSX=await import('xlsx')
  const sheetRows=buildServicePayoutSheetRows(
   items,
   {totalEarnedNpr,totalPaidNpr,totalUnpaidNpr},
   lang,
   d=>formatBilingualDate(d,lang),
   st=>t(st),
   technicianUser?tr('जम्मा','Total'):tr('कुल जम्मा','Grand Total')
  )
  const sheet=XLSX.utils.json_to_sheet(sheetRows)
  const book=XLSX.utils.book_new()
  const sheetName=sanitizeSheetName(technicianUser?displayName(technicianUser,lang):(lang==='ne'?'सेवाअनुसार':'By Service'),'By Service')
  XLSX.utils.book_append_sheet(book,sheet,sheetName)
  const fileName=technicianUser
   ?`rupa-services-${slugifyFilePart(technicianUser.name,technicianUser.id.slice(0,8))}-${month}-${lang}.xlsx`
   :`rupa-services-${month}-${lang}.xlsx`
  XLSX.writeFile(book,fileName)
 }
 function generateBatch(technicianId:string){
  const result=createPaymentBatch({
   technicianId,
   periodLabel:`${month} (${formatBilingualDate(period.startDate,lang)})`,
   startDate:period.startDate,
   endDate:period.endDate,
   generatedBy:activeUserId,
   generatedAt:new Date().toISOString()
  },allVerificationLogs,state.paymentBatches||[],id)
  if(!result.ok){
   const msg=result.reason==='overlapping_batch'
    ?tr('यो अवधिको भुक्तानी ब्याच पहिले नै बनेको छ।','A payment batch already exists for this technician and period.')
    :tr('यस अवधिमा स्वीकृत सेवा छैन।','No approved services in this period.')
   notify(msg);return
  }
  setState(s=>({...s,paymentBatches:[result.batch,...(s.paymentBatches||[])]}))
  if(!shared)notify(tr('मस्यौदा भुक्तानी ब्याच तयार भयो।','Draft payment batch created.'))
 }
 function openDirectPayModal(balance:TechnicianPaymentBalance){
  setPayModal({kind:'direct',balance})
  setPayDate(localDate())
  setPayAmount(balance.remainingNpr>0?balance.remainingNpr.toFixed(2):'')
  setPayNote('')
  setPayError('')
 }
 function savePayableFromModal(){
  if(!payModal||payModal.kind!=='direct')return
  const amountNum=Number(payAmount)
  if(!Number.isFinite(amountNum)||amountNum<=0){
   setPayError(tr('कृपया ० भन्दा बढी मान्य रकम लेख्नुहोस्।','Please enter a valid amount greater than 0.'))
   return
  }
  const refDate=/^\d{4}-\d{2}-\d{2}$/.test(payDate.trim())?payDate.trim():localDate()
  const payable=createPayableEntry({
   technicianId:payModal.balance.user.id,
   amountNpr:amountNum,
   date:refDate,
   paymentNote:payNote.trim(),
   approvedCount:payModal.balance.approvedCount,
   startDate:payModal.balance.earliestApprovedDate||refDate,
   endDate:payModal.balance.latestApprovedDate||refDate,
   periodLabel:`${tr('भुक्तानी बाँकी','To be paid')} · ${formatBilingualDate(refDate,lang)}`,
   generatedBy:activeUserId,
   generatedAt:new Date().toISOString()
  },id)
  if(!payable.ok){
   setPayError(tr('कृपया ० भन्दा बढी मान्य रकम लेख्नुहोस्।','Please enter a valid amount greater than 0.'))
   return
  }
  setState(s=>({...s,paymentBatches:[payable.batch,...(s.paymentBatches||[])]}))
  broadcastWorkspaceUpdate('state')
  notify(tr(
   `${displayName(payModal.balance.user,lang)} को लागि रु. ${payable.batch.totalAmountNpr.toFixed(2)} भुक्तानी बाँकीमा सुरक्षित भयो।`,
   `Saved NPR ${payable.batch.totalAmountNpr.toFixed(2)} as To be paid for ${displayName(payModal.balance.user,lang)}.`
  ))
  setPayModal(null)
 }
 function openBatchPayModal(batch:PaymentBatchRecord){
  setPayModal({kind:'batch',batch})
  setPayDate(batch.paidDate||localDate())
  setPayAmount(Number(batch.totalAmountNpr).toFixed(2))
  setPayNote(batch.paymentNote||'')
  setPayError('')
 }
 function confirmMarkPaid(e:React.FormEvent){
  e.preventDefault()
  if(!payModal)return
  if(!/^\d{4}-\d{2}-\d{2}$/.test(payDate.trim())){
   setPayError(tr('कृपया मान्य भुक्तानी मिति छान्नुहोस्।','Please select a valid date of payment.'))
   return
  }
  const amountNum=Number(payAmount)
  if(!Number.isFinite(amountNum)||amountNum<=0){
   setPayError(tr('भुक्तानी रकम ० भन्दा बढी हुनुपर्छ।','Amount must be greater than 0.'))
   return
  }
  if(payModal.kind==='batch'){
   const updated=markBatchPaid(payModal.batch,payDate.trim(),payNote.trim(),amountNum)
   setState(s=>({...s,paymentBatches:(s.paymentBatches||[]).map(b=>b.id===payModal.batch.id?updated:b)}))
   broadcastWorkspaceUpdate('state')
   notify(tr(
    `भुक्तानी मिति ${formatBilingualDate(payDate.trim(),lang)} सहित रु. ${Number(updated.totalAmountNpr).toFixed(2)} भुक्तानी सम्पन्न चिन्ह लगाइयो।`,
    `Marked NPR ${Number(updated.totalAmountNpr).toFixed(2)} paid on ${formatBilingualDate(payDate.trim(),lang)}.`
   ))
   setPayModal(null)
   return
  }
  const recorded=recordDirectPayment({
   technicianId:payModal.balance.user.id,
   amountNpr:amountNum,
   paidDate:payDate.trim(),
   paymentNote:payNote.trim(),
   approvedCount:payModal.balance.approvedCount,
   startDate:payModal.balance.earliestApprovedDate||payDate.trim(),
   endDate:payModal.balance.latestApprovedDate||payDate.trim(),
   periodLabel:`${tr('भुक्तानी','Payment')} · ${formatBilingualDate(payDate.trim(),lang)}`,
   generatedBy:activeUserId,
   generatedAt:new Date().toISOString()
  },id)
  if(!recorded.ok){
   setPayError(tr('मान्य भुक्तानी मिति र रकम लेख्नुहोस्।','Enter a valid payment date and amount.'))
   return
  }
  setState(s=>({...s,paymentBatches:[recorded.batch,...(s.paymentBatches||[])]}))
  broadcastWorkspaceUpdate('state')
  notify(tr(
   `${displayName(payModal.balance.user,lang)} लाई रु. ${recorded.batch.totalAmountNpr.toFixed(2)} भुक्तानी (${formatBilingualDate(payDate.trim(),lang)}) सुरक्षित भयो।`,
   `Recorded NPR ${recorded.batch.totalAmountNpr.toFixed(2)} paid to ${displayName(payModal.balance.user,lang)} on ${formatBilingualDate(payDate.trim(),lang)}.`
  ))
  setPayModal(null)
 }
 return <>{page!=='overview'&&<Heading title={page}/>}
 {page==='overview'&&<AdminOverview
  allVerificationLogs={allVerificationLogs}
  pendingVerificationLogs={pendingVerificationLogs}
  combinedFarmersCount={combinedFarmers.length}
  probableDueCount={probableDueCount}
  paymentRemainingNpr={paymentBalances.grandRemainingNpr}
  onNavigate={onNavigate}
  onOpenQueue={openQueueWithOptions}
  onQuickAddFarmer={()=>{setShowAddFarmer(true);onNavigate?.('users')}}
  onQuickAddTech={()=>{setShowAddTech(true);onNavigate?.('technicians')}}
  onReviewLog={show}
  proofBadge={proofBadge}
 />}
 {page==='probable'&&<ProbableHistoryPanel mode="admin"/>}
 {page==='notices'&&<AdminNotices/>}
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
    <div className="inline-actions">
     <input
      type="search"
      style={{width:'365px',maxWidth:'100%'}}
      placeholder={tr('नाम, फोन, लाइसेन्स वा वडा (१–७) खोज्नुहोस्','Search name, phone, license or ward (1–7)')}
      value={techSearch}
      onChange={e=>setTechSearch(e.target.value)}
     />
     <select aria-label={t('ward')} style={{width:'auto',minWidth:'128px'}} value={techWard} onChange={e=>setTechWard(e.target.value)}>
      <option value="all">{t('ward')} · {t('all')}</option>
      {[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{t('ward')} {n}</option>)}
     </select>
    </div>
   </div>
   <div className="table-scroll registry-table-wrap">
    <table className="admin-registry-table technicians-registry-table">
     <colgroup>
      <col style={{width:'20%'}}/>
      <col style={{width:'14%'}}/>
      <col style={{width:'14%'}}/>
      <col style={{width:'19%'}}/>
      <col style={{width:'11%'}}/>
      <col style={{width:'22%'}}/>
     </colgroup>
     <thead>
      <tr>
       <th>{t('name')}</th>
       <th>{t('phone')}</th>
       <th>{t('license')}</th>
       <th>{t('wards')}</th>
       <th>{t('status')}</th>
       <th className="registry-actions-head">{tr('कार्य','Actions')}</th>
      </tr>
     </thead>
     <tbody>
      {filteredTechnicians.map(u=><tr key={u.id}>
       <td className="registry-identity-td"><div className="identity-cell"><ProfileAvatar role="technician" size={34}/><div className="registry-name-col"><strong className="registry-name">{displayName(u,lang)||tr('(नाम नलेखिएको)','(Unnamed technician)')}</strong>{u.email&&<small className="registry-sub" title={u.email}>{u.email}</small>}</div></div></td>
       <td>{u.phone?<a className="registry-phone-link" href={buildTelHref(u.phone)}><PhoneCall size={12}/><span>{u.phone}</span></a>:<span className="registry-empty">—</span>}</td>
       <td>{u.licenseNumber?<span className="registry-license-pill">{u.licenseNumber}</span>:<span className="registry-empty">{t('licenseMissing')}</span>}</td>
       <td className="registry-wrap-td">{u.wards.length===7?<span className="registry-ward-pill"><MapPin size={11}/> {tr('सबै (१–७)','All (1–7)')}</span>:u.wards.length?<div className="registry-ward-list">{u.wards.map(w=><span className="registry-ward-pill" key={w}>{tr(`वडा ${w}`,`W${w}`)}</span>)}</div>:<span className="registry-empty">—</span>}</td>
       <td>{!u.active?(u.wards.length?<span className="status rejected">{t('inactive')}</span>:<span className="status pending">{tr('स्वीकृति बाँकी','Pending')}</span>):<span className="status approved">{t('active')}</span>}</td>
       <td className="registry-actions-td">
        <div className="registry-actions">
         <button type="button" className="secondary compact registry-btn" onClick={()=>setTechHistoryUser(u)}><History size={14}/> <span>{tr('इतिहास','History')}{(techWorkCounts.get(u.id)||0)>0?` (${techWorkCounts.get(u.id)})`:''}</span></button>
         <button className="secondary compact registry-btn" onClick={()=>setUserModal(u)}><Pencil size={14}/> <span>{t('edit')}</span></button>
         <button
          type="button"
          className={(u.active?'danger':'primary')+' compact registry-btn'}
          disabled={togglingId===u.id}
          onClick={()=>setToggleAccount({user:u,nextActive:!u.active})}
         >
          {u.active?<><UserX size={14}/> <span>{t('deactivate')}</span></>:<><UserCheck size={14}/> <span>{t('activate')}</span></>}
         </button>
         {!shared&&<button className="danger compact registry-btn" onClick={()=>setRemove(u)}>{t('remove')}</button>}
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
 {page==='queue'&&<>
  <LocationSecurityAlertsPanel/>
  <div className="admin-req-buckets" role="group" aria-label={tr('प्रमाणीकरण कक्ष विभाग','Verification queue sections')}>
   <button
    type="button"
    className={'req-bucket-card bucket-completed'+(queueSection==='records'?' active':'')}
    aria-pressed={queueSection==='records'}
    onClick={()=>setQueueSection('records')}
   >
    <span className="req-bucket-label">{tr('सम्पन्न तथा प्रमाणीकरण अभिलेख','Verification & completed records')}</span>
    <strong className="req-bucket-count">{allVerificationLogs.length}</strong>
    <small className="req-bucket-meta">
     {tr('बाँकी','Pending')}: {pendingVerificationLogs.length} · {tr('स्वीकृत','Approved')}: {approvedVerificationLogsCount} · {tr('अस्वीकृत','Rejected')}: {rejectedVerificationLogsCount}
    </small>
   </button>
   <button
    type="button"
    className={'req-bucket-card bucket-pending'+(queueSection==='live'?' active':'')}
    aria-pressed={queueSection==='live'}
    onClick={()=>setQueueSection('live')}
   >
    <span className="req-bucket-label">{tr('बाँकी किसान अनुरोधहरू','Pending farmer requests')}</span>
    <strong className="req-bucket-count">{requestBuckets.counts.pendingTotal}</strong>
    <small className="req-bucket-meta">
     {tr('प्रतीक्षामा','Waiting')}: {requestBuckets.counts.waiting} · {tr('जिम्मा लिइएको','Assigned')}: {requestBuckets.counts.assigned}
    </small>
   </button>
  </div>
  {queueSection==='records'?<section className="panel">
   <div className="admin-period-chips" role="group" aria-label={tr('अभिलेख स्थिति','Record status')} style={{marginBottom:'.65rem'}}>
    {(['all','pending','approved','rejected'] as const).map(k=>{
     const cnt=k==='all'?allVerificationLogs.length:k==='pending'?pendingVerificationLogs.length:k==='approved'?approvedVerificationLogsCount:rejectedVerificationLogsCount
     return <button key={k} type="button" className={status===k?'chip chosen':'chip'} aria-pressed={status===k} onClick={()=>setStatus(k)}>{t(k)} ({cnt})</button>
    })}
   </div>
   <div className="filter-grid"><label>{t('search')}<input type="search" placeholder={tr('किसान, फोन वा ट्याग','Farmer, phone or tag')} value={queueSearch} onChange={e=>setQueueSearch(e.target.value)}/></label><label>{t('technician')}<select value={tech} onChange={e=>setTech(e.target.value)}><option value="all">{t('all')}</option>{state.users.filter(u=>u.role==='technician').map(u=><option key={u.id} value={u.id}>{displayName(u,lang)}</option>)}</select></label><label>{t('ward')}{wards}</label><label>{t('service')}<select value={type} onChange={e=>setType(e.target.value)}><option value="all">{t('all')}</option>{serviceTypes.map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label><label>{t('status')}<select value={status} onChange={e=>setStatus(e.target.value)}>{['all','pending','approved','rejected'].map(k=><option key={k} value={k}>{t(k as 'all')}</option>)}</select></label><label>{tr('प्रमाण फिल्टर','Proof filter')}<select value={proofFilter} onChange={e=>setProofFilter(e.target.value as 'all'|'flagged'|'photo'|'historical')}><option value="all">{t('all')}</option><option value="flagged">{tr('स्थान फरक / शंकास्पद','Flagged / mismatch')}</option><option value="photo">{tr('तस्बिरसहित','With photo')}</option><option value="historical">{tr('ऐतिहासिक एआई','Historical AI')}</option></select></label><label>{t('from')}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t('to')}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
   {table(rows)}
  </section>:<section className="panel">
   <div className="panel-head">
    <div>
     <h2><PhoneCall size={19}/> {tr('बाँकी किसान अनुरोधहरू','Pending farmer requests')} <span className="inline-count-pill">{livePendingRows.length}</span></h2>
     <small className="panel-sub">{tr('प्राविधिकको प्रतीक्षामा वा सेवा चलिरहेको','Waiting for technician or visit in progress')}</small>
    </div>
    <div className="admin-period-chips" role="group" aria-label={tr('अनुरोध स्थिति','Pending request status')}>
     <button type="button" className={liveFilter==='all'?'chip chosen':'chip'} aria-pressed={liveFilter==='all'} onClick={()=>setLiveFilter('all')}>{tr('सबै बाँकी','All pending')} ({livePendingBase.length})</button>
     <button type="button" className={liveFilter==='waiting'?'chip chosen':'chip'} aria-pressed={liveFilter==='waiting'} onClick={()=>setLiveFilter('waiting')}>{tr('प्रतीक्षामा','Waiting')} ({liveWaitingCount})</button>
     <button type="button" className={liveFilter==='assigned'?'chip chosen':'chip'} aria-pressed={liveFilter==='assigned'} onClick={()=>setLiveFilter('assigned')}>{tr('जिम्मा लिइएको','Assigned')} ({liveAssignedCount})</button>
    </div>
   </div>
   <div className="filter-grid">
    <label>{t('search')}<input type="search" placeholder={tr('किसान, फोन वा ट्याग','Farmer, phone or tag')} value={liveSearch} onChange={e=>setLiveSearch(e.target.value)}/></label>
    <label>{t('ward')}<select aria-label={t('ward')} value={liveWard} onChange={e=>setLiveWard(e.target.value)}><option value="all">{t('ward')} · {t('all')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={String(n)}>{t('ward')} {n}</option>)}</select></label>
    <label>{t('service')}<select value={liveType} onChange={e=>setLiveType(e.target.value)}><option value="all">{t('all')}</option>{serviceTypes.map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label>
    <label>{t('status')}<select value={liveFilter} onChange={e=>setLiveFilter(e.target.value as 'all'|'waiting'|'assigned')}><option value="all">{t('all')}</option><option value="waiting">{tr('प्रतीक्षामा','Waiting')}</option><option value="assigned">{tr('जिम्मा लिइएको','Assigned')}</option></select></label>
    <label>{t('from')}<input type="date" value={liveFrom} onChange={e=>setLiveFrom(e.target.value)}/></label>
    <label>{t('to')}<input type="date" value={liveTo} onChange={e=>setLiveTo(e.target.value)}/></label>
   </div>
   <div className="table-scroll">
    <table>
     <thead>
      <tr>
       <th>{t('farmer')}</th>
       <th>{t('ward')}</th>
       <th>{t('service')}</th>
       <th>{t('date')}</th>
       <th>{t('status')}</th>
       <th/>
      </tr>
     </thead>
     <tbody>
      {livePendingRows.map(req=>{
       const f=state.farmers.find(x=>x.id===req.farmerId)
       return <tr key={req.id}>
        <td>{displayName(f,lang)}{req.animalTag?<small className="block">{req.animalTag}</small>:null}</td>
        <td>{f?f.ward:'—'}</td>
        <td>{t(req.serviceType)}</td>
        <td>{req.requestedDate}<small className="block">{new Date(req.requestedAt).toLocaleTimeString(lang==='ne'?'ne-NP':'en-GB',{hour:'2-digit',minute:'2-digit'})}</small></td>
        <td><span className={'status '+(req.status==='accepted'?'in-progress':'pending')}>{req.status==='accepted'?tr('बाँकी · जिम्मा लिइएको','Pending · Assigned'):tr('बाँकी · प्रतीक्षामा','Pending · Waiting')}</span></td>
        <td><button type="button" className="secondary compact" onClick={()=>setReviewPendingReq(req)}>{t('review')}</button></td>
       </tr>
      })}
     </tbody>
    </table>
    {!livePendingRows.length&&<Empty/>}
   </div>
  </section>}
 </>}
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

  <FarmerApplications mode="admin"/>

  <section className="panel registry-panel">
   <div className="row-between registry-panel-head">
    <h2><Users size={20}/> {tr('सबै दर्ता भएका किसानहरू','All registered farmers')} <span className="inline-count-pill">{filteredFarmers.length}</span></h2>
    <div className="registry-summary-strip">
     <span className="registry-stat-pill stat-active"><CheckCircle size={13}/> {tr('सक्रिय','Active')}: <b>{filteredFarmers.filter(f=>f.active).length}</b></span>
     {filteredFarmers.some(f=>!f.active)&&<span className="registry-stat-pill stat-inactive"><UserX size={13}/> {tr('निष्क्रिय','Inactive')}: <b>{filteredFarmers.filter(f=>!f.active).length}</b></span>}
     <span className="registry-stat-pill stat-animals"><PawPrint size={13}/> {tr('कुल पशु','Animals')}: <b>{filteredFarmers.reduce((sum,f)=>sum+totalLivestockHeadcount(f.farmerRecord),0)}</b></span>
    </div>
   </div>
   <div className="filter-grid registry-filter-bar">
    <input placeholder={t('search')} value={search} onChange={e=>{setSearch(e.target.value);setIndex(0)}}/>
    {wards}
    <input placeholder={t('tole')} value={tole} onChange={e=>{setTole(e.target.value);setIndex(0)}}/>
   </div>
   <div className="table-scroll registry-table-wrap">
    <table className="admin-registry-table farmers-registry-table">
     <colgroup>
      <col style={{width:'18%'}}/>
      <col style={{width:'12%'}}/>
      <col style={{width:'14%'}}/>
      <col style={{width:'25%'}}/>
      <col style={{width:'10%'}}/>
      <col style={{width:'21%'}}/>
     </colgroup>
     <thead>
      <tr>
       <th>{t('farmer')}</th>
       <th>{tr('वडा / टोल','Ward / Tole')}</th>
       <th>{t('phone')}</th>
       <th>{t('animals')}</th>
       <th>{t('status')}</th>
       <th className="registry-actions-head">{tr('कार्य','Actions')}</th>
      </tr>
     </thead>
     <tbody>
      {filteredFarmers.slice(index*20,index*20+20).map(f=>{
       const farmerLabel=(lang==='ne'?(f.nameNe||f.name):f.name)?.trim()
       const breakdown=livestockSpeciesBreakdown(f.farmerRecord)
       const historyCount=f.farmerRecord?(farmerHistoryCounts.get(f.farmerRecord.id)||0):0
       return <tr key={f.key}>
        <td className="registry-identity-td">
         <div className="identity-cell">
          <ProfileAvatar role="farmer" size={34}/>
          <div className="registry-name-col">
           <strong className={'registry-name'+(!farmerLabel?' is-unnamed':'')} title={farmerLabel||undefined}>{farmerLabel||tr('(नाम नलेखिएको)','(Unnamed)')}</strong>
           {f.email&&<small className="registry-sub" title={f.email}>{f.email}</small>}
          </div>
         </div>
        </td>
        <td className="registry-location-td">
         {f.ward!=null?<span className="registry-ward-pill"><MapPin size={11}/> {tr(`वडा ${f.ward}`,`Ward ${f.ward}`)}</span>:<span className="registry-empty">—</span>}
         {f.tole&&<small className="registry-tole" title={f.tole}>{f.tole}</small>}
        </td>
        <td>
         {f.phone?<a className="registry-phone-link" href={buildTelHref(f.phone)}><PhoneCall size={12}/><span>{f.phone}</span></a>:<span className="registry-empty">—</span>}
        </td>
        <td className="registry-animals-td">
         {breakdown.length||f.animals.length?<div className="registry-animals-box">
          {breakdown.length>0&&<div className="registry-species-row">
           {breakdown.map(b=><span className={'registry-species-pill sp-'+b.species} key={b.species}>
            {b.species==='cow'?tr('गाई','Cow'):b.species==='buffalo'?tr('भैंसी','Buffalo'):b.species==='goat'?tr('बाख्रा','Goat'):tr('अन्य','Other')} <b>{b.count}</b>
           </span>)}
          </div>}
          {f.animals.length>0&&<div className="registry-animal-tags" title={f.animals.join(', ')}>
           {f.animals.map(tag=><span className="registry-tag-chip" key={tag}>{tag}</span>)}
          </div>}
         </div>:<span className="registry-empty">—</span>}
        </td>
        <td><span className={'status '+(f.active?'approved':'rejected')}>{t(f.active?'active':'inactive')}</span></td>
        <td className="registry-actions-td">
         <div className="registry-actions">
          {f.farmerRecord&&<button type="button" className="secondary compact registry-btn" onClick={()=>setFarmerHistory(f.farmerRecord!)}><History size={14}/> <span>{tr('इतिहास','History')}{historyCount>0?` (${historyCount})`:''}</span></button>}
          <button className="secondary compact registry-btn" onClick={()=>setFarmerModal({farmer:f.farmerRecord,user:f.userRecord})}><Pencil size={14}/> <span>{t('edit')}</span></button>
          {f.userRecord&&<button
           type="button"
           className={(f.userRecord.active?'danger':'primary')+' compact registry-btn'}
           disabled={togglingId===f.userRecord.id}
           onClick={()=>setToggleAccount({user:f.userRecord!,nextActive:!f.userRecord!.active})}
          >
           {f.userRecord.active?<><UserX size={14}/> <span>{t('deactivate')}</span></>:<><UserCheck size={14}/> <span>{t('activate')}</span></>}
          </button>}
          {!shared&&f.userRecord&&<button className="danger compact registry-btn" onClick={()=>setRemove(f.userRecord!)}>{t('remove')}</button>}
         </div>
        </td>
       </tr>
      })}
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
 {page==='reports'&&<><section className="panel">
  <div className="row-between">
   <div>
    <small className="eyebrow"><Wallet size={13}/> {tr('प्राविधिकअनुसार भुक्तानी खाता','Technician-wise payout ledger')}</small>
    <h2>{tr('प्राविधिकअनुसार बाँकी भुक्तानी','Technician-wise payment remaining')}</h2>
   </div>
  </div>
  <div className="payment-balance-bar">
   <div className="balance-chip balance-remaining">
    <small>{tr('कुल बाँकी भुक्तानी','Total remaining')}</small>
    <strong>{tr('रु.','NPR')} {paymentBalances.grandRemainingNpr.toFixed(2)}</strong>
   </div>
   <div className="balance-chip">
    <small>{tr('भुक्तानी गर्न बाँकी (तोकिएको)','To be paid')}</small>
    <strong>{tr('रु.','NPR')} {paymentBalances.grandPendingPayableNpr.toFixed(2)}</strong>
   </div>
   <div className="balance-chip">
    <small>{tr('कुल स्वीकृत कमाई','Total earned')}</small>
    <strong>{tr('रु.','NPR')} {paymentBalances.grandEarnedNpr.toFixed(2)}</strong>
   </div>
   <div className="balance-chip balance-paid">
    <small>{tr('कुल भुक्तानी भयो','Total paid')}</small>
    <strong>{tr('रु.','NPR')} {paymentBalances.grandPaidNpr.toFixed(2)}</strong>
   </div>
  </div>
  <div className="table-scroll">
   <table>
    <thead>
     <tr>
      <th>{t('technician')}</th>
      <th>{tr('बाँकी भुक्तानी','Payment remaining')}</th>
      <th/>
     </tr>
    </thead>
    <tbody>
     {paymentBalances.rows.map(row=><tr key={row.user.id}>
      <td>
       <b>{displayName(row.user,lang)||tr('(नाम नलेखिएको)','(Unnamed technician)')}</b>
       {row.user.phone&&<small className="block">{row.user.phone}</small>}
      </td>
      <td>
       <span className={'status '+(row.remainingNpr>0?'pending':'approved')}>
        {row.remainingNpr>0?`${tr('रु.','NPR')} ${row.remainingNpr.toFixed(2)}`:tr('चुक्ता (रु. ०)','Cleared (NPR 0)')}
       </span>
       {row.pendingPayableNpr>0&&<small className="block">{tr('तोकिएको','To be paid')}: {tr('रु.','NPR')} {row.pendingPayableNpr.toFixed(2)}</small>}
      </td>
      <td>
       <button
        type="button"
        className={row.remainingNpr>0?'primary compact':'secondary compact'}
        onClick={()=>openDirectPayModal(row)}
       >
        <CheckCircle size={15}/> {row.remainingNpr>0?tr('भुक्तानी भयो चिन्ह','Mark Paid'):tr('रकम / भुक्तानी','Set amount / Pay')}
       </button>
      </td>
     </tr>)}
    </tbody>
   </table>
   {!paymentBalances.rows.length&&<Empty/>}
  </div>
 </section><section className="panel"><div className="row-between"><h2>{tr('भुक्तानी अभिलेख र ब्याच','Payment history & batches')} <span className="inline-count-pill">{filteredBatches.length}</span></h2><div className="inline-actions"><input type="search" style={{width:'260px',maxWidth:'100%'}} placeholder={tr('प्राविधिकको नाम वा फोन खोज्नुहोस्','Search technician name or phone')} value={batchTechSearch} onChange={e=>setBatchTechSearch(e.target.value)}/><select aria-label={t('technician')} style={{width:'auto',minWidth:'160px'}} value={batchTechId} onChange={e=>setBatchTechId(e.target.value)}><option value="all">{t('technician')} · {t('all')}</option>{state.users.filter(u=>u.role==='technician').map(u=><option key={u.id} value={u.id}>{displayName(u,lang)}</option>)}</select><button type="button" className="secondary compact" disabled={!filteredPaidBatches.length} onClick={()=>{const selectedTech=batchTechId!=='all'?userById.get(batchTechId):undefined;void exportReport(selectedTech,filteredPaidBatches,'history')}}><FileSpreadsheet size={15}/> {t('export')}{filteredPaidBatches.length>0?` (${filteredPaidBatches.length})`:''}</button></div></div>{batches.length?<div className="table-scroll"><table><thead><tr><th>{tr('अवधि / विवरण','Period / details')}</th><th>{t('technician')}</th><th>{tr('जम्मा (रु.)','Total (NPR)')}</th><th>{tr('भुक्तानी मिति','Date of payment')}</th><th>{tr('कैफियत','Remarks')}</th><th>{t('status')}</th><th/></tr></thead><tbody>{filteredBatches.map(b=><tr key={b.id}><td>{b.periodLabel}</td><td>{user(b.technicianId)}</td><td>{tr('रु.','NPR')} {Number(b.totalAmountNpr).toFixed(2)}</td><td>{b.paidDate?formatBilingualDate(b.paidDate,lang):'—'}</td><td>{b.paymentNote||'—'}</td><td><span className={'status '+(b.status==='paid'?'approved':'pending')}>{b.status==='paid'?tr('भुक्तानी भयो','Paid'):tr('भुक्तानी बाँकी','To be paid')}</span></td><td>{b.status==='draft'&&<button type="button" className="primary compact" onClick={()=>openBatchPayModal(b)}><CheckCircle size={15}/> {tr('भुक्तानी भयो चिन्ह','Mark paid')}</button>}</td></tr>)}</tbody>{filteredBatches.length>0&&<tfoot><tr><th colSpan={2}>{tr('जम्मा','Total')}</th><th>{tr('रु.','NPR')} {filteredBatchTotalNpr.toFixed(2)}</th><th colSpan={4}/></tr></tfoot>}</table>{!filteredBatches.length&&<Empty/>}</div>:<p>{tr('अहिलेसम्म कुनै भुक्तानी अभिलेख तयार भएको छैन।','No payment records generated yet.')}</p>}</section><section className="panel print-report"><h2>{t('payout')}</h2><p className="chart-caption">{formatBilingualDate(period.startDate,lang)} — {formatBilingualDate(period.endDate,lang)} · {tr('स्वीकृत गैर–ऐतिहासिक सेवाको दरअनुसार गणना।','Calculated from approved non-historical services at each record’s applied rate.')}</p><div className="inline-actions"><label>{t('month')}<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><button type="button" className="secondary" onClick={()=>void exportReport()}><FileSpreadsheet size={18}/>{tr('भुक्तानीअनुसार एक्सेल','Export by payment')}</button><button type="button" className="secondary" onClick={()=>void exportServiceReport()}><FileSpreadsheet size={18}/>{tr('सेवाअनुसार एक्सेल','Export by service')}</button><button type="button" className="secondary" onClick={()=>window.print()}><Printer size={18}/>{t('print')}</button></div><div className="table-scroll"><table><thead><tr><th>{t('technician')}</th><th>{tr('एआई','AI')}</th><th>{tr('गर्भ परीक्षण','PD')}</th><th>{tr('खोप','Vacc')}</th><th>{tr('उपचार','Treat')}</th><th>{tr('अन्य','Other')}</th><th>{t('count')}</th><th>{tr('जम्मा (रु.)','Total (NPR)')}</th><th>{tr('भुक्तानीअनुसार','By payment')}</th><th>{tr('सेवाअनुसार','By service')}</th><th/></tr></thead><tbody>{payoutSummary.rows.map(p=>{const hasBatch=batches.some(b=>b.technicianId===p.user.id&&!(b.endDate<period.startDate||b.startDate>period.endDate));const paidInMonthCount=getPaidPaymentExportRows({users:state.users,batches:state.paymentBatches||[],technicianId:p.user.id,startDate:period.startDate,endDate:period.endDate,nameOf:u=>displayName(u,lang)}).items.length;return <tr key={p.user.id}><td>{displayName(p.user,lang)}</td><td>{p.countsByType.ai}</td><td>{p.countsByType.pd}</td><td>{p.countsByType.vaccination}</td><td>{p.countsByType.treatment}</td><td>{p.countsByType.other}</td><td>{p.totalCount}</td><td>{p.totalNpr.toFixed(2)}</td><td><button type="button" className="secondary compact" disabled={!paidInMonthCount} title={!paidInMonthCount?tr('यो महिनामा भुक्तानी अभिलेख छैन','No paid records in this month'):tr(`${displayName(p.user,lang)} को प्रत्येक भुक्तानी एक्सेलमा डाउनलोड गर्नुहोस्`,`Export each paid record for ${displayName(p.user,lang)} to Excel`)} onClick={()=>void exportReport(p.user)}><FileSpreadsheet size={15}/> {tr('भुक्तानी','Payment')}{paidInMonthCount>0?` (${paidInMonthCount})`:''}</button></td><td><button type="button" className="secondary compact" disabled={!p.totalCount} title={!p.totalCount?tr('यो महिनामा स्वीकृत सेवा छैन','No approved services in this month'):tr(`${displayName(p.user,lang)} को प्रत्येक सेवा (भुक्तानी/बाँकी अवस्थासहित) एक्सेलमा डाउनलोड गर्नुहोस्`,`Export each approved service with Paid/Unpaid status for ${displayName(p.user,lang)}`)} onClick={()=>void exportServiceReport(p.user)}><FileSpreadsheet size={15}/> {tr('सेवा','Service')}{p.totalCount>0?` (${p.totalCount})`:''}</button></td><td><button type="button" className="secondary compact" disabled={!p.totalCount||hasBatch} onClick={()=>generateBatch(p.user.id)}>{hasBatch?tr('ब्याच छ','Batched'):tr('ब्याच बनाउनुहोस्','Create batch')}</button></td></tr>})}</tbody><tfoot><tr><th>{tr('कुल जम्मा','Grand total')}</th><th colSpan={5}/><th>{payoutSummary.grandCount}</th><th>{payoutSummary.grandTotalNpr.toFixed(2)}</th><th colSpan={3}/></tr></tfoot></table></div><div className="print-signatures"><div><span>{tr('तयार गर्ने (पशु सेवा शाखा)','Prepared by (Livestock Section)')}</span></div><div><span>{tr('प्रमाणित गर्ने (प्रमुख प्रशासकीय अधिकृत)','Approved by (Chief Administrative Officer)')}</span></div></div></section><BsMonthlyExportPanel/><ServiceAnalytics/><HouseRadiusPanel/></>}
 {review&&(()=>{
  const activeReview=allVerificationLogs.find(x=>x.id===review.id)||review
  const reviewFarmer=state.farmers.find(f=>f.id===activeReview.farmerId)
  const reviewTech=state.users.find(u=>u.id===activeReview.userId)
  const linkedReq=activeReview.requestId?(state.technicianRequests||[]).find(r=>r.id===activeReview.requestId):undefined
  const reviewPhoto=activeReview.photo||linkedReq?.completionPhoto||null
  const farmerTel=buildTelHref(reviewFarmer?.phone)
  const techPhone=reviewTech?.phone||linkedReq?.completedByPhone||linkedReq?.acceptedByPhone||''
  const techTel=buildTelHref(techPhone)
  const cleanFarmerNote=cleanRequestDisplayNote(activeReview.notes,[t(activeReview.type)])
  const integrityFlags=(activeReview.locationVerification?.integrity?.flags||[]).filter(f=>f!=='web_fallback_unverified_os')
  const pastRejectionReason=(activeReview.previousRejectionReason||linkedReq?.previousRejectionReason||'').trim()
  const pastNote=(activeReview.previousNote||linkedReq?.previousCompletionNote||'').trim()
  const resubmittedAt=activeReview.resubmittedAt||linkedReq?.resubmittedAt
  const latestTechNote=(activeReview.locationVerification?.problemNote||linkedReq?.completionProblemNote||activeReview.notes||'').trim()
  return <Modal drawer expandable defaultExpanded title={t('details')} onClose={()=>setReview(null)}><div className="detail-list">
   <Status status={activeReview.status}/>
   {(pastRejectionReason||resubmittedAt)&&<section className="resubmission-history-box" aria-label={tr('पुनः अनुरोध विवरण','Resubmission history')}>
    <div className="row-between">
     <strong>{tr('अस्वीकृतिपछि पुनः पठाइएको','Re-requested after rejection')}</strong>
     {resubmittedAt&&<small>{checkoutTime(resubmittedAt,lang)}</small>}
    </div>
    {pastRejectionReason&&<p className="resubmission-row resubmission-reason">
     <span>{tr('अघिल्लो अस्वीकृतिको कारण','Previous rejection reason')}:</span>
     <strong>{pastRejectionReason}</strong>
    </p>}
    {pastNote&&pastNote!==latestTechNote&&<p className="resubmission-row resubmission-old-note">
     <span>{tr('अघिल्लो प्राविधिक टिपोट','Previous technician note')}:</span>
     <span>{pastNote}</span>
    </p>}
    {latestTechNote&&<p className="resubmission-row resubmission-new-note">
     <span>{tr('नयाँ अद्यावधिक विवरण / टिपोट','New updated note / details')}:</span>
     <strong>{latestTechNote}</strong>
    </p>}
   </section>}
   <div className="admin-req-split">
    <div className="req-party-card party-farmer">
     <span className="party-kicker">{tr('किसान','Farmer')}</span>
     <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{displayName(reviewFarmer,lang)}</span></p>
     <p className="party-row"><strong>{tr('ठेगाना','Address')}:</strong> <span>{reviewFarmer?`${t('ward')} ${reviewFarmer.ward}${reviewFarmer.tole?` · ${reviewFarmer.tole}`:''}`:'—'}</span></p>
     <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {farmerTel&&reviewFarmer?.phone?<a className="call-action-pill" href={farmerTel}><PhoneCall size={12}/> <span>{reviewFarmer.phone}</span></a>:<span>—</span>}</p>
     <p className="party-row"><strong>{tr('सेवा','Service')}:</strong> <span>{t(activeReview.type)}{activeReview.animalTag?` · ${activeReview.animalTag}`:''}</span></p>
     {cleanFarmerNote&&<div className="party-note-box">{cleanFarmerNote}</div>}
    </div>
    <div className="req-party-card party-tech">
     <span className="party-kicker">{tr('प्राविधिक','Technician')}</span>
     <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{displayName(reviewTech,lang)||(linkedReq?.completedByName||linkedReq?.acceptedByName||'—')}</span></p>
     <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {techTel&&techPhone?<a className="call-action-pill" href={techTel}><PhoneCall size={12}/> <span>{techPhone}</span></a>:<span>—</span>}</p>
     <p className="party-row"><strong>{tr('लाइसेन्स नं.','License no.')}:</strong> <span>{reviewTech?.licenseNumber||'—'}</span></p>
     <p className="party-row"><strong>{tr('टिपोट','Note')}:</strong> <span>{activeReview.locationVerification?.problemNote||'—'}</span></p>
     {activeReview.checkedOutAt&&<small>{tr('सम्पन्न समय','Completed')}: {checkoutTime(activeReview.checkedOutAt,lang)}</small>}
     {integrityFlags.length>0&&<p className="problem-note-line"><b>{tr('सुरक्षा संकेत','Alert')}:</b> {integrityFlags.map(f=>integrityFlagLabel(f,lang)).join(' · ')}</p>}
    </div>
   </div>
   {reviewPhoto?<div className="review-photo-card">
    <div className="completion-photo-head">
     <strong><Camera size={15}/> {tr('प्रमाण तस्बिर · किसान, नागरिकता र पशु','Combined proof photo · Farmer, citizenship & animal')}</strong>
    </div>
    <ServicePhoto value={reviewPhoto}/>
   </div>:!activeReview.historical&&<p className="chart-caption"><Camera size={14}/> {tr('यस अभिलेखमा प्रमाण तस्बिर संलग्न छैन।','No proof photo attached to this record.')}</p>}
   {activeReview.historical&&<><p>{lang==='ne'?'ऐतिहासिक सन्दर्भ':'Historical reference'} · {activeReview.historical.reference}</p><p>{lang==='ne'?'नतिजा':'Outcome'} · {historicalOutcomeLabel(activeReview.historical.outcome,lang)} · {activeReview.historical.outcomeDate||'—'}</p></>}
   <AiDateSummary log={activeReview} lang={lang}/>
   {activeReview.feedback&&<p>{feedbackLabel(activeReview.feedback,lang)}</p>}
   {(['species','breed','bull','symptoms','medicine','vaccine','dose'] as const).map(k=>activeReview[k]?<p key={k}>{t(k)} · {k==='species'?(activeReview.species==='cow'||activeReview.species==='buffalo'||activeReview.species==='goat'||activeReview.species==='other'?animalDisplayLabel({species:activeReview.species,breed:activeReview.breed},lang):activeReview.species):activeReview[k]}</p>:null)}
   {review.locationVerification
    ?<MapPreview
      lat={review.locationVerification.applicantLat}
      lng={review.locationVerification.applicantLng}
      radiusMeters={DEFAULT_HOUSE_AREA_RADIUS_METERS}
      primaryLabel={tr('अनुरोध स्थान','Request location')}
      secondary={review.lat!==null&&review.lng!==null?{lat:review.lat,lng:review.lng,label:tr('सम्पन्न स्थान','Completed location'),matched:review.locationVerification.verified}:null}
      distanceLabel={review.locationVerification.distanceMeters!=null?formatDistance(review.locationVerification.distanceMeters,lang):undefined}
      noSecondaryNote={review.lat===null||review.lng===null?tr('सम्पन्न स्थान उपलब्ध भएन','Completed location unavailable'):undefined}
      height={240}
     />
    :review.lat!==null&&review.lng!==null&&<MapPreview lat={review.lat} lng={review.lng} primaryLabel={tr('सेवा स्थान','Service location')} height={220}/>}
   {review.status==='pending'
    ?(()=>{
      const trimmedAmount=earnedAmount.trim()
      const canApprove=Boolean(review.historical)||(trimmedAmount!==''&&Number.isFinite(Number(trimmedAmount))&&Number(trimmedAmount)>=0)
      const canReject=Boolean(rejectReasonChoice.trim())
      return <><ReasonChoices value={rejectReasonChoice} onChange={setRejectReasonChoice}/><label>{tr('थप कैफियत (ऐच्छिक)','Additional remarks (optional)')}<textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder={tr('ऐच्छिक: थप विवरण वा कैफियत लेख्नुहोस्','Optional: add extra remarks')}/></label>{!review.historical&&<div className="earning-amount-box"><label>{tr('प्राविधिकले पाउने रकम (रु.)','Amount technician should earn (NPR)')}<input type="number" min="0" step="0.01" inputMode="decimal" value={earnedAmount} onChange={e=>setEarnedAmount(e.target.value)} placeholder={tr('रकम लेख्नुहोस् (जस्तै १५०)','Enter amount (e.g. 150)')}/></label><small className="chart-caption">{tr('स्वीकृत गर्न कमाई रकम लेख्नुहोस्। अस्वीकृत गर्न माथिको सूचीबाट कारण छान्नुहोस्।','Enter the earning amount to enable Approve. Select a reason from the dropdown to enable Reject.')}</small></div>}<div className="inline-actions"><button className="primary" disabled={!canApprove} onClick={()=>decide('approved')}>{t('approve')}</button><button className="danger" disabled={!canReject} onClick={()=>decide('rejected')}>{t('reject')}</button></div></>
     })()
    :review.status==='rejected'
    ?<><p className="reason">{review.reason||tr('कारण बिना अस्वीकृत','Rejected without reason')}</p><small className="chart-caption">{tr('प्राविधिकले आवश्यक विवरण सुधार गरी पुनः समीक्षाको लागि पठाउन सक्छन्।','The technician can update the required details and re-request review.')}</small></>
    :<>{review.reason&&<p>{review.reason}</p>}{!review.historical&&<div className="earning-amount-box"><label>{tr('प्राविधिकले पाउने रकम (रु.)','Amount technician should earn (NPR)')}<input type="number" min="0" step="0.01" inputMode="decimal" value={earnedAmount} onChange={e=>setEarnedAmount(e.target.value)} placeholder="0.00"/></label><small className="chart-caption">{tr('यो रकम दर तथा प्रतिवेदन र प्राविधिकको बाँकी भुक्तानीमा तुरुन्त अद्यावधिक हुन्छ।','Reflected in Rates & reports and the technician payout balance.')}</small><div className="inline-actions"><button type="button" className="primary compact" onClick={saveApprovedEarning}><Wallet size={15}/> {tr('कमाई रकम सुरक्षित गर्नुहोस्','Save earning amount')}</button></div></div>}</>}
  </div></Modal>
 })()}
 {reviewPendingReq&&(()=>{
  const rf=state.farmers.find(f=>f.id===reviewPendingReq.farmerId)
  const rt=state.users.find(u=>u.id===reviewPendingReq.acceptedByUserId)
  const fTel=buildTelHref(rf?.phone)
  const tPhone=rt?.phone||reviewPendingReq.acceptedByPhone||''
  const tTel=buildTelHref(tPhone)
  const cleanNote=cleanRequestDisplayNote(reviewPendingReq.notes,[t(reviewPendingReq.serviceType)])
  return <Modal drawer expandable defaultExpanded title={t('details')} onClose={()=>setReviewPendingReq(null)}><div className="detail-list">
   <span className={'status '+(reviewPendingReq.status==='accepted'?'in-progress':'pending')}>
    {reviewPendingReq.status==='accepted'?tr('बाँकी · जिम्मा लिइएको','Pending · Assigned'):tr('बाँकी · प्रतीक्षामा','Pending · Waiting')}
   </span>
   <div className="admin-req-split">
    <div className="req-party-card party-farmer">
     <span className="party-kicker">{tr('किसान','Farmer')}</span>
     <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{displayName(rf,lang)}</span></p>
     <p className="party-row"><strong>{tr('ठेगाना','Address')}:</strong> <span>{rf?`${t('ward')} ${rf.ward}${rf.tole?` · ${rf.tole}`:''}`:'—'}</span></p>
     <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {fTel&&rf?.phone?<a className="call-action-pill" href={fTel}><PhoneCall size={12}/> <span>{rf.phone}</span></a>:<span>—</span>}</p>
     <p className="party-row"><strong>{tr('सेवा','Service')}:</strong> <span>{t(reviewPendingReq.serviceType)}{reviewPendingReq.animalTag?` · ${reviewPendingReq.animalTag}`:''}</span></p>
     {cleanNote&&<div className="party-note-box">{cleanNote}</div>}
    </div>
    <div className="req-party-card party-tech">
     <span className="party-kicker">{tr('प्राविधिक','Technician')}</span>
     <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{rt?displayName(rt,lang):(reviewPendingReq.acceptedByName||tr('जिम्मा बाँकी','Not assigned yet'))}</span></p>
     <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {tTel&&tPhone?<a className="call-action-pill" href={tTel}><PhoneCall size={12}/> <span>{tPhone}</span></a>:<span>—</span>}</p>
     <p className="party-row"><strong>{tr('लाइसेन्स नं.','License no.')}:</strong> <span>{rt?.licenseNumber||'—'}</span></p>
     <small>{tr('अनुरोध समय','Requested')}: {reviewPendingReq.requestedDate} · {new Date(reviewPendingReq.requestedAt).toLocaleTimeString(lang==='ne'?'ne-NP':'en-GB',{hour:'2-digit',minute:'2-digit'})}</small>
    </div>
   </div>
   <MapPreview
    lat={reviewPendingReq.applicantLocation.lat}
    lng={reviewPendingReq.applicantLocation.lng}
    radiusMeters={DEFAULT_HOUSE_AREA_RADIUS_METERS}
    primaryLabel={tr('अनुरोध स्थान','Request location')}
    height={240}
   />
   <p className="chart-caption">{tr('यो अनुरोध प्राविधिकले स्वीकार/सम्पन्न गर्न बाँकी छ। सम्पन्न भएपछि यही प्रमाणीकरण कक्षमा समीक्षा र स्वीकृति/अस्वीकृति गर्न सकिन्छ।','This request is awaiting technician acceptance or completion. Once completed, it can be approved or rejected here in the Verification queue.')}</p>
  </div></Modal>
 })()}
 {techHistoryUser&&<TechnicianWorkHistoryModal technician={techHistoryUser} logs={allVerificationLogs.filter(l=>l.userId===techHistoryUser.id)} onReviewLog={l=>{setTechHistoryUser(null);show(l)}} onClose={()=>setTechHistoryUser(null)}/>}
 {farmerHistory&&<FarmerAnimalHistoryModal farmer={farmerHistory} defaultExpanded onClose={()=>setFarmerHistory(null)}/>}
 {userModal&&<UserModal user={userModal} onClose={()=>setUserModal(null)}/>}
 {payModal&&<Modal title={tr('भुक्तानी विवरण र मिति दर्ता','Record payment & date')} onClose={()=>setPayModal(null)}>
  <form className="form-grid" onSubmit={confirmMarkPaid}>
   <p className="full" style={{margin:0}}>
    <b>{t('technician')}:</b>{' '}
    {payModal.kind==='direct'?displayName(payModal.balance.user,lang):user(payModal.batch.technicianId)}
    {payModal.kind==='direct'&&<> · <small>{tr('बाँकी','Remaining')}: <b>{tr('रु.','NPR')} {payModal.balance.remainingNpr.toFixed(2)}</b></small></>}
   </p>
   <label className="full">
    {tr('भुक्तानी मिति (अनिवार्य)','Date of payment (required)')}
    <input
     type="date"
     required
     value={payDate}
     onChange={e=>{setPayDate(e.target.value);if(payError)setPayError('')}}
    />
    {payDate&&<small>{formatBilingualDate(payDate,lang)}</small>}
   </label>
   <label className="full">
    {tr('भुक्तानी रकम (रु.)','Amount paid (NPR)')}
    <input
     type="number"
     min="0.01"
     step="0.01"
     required
     value={payAmount}
     onChange={e=>{setPayAmount(e.target.value);if(payError)setPayError('')}}
    />
   </label>
   <label className="full">
    {tr('कैफियत / चेक वा भौचर नं. (ऐच्छिक)','Remarks / voucher or cheque no. (optional)')}
    <input
     maxLength={200}
     value={payNote}
     onChange={e=>setPayNote(e.target.value)}
     placeholder={tr('जस्तै: चेक नं. १०४ / नगद भौचर','e.g. Cheque #104 / Bank transfer')}
    />
   </label>
   {payError&&<p className="reason full" role="alert">{payError}</p>}
   <div className="inline-actions full">
    <button type="submit" className="primary"><CheckCircle size={17}/> {tr('भुक्तानी पुष्टि गर्नुहोस्','Confirm paid')}</button>
    {payModal.kind==='direct'&&<button type="button" className="secondary" onClick={savePayableFromModal}><Wallet size={16}/> {tr('भुक्तानी बाँकी राख्नुहोस्','Save as To be paid')}</button>}
    <button type="button" className="secondary" onClick={()=>setPayModal(null)}>{t('cancel')}</button>
   </div>
  </form>
 </Modal>}
 {toggleAccount&&<Modal title={toggleAccount.nextActive?tr('खाता सक्रिय गर्नुहोस्','Activate account'):tr('खाता निष्क्रिय गर्नुहोस्','Deactivate account')} onClose={()=>setToggleAccount(null)}>
  <p>
   <b>{displayName(toggleAccount.user,lang)}</b> ({toggleAccount.user.role==='technician'?t('technician'):t('farmer')}{toggleAccount.user.phone?` · ${toggleAccount.user.phone}`:''})
  </p>
  <p className="chart-caption">
   {toggleAccount.nextActive
    ?tr('यो खाता पुनः सक्रिय गरेपछि प्रयोगकर्ताले आफ्नो पोर्टलमा लगइन गर्न सक्नेछन्।','Activating this account restores login access immediately.')
    :tr('यो खाता निष्क्रिय गरेपछि प्रयोगकर्ताले पोर्टलमा लगइन वा काम गर्न पाउने छैनन्। तपाईं पछि पुनः सक्रिय गर्न सक्नुहुन्छ।','Deactivating this account blocks login and workspace access immediately. You can reactivate it anytime.')}
  </p>
  <div className="inline-actions">
   <button type="button" className={toggleAccount.nextActive?'primary':'danger'} disabled={Boolean(togglingId)} onClick={()=>void confirmToggleAccountActive()}>
    {togglingId?tr('प्रक्रिया हुँदैछ…','Updating…'):(toggleAccount.nextActive?t('activate'):t('deactivate'))}
   </button>
   <button type="button" className="secondary" onClick={()=>setToggleAccount(null)}>{t('cancel')}</button>
  </div>
 </Modal>}
 {remove&&<Modal title={t('deleteConfirm')} onClose={()=>setRemove(null)}><p>{displayName(remove,lang)}</p><div className="inline-actions"><button className="danger" onClick={()=>{setState(s=>({...s,users:s.users.filter(u=>u.id!==remove.id)}));broadcastWorkspaceUpdate('state');setRemove(null)}}>{t('confirm')}</button><button className="secondary" onClick={()=>setRemove(null)}>{t('cancel')}</button></div></Modal>}
 {farmerModal&&<FarmerModal existing={farmerModal==='new'?undefined:farmerModal.farmer} linkedUser={farmerModal==='new'?undefined:farmerModal.user} onClose={()=>setFarmerModal(null)}/>}
 </>
}
function HouseRadiusPanel(){
 const {state,setState,lang,notify}=useApp()
 return <section className="panel">
  <h2><MapPin size={19}/> {lang==='ne'?'स्थान प्रमाणीकरण नीति':'Location verification policy'}</h2>
  <p className="chart-caption">{lang==='ne'?'अनुरोध स्थानबाट ±१०० मि. भित्र सम्पन्न गरेमा स्थान प्रमाणित देखिन्छ; सबै सम्पन्न सेवाहरू प्रशासनले कमाई रकम लेखेर स्वीकृत वा अस्वीकृत नगरेसम्म प्रमाणीकरण कक्षमा बाँकी रहन्छन्।':'Completions within ±100 m are marked Location Verified; all completed services enter the Verification queue as Pending until Administration enters the earning amount and approves (or rejects with or without a reason).'}</p>
  <div className="policy-toggle-box">
   <div>
    <b><Smartphone size={17}/> {lang==='ne'?'एन्ड्रोइड एप अनिवार्य गर्नुहोस् (प्रणाली-स्तरीय नक्कली जीपीएस जाँच)':'Require Android App wrapper (OS-level mock check)'}</b>
    <p className="chart-caption">
     {lang==='ne'
      ?'सक्रिय गरेमा प्राविधिकले वेब ब्राउजरबाट होइन, एन्ड्रोइड एपबाट मात्र अनुरोध सम्पन्न चिन्ह लगाउन पाउनेछन्।'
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
      ?(lang==='ne'?'एन्ड्रोइड एप अनिवार्य नीति सक्रिय भयो।':'Android App requirement enabled.')
      :(lang==='ne'?'वेब र एन्ड्रोइड दुवैबाट अनुमति दिइयो।':'Web and Android completion allowed.'))
    }}
   >
    {state.requireAndroidAppForCompletion?(lang==='ne'?'सक्रिय (एन्ड्रोइड मात्र)':'ON (Android only)'):(lang==='ne'?'निष्क्रिय (वेब + एन्ड्रोइड)':'OFF (Web + Android)')}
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
      expired:tr('प्राविधिक सम्पादन र पासवर्ड परिवर्तनका लागि सर्भरको लगइन एज फङ्क्सन पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable technician editing and password updates.'),
      credentials:tr('प्राविधिक सम्पादन र पासवर्ड परिवर्तनका लागि सर्भरको लगइन एज फङ्क्सन पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable technician editing and password updates.')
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
    <input required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder={tr('अङ्ग्रेजीमा पूरा नाम लेख्नुहोस्','e.g. Ram Gurung')}/>
   </label>
   <label>
    {t('nameNe')}
    <input maxLength={100} value={nameNe} onChange={e=>setNameNe(e.target.value)} placeholder={tr('जस्तै: राम गुरुङ','Optional Nepali name')}/>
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
     placeholder={tr('१० अङ्क (जस्तै ९८१२३४५६७८)','10 digits (e.g. 98XXXXXXXX)')}
    />
    {phoneError&&<small className="field-error" role="alert">{phoneError}</small>}
   </label>
   <label>
    {shared?tr('इमेल (परिवर्तन नगर्ने भए खाली छोड्नुहोस्)','Email (leave blank to keep current)'):t('email')}
    <input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder={shared?tr('पुरानै इमेल कायम रहन्छ','Keep current email'):tr('इमेल ठेगाना लेख्नुहोस्','tech@example.com')}/>
   </label>
   <label>
    {t('license')}
    <input required maxLength={80} value={license} onChange={e=>setLicense(e.target.value)} placeholder={tr('इजाजतपत्र नम्बर लेख्नुहोस्','e.g. LIC-RUPA-05')}/>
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
