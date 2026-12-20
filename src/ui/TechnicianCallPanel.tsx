import {useState,type FormEvent} from 'react'
import {CircleCheck,CircleX,ClipboardPlus,LocateFixed,MapPin,PhoneCall,ShieldAlert,ShieldCheck,Square,SquareCheck} from 'lucide-react'
import {localDate,serviceTypes,wardLabel,type ServiceType} from '../data/records'
import {captureCurrentLocation,geolocationErrorMessage} from '../lib/geolocation'
import {
 clampHouseRadius,
 completeTechnicianRequest,
 createTechnicianRequest,
 formatCoordinates,
 formatDistance,
 type GeoPoint,
 type LocationCheckResult,
 type TechnicianRequest
} from '../lib/technicianRequests'
import {MapPreview} from '../components/MapPreview'
import {useApp,displayName,id} from './store'

export function FarmerCallPanel({farmerId}:{farmerId:string}){
 const {state,setState,activeUserId,t,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const permittedRadius=clampHouseRadius(state.houseAreaRadiusMeters)
 const [serviceType,setServiceType]=useState<ServiceType>('treatment')
 const [animalTag,setAnimalTag]=useState('')
 const [notes,setNotes]=useState('')
 const [location,setLocation]=useState<GeoPoint|null>(null)
 const [locating,setLocating]=useState(false)
 const [submitting,setSubmitting]=useState(false)
 const [error,setError]=useState('')
 const [openMapId,setOpenMapId]=useState<string|null>(null)

 const myRequests=(state.technicianRequests||[])
  .filter(r=>r.farmerId===farmerId)
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))

 async function grabLocation():Promise<GeoPoint|null>{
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
    `अनुरोध पठाउँदा तपाईंको घर/गोठको GPS स्थान सुरक्षित हुन्छ। प्राविधिकले सम्पन्न चिन्ह लगाउँदा यही स्थानको ${permittedRadius} मि. (घर क्षेत्र) भित्र हुनुपर्छ।`,
    `Your house/farm GPS coordinates are saved with this call. The technician must be within ${permittedRadius} m (house area) of this location to tick it as completed.`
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
     return <article className="follow-up-card request-card" key={req.id}>
      <div className="row-between">
       <b>{t(req.serviceType)}{req.animalTag?` · ${req.animalTag}`:''}</b>
       <span className={'status '+(req.status==='completed'?'approved':req.status==='cancelled'?'rejected':'pending')}>
        {req.status==='completed'?tr('सम्पन्न · प्रमाणित','Completed · Verified'):req.status==='cancelled'?tr('रद्द','Cancelled'):tr('प्रतीक्षामा','Waiting')}
       </span>
      </div>
      <p><small>{req.requestedDate} · {new Date(req.requestedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></p>
      {req.notes&&<p>{req.notes}</p>}
      <p className="location-meta">
       <MapPin size={15}/> {formatCoordinates(req.applicantLocation)} · {tr(`दायरा ${req.permittedRadiusMeters} मि.`,`Range ${req.permittedRadiusMeters} m`)}
      </p>
      {req.status==='completed'&&<p className="verified-note">
       <CircleCheck size={16}/> {tr('प्राविधिक','Technician')}: {displayName(tech,lang)}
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
        label:tr('प्राविधिक प्रमाणित स्थान','Technician verified location'),
        matched:true
       }:null}
       height={200}
      />}
     </article>
    })}
   </div>
  </div>}
 </section>
}

interface FailedAttempt {
 point?:GeoPoint
 message:string
 check?:LocationCheckResult
}

