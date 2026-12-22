import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Bell,BellRing,Check,CircleCheck,CircleX,Lock,MapPin,PhoneCall,ShieldAlert,ShieldBan,SquareCheck,TriangleAlert,UserCheck,UserRound} from 'lucide-react'
import {localDate,serviceTypes,wardLabel,type AnimalSpecies,type Log,type ServiceType} from '../data/records'
import {estimateAiDates} from '../lib/aiDates'
import {captureCurrentLocation,detectLocationBridge,geolocationErrorMessage} from '../lib/geolocation'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {
 integrityFlagLabel,
 isNativeAndroidSource,
 type LocationIntegrity,
 type LocationSecurityAlert,
 type VerifiedGeoPoint
} from '../lib/locationIntegrity'
import {
 DEFAULT_HOUSE_AREA_RADIUS_METERS,
 completeTechnicianRequest,
 createTechnicianRequest,
 formatDistance,
 isApprovedRequest,
 isPendingAdminApproval,
 reviewCompletedRequest,
 sortRequestsFifo,
 tryAcceptRequestAtomic,
 type TechnicianRequest
} from '../lib/technicianRequests'
import {MapPreview} from '../components/MapPreview'
import {isActiveTodayWardRequest,isWithinTechnicianLogRetention,requestCompletionDate} from '../lib/technicianRetention'
import {useApp,displayName,id} from './store'
import {useLocalToday} from './useLocalToday'

export const LOCATION_PROBLEM_REASONS:[string,string][]=[
 ['GPS सिग्नल कमजोर / गोठभित्र','Weak GPS signal / indoors'],
 ['किसानले अर्कै ठाउँबाट अनुरोध गर्नुभएको','Farmer submitted request from another spot'],
 ['पशु अर्कै स्थानमा उपचार गरियो','Animal treated at a different spot'],
 ['घर फर्किसकेपछि सम्पन्न चिन्ह लगाइयो','Marked completed after leaving farm']
]

const SPECIES_OPTIONS:[AnimalSpecies,string,string][]=[
 ['cow','गाई','Cow'],
 ['buffalo','भैंसी','Buffalo'],
 ['goat','बाख्रा','Goat'],
 ['other','अन्य','Other']
]

