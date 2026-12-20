import {useState,type FormEvent} from 'react'
import {CircleCheck,CircleX,ClipboardPlus,LocateFixed,MapPin,PhoneCall,ShieldAlert,ShieldBan,ShieldCheck,Smartphone,Square,SquareCheck,TriangleAlert} from 'lucide-react'
import {localDate,serviceTypes,wardLabel,type ServiceType} from '../data/records'
import {captureCurrentLocation,detectLocationBridge,geolocationErrorMessage} from '../lib/geolocation'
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
 isFlaggedCompletion,
 type LocationCheckResult,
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

export function FarmerCallPanel({farmerId}:{farmerId:string}){
 const {state,setState,activeUserId,t,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const permittedRadius=clampHouseRadius(state.houseAreaRadiusMeters)
 const [serviceType,setServiceType]=useState<ServiceType>('treatment')
 const [animalTag,setAnimalTag]=useState('')
 const [notes,setNotes]=useState('')
 const [location,setLocation]=useState<VerifiedGeoPoint|null>(null)
 const [locating,setLocating]=useState(false)
 const [submitting,setSubmitting]=useState(false)
 const [error,setError]=useState('')
 const [openMapId,setOpenMapId]=useState<string|null>(null)

 const myRequests=(state.technicianRequests||[])
  .filter(r=>r.farmerId===farmerId)
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))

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
   setNotes('')
   setAnimalTag('')
   notify(tr('तपाईंको घर/गोठको स्थानसहित प्राविधिक अनुरोध दर्ता भयो।','Technician request saved with your house/farm location.'))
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

 return <section className="panel call-panel">
  <h2><PhoneCall size={21}/> {tr('प्राविधिक बोलाउनुहोस्','Call a technician')}</h2>
  <p className="chart-caption">
   {tr(
    `अनुरोध पठाउँदा तपाईंको घर/गोठको GPS स्थान सुरक्षित हुन्छ। प्राविधिकले सम्पन्न चिन्ह लगाउँदा यही स्थानको ${permittedRadius} मि. (घर क्षेत्र) भित्र जाँच हुन्छ; समस्या भएमा सम्पन्न गरिएको स्थान प्रशासनले हेर्नेछ।`,
    `Your house/farm GPS coordinates are saved with this call. Technician completion is checked within ${permittedRadius} m (house area); if a problem occurs, administration can see the exact location where it was marked completed.`
   )}
  </p>
  <form className="call-form" onSubmit={submitRequest}>
   <div>
    <label className="field-label">{t('service')}</label>
    <div className="easy-choices">
     {serviceTypes.map(k=><button
      type="button"
      key={k}
      aria-pressed={serviceType===k}
      className={serviceType===k?'easy-choice selected':'easy-choice'}
      onClick={()=>setServiceType(k)}
     >
      <img className="service-art" src={'/services/'+k+'.svg'} alt=""/>
      {t(k)}
     </button>)}
    </div>
   </div>
   {farmer?.animals.length?<div>
    <label className="field-label">{tr('पशु छान्नुहोस् (ऐच्छिक)','Choose animal (optional)')}</label>
    <div className="chips">
     {farmer.animals.map(tag=><button
      type="button"
      key={tag}
      className={animalTag===tag?'chip chosen':'chip'}
      aria-pressed={animalTag===tag}
      onClick={()=>setAnimalTag(cur=>cur===tag?'':tag)}
     >{tag}</button>)}
    </div>
   </div>:null}
   <label>
    {tr('पशु ट्याग नम्बर (छ भने)','Animal tag (optional)')}
    <input value={animalTag} onChange={e=>setAnimalTag(e.target.value)} placeholder={tr('जस्तै: C-01','e.g. C-01')}/>
   </label>
   <label>
    {tr('समस्या वा थप जानकारी','Reason or notes')}
    <textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder={tr('जस्तै: गाई उल्टीमा छ वा उपचार आवश्यक छ','e.g. Cow in heat or needs treatment')}/>
   </label>
   <div className="location-capture-box">
    <div className="row-between">
     <b><MapPin size={18}/> {tr('निवेदकको स्थान (घर/गोठ)','Applicant location (house/farm)')}</b>
     <button type="button" className="secondary compact" disabled={locating||submitting} onClick={()=>void grabLocation()}>
      <LocateFixed size={16}/> {locating?tr('स्थान लिइँदैछ…','Locating…'):location?tr('स्थान अद्यावधिक गर्नुहोस्','Refresh GPS'):tr('मेरो स्थान लिनुहोस्','Capture GPS')}
     </button>
    </div>
    {location?<>
     <p className="location-meta">
      <ShieldCheck size={16}/> {formatCoordinates(location)}
      {location.accuracy!==null&&<span> · ±{Math.round(location.accuracy)} m</span>}
      <span> · {tr(`अनुमति दायरा ${permittedRadius} मि.`,`Permitted range ${permittedRadius} m`)}</span>
     </p>
     <MapPreview
      lat={location.lat}
      lng={location.lng}
      radiusMeters={permittedRadius}
      primaryLabel={tr('निवेदकको घर/गोठ','Applicant house/farm')}
      height={190}
     />
    </>:<p className="chart-caption">
     {tr('तपाईंले सिधै "प्राविधिक बोलाउनुहोस्" थिच्दा पनि GPS स्थान स्वतः लिइनेछ।','You can capture GPS now or tap "Call technician" to capture and submit automatically.')}
    </p>}
   </div>
   {error&&<p className="reason" role="alert"><ShieldAlert size={17}/> {error}</p>}
   <button className="primary full" type="submit" disabled={locating||submitting}>
    <PhoneCall size={19}/> {submitting?tr('स्थान लिइँदैछ र पठाउँदैछ…','Capturing location & sending…'):tr('स्थानसहित प्राविधिक बोलाउनुहोस्','Call technician with my location')}
   </button>
  </form>

  {myRequests.length>0&&<div className="request-history">
   <h3>{tr('मेरा प्राविधिक अनुरोधहरू','My technician calls')}</h3>
   <div className="follow-up-list">
    {myRequests.map(req=>{
     const tech=state.users.find(u=>u.id===req.completedByUserId)
     const showMap=openMapId===req.id
     const flagged=isFlaggedCompletion(req)
     return <article className="follow-up-card request-card" key={req.id}>
      <div className="row-between">
       <b>{t(req.serviceType)}{req.animalTag?` · ${req.animalTag}`:''}</b>
       <span className={'status '+(req.status==='completed'?(flagged?'pending':'approved'):req.status==='cancelled'?'rejected':'pending')}>
        {req.status==='completed'
         ?(flagged?tr('सम्पन्न · प्रशासन जाँच','Completed · Admin review'):tr('सम्पन्न · प्रमाणित','Completed · Verified'))
         :req.status==='cancelled'?tr('रद्द','Cancelled'):tr('प्रतीक्षामा','Waiting')}
       </span>
      </div>
      <p><small>{req.requestedDate} · {new Date(req.requestedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></p>
      {req.notes&&<p>{req.notes}</p>}
      <p className="location-meta">
       <MapPin size={15}/> {formatCoordinates(req.applicantLocation)} · {tr(`दायरा ${req.permittedRadiusMeters} मि.`,`Range ${req.permittedRadiusMeters} m`)}
      </p>
      {req.status==='completed'&&<p className={flagged?'flagged-note':'verified-note'}>
       {flagged?<TriangleAlert size={16}/>:<CircleCheck size={16}/>} {tr('प्राविधिक','Technician')}: {displayName(tech,lang)}
       {req.completionDistanceMeters!=null&&` · ${tr('दूरी','Distance')}: ${formatDistance(req.completionDistanceMeters,lang)}`}
      </p>}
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
        label:flagged?tr('प्राविधिकले सम्पन्न गरेको स्थान (दायरा बाहिर)','Technician completion location (out of range)'):tr('प्राविधिक प्रमाणित स्थान','Technician verified location'),
        matched:!flagged
       }:null}
       height={200}
      />}
     </article>
    })}
   </div>
  </div>}
 </section>
}

