import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Bell,BellRing,Check,CircleCheck,CircleX,Clock,LocateFixed,Lock,MapPin,PhoneCall,ShieldAlert,ShieldBan,ShieldCheck,Smartphone,SquareCheck,TriangleAlert,UserCheck} from 'lucide-react'
import {localDate,serviceTypes,wardLabel,type AnimalSpecies,type Log,type ServiceType} from '../data/records'
import {estimateAiDates} from '../lib/aiDates'
import {captureCurrentLocation,detectLocationBridge,geolocationErrorMessage} from '../lib/geolocation'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {
 integrityFlagLabel,
 isNativeAndroidSource,
 locationSourceLabel,
 type LocationIntegrity,
 type LocationSecurityAlert,
 type VerifiedGeoPoint
} from '../lib/locationIntegrity'
import {
 clampHouseRadius,
 completeTechnicianRequest,
 createTechnicianRequest,
 formatCoordinates,
 formatDistance,
 isApprovedRequest,
 isPendingAdminApproval,
 reviewCompletedRequest,
 sortRequestsFifo,
 tryAcceptRequestAtomic,
 type TechnicianRequest
} from '../lib/technicianRequests'
import {MapPreview} from '../components/MapPreview'
import {useApp,displayName,id} from './store'

export const LOCATION_PROBLEM_REASONS:[string,string][]=[
 ['GPS सिग्नल कमजोर / गोठभित्र','Weak GPS signal / indoors'],
 ['किसानले अर्कै ठाउँबाट अनुरोध गर्नुभएको','Farmer submitted request from another spot'],
 ['पशु अर्कै स्थानमा उपचार गरियो','Animal treated at a different spot'],
 ['मोबाइल GPS उपलब्ध भएन','Device GPS unavailable']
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
 const permittedRadius=clampHouseRadius(state.houseAreaRadiusMeters)
 const [serviceType,setServiceType]=useState<ServiceType>('treatment')
 const [animalSpecies,setAnimalSpecies]=useState<AnimalSpecies>('cow')
 const [animalTag,setAnimalTag]=useState('')
 const [notes,setNotes]=useState('')
 const [location,setLocation]=useState<VerifiedGeoPoint|null>(null)
 const [locating,setLocating]=useState(false)
 const [submitting,setSubmitting]=useState(false)
 const [error,setError]=useState('')
 const [openMapId,setOpenMapId]=useState<string|null>(null)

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

 async function grabLocation():Promise<VerifiedGeoPoint|null>{
  setLocating(true)
  setError('')
  const res=await captureCurrentLocation()
  setLocating(false)
  if(!res.ok){
   setError(geolocationErrorMessage(res.reason,lang))
   return null
  }
  setLocation(res.point)
  return res.point
 }

 async function submitRequest(e:FormEvent){
  e.preventDefault()
  if(submitting)return
  setSubmitting(true)
  setError('')
  try{
   const point=location||await grabLocation()
   if(!point)return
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
    permittedRadiusMeters:permittedRadius
   },id)
   if(!created.ok){
    setError(tr('प्राविधिक बोलाउन निवेदकको GPS स्थान आवश्यक छ।','Applicant GPS location is required to call a technician.'))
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
    `तपाईंको दर्ता वडा (${farmer?wardLabel(farmer.ward,lang):''}) का सबै प्राविधिकलाई अनुरोध पठाइयो।`,
    `Request sent to all technicians of your registered ward (${farmer?wardLabel(farmer.ward,lang):''}).`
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
  <p className="chart-caption">
   {tr(
    `तपाईंको दर्ता वडा (${farmer?wardLabel(farmer.ward,lang):''}) का सबै प्राविधिकले यो अनुरोध देख्नेछन्। प्राविधिकले तपाईंको स्थानबाट ${permittedRadius} मि. भित्रै सम्पन्न गरेमा स्वतः स्वीकृत हुन्छ, नत्र प्रशासनले जाँच गरी स्वीकृत गर्नेछ।`,
    `All technicians in your registered ward (${farmer?wardLabel(farmer.ward,lang):''}) will see this request. Completion within ${permittedRadius} m is auto-approved; otherwise it goes to Administration for manual verification.`
   )}
  </p>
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
     <span>{tr('समस्या र सेवा विवरण','Symptoms / call details')}</span>
     <small className="selected-service-chip">{t(serviceType)}</small>
    </span>
    <textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder={tr('माथि सेवा थिच्नुहोस् वा पशुको लक्षण, समस्या र विवरण लेख्नुहोस्','Tap a service above or describe symptoms, problem, or service details')}/>
   </label>
   <div className="location-capture-box">
    <div className="row-between">
     <b><MapPin size={18}/> {tr('निवेदकको GPS स्थान','Applicant GPS location')}</b>
     <button type="button" className="secondary compact" disabled={locating||submitting} onClick={()=>void grabLocation()}>
      <LocateFixed size={16}/> {locating?tr('स्थान लिइँदैछ…','Locating…'):location?tr('स्थान अद्यावधिक गर्नुहोस्','Refresh GPS'):tr('मेरो स्थान लिनुहोस्','Capture GPS')}
     </button>
    </div>
    {location?<>
     <p className="location-meta">
      <ShieldCheck size={16}/> {formatCoordinates(location)}
      {location.accuracy!==null&&<span> · ±{Math.round(location.accuracy)} m</span>}
      <span> · {tr(`स्वतः स्वीकृति दायरा ${permittedRadius} मि.`,`Auto-approval range ${permittedRadius} m`)}</span>
     </p>
     <MapPreview
      lat={location.lat}
      lng={location.lng}
      radiusMeters={permittedRadius}
      primaryLabel={tr('निवेदकको स्थान','Applicant location')}
      height={180}
     />
    </>:<p className="chart-caption">
     {tr('तपाईंले सिधै "प्राविधिक बोलाउनुहोस्" थिच्दा पनि GPS स्थान स्वतः लिइनेछ।','Tap "Call technician" to capture your GPS automatically and send the request.')}
    </p>}
   </div>
   {error&&<p className="reason" role="alert"><ShieldAlert size={17}/> {error}</p>}
   <button className="primary full" type="submit" disabled={locating||submitting}>
    <PhoneCall size={19}/> {submitting?tr('स्थान लिइँदैछ र पठाउँदैछ…','Capturing GPS & sending…'):tr('विवरण र स्थानसहित प्राविधिक बोलाउनुहोस्','Call technician with details & GPS')}
   </button>
  </form>

  {myRequests.length>0&&<div className="request-history">
   <h3>{tr('मेरा प्राविधिक अनुरोधहरू','My technician requests')}</h3>
   <div className="follow-up-list">
    {myRequests.map(req=>{
     const tech=state.users.find(u=>u.id===(req.completedByUserId||req.acceptedByUserId))
     const showMap=openMapId===req.id
     const approved=isApprovedRequest(req)
     const pendingReview=isPendingAdminApproval(req)
     const rejected=req.status==='completed'&&req.approvalStatus==='rejected'
     const badgeClass=req.status==='cancelled'||rejected?'rejected':approved?'approved':'pending'
     const badgeText=req.status==='cancelled'
      ?tr('रद्द','Cancelled')
      :req.status==='pending'
      ?tr('प्राविधिकको प्रतीक्षामा','Waiting for technician')
      :req.status==='accepted'
      ?tr('प्राविधिकले स्वीकार गर्‍यो','Assigned to technician')
      :approved
      ?(req.autoApproved?tr('सम्पन्न · स्वतः स्वीकृत','Completed · Auto-approved'):tr('सम्पन्न · स्वीकृत','Completed · Approved'))
      :rejected
      ?tr('प्रशासनबाट अस्वीकृत','Rejected by admin')
      :tr('सम्पन्न · प्रशासन जाँचमा','Completed · Pending admin review')
     return <article className="follow-up-card request-card" key={req.id}>
      <div className="row-between">
       <b>{t(req.serviceType)}{req.animalSpecies?` · ${speciesLabel(req.animalSpecies)}`:''}{req.animalTag?` · ${req.animalTag}`:''}</b>
       <span className={'status '+badgeClass}>{badgeText}</span>
      </div>
      <p><small>{req.requestedDate} · {new Date(req.requestedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></p>
      {req.notes&&<p>{req.notes}</p>}
      <p className="location-meta">
       <MapPin size={15}/> {formatCoordinates(req.applicantLocation)} · {tr(`दायरा ${req.permittedRadiusMeters} मि.`,`Range ${req.permittedRadiusMeters} m`)}
      </p>
      {req.status==='accepted'&&(tech||req.acceptedByName)&&<p className="verified-note">
       <UserCheck size={16}/> {tr('जिम्मा लिने प्राविधिक','Assigned technician')}: {tech?displayName(tech,lang):req.acceptedByName}
      </p>}
      {req.status==='completed'&&<p className={approved?'verified-note':'flagged-note'}>
       {approved?<CircleCheck size={16}/>:<Clock size={16}/>} {tr('प्राविधिक','Technician')}: {displayName(tech,lang)}
       {req.completionDistanceMeters!=null&&` · ${tr('दूरी','Distance')}: ${formatDistance(req.completionDistanceMeters,lang)}`}
      </p>}
      {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}</p>}
      <div className="inline-actions">
       <button type="button" className="secondary compact" onClick={()=>setOpenMapId(showMap?null:req.id)}>
        <MapPin size={15}/> {showMap?tr('नक्सा लुकाउनुहोस्','Hide map'):tr('स्थान नक्सा','View map')}
       </button>
       {req.status==='pending'&&<button type="button" className="text-button" onClick={()=>cancelRequest(req.id)}>
        <CircleX size={15}/> {tr('अनुरोध रद्द','Cancel')}
       </button>}
      </div>
      {showMap&&<MapPreview
       lat={req.applicantLocation.lat}
       lng={req.applicantLocation.lng}
       radiusMeters={req.permittedRadiusMeters}
       primaryLabel={tr('निवेदकको स्थान','Applicant location')}
       secondary={req.completionLocation?{
        lat:req.completionLocation.lat,
        lng:req.completionLocation.lng,
        label:pendingReview?tr('सम्पन्न गरिएको स्थान (प्रशासन जाँच)','Completed location (pending admin review)'):tr('प्राविधिक प्रमाणित स्थान','Technician verified location'),
        matched:!pendingReview&&!rejected
       }:null}
       height={200}
      />}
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

type TechTab='ward'|'completed_tab'|'history'
type AdminTab='all'|'pending_approval'|'pending'|'accepted'|'approved'

export function TechnicianCallsQueue({mode}:{mode:'technician'|'admin';onOpenService?:(request:TechnicianRequest)=>void}){
 const {state,setState,activeUserId,t,lang,notify,shared,client}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const user=state.users.find(u=>u.id===activeUserId)
 const currentRadius=clampHouseRadius(state.houseAreaRadiusMeters)
 const requireAndroidApp=Boolean(state.requireAndroidAppForCompletion)
 const runtimeSource=detectLocationBridge()
 const nativeActive=isNativeAndroidSource(runtimeSource)

 const allRequests=(state.technicianRequests||[]).filter(r=>r.status!=='cancelled')
 const farmerMap=new Map(state.farmers.map(f=>[f.id,f]))

 // For technicians, strictly scope to requests from farmers registered in their assigned ward(s).
 // Technicians without assigned wards see only requests already assigned/completed by them.
 const wardScoped=mode==='technician'
  ?allRequests.filter(r=>{
    if(r.acceptedByUserId===activeUserId||r.completedByUserId===activeUserId)return true
    const f=farmerMap.get(r.farmerId)
    if(!user?.wards.length)return false
    return f?user.wards.includes(f.ward):false
   })
  :allRequests

 const myAccepted=sortRequestsFifo(wardScoped.filter(r=>r.status==='accepted'&&r.acceptedByUserId===activeUserId))
 const pendingInMyWardsFifo=sortRequestsFifo(wardScoped.filter(r=>r.status==='pending'))
 const assignedToOthers=wardScoped
  .filter(r=>r.status==='accepted'&&r.acceptedByUserId!==activeUserId)
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))
 const wardQueue=[...pendingInMyWardsFifo,...assignedToOthers]
 const myHistory=wardScoped.filter(r=>r.status==='completed'&&(mode==='admin'||r.completedByUserId===activeUserId))

 const [techTab,setTechTab]=useState<TechTab>(()=>myAccepted.length>0?'completed_tab':'ward')
 const [adminTab,setAdminTab]=useState<AdminTab>('all')
 const [checkingId,setCheckingId]=useState<string|null>(null)
 const [acceptingId,setAcceptingId]=useState<string|null>(null)
 const acceptLockRef=useRef<Set<string>>(new Set())
 const [blockedAttempts,setBlockedAttempts]=useState<Record<string,SecurityBlockAttempt>>({})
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

 // Keep the Completed tab accessible automatically when technician accepts a request.
 useEffect(()=>{
  if(mode==='technician'&&myAccepted.length===0&&techTab==='completed_tab'){
   setTechTab('ward')
  }
 },[mode,myAccepted.length,techTab])

 const pendingApprovalCount=allRequests.filter(r=>isPendingAdminApproval(r)).length
 const openWaitingCount=allRequests.filter(r=>r.status==='pending').length
 const assignedCount=allRequests.filter(r=>r.status==='accepted').length
 const approvedCount=allRequests.filter(r=>isApprovedRequest(r)).length

 // Build FIFO position map (1 = oldest pending request) for clear queue order display.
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
   // FIFO oldest-first among pending requests; newest-first among completed/assigned.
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

 // Atomic single-winner acceptance to prevent simultaneous or consecutive acceptance from two technicians.
 async function handleAccept(req:TechnicianRequest){
  if(mode!=='technician'||acceptingId||acceptLockRef.current.has(req.id))return
  acceptLockRef.current.add(req.id)
  setAcceptingId(req.id)
  try{
   const nowIso=new Date().toISOString()

   // Live Supabase shared mode: acquire PostgreSQL row-level FOR UPDATE lock via atomic RPC.
   // Fail closed if the DB migration isn't installed yet — NEVER show a fake local accept across devices.
   if(shared&&client){
    const {data,error}=await client.rpc('accept_technician_request',{request_id:req.id})
    if(!error&&data&&typeof data==='object'){
     const res=data as {ok?:boolean;reason?:string;assignedToUserId?:string;assignedToName?:string}
     if(res.ok){
      shared.notifyPeers?.()
      await shared.refresh()
      setTechTab('completed_tab')
      notify(tr('अनुरोध स्वीकार गरियो। काम सकिएपछि Completed ट्याबबाट GPS सहित पठाउनुहोस्।','Request accepted! Use the Completed tab to submit with GPS once finished.'))
      return
     }
     await shared.refresh()
     const winnerLabel=res.assignedToName||(res.assignedToUserId?displayName(state.users.find(u=>u.id===res.assignedToUserId),lang):'')
     notify(winnerLabel
      ?tr(`यो अनुरोध पहिले नै ${winnerLabel} ले जिम्मा लिइसक्नुभयो (दोहोरो स्वीकार रोकियो)।`,`Already assigned to ${winnerLabel} — consecutive acceptance prevented.`)
      :tr('यो अनुरोध अरू प्राविधिकले पहिले नै जिम्मा लिइसक्नुभयो।','This request is already assigned to another technician.'))
     return
    }
    const errCode=String(error?.code||'')
    const errMsg=String(error?.message||'')
    const missingRpc=errCode==='PGRST202'||errCode==='42883'||/Could not find the function|does not exist/i.test(errMsg)
    if(missingRpc){
     notify(tr(
      'डाटाबेस अपडेट बाँकी छ: लाइभ Accept लक सक्रिय गर्न Supabase SQL Editor मा supabase/request-acceptance-lock.sql चलाउनुहोस्।',
      'Database update required: run supabase/request-acceptance-lock.sql in Supabase SQL Editor to enable live Accept locking.'
     ))
     return
    }
    await shared.refresh()
    notify(tr('अनुरोध स्वीकार गर्न सकिएन। सूची ताजा गरी फेरि हेर्नुहोस्।','Could not accept this request. The list has been refreshed.'))
    return
   }

   // Re-read freshest persisted workspace first so concurrent clicks across browser tabs cannot double-accept.
   let latestRequests=state.technicianRequests||[]
   if(!shared){
    try{
     const raw=localStorage.getItem('rupa-workspace-v3')
     if(raw){
      const parsed=JSON.parse(raw)
      if(Array.isArray(parsed?.technicianRequests))latestRequests=parsed.technicianRequests
     }
    }catch{/* fall back to React state */}
   }

   const atomic=tryAcceptRequestAtomic(latestRequests,req.id,activeUserId,nowIso)
   if(!atomic.ok){
    const winner=state.users.find(u=>u.id===atomic.assignedToUserId)
    // Refresh React state to show Assigned immediately
    setState(s=>({...s,technicianRequests:latestRequests}))
    notify(winner
     ?tr(`यो अनुरोध पहिले नै ${displayName(winner,'ne')} ले जिम्मा लिइसक्नुभयो (दोहोरो स्वीकार रोकियो)।`,`Already assigned to ${displayName(winner,'en')} — consecutive acceptance prevented.`)
     :tr('यो अनुरोध अरू प्राविधिकले पहिले नै जिम्मा लिइसक्नुभयो।','This request is already assigned to another technician.'))
    return
   }

   setState(s=>{
    const check=tryAcceptRequestAtomic(s.technicianRequests||[],req.id,activeUserId,nowIso)
    const nextReqs=check.ok?check.requests:atomic.requests
    const nextState={...s,technicianRequests:nextReqs}
    if(!shared){
     try{localStorage.setItem('rupa-workspace-v3',JSON.stringify(nextState))}catch{/* ignore */}
    }
    return nextState
   })
   broadcastWorkspaceUpdate('accepted',{requestId:req.id,acceptedBy:activeUserId})
   setTechTab('completed_tab')
   notify(tr('अनुरोध स्वीकार गरियो। काम सकिएपछि Completed ट्याबबाट GPS सहित पठाउनुहोस्।','Request accepted! Use the Completed tab to submit with GPS once finished.'))
  }finally{
   acceptLockRef.current.delete(req.id)
   setAcceptingId(null)
  }
 }

 async function handleComplete(req:TechnicianRequest){
  if(checkingId||mode!=='technician')return
  setCheckingId(req.id)
  const captured=await captureCurrentLocation()
  setCheckingId(null)

  if(!captured.ok&&requireAndroidApp&&!nativeActive){
   setBlockedAttempts(prev=>({...prev,[req.id]:{
    message:tr('प्रशासनले Android एपबाट मात्र कार्य सम्पन्न गर्न अनुमति दिएको छ। कृपया Rupa Android एप खोल्नुहोस्।','Administration requires the Rupa Android App (OS-level mock check) to mark work completed.')
   }}))
   return
  }

  const point=captured.ok?captured.point:null
  const nowIso=new Date().toISOString()
  const note=(completionNotes[req.id]||'').trim()
  const logId=req.linkedLogId||id()

  const result=completeTechnicianRequest(req,activeUserId,point,nowIso,{
   permittedRadiusMeters:currentRadius,
   linkedLogId:logId,
   submitPendingWhenOutOfRange:true,
   problemNote:note||(!captured.ok?geolocationErrorMessage(captured.reason,lang):tr('प्रशासनको म्यानुअल जाँचका लागि पठाइयो।','Submitted for manual Administration review.')),
   integrity:point?.integrity,
   priorCompletions:state.technicianRequests||[],
   requireAndroidApp
  })

  if(!result.ok){
   if(result.reason==='mock_location_detected'&&result.integrity){
    recordSecurityAlert(req,result.integrity,point??undefined)
    const reasonsText=result.integrity.flags.map(f=>integrityFlagLabel(f,lang)).join(' · ')
    setBlockedAttempts(prev=>({...prev,[req.id]:{
     point:point??undefined,
     message:tr(
      `नक्कली स्थान (Fake GPS) रोकियो! ${reasonsText}। Mock Location बन्द नगरी सम्पन्न गर्न मिल्दैन।`,
      `Fake / mock GPS blocked! ${reasonsText}. Disable mock locations to mark completed.`
     )
    }}))
    setMapOverrides(prev=>({...prev,[req.id]:true}))
    return
   }
   if(result.reason==='android_app_required'){
    setBlockedAttempts(prev=>({...prev,[req.id]:{
     point:point??undefined,
     message:tr('प्रशासनले Android एप अनिवार्य गरेको छ।','Administration requires the Android App wrapper to mark completed.')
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
   // In shared Supabase mode, complete the technician_requests record directly without creating
   // an incomplete service_logs row that lacks service-specific fields (vaccine/medicine/bull).
   logs:shared?s.logs:(s.logs.some(l=>l.id===logId)
    ?s.logs.map(l=>l.id===logId?linkedLog:l)
    :[linkedLog,...s.logs])
  }))
  broadcastWorkspaceUpdate('state')
  setBlockedAttempts(prev=>{const next={...prev};delete next[req.id];return next})
  setCompletionNotes(prev=>{const next={...prev};delete next[req.id];return next})
  setTechTab('history')

  const distText=completedReq.completionDistanceMeters!=null?formatDistance(completedReq.completionDistanceMeters,lang):''
  notify(autoApproved
   ?tr(
    `सम्पन्न र स्वतः स्वीकृत भयो! (${distText} · ${completedReq.permittedRadiusMeters} मि. भित्र)`,
    `Completed & auto-approved! (${distText} — within ${completedReq.permittedRadiusMeters} m)`
   )
   :tr(
    `सम्पन्न विवरण र GPS प्रशासनमा पठाइयो (${distText||tr('GPS बिना','no GPS')})। दूरी ${completedReq.permittedRadiusMeters} मि. भन्दा बढी भएकाले प्रशासनको स्वीकृति बाँकी छ।`,
    `Completed & sent with GPS (${distText||'no GPS'}). Beyond ${completedReq.permittedRadiusMeters} m, so it is pending manual Admin approval.`
   ))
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
   ?tr('अनुरोध म्यानुअल जाँचपछि स्वीकृत भयो।','Request approved after manual verification.')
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
     ?tr('सबै प्राविधिक अनुरोधहरू (लाइभ)','All live service requests')
     :tr('मेरो वडाका सेवा अनुरोध','My ward service requests')}
    {mode==='admin'&&pendingApprovalCount>0&&<span className="flagged-pill">{pendingApprovalCount} {tr('प्रशासन स्वीकृति बाँकी','pending review')}</span>}
    {mode==='technician'&&myAccepted.length>0&&<span className="follow-up-count">{myAccepted.length}</span>}
   </h2>
   <div className="inline-actions">
    {mode==='technician'&&notifPermission==='default'&&<button type="button" className="secondary compact" onClick={()=>void enableBrowserAlerts()}>
     <Bell size={15}/> {tr('अलर्ट खोल्नुहोस्','Enable alerts')}
    </button>}
    <small className={nativeActive?'os-badge os-native':'os-badge os-web'}>
     <Smartphone size={14}/> {nativeActive?tr('Android OS नक्कली GPS जाँच सक्रिय','Android OS mock check active'):tr('वेब GPS','Web GPS')}
    </small>
    <small className="range-pill"><MapPin size={14}/> {tr(`स्वतः स्वीकृति: ${currentRadius} मि.`,`Auto-approve: ≤ ${currentRadius} m`)}</small>
   </div>
  </div>

  {/* Dedicated ward alert notification banner for assigned technicians (FIFO next up!) */}
  {mode==='technician'&&pendingInMyWardsFifo.length>0&&(()=>{
   const first=pendingInMyWardsFifo[0]
   const firstFarmer=farmerMap.get(first.farmerId)
   return <div className="tech-alert-banner" role="alert">
    <div className="tech-alert-copy">
     <BellRing size={20}/>
     <div>
      <strong>
       {tr(
        `तपाईंको वडामा ${pendingInMyWardsFifo.length} नयाँ सेवा अनुरोध छ (FIFO क्रम #१)!`,
        `${pendingInMyWardsFifo.length} active ward alert${pendingInMyWardsFifo.length>1?'s':''} (FIFO #1 next)!`
       )}
      </strong>
      <small className="block">
       {displayName(firstFarmer,lang)}{firstFarmer?` · ${wardLabel(firstFarmer.ward,lang)}`:''} · {t(first.serviceType)}
       {first.notes?` · ${first.notes}`:''}
      </small>
     </div>
    </div>
    <button type="button" className="primary compact" disabled={acceptingId===first.id} onClick={()=>void handleAccept(first)}>
     <Check size={16}/> {tr('स्वीकार (Accept #१)','Accept #1')}
    </button>
   </div>
  })()}

  {mode==='technician'?<div className="chips">
   <button type="button" className={techTab==='ward'?'chip chosen':'chip'} onClick={()=>setTechTab('ward')}>
    {tr('वडा अनुरोध (Accept)','Ward requests (Accept)')} ({wardQueue.length})
   </button>
   <button type="button" className={techTab==='completed_tab'?'chip chosen':'chip'} onClick={()=>setTechTab('completed_tab')}>
    {tr('सम्पन्न गर्नुहोस् (Completed)','Completed')} ({myAccepted.length})
   </button>
   <button type="button" className={techTab==='history'?'chip chosen':'chip'} onClick={()=>setTechTab('history')}>
    {tr('इतिहास','History')} ({myHistory.length})
   </button>
  </div>:<div className="chips">
   <button type="button" className={adminTab==='all'?'chip chosen':'chip'} onClick={()=>setAdminTab('all')}>
    {tr('सबै लाइभ','All live')} ({allRequests.length})
   </button>
   <button type="button" className={adminTab==='pending_approval'?'chip chosen':'chip'} onClick={()=>setAdminTab('pending_approval')}>
    {tr('म्यानुअल स्वीकृति बाँकी','Pending approval')} ({pendingApprovalCount})
   </button>
   <button type="button" className={adminTab==='pending'?'chip chosen':'chip'} onClick={()=>setAdminTab('pending')}>
    {tr('स्वीकार बाँकी','Waiting')} ({openWaitingCount})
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
      ?tr('अहिले तपाईंले स्वीकार गर्नुभएको चालु अनुरोध छैन। पहिले वडा अनुरोधबाट Accept थिच्नुहोस्।','No accepted requests yet. Accept an open ward request first.')
      :techTab==='history'
      ?tr('अहिलेसम्म सम्पन्न अनुरोध छैन।','No completed requests yet.')
      :tr('तपाईंको वडामा अहिले कुनै सेवा अनुरोध छैन।','No service requests in your ward right now.'))
    :tr('यस श्रेणीमा कुनै अनुरोध छैन।','No requests in this view.')}
  </p>}

  <div className="follow-up-list">
   {visible.map(req=>{
    const farmer=farmerMap.get(req.farmerId)
    const acceptedBy=state.users.find(u=>u.id===req.acceptedByUserId)
    const completedBy=state.users.find(u=>u.id===req.completedByUserId)
    const blocked=blockedAttempts[req.id]
    const approved=isApprovedRequest(req)
    const pendingReview=isPendingAdminApproval(req)
    const rejected=req.status==='completed'&&req.approvalStatus==='rejected'
    const defaultShowMap=mode==='admin'&&pendingReview
    const showMap=mapOverrides[req.id]??defaultShowMap
    const radius=req.status==='completed'?req.permittedRadiusMeters:currentRadius
    const integrityFlags=(req.completionIntegrity?.flags||[]).filter(f=>f!=='web_fallback_unverified_os')
    const assignedToOther=req.status==='accepted'&&req.acceptedByUserId!==activeUserId
    const assignedToMe=req.status==='accepted'&&req.acceptedByUserId===activeUserId

    const statusClass=rejected?'rejected':approved?'approved':'pending'
    const statusText=req.status==='pending'
     ?tr('स्वीकार बाँकी','Waiting')
     :req.status==='accepted'
     ?(assignedToMe?tr('तपाईंले स्वीकार गर्नुभएको','Accepted by you'):tr('जिम्मा लिइएको (Assigned)','Assigned'))
     :approved
     ?(req.autoApproved?tr('स्वतः स्वीकृत (≤ १० मि.)','Auto-approved'):tr('स्वीकृत','Approved'))
     :rejected
     ?tr('अस्वीकृत','Rejected')
     :tr('प्रशासन स्वीकृति बाँकी','Pending admin approval')

    const secondary=req.status==='completed'&&req.completionLocation
     ?{
      lat:req.completionLocation.lat,
      lng:req.completionLocation.lng,
      label:approved
       ?tr('प्राविधिक प्रमाणित स्थान','Technician verified location')
       :tr('सम्पन्न गरिएको स्थान (प्रशासन जाँच)','Completed location (admin review)'),
      matched:approved
     }
     :blocked?.point
     ?{lat:blocked.point.lat,lng:blocked.point.lng,label:tr('नक्कली / रोकिएको स्थान','Blocked / spoofed location'),matched:false}
     :null

    const fifoPos=fifoOrderMap.get(req.id)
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

     <p className="location-meta">
      <MapPin size={15}/> {tr('किसानको स्थान','Farmer GPS')}: {formatCoordinates(req.applicantLocation)}
      {req.applicantLocation.accuracy!==null&&` (±${Math.round(req.applicantLocation.accuracy)} m)`}
      {' · '}{tr(`स्वतः स्वीकृति ≤ ${radius} मि.`,`Auto-approve ≤ ${radius} m`)}
     </p>

     {/* TECHNICIAN ACTIONS: STRICTLY Accept OR Assigned OR Completed */}
     {mode==='technician'&&req.status==='pending'&&<div className="inline-actions">
      <button type="button" className="primary" disabled={acceptingId===req.id} onClick={()=>void handleAccept(req)}>
       <Check size={18}/> {acceptingId===req.id?tr('स्वीकार हुँदैछ…','Accepting…'):tr('स्वीकार गर्नुहोस् (Accept)','Accept')}
      </button>
     </div>}

     {mode==='technician'&&assignedToOther&&<div className="inline-actions">
      <span className="assigned-locked-badge" role="status" aria-label={tr('जिम्मा लिइएको (Assigned)','Assigned')}>
       <Lock size={16}/> <UserCheck size={17}/> {tr('जिम्मा लिइएको (Assigned)','Assigned')}{(acceptedBy?` · ${displayName(acceptedBy,lang)}`:req.acceptedByName?` · ${req.acceptedByName}`:'')}
      </span>
     </div>}

     {mode==='technician'&&assignedToMe&&<div className="tick-complete-area">
      <label className="full">
       <small>{tr('थप टिपोट (ऐच्छिक)','Completion note (optional)')}</small>
       <input
        value={completionNotes[req.id]||''}
        onChange={e=>setCompletionNotes(prev=>({...prev,[req.id]:e.target.value}))}
        placeholder={tr('छोटो विवरण लेख्न सक्नुहुन्छ (ऐच्छिक)','Optional short note')}
       />
      </label>
      <button
       type="button"
       className="primary full"
       disabled={checkingId===req.id}
       onClick={()=>void handleComplete(req)}
      >
       <SquareCheck size={20}/>
       <span>
        {checkingId===req.id
         ?tr('GPS सहित पठाइँदैछ…','Capturing GPS & sending…')
         :tr('सम्पन्न भयो — GPS सहित पठाउनुहोस् (Completed)','Completed (send with GPS)')}
       </span>
      </button>
     </div>}

     {blocked&&req.status!=='completed'&&<div className="security-alert-box" role="alert">
      <div className="location-mismatch">
       <ShieldBan size={20}/>
       <div>
        <strong>{blocked.message}</strong>
        {blocked.point&&<small className="block">{tr('पठाइएको स्थान','Reported GPS')}: {formatCoordinates(blocked.point)}</small>}
       </div>
      </div>
     </div>}

     {/* ADMIN VIEW OF ASSIGNED REQUEST */}
     {mode==='admin'&&req.status==='accepted'&&<p className="verified-note">
      <UserCheck size={16}/> {tr('जिम्मा लिइएको प्राविधिक','Assigned to')}: {acceptedBy?displayName(acceptedBy,lang):(req.acceptedByName||'—')}
      {req.acceptedAt&&` · ${new Date(req.acceptedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`}
     </p>}

     {/* COMPLETED SUMMARY (AUTO-APPROVED / ADMIN APPROVED) */}
     {req.status==='completed'&&approved&&<div className="verified-complete-box">
      <div className="verified-note">
       <CircleCheck size={19}/>
       <span>
        {req.autoApproved
         ?tr(`स्वतः स्वीकृत भयो (${req.completionDistanceMeters!=null?formatDistance(req.completionDistanceMeters,'ne'):'—'} / ${req.permittedRadiusMeters} मि.)`,`Auto-approved (${req.completionDistanceMeters!=null?formatDistance(req.completionDistanceMeters,'en'):'—'} / ${req.permittedRadiusMeters} m)`)
         :tr('प्रशासनले म्यानुअल जाँचपछि स्वीकृत गर्‍यो','Manually approved by Administration')}
       </span>
      </div>
      <small className="block">
       {tr('प्राविधिक','Technician')}: {displayName(completedBy,lang)}
       {req.completedAt&&` · ${new Date(req.completedAt).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}`}
       {req.completionIntegrity&&` · ${locationSourceLabel(req.completionIntegrity.source,lang)}`}
      </small>
      {req.completionLocation&&<small className="block">
       {tr('सम्पन्न गरिएको स्थान','Completed GPS')}: {formatCoordinates(req.completionLocation)}
       {req.completionLocation.accuracy!==null&&` (±${Math.round(req.completionLocation.accuracy)} m)`}
      </small>}
      {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}</p>}
     </div>}

     {/* COMPLETED PENDING ADMIN APPROVAL (> 10m OR GPS MISSING) / REJECTED */}
     {req.status==='completed'&&!approved&&<div className="flagged-complete-box">
      <div className="flagged-note">
       <TriangleAlert size={19}/>
       <span>
        {rejected
         ?tr('प्रशासनबाट अस्वीकृत','Rejected by Administration')
         :req.completionLocationStatus==='gps_unavailable_override'
         ?tr('GPS बिना सम्पन्न — प्रशासनको म्यानुअल स्वीकृति बाँकी','Completed without GPS — Pending manual Admin approval')
         :tr(
          `${req.permittedRadiusMeters} मि. भन्दा बाहिरबाट सम्पन्न (${req.completionDistanceMeters!=null?formatDistance(req.completionDistanceMeters,'ne'):'—'}) — प्रशासनको म्यानुअल स्वीकृति बाँकी`,
          `Completed outside ${req.permittedRadiusMeters} m (${req.completionDistanceMeters!=null?formatDistance(req.completionDistanceMeters,'en'):'—'}) — Pending manual Admin approval`
         )}
       </span>
      </div>
      <small className="block">
       {tr('प्राविधिक','Technician')}: {displayName(completedBy,lang)}
       {req.completedAt&&` · ${new Date(req.completedAt).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}`}
       {req.completionIntegrity&&` · ${locationSourceLabel(req.completionIntegrity.source,lang)}`}
      </small>
      {req.completionLocation?<p className="answered-location">
       <MapPin size={15}/> <b>{tr('सम्पन्न चिन्ह लगाइएको स्थान','Technician completion GPS')}:</b> {formatCoordinates(req.completionLocation)}
       {req.completionLocation.accuracy!==null&&` (±${Math.round(req.completionLocation.accuracy)} m)`}
      </p>:<p className="answered-location">
       <MapPin size={15}/> {tr('सम्पन्न गर्दा GPS उपलब्ध थिएन।','No GPS coordinates were captured on completion.')}
      </p>}
      {integrityFlags.length>0&&<p className="problem-note-line">
       <b>{tr('सुरक्षा संकेत','Integrity alerts')}:</b> {integrityFlags.map(f=>integrityFlagLabel(f,lang)).join(' · ')}
       {req.completionIntegrity?.travelSpeedKmh?` (${req.completionIntegrity.travelSpeedKmh} km/h)`:''}
      </p>}
      {req.completionProblemNote&&<p className="problem-note-line">
       <b>{tr('प्राविधिक टिपोट','Technician note')}:</b> {req.completionProblemNote}
      </p>}
      {req.adminReviewNote&&<p className="problem-note-line">
       <b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}
      </p>}

      {mode==='admin'&&pendingReview&&<div className="admin-manual-review">
       <label>
        <small>{tr('प्रशासन कैफियत (अस्वीकृत गर्दा अनिवार्य)','Admin verification note (required if rejecting)')}</small>
        <input
         value={adminNotes[req.id]||''}
         onChange={e=>setAdminNotes(prev=>({...prev,[req.id]:e.target.value}))}
         placeholder={tr('जाँचपछिको कैफियत लेख्नुहोस्','Enter verification note')}
        />
       </label>
       <div className="inline-actions">
        <button type="button" className="primary compact" onClick={()=>handleAdminReview(req,'approved')}>
         <CircleCheck size={16}/> {tr('स्वीकृत गर्नुहोस् (Approve)','Approve')}
        </button>
        <button type="button" className="danger compact" disabled={!(adminNotes[req.id]||'').trim()} onClick={()=>handleAdminReview(req,'rejected')}>
         <CircleX size={16}/> {tr('अस्वीकृत गर्नुहोस् (Reject)','Reject')}
        </button>
       </div>
      </div>}
     </div>}

     <div className="inline-actions">
      <button type="button" className="text-button" onClick={()=>setMapOverrides(prev=>({...prev,[req.id]:!showMap}))}>
       <MapPin size={15}/> {showMap?tr('नक्सा लुकाउनुहोस्','Hide map'):tr('स्थान नक्सा हेर्नुहोस्','Show location map')}
      </button>
     </div>
     {showMap&&<MapPreview
      lat={req.applicantLocation.lat}
      lng={req.applicantLocation.lng}
      radiusMeters={radius}
      primaryLabel={tr('किसानको स्थान','Farmer location')}
      secondary={secondary}
      height={210}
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
  <p className="chart-caption">
   {tr('Android OS जाँचमा रोकिएका नक्कली स्थान (Mock GPS) प्रयासहरूको अभिलेख।','Blocked mock-location or device-integrity attempts detected during completion.')}
  </p>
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
     <small>
      {locationSourceLabel(alert.source,lang)}
      {alert.reportedLocation?` · ${formatCoordinates(alert.reportedLocation)}`:''}
     </small>
    </article>
   })}
  </div>
 </section>
}