export function TechnicianCallsQueue({mode,onOpenService}:{mode:'technician'|'admin';onOpenService?:(request:TechnicianRequest)=>void}){
 const {state,setState,activeUserId,t,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const user=state.users.find(u=>u.id===activeUserId)
 const currentRadius=clampHouseRadius(state.houseAreaRadiusMeters)
 const [tab,setTab]=useState<'pending'|'completed'|'all'>('pending')
 const [onlyMyWards,setOnlyMyWards]=useState(false)
 const [checkingId,setCheckingId]=useState<string|null>(null)
 const [attempts,setAttempts]=useState<Record<string,FailedAttempt>>({})
 const [openMaps,setOpenMaps]=useState<Record<string,boolean>>({})

 const allRequests=(state.technicianRequests||[]).filter(r=>r.status!=='cancelled')
 const farmerMap=new Map(state.farmers.map(f=>[f.id,f]))
 const inMyWards=(r:TechnicianRequest)=>{
  if(mode!=='technician'||!user?.wards.length)return true
  const f=farmerMap.get(r.farmerId)
  return f?user.wards.includes(f.ward):true
 }

 const sorted=allRequests.slice().sort((a,b)=>{
  if(a.status!==b.status)return a.status==='pending'?-1:1
  const aMine=inMyWards(a)?0:1,bMine=inMyWards(b)?0:1
  if(aMine!==bMine)return aMine-bMine
  return b.requestedAt.localeCompare(a.requestedAt)
 })

 const visible=sorted.filter(r=>(tab==='all'||r.status===tab)&&(!onlyMyWards||inMyWards(r)))
 const pendingCount=allRequests.filter(r=>r.status==='pending').length
 const completedCount=allRequests.filter(r=>r.status==='completed').length

 async function verifyAndComplete(req:TechnicianRequest){
  if(checkingId||mode!=='technician')return
  setCheckingId(req.id)
  const captured=await captureCurrentLocation()
  setCheckingId(null)
  if(!captured.ok){
   setAttempts(prev=>({...prev,[req.id]:{message:geolocationErrorMessage(captured.reason,lang)}}))
   return
  }
  const result=completeTechnicianRequest(req,activeUserId,captured.point,new Date().toISOString(),{
   permittedRadiusMeters:currentRadius
  })
  if(!result.ok){
   const dist=result.check?.distanceMeters
   const allowedRadius=result.check?.permittedRadiusMeters??currentRadius
   const message=result.reason==='out_of_range'&&dist!=null
    ?tr(
     `स्थान मिलेन! तपाईं निवेदकको घरबाट ${formatDistance(dist,'ne')} टाढा हुनुहुन्छ। सम्पन्न चिन्ह लगाउन घर क्षेत्रको ${allowedRadius} मि. भित्र पुग्नुपर्छ।`,
     `Location mismatch! You are ${formatDistance(dist,'en')} away from the applicant's house. Move within ${allowedRadius} m (house area) to mark completed.`
    )
    :tr('स्थान प्रमाणित गर्न सकिएन। पुनः प्रयास गर्नुहोस्।','Could not verify location. Please try again.')
   setAttempts(prev=>({...prev,[req.id]:{point:captured.point,message,check:result.check}}))
   setOpenMaps(prev=>({...prev,[req.id]:true}))
   return
  }
  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(item=>item.id===req.id?result.request:item)
  }))
  setAttempts(prev=>{const next={...prev};delete next[req.id];return next})
  const distText=formatDistance(result.check.distanceMeters??0,lang)
  notify(tr(
   `स्थान प्रमाणित भयो (${distText})। अनुरोध सम्पन्न चिन्ह लगाइयो।`,
   `Location verified (${distText}). Request marked as completed.`
  ))
 }

 return <section className="panel call-queue-panel">
  <div className="row-between">
   <h2><PhoneCall size={20}/> {tr('किसानका प्राविधिक अनुरोध','Farmer technician calls')} {pendingCount>0&&<span className="follow-up-count">{pendingCount}</span>}</h2>
   <small className="range-pill"><MapPin size={14}/> {tr(`घर क्षेत्र दायरा: ${currentRadius} मि.`,`House area range: ${currentRadius} m`)}</small>
  </div>
  <div className="chips">
   <button type="button" className={tab==='pending'?'chip chosen':'chip'} onClick={()=>setTab('pending')}>{tr('बाँकी','Pending')} ({pendingCount})</button>
   <button type="button" className={tab==='completed'?'chip chosen':'chip'} onClick={()=>setTab('completed')}>{tr('सम्पन्न','Completed')} ({completedCount})</button>
   <button type="button" className={tab==='all'?'chip chosen':'chip'} onClick={()=>setTab('all')}>{t('all')} ({allRequests.length})</button>
   {mode==='technician'&&user?.wards.length?<button type="button" className={onlyMyWards?'chip chosen':'chip'} onClick={()=>setOnlyMyWards(v=>!v)}>
    {tr('मेरा वडा मात्र','My wards only')}
   </button>:null}
  </div>
  {!visible.length&&<p>{tab==='pending'?tr('अहिले कुनै बाँकी अनुरोध छैन।','No pending technician calls right now.'):tr('कुनै अनुरोध अभिलेख छैन।','No technician calls found.')}</p>}
  <div className="follow-up-list">
   {visible.map(req=>{
    const farmer=farmerMap.get(req.farmerId)
    const completedBy=state.users.find(u=>u.id===req.completedByUserId)
    const attempt=attempts[req.id]
    const showMap=!!openMaps[req.id]
    const radius=req.status==='completed'?req.permittedRadiusMeters:currentRadius
    const secondary=req.status==='completed'&&req.completionLocation
     ?{lat:req.completionLocation.lat,lng:req.completionLocation.lng,label:tr('प्राविधिक प्रमाणित स्थान','Technician verified location'),matched:true}
     :attempt?.point
     ?{lat:attempt.point.lat,lng:attempt.point.lng,label:tr('प्राविधिकको हालको स्थान (दायरा बाहिर)','Technician current location (out of range)'),matched:false}
     :null
    return <article className="follow-up-card request-card" key={req.id}>
     <div className="row-between">
      <div>
       <b>{displayName(farmer,lang)}</b>
       <small className="block">
        {farmer?`${wardLabel(farmer.ward,lang)}${farmer.tole?` · ${farmer.tole}`:''}`:'—'}
        {farmer?.phone?<> · <a className="phone-link" href={`tel:${farmer.phone}`}>{farmer.phone}</a></>:null}
       </small>
      </div>
      <span className={'status '+(req.status==='completed'?'approved':'pending')}>
       {req.status==='completed'?tr('सम्पन्न','Completed'):tr('बाँकी','Pending')}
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
       <span>{checkingId===req.id?tr('GPS स्थान मिलान जाँच हुँदैछ…','Checking live GPS match…'):tr('सम्पन्न चिन्ह लगाउनुहोस् (स्थान प्रमाणित)','Tick as completed (verify location)')}</span>
      </button>
      {onOpenService&&<button type="button" className="secondary compact" onClick={()=>onOpenService(req)}>
       <ClipboardPlus size={16}/> {tr('सेवा फारम खोल्नुहोस्','Open service form')}
      </button>}
     </div>}

     {attempt&&<div className="reason location-mismatch" role="alert">
      <ShieldAlert size={18}/>
      <div>
       <strong>{attempt.message}</strong>
       {attempt.point&&<small className="block">
        {tr('तपाईंको हालको स्थान','Your current GPS')}: {formatCoordinates(attempt.point)}
        {attempt.point.accuracy!==null&&` (±${Math.round(attempt.point.accuracy)} m)`}
       </small>}
      </div>
     </div>}

     {req.status==='completed'&&<div className="verified-complete-box">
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
      </small>
      {!req.linkedLogId&&mode==='technician'&&onOpenService&&<button type="button" className="secondary compact" onClick={()=>onOpenService(req)}>
       <ClipboardPlus size={15}/> {tr('सेवा अभिलेख दर्ता गर्नुहोस्','Record service log')}
      </button>}
     </div>}

     <div className="inline-actions">
      <button type="button" className="text-button" onClick={()=>setOpenMaps(prev=>({...prev,[req.id]:!prev[req.id]}))}>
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