interface ProblemAttempt {
 point?:VerifiedGeoPoint
 message:string
 check?:LocationCheckResult
 integrity?:LocationIntegrity
 blockedBySecurity?:boolean
}

export function TechnicianCallsQueue({mode,onOpenService}:{mode:'technician'|'admin';onOpenService?:(request:TechnicianRequest)=>void}){
 const {state,setState,activeUserId,t,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const user=state.users.find(u=>u.id===activeUserId)
 const currentRadius=clampHouseRadius(state.houseAreaRadiusMeters)
 const requireAndroidApp=Boolean(state.requireAndroidAppForCompletion)
 const runtimeSource=detectLocationBridge()
 const nativeActive=isNativeAndroidSource(runtimeSource)
 const [tab,setTab]=useState<'pending'|'flagged'|'completed'|'all'>(mode==='admin'?'all':'pending')
 const [onlyMyWards,setOnlyMyWards]=useState(false)
 const [checkingId,setCheckingId]=useState<string|null>(null)
 const [attempts,setAttempts]=useState<Record<string,ProblemAttempt>>({})
 const [problemNotes,setProblemNotes]=useState<Record<string,string>>({})
 const [noteErrors,setNoteErrors]=useState<Record<string,string>>({})
 const [mapOverrides,setMapOverrides]=useState<Record<string,boolean>>({})

 const allRequests=(state.technicianRequests||[]).filter(r=>r.status!=='cancelled')
 const farmerMap=new Map(state.farmers.map(f=>[f.id,f]))
 const inMyWards=(r:TechnicianRequest)=>{
  if(mode!=='technician'||!user?.wards.length)return true
  const f=farmerMap.get(r.farmerId)
  return f?user.wards.includes(f.ward):true
 }

 const sorted=allRequests.slice().sort((a,b)=>{
  if(mode==='admin'){
   const aRank=isFlaggedCompletion(a)?0:a.status==='pending'?1:2
   const bRank=isFlaggedCompletion(b)?0:b.status==='pending'?1:2
   if(aRank!==bRank)return aRank-bRank
  }else if(a.status!==b.status){
   return a.status==='pending'?-1:1
  }
  const aMine=inMyWards(a)?0:1,bMine=inMyWards(b)?0:1
  if(aMine!==bMine)return aMine-bMine
  return b.requestedAt.localeCompare(a.requestedAt)
 })

 const visible=sorted.filter(r=>{
  const tabMatch=tab==='all'||(tab==='flagged'?isFlaggedCompletion(r):r.status===tab)
  return tabMatch&&(!onlyMyWards||inMyWards(r))
 })
 const pendingCount=allRequests.filter(r=>r.status==='pending').length
 const flaggedCount=allRequests.filter(r=>isFlaggedCompletion(r)).length
 const completedCount=allRequests.filter(r=>r.status==='completed').length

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

 async function verifyAndComplete(req:TechnicianRequest){
  if(checkingId||mode!=='technician')return
  setCheckingId(req.id)
  const captured=await captureCurrentLocation()
  setCheckingId(null)
  if(!captured.ok){
   if(requireAndroidApp&&!nativeActive){
    setAttempts(prev=>({...prev,[req.id]:{
     message:tr('प्रशासनले Android एपबाट मात्र कार्य सम्पन्न गर्न अनुमति दिएको छ। कृपया Rupa Android एप खोल्नुहोस्।','Administration requires the Rupa Android App (OS-level mock check) to complete visits.'),
     blockedBySecurity:true
    }}))
    return
   }
   setAttempts(prev=>({...prev,[req.id]:{message:geolocationErrorMessage(captured.reason,lang)}}))
   return
  }
  const result=completeTechnicianRequest(req,activeUserId,captured.point,new Date().toISOString(),{
   permittedRadiusMeters:currentRadius,
   integrity:captured.point.integrity,
   priorCompletions:state.technicianRequests||[],
   requireAndroidApp
  })
  if(!result.ok){
   if(result.reason==='mock_location_detected'&&result.integrity){
    recordSecurityAlert(req,result.integrity,captured.point)
    const reasonsText=result.integrity.flags.map(f=>integrityFlagLabel(f,lang)).join(' · ')
    setAttempts(prev=>({...prev,[req.id]:{
     point:captured.point,
     integrity:result.integrity,
     blockedBySecurity:true,
     message:tr(
      `नक्कली स्थान (Fake GPS) रोकियो! ${reasonsText}। Developer Options बाट Mock Location बन्द नगरी सम्पन्न गर्न मिल्दैन। यो प्रयास प्रशासनमा रेकर्ड भयो।`,
      `Fake / mock GPS blocked! ${reasonsText}. Disable mock locations in Android Developer Options to mark work completed. This attempt has been reported to administration.`
     )
    }}))
    setMapOverrides(prev=>({...prev,[req.id]:true}))
    return
   }
   if(result.reason==='android_app_required'){
    setAttempts(prev=>({...prev,[req.id]:{
     point:captured.point,
     integrity:result.integrity,
     blockedBySecurity:true,
     message:tr(
      'प्रशासनले Android एप (OS-level mock location जाँच) अनिवार्य गरेको छ। कृपया वेब ब्राउजरको सट्टा Android एपबाट सम्पन्न चिन्ह लगाउनुहोस्।',
      'Administration requires the Android App wrapper (OS-level mock detection). Open this call in the Rupa Android App to mark it completed.'
     )
    }}))
    return
   }
   const dist=result.check?.distanceMeters
   const allowedRadius=result.check?.permittedRadiusMeters??currentRadius
   const message=result.reason==='out_of_range'&&dist!=null
    ?tr(
     `स्थान मिलेन! तपाईं निवेदकको घरबाट ${formatDistance(dist,'ne')} टाढा हुनुहुन्छ (अनुमति दायरा ${allowedRadius} मि.)।`,
     `Location mismatch! You are ${formatDistance(dist,'en')} away from the applicant's house (permitted range ${allowedRadius} m).`
    )
    :tr('स्थान प्रमाणित गर्न सकिएन।','Could not verify location.')
   setAttempts(prev=>({...prev,[req.id]:{point:captured.point,integrity:result.integrity,message,check:result.check}}))
   setMapOverrides(prev=>({...prev,[req.id]:true}))
   return
  }
  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(item=>item.id===req.id?result.request:item)
  }))
  setAttempts(prev=>{const next={...prev};delete next[req.id];return next})
  setNoteErrors(prev=>{const next={...prev};delete next[req.id];return next})
  const distText=formatDistance(result.check.distanceMeters??0,lang)
  notify(isFlaggedCompletion(result.request)
   ?tr(`सम्पन्न भयो (${distText}), तर शंकास्पद गतिविधि प्रशासन जाँचका लागि चिन्ह लगाइयो।`,`Completed (${distText}), flagged for administration review due to location anomaly.`)
   :tr(`स्थान प्रमाणित भयो (${distText})। अनुरोध सम्पन्न चिन्ह लगाइयो।`,`Location verified (${distText}). Request marked as completed.`))
 }

 function completeWithProblem(req:TechnicianRequest){
  const attempt=attempts[req.id]
  if(!attempt||attempt.blockedBySecurity||mode!=='technician')return
  const note=(problemNotes[req.id]||'').trim()
  if(!note){
   setNoteErrors(prev=>({...prev,[req.id]:tr('कृपया समस्याको कारण छान्नुहोस् वा लेख्नुहोस्।','Please select or enter the reason for the location problem.')}))
   return
  }
  const result=completeTechnicianRequest(req,activeUserId,attempt.point??null,new Date().toISOString(),{
   permittedRadiusMeters:currentRadius,
   allowProblemOverride:true,
   problemNote:note,
   integrity:attempt.point?.integrity,
   priorCompletions:state.technicianRequests||[],
   requireAndroidApp
  })
  if(!result.ok){
   setNoteErrors(prev=>({...prev,[req.id]:result.reason==='mock_location_detected'
    ?tr('नक्कली GPS प्रयोग गर्दा समस्या विकल्प मान्य हुँदैन।','Problem override is not allowed when mock GPS is detected.')
    :tr('अनुरोध सम्पन्न गर्न सकिएन।','Could not complete request.')}))
   return
  }
  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(item=>item.id===req.id?result.request:item)
  }))
  setAttempts(prev=>{const next={...prev};delete next[req.id];return next})
  setProblemNotes(prev=>{const next={...prev};delete next[req.id];return next})
  setNoteErrors(prev=>{const next={...prev};delete next[req.id];return next})
  notify(tr(
   'सम्पन्न स्वीकार गरियो। तपाईंले सम्पन्न गरेको स्थान प्रशासनले हेर्न सक्नेछ।',
   'Marked completed. Your completion location has been saved for administration review.'
  ))
 }

 return <section className="panel call-queue-panel">
  <div className="row-between">
   <h2><PhoneCall size={20}/> {tr('किसानका प्राविधिक अनुरोध','Farmer technician calls')} {pendingCount>0&&<span className="follow-up-count">{pendingCount}</span>} {mode==='admin'&&flaggedCount>0&&<span className="flagged-pill">{flaggedCount} {tr('स्थान फरक','flagged')}</span>}</h2>
   <div className="inline-actions">
    <small className={nativeActive?'os-badge os-native':'os-badge os-web'}>
     <Smartphone size={14}/> {nativeActive?tr('Android OS नक्कली GPS जाँच सक्रिय','Android OS mock check active'):tr('वेब ब्राउजर (Android एप बाहिर)','Web browser (no OS mock check)')}
    </small>
    <small className="range-pill"><MapPin size={14}/> {tr(`घर क्षेत्र दायरा: ${currentRadius} मि.`,`House area range: ${currentRadius} m`)}</small>
   </div>
  </div>
  <div className="chips">
   <button type="button" className={tab==='pending'?'chip chosen':'chip'} onClick={()=>setTab('pending')}>{tr('बाँकी','Pending')} ({pendingCount})</button>
   <button type="button" className={tab==='flagged'?'chip chosen':'chip'} onClick={()=>setTab('flagged')}>{tr('स्थान फरक / जाँच','Flagged / mismatch')} ({flaggedCount})</button>
   <button type="button" className={tab==='completed'?'chip chosen':'chip'} onClick={()=>setTab('completed')}>{tr('सम्पन्न','Completed')} ({completedCount})</button>
   <button type="button" className={tab==='all'?'chip chosen':'chip'} onClick={()=>setTab('all')}>{t('all')} ({allRequests.length})</button>
   {mode==='technician'&&user?.wards.length?<button type="button" className={onlyMyWards?'chip chosen':'chip'} onClick={()=>setOnlyMyWards(v=>!v)}>
    {tr('मेरा वडा मात्र','My wards only')}
   </button>:null}
  </div>
  {!visible.length&&<p>{tab==='pending'?tr('अहिले कुनै बाँकी अनुरोध छैन।','No pending technician calls right now.'):tab==='flagged'?tr('कुनै शंकास्पद वा स्थान फरक भएको अनुरोध छैन।','No flagged or location-mismatch completions recorded.'):tr('कुनै अनुरोध अभिलेख छैन।','No technician calls found.')}</p>}
  <div className="follow-up-list">
   {visible.map(req=>{
    const farmer=farmerMap.get(req.farmerId)
    const completedBy=state.users.find(u=>u.id===req.completedByUserId)
    const attempt=attempts[req.id]
    const flagged=isFlaggedCompletion(req)
    const defaultShowMap=mode==='admin'&&flagged
    const showMap=mapOverrides[req.id]??defaultShowMap
    const radius=req.status==='completed'?req.permittedRadiusMeters:currentRadius
    const integrityFlags=(req.completionIntegrity?.flags||[]).filter(f=>f!=='web_fallback_unverified_os')
    const secondary=req.status==='completed'&&req.completionLocation
     ?{
      lat:req.completionLocation.lat,
      lng:req.completionLocation.lng,
      label:flagged
       ?tr('प्राविधिकले सम्पन्न गरेको स्थान (प्रशासन जाँच)','Answered / marked completed here (admin review)')
       :tr('प्राविधिक प्रमाणित स्थान','Technician verified location'),
      matched:!flagged
     }
     :attempt?.point
     ?{lat:attempt.point.lat,lng:attempt.point.lng,label:attempt.blockedBySecurity?tr('नक्कली / रोकिएको स्थान','Blocked / spoofed location'):tr('प्राविधिकको हालको स्थान (दायरा बाहिर)','Technician current location (out of range)'),matched:false}
     :null
    return <article className={'follow-up-card request-card'+(flagged?' request-card-flagged':'')} key={req.id}>
     <div className="row-between">
      <div>
       <b>{displayName(farmer,lang)}</b>
       <small className="block">
        {farmer?`${wardLabel(farmer.ward,lang)}${farmer.tole?` · ${farmer.tole}`:''}`:'—'}
        {farmer?.phone?<> · <a className="phone-link" href={`tel:${farmer.phone}`}>{farmer.phone}</a></>:null}
       </small>
      </div>
      <span className={'status '+(req.status==='completed'?(flagged?'rejected':'approved'):'pending')}>
       {req.status==='completed'?(flagged?tr('सम्पन्न · प्रशासन जाँच','Completed · Flagged'):tr('सम्पन्न','Completed')):tr('बाँकी','Pending')}
      </span>
     </div>
     <p>
      <b>{t(req.serviceType)}</b>
      {req.animalTag?` · ${req.animalTag}`:''}
      {' · '}<small>{req.requestedDate} {new Date(req.requestedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small>
     </p>
     {req.notes&&<p>{req.notes}</p>}
     <p className="location-meta">
      <MapPin size={15}/> {tr('निवेदकको स्थान','Applicant location')}: {formatCoordinates(req.applicantLocation)}
      {req.applicantLocation.accuracy!==null&&` (±${Math.round(req.applicantLocation.accuracy)} m)`}
      {' · '}{tr(`अनुमति दायरा ${radius} मि.`,`Allowed within ${radius} m`)}
     </p>

     {req.status==='pending'&&mode==='technician'&&<div className="tick-complete-area">
      <button
       type="button"
       role="checkbox"
       aria-checked={false}
       className="verify-tick-btn"
       disabled={checkingId===req.id}
       onClick={()=>void verifyAndComplete(req)}
      >
       <Square size={21}/>
       <span>{checkingId===req.id?tr('GPS स्थान र सुरक्षा जाँच हुँदैछ…','Checking live GPS & integrity…'):tr('सम्पन्न चिन्ह लगाउनुहोस् (स्थान प्रमाणित)','Tick as completed (verify location)')}</span>
      </button>
      {onOpenService&&<button type="button" className="secondary compact" onClick={()=>onOpenService(req)}>
       <ClipboardPlus size={16}/> {tr('सेवा फारम खोल्नुहोस्','Open service form')}
      </button>}
     </div>}

     {attempt&&req.status==='pending'&&attempt.blockedBySecurity&&<div className="security-alert-box" role="alert">
      <div className="location-mismatch">
       <ShieldBan size={20}/>
       <div>
        <strong>{attempt.message}</strong>
        {attempt.point&&<small className="block">
         {tr('पठाइएको स्थान','Reported GPS')}: {formatCoordinates(attempt.point)}
        </small>}
       </div>
      </div>
      <div className="inline-actions">
       <button type="button" className="secondary compact" disabled={checkingId===req.id} onClick={()=>void verifyAndComplete(req)}>
        <LocateFixed size={15}/> {tr('पुनः जाँच गर्नुहोस्','Check again')}
       </button>
      </div>
     </div>}

     {attempt&&req.status==='pending'&&!attempt.blockedBySecurity&&<div className="problem-override-box" role="alert">
      <div className="location-mismatch">
       <ShieldAlert size={18}/>
       <div>
        <strong>{attempt.message}</strong>
        {attempt.point&&<small className="block">
         {tr('तपाईंको हालको स्थान','Your current GPS')}: {formatCoordinates(attempt.point)}
         {attempt.point.accuracy!==null&&` (±${Math.round(attempt.point.accuracy)} m)`}
        </small>}
       </div>
      </div>
      <p className="chart-caption">
       {tr(
        'कुनै समस्या परेको छ भने कारण लेखेर अझै सम्पन्न चिन्ह लगाउन सक्नुहुन्छ। तपाईंले सम्पन्न गरेको स्थान प्रशासनले हेर्न सक्नेछ।',
        'If a problem occurred, you can still mark this work completed with a reason. Administration will see the exact location from where you marked it completed.'
       )}
      </p>
      <div className="chips">
       {LOCATION_PROBLEM_REASONS.map(([ne,en])=>{
        const label=lang==='ne'?ne:en
        const selected=(problemNotes[req.id]||'')===label
        return <button
         type="button"
         key={en}
         className={selected?'chip chosen':'chip'}
         onClick={()=>{setProblemNotes(p=>({...p,[req.id]:label}));setNoteErrors(e=>({...e,[req.id]:''}))}}
        >{label}</button>
       })}
      </div>
      <label>
       {tr('समस्याको कारण','Problem reason')}
       <input
        value={problemNotes[req.id]||''}
        onChange={e=>{setProblemNotes(p=>({...p,[req.id]:e.target.value}));setNoteErrors(err=>({...err,[req.id]:''}))}}
        placeholder={tr('किन स्थान मिलेन वा के समस्या भयो लेख्नुहोस्','Explain why the location did not match or what problem occurred')}
       />
      </label>
      {noteErrors[req.id]&&<p className="reason">{noteErrors[req.id]}</p>}
      <div className="inline-actions">
       <button type="button" className="warning-btn" onClick={()=>completeWithProblem(req)}>
        <TriangleAlert size={17}/> {tr('समस्यासहित सम्पन्न स्वीकार गर्नुहोस् (स्थान प्रशासनमा जान्छ)','Accept as completed (send location to admin)')}
       </button>
       <button type="button" className="secondary compact" disabled={checkingId===req.id} onClick={()=>void verifyAndComplete(req)}>
        <LocateFixed size={15}/> {tr('GPS पुनः जाँच','Retry GPS')}
       </button>
      </div>
     </div>}

     {req.status==='completed'&&!flagged&&<div className="verified-complete-box">
      <div className="verified-note">
       <SquareCheck size={19}/>
       <span>
        {tr('स्थान प्रमाणित भई सम्पन्न भयो','Completed with verified location')}
        {req.completionDistanceMeters!=null&&` · ${formatDistance(req.completionDistanceMeters,lang)} / ${req.permittedRadiusMeters} m`}
       </span>
      </div>
      <small className="block">
       {tr('प्राविधिक','Technician')}: {displayName(completedBy,lang)}
       {req.completedAt&&` · ${new Date(req.completedAt).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}`}
       {req.completionIntegrity&&` · ${locationSourceLabel(req.completionIntegrity.source,lang)}`}
      </small>
      {req.completionLocation&&<small className="block">
       {tr('सम्पन्न गरिएको स्थान','Completed from')}: {formatCoordinates(req.completionLocation)}
       {req.completionLocation.accuracy!==null&&` (±${Math.round(req.completionLocation.accuracy)} m)`}
      </small>}
      {!req.linkedLogId&&mode==='technician'&&onOpenService&&<button type="button" className="secondary compact" onClick={()=>onOpenService(req)}>
       <ClipboardPlus size={15}/> {tr('सेवा अभिलेख दर्ता गर्नुहोस्','Record service log')}
      </button>}
     </div>}

     {req.status==='completed'&&flagged&&<div className="flagged-complete-box">
      <div className="flagged-note">
       <TriangleAlert size={19}/>
       <span>
        {req.completionLocationStatus==='gps_unavailable_override'
         ?tr('GPS बिना समस्यासहित सम्पन्न (प्रशासन जाँच)','Completed with GPS problem (admin review)')
         :req.completionLocationStatus==='out_of_range_override'
         ?tr(
          `घर क्षेत्र बाहिरबाट सम्पन्न (${req.completionDistanceMeters!=null?formatDistance(req.completionDistanceMeters,'ne'):'—'} / ${req.permittedRadiusMeters} मि.)`,
          `Completed outside house area (${req.completionDistanceMeters!=null?formatDistance(req.completionDistanceMeters,'en'):'—'} / ${req.permittedRadiusMeters} m)`
         )
         :tr('शंकास्पद स्थान गतिविधि (प्रशासन जाँच)','Suspicious location activity (admin review)')}
       </span>
      </div>
      <small className="block">
       {tr('प्राविधिक','Technician')}: {displayName(completedBy,lang)}
       {req.completedAt&&` · ${new Date(req.completedAt).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}`}
       {req.completionIntegrity&&` · ${locationSourceLabel(req.completionIntegrity.source,lang)}`}
      </small>
      {req.completionLocation?<p className="answered-location">
       <MapPin size={15}/> <b>{tr('सम्पन्न चिन्ह लगाइएको स्थान','Location answered / marked completed')}:</b> {formatCoordinates(req.completionLocation)}
       {req.completionLocation.accuracy!==null&&` (±${Math.round(req.completionLocation.accuracy)} m)`}
      </p>:<p className="answered-location">
       <MapPin size={15}/> {tr('सम्पन्न गर्दा GPS उपलब्ध थिएन।','No GPS coordinates were available when marked completed.')}
      </p>}
      {integrityFlags.length>0&&<p className="problem-note-line">
       <b>{tr('सुरक्षा संकेत','Integrity alerts')}:</b> {integrityFlags.map(f=>integrityFlagLabel(f,lang)).join(' · ')}
       {req.completionIntegrity?.travelSpeedKmh?` (${req.completionIntegrity.travelSpeedKmh} km/h)`:''}
      </p>}
      {req.completionProblemNote&&<p className="problem-note-line">
       <b>{tr('समस्याको कारण','Problem note')}:</b> {req.completionProblemNote}
      </p>}
      {!req.linkedLogId&&mode==='technician'&&onOpenService&&<button type="button" className="secondary compact" onClick={()=>onOpenService(req)}>
       <ClipboardPlus size={15}/> {tr('सेवा अभिलेख दर्ता गर्नुहोस्','Record service log')}
      </button>}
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
      primaryLabel={tr('निवेदकको घर/गोठ','Applicant house/farm')}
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