export function FarmerCallPanel({farmerId}:{farmerId:string}){
 const {state,setState,activeUserId,t,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const [serviceType,setServiceType]=useState<ServiceType>('treatment')
 const [animalSpecies,setAnimalSpecies]=useState<AnimalSpecies>('cow')
 const [animalTag,setAnimalTag]=useState('')
 const [notes,setNotes]=useState('')
 const [submitting,setSubmitting]=useState(false)
 const [error,setError]=useState('')

 const allServiceLabels=serviceTypes.flatMap(k=>[
  t(k),
  k==='ai'?'Artificial insemination':k==='pd'?'Pregnancy diagnosis':k==='vaccination'?'Vaccination':k==='treatment'?'Treatment / deworming':'Other livestock service',
  k==='ai'?'कृत्रिम गर्भधान':k==='pd'?'गर्भ परीक्षण':k==='vaccination'?'खोप सेवा':k==='treatment'?'उपचार / जुकाको औषधी':'अन्य पशु सेवा'
 ])

 function selectService(next:ServiceType){
  setServiceType(next)
  const label=t(next)
  setNotes(prev=>{
   const trimmed=prev.trim()
   if(!trimmed)return `${label}: `
   for(const known of allServiceLabels){
    if(trimmed===known||trimmed===`${known}:`||trimmed===`${known} -`||trimmed===`${known} —`){
     return `${label}: `
    }
    const prefixMatch=trimmed.match(new RegExp('^'+known.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*[:\\-—]\\s*','i'))
    if(prefixMatch){
     const rest=trimmed.slice(prefixMatch[0].length)
     return `${label}: ${rest}`
    }
   }
   return `${label}: ${trimmed}`
  })
 }

 const myRequests=(state.technicianRequests||[])
  .filter(r=>r.farmerId===farmerId)
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))

 function pickAnimal(tag:string){
  if(animalTag===tag){setAnimalTag('');return}
  setAnimalTag(tag)
  const detail=farmer?.animalDetails?.find(a=>a.tag===tag)
  if(detail?.species)setAnimalSpecies(detail.species)
 }

 async function submitRequest(e:FormEvent){
  e.preventDefault()
  if(submitting)return
  setSubmitting(true)
  setError('')
  try{
   const res=await captureCurrentLocation()
   if(!res.ok){
    setError(geolocationErrorMessage(res.reason,lang))
    return
   }
   const point=res.point
   const created=createTechnicianRequest({
    farmerId,
    requestedByUserId:activeUserId,
    serviceType,
    animalSpecies,
    animalTag,
    notes,
    requestedDate:localDate(),
    requestedAt:new Date().toISOString(),
    applicantLocation:point,
    permittedRadiusMeters:DEFAULT_HOUSE_AREA_RADIUS_METERS
   },id)
   if(!created.ok){
    setError(tr('कृपया स्थान अनुमति खोलेर पुनः प्रयास गर्नुहोस्।','Please allow location access and try again.'))
    return
   }
   setState(s=>({
    ...s,
    farmers:s.farmers.map(f=>f.id===farmerId?{...f,gpsLat:point.lat,gpsLng:point.lng}:f),
    technicianRequests:[created.request,...(s.technicianRequests||[])]
   }))
   broadcastWorkspaceUpdate('new_request',{requestId:created.request.id,ward:farmer?.ward})
   setNotes('')
   setAnimalTag('')
   notify(tr(
    `${farmer?wardLabel(farmer.ward,lang):''} का प्राविधिकलाई अनुरोध पठाइयो।`,
    `Request sent to technicians in ${farmer?wardLabel(farmer.ward,lang):'your ward'}.`
   ))
  }finally{
   setSubmitting(false)
  }
 }

 function cancelRequest(requestId:string){
  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(r=>r.id===requestId&&r.status==='pending'?{...r,status:'cancelled' as const}:r)
  }))
  notify(tr('अनुरोध रद्द गरियो।','Request cancelled.'))
 }

 const speciesLabel=(sp?:AnimalSpecies)=>{
  const found=SPECIES_OPTIONS.find(([k])=>k===sp)
  return found?(lang==='ne'?found[1]:found[2]):''
 }

 return <section className="panel call-panel">
  <div className="row-between">
   <h2><PhoneCall size={21}/> {tr('प्राविधिक बोलाउनुहोस्','Call a technician')}</h2>
   {farmer&&<span className="range-pill"><MapPin size={14}/> {wardLabel(farmer.ward,lang)}{farmer.tole?` · ${farmer.tole}`:''}</span>}
  </div>
  <form className="call-form" onSubmit={submitRequest}>
   <div>
    <label className="field-label">{t('service')}</label>
    <div className="service-picker-grid" role="radiogroup" aria-label={t('service')}>
     {serviceTypes.map(k=>{
      const chosen=serviceType===k
      return <button
       type="button"
       key={k}
       role="radio"
       aria-checked={chosen}
       className={chosen?'service-choice-card selected':'service-choice-card'}
       onClick={()=>selectService(k)}
      >
       {chosen&&<i className="service-check-badge" aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}
       <img className="service-art" src={'/services/'+k+'.svg'} alt=""/>
       <span>{t(k)}</span>
      </button>
     })}
    </div>
   </div>
   <div>
    <label className="field-label">{tr('पशुको प्रकार','Animal species')}</label>
    <div className="chips">
     {SPECIES_OPTIONS.map(([code,ne,en])=><button
      type="button"
      key={code}
      className={animalSpecies===code?'chip chosen':'chip'}
      aria-pressed={animalSpecies===code}
      onClick={()=>setAnimalSpecies(code)}
     >{lang==='ne'?ne:en}</button>)}
    </div>
   </div>
   {farmer?.animals.length?<div>
    <label className="field-label">{tr('दर्ता पशु छान्नुहोस् (ऐच्छिक)','Choose registered animal (optional)')}</label>
    <div className="chips">
     {farmer.animals.map(tag=><button
      type="button"
      key={tag}
      className={animalTag===tag?'chip chosen':'chip'}
      aria-pressed={animalTag===tag}
      onClick={()=>pickAnimal(tag)}
     >{tag}</button>)}
    </div>
   </div>:null}
   <label>
    {tr('पशु ट्याग नम्बर (छ भने)','Animal tag (optional)')}
    <input value={animalTag} onChange={e=>setAnimalTag(e.target.value)} placeholder={tr('जस्तै: C-01','e.g. C-01')}/>
   </label>
   <label>
    <span className="row-between">
     <span>{tr('समस्या र सेवा विवरण','Symptoms / details')}</span>
     <small className="selected-service-chip">{t(serviceType)}</small>
    </span>
    <textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder={tr('माथि सेवा थिच्नुहोस् वा पशुको लक्षण, समस्या र विवरण लेख्नुहोस्','Tap a service above or describe symptoms and details')}/>
   </label>
   {error&&<p className="reason" role="alert"><ShieldAlert size={17}/> {error}</p>}
   <button className="primary full" type="submit" disabled={submitting}>
    <PhoneCall size={19}/> {submitting?tr('अनुरोध पठाउँदैछ…','Sending request…'):tr('विवरणसहित प्राविधिक बोलाउनुहोस्','Call technicians with details')}
   </button>
  </form>

  {myRequests.length>0&&<div className="request-history">
   <h3>{tr('मेरा प्राविधिक अनुरोधहरू','My technician requests')}</h3>
   <div className="follow-up-list">
    {myRequests.map(req=>{
     const tech=state.users.find(u=>u.id===(req.completedByUserId||req.acceptedByUserId))
     const approved=isApprovedRequest(req)
     const rejected=req.status==='completed'&&req.approvalStatus==='rejected'
     const badgeClass=req.status==='cancelled'||rejected?'rejected':approved?'approved':'pending'
     const badgeText=req.status==='cancelled'
      ?tr('रद्द','Cancelled')
      :req.status==='pending'
      ?tr('प्राविधिकको प्रतीक्षामा','Waiting for technician')
      :req.status==='accepted'
      ?tr('प्राविधिकले स्वीकार गर्‍यो','Assigned to technician')
      :approved
      ?tr('सम्पन्न · स्वीकृत','Completed · Approved')
      :rejected
      ?tr('प्रशासनबाट अस्वीकृत','Rejected')
      :tr('सम्पन्न · प्रशासन जाँचमा','Completed · Pending review')
     return <article className="follow-up-card request-card" key={req.id}>
      <div className="row-between">
       <b>{t(req.serviceType)}{req.animalSpecies?` · ${speciesLabel(req.animalSpecies)}`:''}{req.animalTag?` · ${req.animalTag}`:''}</b>
       <span className={'status '+badgeClass}>{badgeText}</span>
      </div>
      <p><small>{req.requestedDate} · {new Date(req.requestedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></p>
      {req.notes&&<p>{req.notes}</p>}
      {(req.status==='accepted'||req.status==='completed')&&(tech||req.acceptedByName)&&<p className="verified-note">
       <UserCheck size={16}/> {tr('प्राविधिक','Technician')}: {tech?displayName(tech,lang):req.acceptedByName}
      </p>}
      {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}</p>}
      {req.status==='pending'&&<div className="inline-actions">
       <button type="button" className="text-button" onClick={()=>cancelRequest(req.id)}>
        <CircleX size={15}/> {tr('अनुरोध रद्द','Cancel')}
       </button>
      </div>}
     </article>
    })}
   </div>
  </div>}
 </section>
}

interface SecurityBlockAttempt {
 point?:VerifiedGeoPoint
 message:string
}

interface CompulsoryNoteState {
 point:VerifiedGeoPoint|null
 distanceMeters:number|null
 gpsUnavailable:boolean
}

type TechTab='ward'|'completed_tab'|'history'
type AdminTab='all'|'pending_approval'|'pending'|'accepted'|'approved'

export function TechnicianCallsQueue({mode}:{mode:'technician'|'admin';onOpenService?:(request:TechnicianRequest)=>void}){
 const {state,setState,activeUserId,t,lang,notify,shared,client}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const user=state.users.find(u=>u.id===activeUserId)
 const requireAndroidApp=Boolean(state.requireAndroidAppForCompletion)
 const runtimeSource=detectLocationBridge()
 const nativeActive=isNativeAndroidSource(runtimeSource)
 const today=useLocalToday()

 const allRequests=(state.technicianRequests||[]).filter(r=>r.status!=='cancelled')
 const farmerMap=new Map(state.farmers.map(f=>[f.id,f]))

 // For technicians, strictly scope to requests from farmers registered in their assigned ward(s).
 const wardScoped=mode==='technician'
  ?allRequests.filter(r=>{
    if(r.acceptedByUserId===activeUserId||r.completedByUserId===activeUserId)return true
    const f=farmerMap.get(r.farmerId)
    if(!user?.wards.length)return false
    return f?user.wards.includes(f.ward):false
   })
  :allRequests

 // Ward requests on the technician panel flush daily at 12:00 AM local time so previous days
 // do not stack up; Admin still sees full multi-day history.
 const activeTodayRequests=mode==='technician'
  ?wardScoped.filter(r=>(r.status==='pending'||r.status==='accepted')&&isActiveTodayWardRequest(r,today))
  :wardScoped.filter(r=>r.status==='pending'||r.status==='accepted')

 const myAccepted=sortRequestsFifo(activeTodayRequests.filter(r=>r.status==='accepted'&&r.acceptedByUserId===activeUserId))
 const pendingInMyWardsFifo=sortRequestsFifo(activeTodayRequests.filter(r=>r.status==='pending'))
 const assignedToOthers=activeTodayRequests
  .filter(r=>r.status==='accepted'&&r.acceptedByUserId!==activeUserId)
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))
 const wardQueue=[...pendingInMyWardsFifo,...assignedToOthers]
 // Technician completion history follows the same BS retention window (current BS month + 5 days of next BS month).
 const myHistory=wardScoped.filter(r=>
  r.status==='completed'&&(mode==='admin'||(r.completedByUserId===activeUserId&&isWithinTechnicianLogRetention(requestCompletionDate(r),today)))
 )

 const [techTab,setTechTab]=useState<TechTab>(()=>myAccepted.length>0?'completed_tab':'ward')
 const [adminTab,setAdminTab]=useState<AdminTab>('all')
 const [checkingId,setCheckingId]=useState<string|null>(null)
 const [acceptingId,setAcceptingId]=useState<string|null>(null)
 const acceptLockRef=useRef<Set<string>>(new Set())
 const [blockedAttempts,setBlockedAttempts]=useState<Record<string,SecurityBlockAttempt>>({})
 const [noteRequired,setNoteRequired]=useState<Record<string,CompulsoryNoteState>>({})
 const [completionNotes,setCompletionNotes]=useState<Record<string,string>>({})
 const [adminNotes,setAdminNotes]=useState<Record<string,string>>({})
 const [mapOverrides,setMapOverrides]=useState<Record<string,boolean>>({})
 const [notifPermission,setNotifPermission]=useState<string>(()=>typeof Notification!=='undefined'?Notification.permission:'unsupported')
 const seenPendingIds=useRef<Set<string>>(new Set(pendingInMyWardsFifo.map(r=>r.id)))

 // Alert dedicated ward technicians whenever a new request arrives in their assigned ward(s).
 useEffect(()=>{
  if(mode!=='technician')return
  const newlyArrived=pendingInMyWardsFifo.filter(r=>!seenPendingIds.current.has(r.id))
  for(const req of pendingInMyWardsFifo)seenPendingIds.current.add(req.id)
  if(!newlyArrived.length)return
  const latest=newlyArrived[0]
  const f=farmerMap.get(latest.farmerId)
  const alertBody=tr(
   `नयाँ अनुरोध (${f?wardLabel(f.ward,'ne'):''}) · ${displayName(f,'ne')} — ${t(latest.serviceType)}`,
   `New request (${f?wardLabel(f.ward,'en'):''}) · ${displayName(f,'en')} — ${t(latest.serviceType)}`
  )
  notify(alertBody)
  if(typeof Notification!=='undefined'&&Notification.permission==='granted'){
   try{
    new Notification(tr('नयाँ प्राविधिक अनुरोध','New Ward Service Request'),{body:alertBody,tag:'rupa-req-'+latest.id})
   }catch{/* ignore browser notification restriction */}
  }
 },[mode,pendingInMyWardsFifo.map(r=>r.id).join(',')])

 async function enableBrowserAlerts(){
  if(typeof Notification==='undefined')return
  try{
   const result=await Notification.requestPermission()
   setNotifPermission(result)
   if(result==='granted')notify(tr('नयाँ वडा अनुरोधको अलर्ट सक्रिय भयो।','Ward request notifications enabled.'))
  }catch{/* ignore */}
 }

 useEffect(()=>{
  if(mode==='technician'&&myAccepted.length===0&&techTab==='completed_tab'){
   setTechTab('ward')
  }
 },[mode,myAccepted.length,techTab])

 const pendingApprovalCount=allRequests.filter(r=>isPendingAdminApproval(r)).length
 const openWaitingCount=allRequests.filter(r=>r.status==='pending').length
 const assignedCount=allRequests.filter(r=>r.status==='accepted').length
 const approvedCount=allRequests.filter(r=>isApprovedRequest(r)).length

 const fifoOrderMap=new Map<string,number>()
 const fifoPool=mode==='technician'?pendingInMyWardsFifo:sortRequestsFifo(allRequests.filter(r=>r.status==='pending'))
 fifoPool.forEach((r,idx)=>fifoOrderMap.set(r.id,idx+1))

 const visible=(()=>{
  if(mode==='technician'){
   if(techTab==='completed_tab')return myAccepted
   if(techTab==='history')return myHistory.slice().sort((a,b)=>(b.completedAt||b.requestedAt).localeCompare(a.completedAt||a.requestedAt))
   return wardQueue
  }
  const filtered=allRequests.filter(r=>{
   if(adminTab==='all')return true
   if(adminTab==='pending_approval')return isPendingAdminApproval(r)
   if(adminTab==='pending')return r.status==='pending'
   if(adminTab==='accepted')return r.status==='accepted'
   return isApprovedRequest(r)
  })
  return filtered.slice().sort((a,b)=>{
   const rank=(r:TechnicianRequest)=>isPendingAdminApproval(r)?0:r.status==='pending'?1:r.status==='accepted'?2:3
   const diff=rank(a)-rank(b)
   if(diff!==0)return diff
   if(a.status==='pending'&&b.status==='pending')return a.requestedAt.localeCompare(b.requestedAt)
   return b.requestedAt.localeCompare(a.requestedAt)
  })
 })()

 function recordSecurityAlert(req:TechnicianRequest,integrity:LocationIntegrity,point?:VerifiedGeoPoint){
  const alert:LocationSecurityAlert={
   id:id(),
   requestId:req.id,
   farmerId:req.farmerId,
   technicianUserId:activeUserId,
   detectedAt:new Date().toISOString(),
   source:integrity.source,
   riskLevel:integrity.riskLevel,
   flags:integrity.flags,
   ...(point?{reportedLocation:{lat:point.lat,lng:point.lng,accuracy:point.accuracy}}:{}),
   ...(integrity.travelSpeedKmh?{travelSpeedKmh:integrity.travelSpeedKmh}:{})
  }
  setState(s=>({...s,locationAlerts:[alert,...(s.locationAlerts||[])]}))
 }

 async function handleAccept(req:TechnicianRequest){
  if(mode!=='technician'||acceptingId||acceptLockRef.current.has(req.id))return
  acceptLockRef.current.add(req.id)
  setAcceptingId(req.id)
  try{
   const nowIso=new Date().toISOString()

   if(shared&&client){
    const {data,error}=await client.rpc('accept_technician_request',{request_id:req.id})
    if(!error&&data&&typeof data==='object'){
     const res=data as {ok?:boolean;reason?:string;assignedToUserId?:string;assignedToName?:string}
     if(res.ok){
      shared.notifyPeers?.()
      await shared.refresh()
      setTechTab('completed_tab')
      notify(tr('अनुरोध स्वीकार गरियो।','Request accepted.'))
      return
     }
     await shared.refresh()
     const winnerLabel=res.assignedToName||(res.assignedToUserId?displayName(state.users.find(u=>u.id===res.assignedToUserId),lang):'')
     notify(winnerLabel
      ?tr(`यो अनुरोध पहिले नै ${winnerLabel} ले जिम्मा लिइसक्नुभयो।`,`Already assigned to ${winnerLabel}.`)
      :tr('यो अनुरोध अरू प्राविधिकले पहिले नै जिम्मा लिइसक्नुभयो।','Already assigned to another technician.'))
     return
    }
    const errCode=String(error?.code||'')
    const errMsg=String(error?.message||'')
    const missingRpc=errCode==='PGRST202'||errCode==='42883'||/Could not find the function|does not exist/i.test(errMsg)
    if(missingRpc){
     notify(tr(
      'डाटाबेस अपडेट बाँकी छ: Supabase SQL Editor मा supabase/request-acceptance-lock.sql चलाउनुहोस्।',
      'Database update required: run supabase/request-acceptance-lock.sql in Supabase SQL Editor.'
     ))
     return
    }
    await shared.refresh()
    notify(tr('अनुरोध स्वीकार गर्न सकिएन।','Could not accept this request.'))
    return
   }

   let latestRequests=state.technicianRequests||[]
   try{
    const raw=localStorage.getItem('rupa-workspace-v3')
    if(raw){
     const parsed=JSON.parse(raw)
     if(Array.isArray(parsed?.technicianRequests))latestRequests=parsed.technicianRequests
    }
   }catch{/* fall back to React state */}

   const atomic=tryAcceptRequestAtomic(latestRequests,req.id,activeUserId,nowIso)
   if(!atomic.ok){
    const winner=state.users.find(u=>u.id===atomic.assignedToUserId)
    setState(s=>({...s,technicianRequests:latestRequests}))
    notify(winner
     ?tr(`यो अनुरोध पहिले नै ${displayName(winner,'ne')} ले जिम्मा लिइसक्नुभयो।`,`Already assigned to ${displayName(winner,'en')}.`)
     :tr('यो अनुरोध अरू प्राविधिकले पहिले नै जिम्मा लिइसक्नुभयो।','Already assigned to another technician.'))
    return
   }

   setState(s=>{
    const check=tryAcceptRequestAtomic(s.technicianRequests||[],req.id,activeUserId,nowIso)
    const nextReqs=check.ok?check.requests:atomic.requests
    const nextState={...s,technicianRequests:nextReqs}
    try{localStorage.setItem('rupa-workspace-v3',JSON.stringify(nextState))}catch{/* ignore */}
    return nextState
   })
   broadcastWorkspaceUpdate('accepted',{requestId:req.id,acceptedBy:activeUserId})
   setTechTab('completed_tab')
   notify(tr('अनुरोध स्वीकार गरियो।','Request accepted.'))
  }finally{
   acceptLockRef.current.delete(req.id)
   setAcceptingId(null)
  }
 }

 async function handleComplete(req:TechnicianRequest,reuseCapturedPoint?:VerifiedGeoPoint|null){
  if(checkingId||mode!=='technician')return
  let point:VerifiedGeoPoint|null=reuseCapturedPoint===undefined?null:reuseCapturedPoint
  if(reuseCapturedPoint===undefined){
   setCheckingId(req.id)
   const captured=await captureCurrentLocation()
   setCheckingId(null)
   if(!captured.ok&&requireAndroidApp&&!nativeActive){
    setBlockedAttempts(prev=>({...prev,[req.id]:{
     message:tr('प्रशासनले Android एप अनिवार्य गरेको छ।','Administration requires the Rupa Android App to mark completed.')
    }}))
    return
   }
   point=captured.ok?captured.point:null
  }

  const nowIso=new Date().toISOString()
  const note=(completionNotes[req.id]||'').trim()
  const logId=req.linkedLogId||id()

  // Fixed +-100 m auto-approval range; if location does not match or is unavailable, a technician note is compulsory.
  const result=completeTechnicianRequest(req,activeUserId,point,nowIso,{
   permittedRadiusMeters:DEFAULT_HOUSE_AREA_RADIUS_METERS,
   linkedLogId:logId,
   allowProblemOverride:true,
   problemNote:note,
   integrity:point?.integrity,
   priorCompletions:state.technicianRequests||[],
   requireAndroidApp
  })

  if(!result.ok){
   if(result.reason==='missing_problem_note'){
    setNoteRequired(prev=>({
     ...prev,
     [req.id]:{
      point,
      distanceMeters:result.check?.distanceMeters??null,
      gpsUnavailable:!point
     }
    }))
    return
   }
   if(result.reason==='mock_location_detected'&&result.integrity){
    recordSecurityAlert(req,result.integrity,point??undefined)
    const reasonsText=result.integrity.flags.map(f=>integrityFlagLabel(f,lang)).join(' · ')
    setBlockedAttempts(prev=>({...prev,[req.id]:{
     point:point??undefined,
     message:tr(
      `नक्कली स्थान रोकियो! ${reasonsText}।`,
      `Mock location blocked! ${reasonsText}.`
     )
    }}))
    return
   }
   if(result.reason==='android_app_required'){
    setBlockedAttempts(prev=>({...prev,[req.id]:{
     point:point??undefined,
     message:tr('प्रशासनले Android एप अनिवार्य गरेको छ।','Administration requires the Android App wrapper.')
    }}))
    return
   }
   notify(tr('अनुरोध सम्पन्न गर्न सकिएन।','Could not complete this request.'))
   return
  }

  const completedReq=result.request
  const autoApproved=completedReq.approvalStatus==='approved'
  const farmer=farmerMap.get(req.farmerId)
  const species=req.animalSpecies||farmer?.animalDetails?.find(a=>a.tag===req.animalTag)?.species||'cow'
  const logDate=localDate()
  const linkedLog:Log={
   ...estimateAiDates(req.serviceType,species,logDate,'completed'),
   id:logId,
   farmerId:req.farmerId,
   userId:activeUserId,
   type:req.serviceType,
   date:logDate,
   species,
   breed:'',
   bull:'',
   symptoms:'',
   medicine:'',
   vaccine:'',
   dose:'',
   notes:[req.notes,note].filter(Boolean).join(' · '),
   animalTag:req.animalTag,
   feedback:'completed',
   lat:completedReq.completionLocation?.lat??null,
   lng:completedReq.completionLocation?.lng??null,
   accuracy:completedReq.completionLocation?.accuracy??null,
   checkedOutAt:completedReq.completedAt,
   photo:null,
   status:autoApproved?'approved':'pending',
   reason:'',
   rate:state.rates[req.serviceType]??0,
   requestId:req.id,
   locationVerification:{
    applicantLat:req.applicantLocation.lat,
    applicantLng:req.applicantLocation.lng,
    distanceMeters:completedReq.completionDistanceMeters??null,
    permittedRadiusMeters:completedReq.permittedRadiusMeters,
    verified:autoApproved,
    status:completedReq.completionLocationStatus,
    ...(completedReq.completionProblemNote?{problemNote:completedReq.completionProblemNote}:{}),
    ...(completedReq.completionIntegrity?{integrity:completedReq.completionIntegrity}:{})
   }
  }

  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(item=>item.id===req.id?completedReq:item),
   logs:shared?s.logs:(s.logs.some(l=>l.id===logId)
    ?s.logs.map(l=>l.id===logId?linkedLog:l)
    :[linkedLog,...s.logs])
  }))
  broadcastWorkspaceUpdate('state')
  setBlockedAttempts(prev=>{const next={...prev};delete next[req.id];return next})
  setNoteRequired(prev=>{const next={...prev};delete next[req.id];return next})
  setCompletionNotes(prev=>{const next={...prev};delete next[req.id];return next})
  setTechTab('history')

  notify(autoApproved
   ?tr('सम्पन्न र स्वतः स्वीकृत भयो।','Completed and approved.')
   :tr('सम्पन्न भयो — प्रशासनको स्वीकृतिका लागि पठाइयो।','Completed — sent to Administration for approval.'))
 }

 function handleAdminReview(req:TechnicianRequest,decision:'approved'|'rejected'){
  if(mode!=='admin')return
  const note=(adminNotes[req.id]||'').trim()
  const reviewed=reviewCompletedRequest(req,activeUserId,decision,note,new Date().toISOString())
  if(!reviewed.ok){
   notify(tr('अस्वीकृत गर्न कारण लेख्नुहोस्।','Enter a reason before rejecting.'))
   return
  }
  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(item=>item.id===req.id?reviewed.request:item),
   logs:shared&&!req.linkedLogId?s.logs:s.logs.map(l=>l.id===req.linkedLogId||l.requestId===req.id?{...l,status:decision,reason:decision==='rejected'?note:''}:l)
  }))
  setAdminNotes(prev=>{const next={...prev};delete next[req.id];return next})
  notify(decision==='approved'
   ?tr('अनुरोध स्वीकृत भयो।','Request approved.')
   :tr('अनुरोध अस्वीकृत गरियो।','Request rejected.'))
 }

 const speciesLabel=(sp?:AnimalSpecies)=>{
  const found=SPECIES_OPTIONS.find(([k])=>k===sp)
  return found?(lang==='ne'?found[1]:found[2]):''
 }

 return <section className="panel call-queue-panel">
  <div className="row-between">
   <h2>
    <PhoneCall size={20}/>{' '}
    {mode==='admin'
     ?tr('सबै प्राविधिक अनुरोधहरू','All live service requests')
     :tr('मेरो वडाका सेवा अनुरोध','My ward service requests')}
    {mode==='admin'&&pendingApprovalCount>0&&<span className="flagged-pill">{pendingApprovalCount} {tr('स्वीकृति बाँकी','pending')}</span>}
    {mode==='technician'&&myAccepted.length>0&&<span className="follow-up-count">{myAccepted.length}</span>}
   </h2>
   {mode==='technician'&&notifPermission==='default'&&<button type="button" className="secondary compact" onClick={()=>void enableBrowserAlerts()}>
    <Bell size={15}/> {tr('अलर्ट खोल्नुहोस्','Enable alerts')}
   </button>}
  </div>

  {/* Dedicated ward alert banner for assigned technicians (FIFO next up) */}
  {mode==='technician'&&pendingInMyWardsFifo.length>0&&(()=>{
   const first=pendingInMyWardsFifo[0]
   const firstFarmer=farmerMap.get(first.farmerId)
   return <div className="tech-alert-banner" role="alert">
    <div className="tech-alert-copy">
     <BellRing size={20}/>
     <div>
      <strong>
       {tr(
        `तपाईंको वडामा ${pendingInMyWardsFifo.length} नयाँ सेवा अनुरोध छ (#१)`,
        `${pendingInMyWardsFifo.length} new ward request${pendingInMyWardsFifo.length>1?'s':''} (#1 next)`
       )}
      </strong>
      <small className="block">
       {displayName(firstFarmer,lang)}{firstFarmer?` · ${wardLabel(firstFarmer.ward,lang)}`:''} · {t(first.serviceType)}
       {first.notes?` · ${first.notes}`:''}
      </small>
     </div>
    </div>
    <button type="button" className="primary compact" disabled={acceptingId===first.id} onClick={()=>void handleAccept(first)}>
     <Check size={16}/> {tr('स्वीकार','Accept')}
    </button>
   </div>
  })()}

  {mode==='technician'?<div className="chips">
   <button type="button" className={techTab==='ward'?'chip chosen':'chip'} onClick={()=>setTechTab('ward')}>
    {tr('वडा अनुरोध','Ward requests')} ({wardQueue.length})
   </button>
   <button type="button" className={techTab==='completed_tab'?'chip chosen':'chip'} onClick={()=>setTechTab('completed_tab')}>
    {tr('सम्पन्न गर्नुहोस्','Completed')} ({myAccepted.length})
   </button>
   <button type="button" className={techTab==='history'?'chip chosen':'chip'} onClick={()=>setTechTab('history')}>
    {tr('इतिहास','History')} ({myHistory.length})
   </button>
  </div>:<div className="chips">
   <button type="button" className={adminTab==='all'?'chip chosen':'chip'} onClick={()=>setAdminTab('all')}>
    {tr('सबै लाइभ','All live')} ({allRequests.length})
   </button>
   <button type="button" className={adminTab==='pending_approval'?'chip chosen':'chip'} onClick={()=>setAdminTab('pending_approval')}>
    {tr('स्वीकृति बाँकी','Pending approval')} ({pendingApprovalCount})
   </button>
   <button type="button" className={adminTab==='pending'?'chip chosen':'chip'} onClick={()=>setAdminTab('pending')}>
    {tr('प्रतीक्षामा','Waiting')} ({openWaitingCount})
   </button>
   <button type="button" className={adminTab==='accepted'?'chip chosen':'chip'} onClick={()=>setAdminTab('accepted')}>
    {tr('जिम्मा लिइएको','Assigned')} ({assignedCount})
   </button>
   <button type="button" className={adminTab==='approved'?'chip chosen':'chip'} onClick={()=>setAdminTab('approved')}>
    {tr('स्वीकृत','Approved')} ({approvedCount})
   </button>
  </div>}

  {!visible.length&&<p>
   {mode==='technician'
    ?(techTab==='completed_tab'
      ?tr('आज स्वीकार गरिएको चालु अनुरोध छैन।','No accepted requests for today.')
      :techTab==='history'
      ?tr('अहिलेसम्म सम्पन्न अनुरोध छैन।','No completed requests yet.')
      :tr('आज तपाईंको वडामा कुनै सेवा अनुरोध छैन। (हरेक रात १२:०० बजे स्वतः खाली हुन्छ।)','No service requests in your ward today. (Resets daily at 12:00 AM.)'))
    :tr('यस श्रेणीमा कुनै अनुरोध छैन।','No requests in this view.')}
  </p>}

  <div className="follow-up-list">
   {visible.map(req=>{
    const farmer=farmerMap.get(req.farmerId)
    const techUser=state.users.find(u=>u.id===(req.completedByUserId||req.acceptedByUserId))
    const acceptedBy=state.users.find(u=>u.id===req.acceptedByUserId)
    const blocked=blockedAttempts[req.id]
    const needsNote=noteRequired[req.id]
    const approved=isApprovedRequest(req)
    const pendingReview=isPendingAdminApproval(req)
    const rejected=req.status==='completed'&&req.approvalStatus==='rejected'
    const assignedToOther=req.status==='accepted'&&req.acceptedByUserId!==activeUserId
    const assignedToMe=req.status==='accepted'&&req.acceptedByUserId===activeUserId

    const statusClass=rejected?'rejected':approved?'approved':'pending'
    const statusText=req.status==='pending'
     ?tr('प्रतीक्षामा','Waiting')
     :req.status==='accepted'
     ?(assignedToMe?tr('स्वीकार गरिएको','Accepted by you'):tr('जिम्मा लिइएको','Assigned'))
     :approved
     ?tr('स्वीकृत','Approved')
     :rejected
     ?tr('अस्वीकृत','Rejected')
     :tr('प्रशासन स्वीकृति बाँकी','Pending admin approval')

    const secondary=req.status==='completed'&&req.completionLocation
     ?{
      lat:req.completionLocation.lat,
      lng:req.completionLocation.lng,
      label:tr('सम्पन्न स्थान','Completed location'),
      matched:approved
     }
     :blocked?.point
     ?{lat:blocked.point.lat,lng:blocked.point.lng,label:tr('रोकिएको स्थान','Blocked location'),matched:false}
     :null

    const fifoPos=fifoOrderMap.get(req.id)
    const distanceLabel=req.status==='completed'&&req.completionDistanceMeters!=null
     ?formatDistance(req.completionDistanceMeters,lang)
     :undefined

    /* ADMIN VIEW: Left = Farmer, Right = Technician, Below = Full Green/Red Map */
    if(mode==='admin'){
     const techName=techUser?displayName(techUser,lang):(req.acceptedByName||'')
     const techNote=req.completionProblemNote||''
     const integrityFlags=(req.completionIntegrity?.flags||[]).filter(f=>f!=='web_fallback_unverified_os')
     return <article className={'follow-up-card request-card'+(pendingReview?' request-card-flagged':'')} key={req.id}>
      <div className="row-between">
       <small>
        {fifoPos&&<span className="fifo-badge">#{fifoPos}</span>}
        {req.requestedDate} · {new Date(req.requestedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}
       </small>
       <span className={'status '+statusClass}>{statusText}</span>
      </div>

      <div className="admin-req-split">
       {/* LEFT SIDE: FARMER */}
       <div className="req-party-card party-farmer">
        <span className="party-kicker"><UserRound size={14}/> {tr('किसान','Farmer')}</span>
        <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{displayName(farmer,lang)}</span></p>
        <p className="party-row"><strong>{tr('ठेगाना','Address')}:</strong> <span>{farmer?`${wardLabel(farmer.ward,lang)}${farmer.tole?` · ${farmer.tole}`:''}`:'—'}</span></p>
        <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {farmer?.phone?<a className="phone-link" href={`tel:${farmer.phone}`}>{farmer.phone}</a>:<span>—</span>}</p>
        <p className="party-row">
         <strong>{tr('सेवा','Service')}:</strong>{' '}
         <span>{t(req.serviceType)}{req.animalSpecies?` · ${speciesLabel(req.animalSpecies)}`:''}{req.animalTag?` · ${req.animalTag}`:''}</span>
        </p>
        {req.notes&&<div className="party-note-box">{req.notes}</div>}
       </div>

       {/* RIGHT SIDE: TECHNICIAN */}
       <div className="req-party-card party-tech">
        <span className="party-kicker"><UserCheck size={14}/> {tr('प्राविधिक','Technician')}</span>
        <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{techName||tr('जिम्मा बाँकी','Not assigned yet')}</span></p>
        <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {techUser?.phone?<a className="phone-link" href={`tel:${techUser.phone}`}>{techUser.phone}</a>:<span>—</span>}</p>
        <p className="party-row"><strong>{tr('लाइसेन्स नं.','License no.')}:</strong> <span>{techUser?.licenseNumber||'—'}</span></p>
        <p className="party-row"><strong>{tr('टिपोट','Note')}:</strong> <span>{techNote||'—'}</span></p>
        {req.completedAt&&<small>{tr('सम्पन्न समय','Completed')}: {new Date(req.completedAt).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}</small>}
        {integrityFlags.length>0&&<p className="problem-note-line">
         <b>{tr('सुरक्षा संकेत','Alert')}:</b> {integrityFlags.map(f=>integrityFlagLabel(f,lang)).join(' · ')}
        </p>}
        {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}</p>}
       </div>
      </div>

      {/* FULL MAP BELOW: Request location in GREEN, Completed GPS location in RED */}
      <MapPreview
       lat={req.applicantLocation.lat}
       lng={req.applicantLocation.lng}
       radiusMeters={DEFAULT_HOUSE_AREA_RADIUS_METERS}
       primaryLabel={tr('अनुरोध स्थान','Request location')}
       secondary={secondary}
       distanceLabel={distanceLabel}
       noSecondaryNote={req.status==='completed'&&!req.completionLocation?tr('सम्पन्न स्थान उपलब्ध भएन','Completed location unavailable'):undefined}
       height={250}
      />

      {pendingReview&&<div className="admin-manual-review">
       <label>
        <small>{tr('प्रशासन कैफियत (अस्वीकृत गर्दा अनिवार्य)','Admin verification note (required if rejecting)')}</small>
        <input
         value={adminNotes[req.id]||''}
         onChange={e=>setAdminNotes(prev=>({...prev,[req.id]:e.target.value}))}
         placeholder={tr('कैफियत लेख्नुहोस्','Enter verification note')}
        />
       </label>
       <div className="inline-actions">
        <button type="button" className="primary compact" onClick={()=>handleAdminReview(req,'approved')}>
         <CircleCheck size={16}/> {tr('स्वीकृत गर्नुहोस्','Approve')}
        </button>
        <button type="button" className="danger compact" disabled={!(adminNotes[req.id]||'').trim()} onClick={()=>handleAdminReview(req,'rejected')}>
         <CircleX size={16}/> {tr('अस्वीकृत गर्नुहोस्','Reject')}
        </button>
       </div>
      </div>}
     </article>
    }

    /* TECHNICIAN VIEW: Clean, minimal, no GPS jargon */
    const showTechMap=Boolean(mapOverrides[req.id])
    return <article className={'follow-up-card request-card'+(pendingReview?' request-card-flagged':'')} key={req.id}>
     <div className="row-between">
      <div>
       <b>{fifoPos&&<span className="fifo-badge">#{fifoPos}</span>} {displayName(farmer,lang)}</b>
       <small className="block">
        {farmer?`${wardLabel(farmer.ward,lang)}${farmer.tole?` · ${farmer.tole}`:''}`:'—'}
        {farmer?.phone?<> · <a className="phone-link" href={`tel:${farmer.phone}`}>{farmer.phone}</a></>:null}
       </small>
      </div>
      <span className={'status '+statusClass}>{statusText}</span>
     </div>

     <p>
      <b>{t(req.serviceType)}</b>
      {req.animalSpecies?` · ${speciesLabel(req.animalSpecies)}`:''}
      {req.animalTag?` · ${req.animalTag}`:''}
      {' · '}<small>{req.requestedDate} {new Date(req.requestedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small>
     </p>
     {req.notes&&<p>{req.notes}</p>}

     {/* TECHNICIAN ACTIONS: Accept OR Assigned OR Completed */}
     {req.status==='pending'&&<div className="inline-actions">
      <button type="button" className="primary" disabled={acceptingId===req.id} onClick={()=>void handleAccept(req)}>
       <Check size={18}/> {acceptingId===req.id?tr('स्वीकार हुँदैछ…','Accepting…'):tr('स्वीकार गर्नुहोस्','Accept')}
      </button>
     </div>}

     {assignedToOther&&<div className="inline-actions">
      <span className="assigned-locked-badge" role="status" aria-label={tr('जिम्मा लिइएको','Assigned')}>
       <Lock size={16}/> <UserCheck size={17}/> {tr('जिम्मा लिइएको','Assigned')}{(acceptedBy?` · ${displayName(acceptedBy,lang)}`:req.acceptedByName?` · ${req.acceptedByName}`:'')}
      </span>
     </div>}

     {assignedToMe&&!needsNote&&<div className="tick-complete-area">
      <button
       type="button"
       className="primary full"
       disabled={checkingId===req.id}
       onClick={()=>void handleComplete(req)}
      >
       <SquareCheck size={20}/>
       <span>{checkingId===req.id?tr('प्रक्रिया हुँदैछ…','Submitting…'):tr('सम्पन्न भयो','Completed')}</span>
      </button>
     </div>}

     {/* COMPULSORY NOTE PROMPT WHEN LOCATION DOES NOT MATCH +-100m OR GPS IS OFF */}
     {assignedToMe&&needsNote&&<div className="note-required-box" role="alert">
      <div className="flagged-note">
       <TriangleAlert size={18}/>
       <span>
        {needsNote.gpsUnavailable
         ?tr('स्थान उपलब्ध भएन। प्रशासनको स्वीकृतिका लागि कारण (टिपोट) अनिवार्य लेख्नुहोस्।','Location unavailable. A note is required to send to Administration for approval.')
         :tr(
          `स्थान अनुरोध क्षेत्र (±१०० मि.) भित्र परेन${needsNote.distanceMeters!=null?` (${formatDistance(needsNote.distanceMeters,'ne')})`:''}। प्रशासनको स्वीकृतिका लागि कारण (टिपोट) अनिवार्य लेख्नुहोस्।`,
          `Location is outside ±100 m${needsNote.distanceMeters!=null?` (${formatDistance(needsNote.distanceMeters,'en')})`:''}. A note is required to send to Administration for approval.`
         )}
       </span>
      </div>
      <div className="chips">
       {LOCATION_PROBLEM_REASONS.map(([ne,en])=>{
        const val=lang==='ne'?ne:en
        return <button type="button" key={en} className={(completionNotes[req.id]||'')===val?'chip chosen':'chip'} onClick={()=>setCompletionNotes(prev=>({...prev,[req.id]:val}))}>{val}</button>
       })}
      </div>
      <label>
       <span>{tr('कारण / टिपोट (अनिवार्य)','Reason / note (required)')}</span>
       <input
        required
        value={completionNotes[req.id]||''}
        onChange={e=>setCompletionNotes(prev=>({...prev,[req.id]:e.target.value}))}
        placeholder={tr('प्रशासनलाई पठाउने कारण लेख्नुहोस्','Write the reason for Administration approval')}
       />
      </label>
      <div className="inline-actions">
       <button
        type="button"
        className="primary"
        disabled={!(completionNotes[req.id]||'').trim()}
        onClick={()=>void handleComplete(req,needsNote.point)}
       >
        <SquareCheck size={18}/> {tr('प्रशासनमा पठाउनुहोस्','Submit for approval')}
       </button>
       <button
        type="button"
        className="secondary"
        onClick={()=>setNoteRequired(prev=>{const next={...prev};delete next[req.id];return next})}
       >
        {t('cancel')}
       </button>
      </div>
     </div>}

     {blocked&&req.status!=='completed'&&<div className="security-alert-box" role="alert">
      <div className="location-mismatch">
       <ShieldBan size={20}/>
       <div><strong>{blocked.message}</strong></div>
      </div>
     </div>}

     {req.status==='completed'&&<div className={approved?'verified-complete-box':'flagged-complete-box'}>
      <div className={approved?'verified-note':'flagged-note'}>
       {approved?<CircleCheck size={18}/>:<TriangleAlert size={18}/>}
       <span>{approved?tr('स्वीकृत भयो','Approved'):rejected?tr('प्रशासनबाट अस्वीकृत','Rejected'):tr('प्रशासनको स्वीकृति बाँकी','Pending admin approval')}</span>
      </div>
      {req.completionProblemNote&&<p className="problem-note-line"><b>{tr('टिपोट','Note')}:</b> {req.completionProblemNote}</p>}
      {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}</p>}
     </div>}

     <div className="inline-actions">
      <button type="button" className="text-button" onClick={()=>setMapOverrides(prev=>({...prev,[req.id]:!showTechMap}))}>
       <MapPin size={15}/> {showTechMap?tr('नक्सा लुकाउनुहोस्','Hide map'):tr('नक्सा हेर्नुहोस्','View map')}
      </button>
     </div>
     {showTechMap&&<MapPreview
      lat={req.applicantLocation.lat}
      lng={req.applicantLocation.lng}
      radiusMeters={DEFAULT_HOUSE_AREA_RADIUS_METERS}
      primaryLabel={tr('अनुरोध स्थान','Request location')}
      secondary={secondary}
      distanceLabel={distanceLabel}
      height={200}
     />}
    </article>
   })}
  </div>
 </section>
}

export function LocationSecurityAlertsPanel(){
 const {state,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const alerts=(state.locationAlerts||[]).slice().sort((a,b)=>b.detectedAt.localeCompare(a.detectedAt))
 if(!alerts.length)return null
 return <section className="panel security-panel">
  <h2><ShieldBan size={20}/> {tr('नक्कली GPS / सुरक्षा चेतावनी','Mock GPS / security alerts')} <span className="status rejected">{alerts.length}</span></h2>
  <div className="follow-up-list">
   {alerts.map(alert=>{
    const tech=state.users.find(u=>u.id===alert.technicianUserId)
    const farmer=state.farmers.find(f=>f.id===alert.farmerId)
    return <article className="security-alert-box" key={alert.id}>
     <div className="row-between">
      <b>{displayName(tech,lang)} → {displayName(farmer,lang)}</b>
      <small>{new Date(alert.detectedAt).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}</small>
     </div>
     <p>{alert.flags.map(f=>integrityFlagLabel(f,lang)).join(' · ')}</p>
    </article>
   })}
  </div>
 </section>
}
