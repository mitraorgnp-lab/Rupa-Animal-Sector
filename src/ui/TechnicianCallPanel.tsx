import {useEffect,useRef,useState,type FormEvent} from 'react'
import {BellRing,Camera,Check,CircleCheck,CircleX,History,Lock,MapPin,PhoneCall,RotateCcw,ShieldAlert,ShieldBan,SquareCheck,TriangleAlert,UserCheck,UserRound,X} from 'lucide-react'
import {localDate,serviceTypes,wardLabel,type AnimalSpecies,type Farmer,type Log,type ServiceType} from '../data/records'
import {estimateAiDates} from '../lib/aiDates'
import {animalDisplayLabel,normalizeCustomAnimalName} from '../lib/farmerLivestock'
import {FarmerAnimalHistoryModal} from './FarmerAnimalHistoryModal'
import {VoiceDictationControl} from './VoiceDictationControl'
import {ServicePhoto} from './ServicePhoto'
import {compressImage,estimateDataUrlBytes,formatPhotoSizeKb} from '../lib/imageCompress'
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
 buildTelHref,
 cleanRequestDisplayNote,
 completeTechnicianRequest,
 createTechnicianRequest,
 formatDistance,
 isApprovedRequest,
 isFlaggedCompletion,
 isPendingAdminApproval,
 isRejectedRequest,
 partitionAdminRequests,
 partitionTechnicianCompletedRequests,
 resubmitRejectedRequest,
 reviewCompletedRequest,
 sortRequestsFifo,
 tryAcceptRequestAtomic,
 validateFarmerCallForm,
 type TechnicianRequest
} from '../lib/technicianRequests'
import {MapPreview} from '../components/MapPreview'
import {isActiveTodayWardRequest,isWithinTechnicianLogRetention,requestCompletionDate} from '../lib/technicianRetention'
import {useApp,displayName,id} from './store'
import {TechnicianAlertControls} from './TechnicianWardAlerts'
import {useLocalToday} from './useLocalToday'

export const LOCATION_PROBLEM_REASONS:[string,string][]=[
 ['जीपीएस सिग्नल कमजोर / गोठभित्र','Weak GPS signal / indoors'],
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

function requestSpeciesLabel(sp:AnimalSpecies|undefined,lang:'ne'|'en'){
 const found=SPECIES_OPTIONS.find(([k])=>k===sp)
 return found?(lang==='ne'?found[1]:found[2]):''
}

export function FarmerRequestHistory({farmerId,embedded=false}:{farmerId:string;embedded?:boolean}){
 const {state,setState,t,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const myRequests=(state.technicianRequests||[])
  .filter(r=>r.farmerId===farmerId)
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))
 if(!myRequests.length)return null
 function cancelRequest(requestId:string){
  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(r=>r.id===requestId&&r.status==='pending'?{...r,status:'cancelled' as const}:r)
  }))
  notify(tr('अनुरोध रद्द गरियो।','Request cancelled.'))
 }
 const content=<div className="request-history">
  <h3>{tr('मेरा प्राविधिक अनुरोधहरू','My technician requests')}</h3>
  <div className="follow-up-list request-list-compact">
   {myRequests.map(req=>{
    const tech=state.users.find(u=>u.id===(req.completedByUserId||req.acceptedByUserId))
    const techName=tech?displayName(tech,lang):(req.completedByName||req.acceptedByName||'')
    const techPhone=req.completedByPhone||req.acceptedByPhone||tech?.phone||''
    const techTel=buildTelHref(techPhone)
    const displayNote=cleanRequestDisplayNote(req.notes,[t(req.serviceType)])
    const approved=isApprovedRequest(req)
    const rejected=req.status==='completed'&&req.approvalStatus==='rejected'
    const badgeClass=req.status==='cancelled'||rejected?'rejected':approved?'approved':'pending'
    const badgeText=req.status==='cancelled'
     ?tr('रद्द','Cancelled')
     :req.status==='pending'
     ?tr('प्रतीक्षामा','Waiting')
     :req.status==='accepted'
     ?tr('प्राविधिक तोकियो','Assigned')
     :approved
     ?tr('स्वीकृत','Approved')
     :rejected
     ?tr('अस्वीकृत','Rejected')
     :tr('जाँचमा','Pending review')
    const timeStr=new Date(req.requestedAt).toLocaleTimeString(lang==='ne'?'ne-NP':'en-GB',{hour:'2-digit',minute:'2-digit'})
    return <article className="follow-up-card request-card request-card-compact" key={req.id}>
     <div className="req-compact-head">
      <b className="req-compact-title">{t(req.serviceType)}{req.animalSpecies?` · ${(()=>{const matched=req.animalTag?farmer?.animalDetails?.find(a=>a.tag===req.animalTag):undefined;return matched?animalDisplayLabel(matched,lang):requestSpeciesLabel(req.animalSpecies,lang)})()}`:''}{req.animalTag?` · ${req.animalTag}`:''}</b>
      <span className={'status '+badgeClass}>{badgeText}</span>
     </div>
     <div className="req-compact-meta">
      <small>{req.requestedDate} · {timeStr}</small>
      {req.status==='pending'&&<button type="button" className="text-button req-cancel-btn" onClick={()=>cancelRequest(req.id)}>
       <CircleX size={13}/> {tr('रद्द','Cancel')}
      </button>}
     </div>
     {displayNote&&<p className="req-compact-note">{displayNote}</p>}
     {(req.status==='accepted'||req.status==='completed')&&(techName||techPhone)&&<div className="req-contact-row">
      <span className="req-contact-name"><UserCheck size={14}/> {techName||tr('प्राविधिक','Technician')}</span>
      {techTel&&<a className="call-action-pill" href={techTel} aria-label={tr(`प्राविधिकलाई फोन गर्नुहोस् ${techPhone}`,`Call technician ${techPhone}`)}>
       <PhoneCall size={13}/> <span>{techPhone}</span>
      </a>}
     </div>}
     {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('कैफियत','Note')}:</b> {req.adminReviewNote}</p>}
    </article>
   })}
  </div>
 </div>
 return embedded?content:<section className="panel request-history-panel">{content}</section>
}

export function FarmerCallPanel({farmerId,initialServiceType,initialAnimalSpecies,initialCustomAnimalName,hideServiceChoices=false,hideSpeciesChoices=false,hideRequestHistory=false,onSubmitted}:{farmerId:string;initialServiceType?:ServiceType;initialAnimalSpecies?:AnimalSpecies;initialCustomAnimalName?:string;hideServiceChoices?:boolean;hideSpeciesChoices?:boolean;hideRequestHistory?:boolean;onSubmitted?:()=>void}){
 const {state,setState,activeUserId,t,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const [serviceType,setServiceType]=useState<ServiceType>(initialServiceType||'treatment')
 const [animalSpecies,setAnimalSpecies]=useState<AnimalSpecies>(initialAnimalSpecies||'cow')
 const [customAnimalName,setCustomAnimalName]=useState(initialCustomAnimalName||'')
 const [animalTag,setAnimalTag]=useState('')
 const [animalSource,setAnimalSource]=useState<'registered'|'temporary'>('temporary')
 const [selectedIssue,setSelectedIssue]=useState('')
 const [extraNote,setExtraNote]=useState('')
 const [submitting,setSubmitting]=useState(false)
 const [error,setError]=useState('')

 useEffect(()=>{
  if(initialServiceType){
   setServiceType(initialServiceType)
   setSelectedIssue('')
   setError('')
  }
 },[initialServiceType])
 useEffect(()=>{
  if(initialAnimalSpecies)setAnimalSpecies(initialAnimalSpecies)
  setCustomAnimalName(initialCustomAnimalName||'')
  setAnimalTag('')
  setAnimalSource('temporary')
  setError('')
 },[initialAnimalSpecies,initialCustomAnimalName])

 const issueOptions:Record<ServiceType,{ne:string;en:string}[]>={
  ai:[{ne:'कृत्रिम गर्भाधान गराउनु छ',en:'Artificial insemination needed'},{ne:'गर्भाधानबारे सल्लाह चाहियो',en:'Need breeding advice'}],
  pd:[{ne:'गर्भ जाँच गराउनु छ',en:'Pregnancy check needed'},{ne:'गर्भ अवस्था थाहा छैन',en:'Unsure about pregnancy'}],
  vaccination:[{ne:'नियमित खोप',en:'Routine vaccination'},{ne:'खोप छुटेको छ',en:'Missed vaccination'},{ne:'खोप तालिका चाहियो',en:'Need a vaccination schedule'}],
  treatment:[{ne:'ज्वरो / शरीर तातो',en:'Fever / feels hot'},{ne:'घाँस-दाना खान छोड्यो',en:'Not eating feed'},{ne:'पखाला / पेट समस्या',en:'Diarrhoea / stomach issue'},{ne:'घाउ / चोटपटक',en:'Wound / injury'},{ne:'कमजोरी / उठ्न नसक्ने',en:'Weakness / unable to stand'},{ne:'सास फेर्न गाह्रो',en:'Breathing difficulty'},{ne:'अन्य समस्या',en:'Other problem'}],
  other:[{ne:'पशु दर्ता / पहिचान',en:'Animal registration / identification'},{ne:'आहार तथा पोषण',en:'Feed and nutrition'},{ne:'पालनपोषण सल्लाह',en:'Animal care advice'},{ne:'अन्य जानकारी',en:'Other information'}]
 }
 const chosenIssue=selectedIssue||issueOptions[serviceType][0].ne
 function speciesLabel(sp?:AnimalSpecies){
  const found=SPECIES_OPTIONS.find(([k])=>k===sp)
  return found?(lang==='ne'?found[1]:found[2]):''
 }
 const activeAnimalLabel=animalSpecies==='other'&&normalizeCustomAnimalName(customAnimalName)
  ?normalizeCustomAnimalName(customAnimalName)
  :speciesLabel(animalSpecies)
 function makeRequestNotes(){
  const issue=issueOptions[serviceType].find(item=>item.ne===chosenIssue)
  const issueLabel=issue?(lang==='ne'?issue.ne:issue.en):chosenIssue
  const extra=extraNote.trim()
  return `${tr('पशु','Animal')}: ${activeAnimalLabel} · ${animalSource==='registered'?tr('दर्ता भएको पशु','Registered animal'):tr('नयाँ / अस्थायी पशु','New / temporary animal')} | ${tr('आवश्यकता','Need')}: ${issueLabel}${extra?` | ${tr('थप विवरण','Details')}: ${extra}`:''}`
 }
 function selectService(next:ServiceType){setServiceType(next);setSelectedIssue('');setError('')}
 function pickAnimal(tag:string){
  setAnimalSource('registered');setAnimalTag(tag)
  const detail=farmer?.animalDetails?.find(a=>a.tag===tag)
  if(detail?.species){
   setAnimalSpecies(detail.species)
   setCustomAnimalName(detail.species==='other'?(detail.breed||''):'')
  }
 }
 async function submitRequest(e:FormEvent){
  e.preventDefault()
  if(submitting)return
  const notes=makeRequestNotes()
  const formCheck=validateFarmerCallForm({
   serviceType,animalSpecies,animalTag,
   allowTemporaryAnimal:true,
   notes,
   extraServiceLabels:[t(serviceType)]
  })
  if(!formCheck.ok){
   setError(tr('कृपया पशुको प्रकार र आवश्यक सेवा छान्नुहोस्।','Please choose the animal type and service needed.'))
   return
  }
  setSubmitting(true);setError('')
  try{
   const res=await captureCurrentLocation()
   if(!res.ok){setError(geolocationErrorMessage(res.reason,lang));return}
   const point=res.point
   const created=createTechnicianRequest({
    farmerId,requestedByUserId:activeUserId,serviceType,animalSpecies,
    animalTag:animalSource==='registered'?formCheck.cleanedTag:'',
    notes:formCheck.cleanedNotes,
    requestedDate:localDate(),requestedAt:new Date().toISOString(),
    applicantLocation:point,permittedRadiusMeters:DEFAULT_HOUSE_AREA_RADIUS_METERS
   },id)
   if(!created.ok){setError(tr('कृपया स्थान अनुमति खोलेर पुनः प्रयास गर्नुहोस्।','Please allow location access and try again.'));return}
   setState(s=>({
    ...s,
    farmers:s.farmers.map(f=>f.id===farmerId?{...f,gpsLat:point.lat,gpsLng:point.lng}:f),
    technicianRequests:[created.request,...(s.technicianRequests||[])]
   }))
   broadcastWorkspaceUpdate('new_request',{requestId:created.request.id,ward:farmer?.ward})
   setAnimalTag('');setAnimalSource('temporary');setSelectedIssue('');setExtraNote('')
   notify(tr(`${farmer?wardLabel(farmer.ward,lang):''} का प्राविधिकलाई अनुरोध पठाइयो।`,
    `Request sent to technicians in ${farmer?wardLabel(farmer.ward,lang):'your ward'}.`))
   onSubmitted?.()
  }finally{setSubmitting(false)}
 }


 return <section className="panel call-panel">
  <div className="row-between">
   <h2><PhoneCall size={19}/> {tr('प्राविधिक बोलाउनुहोस्','Call a technician')}</h2>
  </div>
  <form className="call-form" onSubmit={submitRequest}>
   {!hideServiceChoices&&<div>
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
   </div>}
   {!hideSpeciesChoices&&<div>
    <label className="field-label">{tr('पशुको प्रकार','Animal species')}</label>
    <div className="chips species-logo-chips">
     {SPECIES_OPTIONS.map(([code,ne,en])=><button
      type="button"
      key={code}
      className={animalSpecies===code?'chip species-chip-btn chosen':'chip species-chip-btn'}
      aria-pressed={animalSpecies===code}
      onClick={()=>{setAnimalSpecies(code);setError('')}}
     >
      <img className="species-chip-icon" src={'/animals/'+code+'.svg'} alt="" aria-hidden="true"/>
      <span>{lang==='ne'?ne:en}</span>
     </button>)}
    </div>
   </div>}
   <div className="farmer-call-dropdowns">
    <label className="farmer-call-select-field">
     <span>{tr('पशु छान्नुहोस्','Choose an animal')}</span>
     <select
      aria-label={tr('पशु छान्नुहोस्','Choose an animal')}
      value={animalSource==='registered'&&animalTag?`reg:${animalTag}`:'temporary'}
      onChange={e=>{
       const val=e.target.value
       if(val.startsWith('reg:')){
        pickAnimal(val.slice(4))
       }else{
        setAnimalSource('temporary')
        setAnimalTag('')
        if(initialAnimalSpecies)setAnimalSpecies(initialAnimalSpecies)
        setCustomAnimalName(initialCustomAnimalName||'')
       }
      }}
     >
      <option value="temporary">{tr('नयाँ / अस्थायी पशु (दर्ता नगरी सेवा)','New / temporary animal (without registering)')}</option>
      {farmer?.animals.length?<optgroup label={tr('दर्ता भएका पशुहरू','Registered animals')}>
       {farmer.animals.map(tag=>{
        const detail=farmer.animalDetails?.find(a=>a.tag===tag)
        return <option key={tag} value={`reg:${tag}`}>
         {tag} · {animalDisplayLabel(detail||{species:'other'},lang)}
        </option>
       })}
      </optgroup>:null}
     </select>
    </label>
    <label className="farmer-call-select-field">
     <span>{tr('समस्या वा आवश्यक सेवा छान्नुहोस्','Choose the issue or service needed')}</span>
     <select
      aria-label={tr('समस्या वा आवश्यक सेवा छान्नुहोस्','Choose the issue or service needed')}
      value={chosenIssue}
      onChange={e=>setSelectedIssue(e.target.value)}
     >
      {issueOptions[serviceType].map(item=><option key={item.en} value={item.ne}>
       {lang==='ne'?item.ne:item.en}
      </option>)}
     </select>
    </label>
   </div>
   <div className="farmer-extra-service-note">
    <div className="note-field-head">
     <label htmlFor={`farmer-extra-note-${farmerId}`}>{tr('थप विवरण लेख्नुहोस् (ऐच्छिक)','Add extra service details (optional)')}</label>
     <VoiceDictationControl
      lang={lang}
      value={extraNote}
      onChange={setExtraNote}
      maxLength={1000}
      disabled={submitting}
     />
    </div>
    <textarea
     id={`farmer-extra-note-${farmerId}`}
     maxLength={1000}
     rows={2}
     value={extraNote}
     onChange={e=>setExtraNote(e.target.value)}
     placeholder={tr('चाहनुहुन्छ भने थप समस्या वा विवरण यहाँ लेख्न सक्नुहुन्छ…','Type any extra symptoms or details here if you wish…')}
    />
   </div>
   {error&&<p className="reason" role="alert"><ShieldAlert size={17}/> {error}</p>}
   <button className="primary full" type="submit" disabled={submitting}>
    <PhoneCall size={19}/> {submitting?tr('अनुरोध पठाउँदैछ…','Sending request…'):tr('विवरणसहित प्राविधिक बोलाउनुहोस्','Call technicians with details')}
   </button>
  </form>

  {!hideRequestHistory&&<FarmerRequestHistory farmerId={farmerId} embedded/>}
 </section>
}

interface SecurityBlockAttempt {
 point?:VerifiedGeoPoint
 message:string
}

type TechTab='ward'|'completed_tab'|'rejected'|'history'
type AdminTab='all'|'pending_group'|'completed_group'
type AdminSubFilter='all'|'waiting'|'assigned'|'pending_approval'|'approved'|'rejected'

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

 // Open & accepted ward requests stay visible to technicians for 30 days (no daily midnight reset);
 // Admin still sees full multi-day history.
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
 // Technician completion history follows the same BS retention window (current BS month + 5 days of next BS month);
 // unresolved rejected work always stays visible in its dedicated tab so it can be corrected and resubmitted.
 const techCompleted=mode==='technician'
  ?partitionTechnicianCompletedRequests(wardScoped,activeUserId,r=>isWithinTechnicianLogRetention(requestCompletionDate(r),today))
  :{rejected:[],history:wardScoped.filter(r=>r.status==='completed')}
 const myRejected=techCompleted.rejected
 const myHistory=techCompleted.history

 const [techTab,setTechTab]=useState<TechTab>('ward')
 const [adminTab,setAdminTab]=useState<AdminTab>('all')
 const [adminSubFilter,setAdminSubFilter]=useState<AdminSubFilter>('all')
 const [checkingId,setCheckingId]=useState<string|null>(null)
 const [acceptingId,setAcceptingId]=useState<string|null>(null)
 const acceptLockRef=useRef<Set<string>>(new Set())
 const [blockedAttempts,setBlockedAttempts]=useState<Record<string,SecurityBlockAttempt>>({})
 const [noteErrors,setNoteErrors]=useState<Record<string,string>>({})
 const [completionNotes,setCompletionNotes]=useState<Record<string,string>>({})
 const [completionPhotos,setCompletionPhotos]=useState<Record<string,string>>({})
 const [photoBusyId,setPhotoBusyId]=useState<string|null>(null)
 const [photoErrors,setPhotoErrors]=useState<Record<string,string>>({})
 const [adminNotes,setAdminNotes]=useState<Record<string,string>>({})
 const [mapOverrides,setMapOverrides]=useState<Record<string,boolean>>({})
 const [historyTarget,setHistoryTarget]=useState<{farmer:Farmer;tag?:string}|null>(null)
 const [resubmitReqId,setResubmitReqId]=useState<string|null>(null)
 const [resubmitNote,setResubmitNote]=useState('')
 const [resubmitPhoto,setResubmitPhoto]=useState('')
 const [resubmitPhotoBusy,setResubmitPhotoBusy]=useState(false)
 const [resubmitPoint,setResubmitPoint]=useState<VerifiedGeoPoint|null>(null)
 const [resubmitGpsBusy,setResubmitGpsBusy]=useState(false)
 const [resubmitError,setResubmitError]=useState('')

 async function handlePickCompletionPhoto(reqId:string,file:File){
  setPhotoBusyId(reqId)
  setPhotoErrors(prev=>{const next={...prev};delete next[reqId];return next})
  try{
   const compressed=await compressImage(file)
   setCompletionPhotos(prev=>({...prev,[reqId]:compressed}))
  }catch{
   setPhotoErrors(prev=>({
    ...prev,
    [reqId]:tr(
     'तस्बिर कम्प्रेस गर्न सकिएन। कृपया स्पष्ट र सानो आकारको अर्को तस्बिर लिनुहोस्।',
     'Could not compress photo. Please retake a clearer photo.'
    )
   }))
  }finally{
   setPhotoBusyId(null)
  }
 }

 async function handlePickResubmitPhoto(file:File){
  setResubmitPhotoBusy(true)
  setResubmitError('')
  try{
   const compressed=await compressImage(file)
   setResubmitPhoto(compressed)
  }catch{
   setResubmitError(tr(
    'तस्बिर कम्प्रेस गर्न सकिएन। कृपया अर्को स्पष्ट तस्बिर लिनुहोस्।',
    'Could not compress photo. Please try another clearer photo.'
   ))
  }finally{
   setResubmitPhotoBusy(false)
  }
 }

 async function captureResubmitGps(){
  if(resubmitGpsBusy)return
  setResubmitGpsBusy(true)
  setResubmitError('')
  try{
   const res=await captureCurrentLocation()
   if(!res.ok){
    setResubmitError(geolocationErrorMessage(res.reason,lang))
    return
   }
   setResubmitPoint(res.point)
  }finally{
   setResubmitGpsBusy(false)
  }
 }

 function handleResubmitRequest(req:TechnicianRequest){
  const trimmed=resubmitNote.trim()
  if(!trimmed){
   setResubmitError(tr('पुनः पठाउनुअघि आवश्यक विवरण वा टिपोट लेख्नुहोस्।','Please enter the updated note or required details before resubmitting.'))
   return
  }
  const nowIso=new Date().toISOString()
  const nextPhoto=resubmitPhoto.trim()||req.completionPhoto||''
  if(!nextPhoto){
   setResubmitError(tr(
    'पुनः पठाउनुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
    'Please attach 1 combined proof photo showing the farmer, citizenship, and treated animal before resubmitting.'
   ))
   return
  }
  const result=resubmitRejectedRequest(req,activeUserId,resubmitPoint,nowIso,{
   problemNote:trimmed,
   ...(nextPhoto?{completionPhoto:nextPhoto}:{}),
   ...(resubmitPoint?{integrity:resubmitPoint.integrity}:{}),
   priorCompletions:state.technicianRequests||[]
  })
  if(!result.ok){
   setResubmitError(result.reason==='mock_location_detected'
    ?tr('नक्कली जीपीएस भेटियो। कृपया वास्तविक जीपीएस प्रयोग गर्नुहोस्।','Mock GPS detected. Please use a real GPS reading.')
    :tr('पुनः पठाउन सकिएन। विवरण जाँच गरी पुनः प्रयास गर्नुहोस्।','Could not resubmit. Check the details and try again.'))
   return
  }
  setState(s=>({
   ...s,
   technicianRequests:(s.technicianRequests||[]).map(item=>item.id===req.id?result.request:item),
   logs:s.logs.map(l=>l.id===req.linkedLogId||l.requestId===req.id
    ?{
      ...l,
      status:'pending' as const,
      previousRejectionReason:(l.reason||req.adminReviewNote||'').trim()||l.previousRejectionReason,
      previousNote:(l.locationVerification?.problemNote||req.completionProblemNote||l.notes||'').trim()||l.previousNote,
      resubmittedAt:nowIso,
      reason:'',
      notes:trimmed,
      ...(nextPhoto?{photo:nextPhoto}:{}),
      ...(l.locationVerification?{locationVerification:{...l.locationVerification,problemNote:trimmed}}:{}),
      ...(resubmitPoint?{lat:resubmitPoint.lat,lng:resubmitPoint.lng,accuracy:resubmitPoint.accuracy,checkedOutAt:nowIso}:{})
     }
    :l)
  }))
  broadcastWorkspaceUpdate('state')
  setResubmitReqId(null)
  setResubmitNote('')
  setResubmitPhoto('')
  setResubmitPoint(null)
  setResubmitError('')
  if(techTab==='rejected'&&myRejected.length<=1){
   setTechTab('history')
  }
  notify(tr('अनुरोध पुनः समीक्षाको लागि प्रशासनमा पठाइयो।','Re-submitted for admin review.'))
 }

 useEffect(()=>{
  if(mode==='technician'&&myAccepted.length===0&&techTab==='completed_tab'){
   setTechTab('ward')
  }
 },[mode,myAccepted.length,techTab])

 const adminBuckets=partitionAdminRequests(allRequests)
 const pendingApprovalCount=adminBuckets.counts.pendingApproval

 const fifoOrderMap=new Map<string,number>()
 const fifoPool=mode==='technician'?pendingInMyWardsFifo:sortRequestsFifo(allRequests.filter(r=>r.status==='pending'))
 fifoPool.forEach((r,idx)=>fifoOrderMap.set(r.id,idx+1))

 const visiblePending=adminBuckets.pending.filter(r=>{
  if(adminSubFilter==='waiting')return r.status==='pending'
  if(adminSubFilter==='assigned')return r.status==='accepted'
  return true
 })
 const visibleCompleted=adminBuckets.completed.filter(r=>{
  if(adminSubFilter==='pending_approval')return isPendingAdminApproval(r)
  if(adminSubFilter==='approved')return isApprovedRequest(r)
  if(adminSubFilter==='rejected')return r.approvalStatus==='rejected'
  return true
 })

 const visible=(()=>{
  if(mode==='technician'){
   if(techTab==='completed_tab')return myAccepted
   if(techTab==='rejected')return myRejected
   if(techTab==='history')return myHistory
   return wardQueue
  }
  if(adminTab==='pending_group')return visiblePending
  if(adminTab==='completed_group')return visibleCompleted
  return [...adminBuckets.pending,...adminBuckets.completed]
 })()

 const selectAdminTab=(next:AdminTab)=>{
  setAdminTab(next)
  setAdminSubFilter('all')
 }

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
      'डाटाबेस अपडेट बाँकी छ: कृपया अनुरोध स्वीकार डाटाबेस सेटअप चलाउनुहोस्।',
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

 async function handleComplete(req:TechnicianRequest){
  if(checkingId||mode!=='technician')return
  const note=(completionNotes[req.id]||'').trim()
  const photo=(completionPhotos[req.id]||'').trim()
  let hasValidationError=false
  if(!note){
   setNoteErrors(prev=>({
    ...prev,
    [req.id]:tr('सम्पन्न चिन्ह लगाउनुअघि अनिवार्य टिपोट लेख्नुहोस्।','Please write a technician note before marking completed.')
   }))
   hasValidationError=true
  }else{
   setNoteErrors(prev=>{const next={...prev};delete next[req.id];return next})
  }
  if(!photo){
   setPhotoErrors(prev=>({
    ...prev,
    [req.id]:tr(
     'सम्पन्न चिन्ह लगाउनुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
     'Please capture 1 combined photo showing the farmer, citizenship, and treated animal before marking completed.'
    )
   }))
   hasValidationError=true
  }else{
   setPhotoErrors(prev=>{const next={...prev};delete next[req.id];return next})
  }
  if(hasValidationError)return

  setCheckingId(req.id)
  const captured=await captureCurrentLocation()
  setCheckingId(null)
  if(!captured.ok&&requireAndroidApp&&!nativeActive){
   setBlockedAttempts(prev=>({...prev,[req.id]:{
    message:tr('प्रशासनले एन्ड्रोइड एप अनिवार्य गरेको छ।','Administration requires the Rupa Android App to mark completed.')
   }}))
   return
  }
  const point:VerifiedGeoPoint|null=captured.ok?captured.point:null

  const nowIso=new Date().toISOString()
  const logId=req.linkedLogId||id()

  // Fixed +-100 m auto-approval range; technician note + 1 combined proof photo are compulsory.
  const result=completeTechnicianRequest(req,activeUserId,point,nowIso,{
   permittedRadiusMeters:DEFAULT_HOUSE_AREA_RADIUS_METERS,
   linkedLogId:logId,
   allowProblemOverride:true,
   problemNote:note,
   completionPhoto:photo,
   requireCompletionPhoto:true,
   integrity:point?.integrity,
   priorCompletions:state.technicianRequests||[],
   requireAndroidApp
  })

  if(!result.ok){
   if(result.reason==='missing_problem_note'){
    setNoteErrors(prev=>({
     ...prev,
     [req.id]:tr('सम्पन्न चिन्ह लगाउनुअघि अनिवार्य टिपोट लेख्नुहोस्।','Please write a technician note before marking completed.')
    }))
    return
   }
   if(result.reason==='missing_completion_photo'){
    setPhotoErrors(prev=>({
     ...prev,
     [req.id]:tr(
      'सम्पन्न चिन्ह लगाउनुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
      'Please capture 1 combined photo showing the farmer, citizenship, and treated animal before marking completed.'
     )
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
     message:tr('प्रशासनले एन्ड्रोइड एप अनिवार्य गरेको छ।','Administration requires the Android App wrapper.')
    }}))
    return
   }
   notify(tr('अनुरोध सम्पन्न गर्न सकिएन।','Could not complete this request.'))
   return
  }

  const completedReq=result.request
  const locationVerified=!isFlaggedCompletion(completedReq)
  const isApproved=completedReq.approvalStatus==='approved'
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
   photo:completedReq.completionPhoto||photo||null,
   status:isApproved?'approved':'pending',
   reason:'',
   rate:state.rates[req.serviceType]??0,
   requestId:req.id,
   locationVerification:{
    applicantLat:req.applicantLocation.lat,
    applicantLng:req.applicantLocation.lng,
    distanceMeters:completedReq.completionDistanceMeters??null,
    permittedRadiusMeters:completedReq.permittedRadiusMeters,
    verified:locationVerified,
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
  setNoteErrors(prev=>{const next={...prev};delete next[req.id];return next})
  setPhotoErrors(prev=>{const next={...prev};delete next[req.id];return next})
  setCompletionNotes(prev=>{const next={...prev};delete next[req.id];return next})
  setCompletionPhotos(prev=>{const next={...prev};delete next[req.id];return next})
  setTechTab('history')

  notify(locationVerified
   ?tr('सम्पन्न भयो (स्थान प्रमाणित) — प्रशासनको स्वीकृतिका लागि पठाइयो।','Completed (location verified) — sent to Administration for review & approval.')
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
   {mode==='technician'&&<TechnicianAlertControls/>}
  </div>

  {/* Dedicated ward alert banner for assigned technicians (FIFO next up) */}
  {mode==='technician'&&pendingInMyWardsFifo.length>0&&(()=>{
   const first=pendingInMyWardsFifo[0]
   const firstFarmer=farmerMap.get(first.farmerId)
   const firstNote=cleanRequestDisplayNote(first.notes,[t(first.serviceType)])
   const firstTel=buildTelHref(firstFarmer?.phone)
   return <div className="tech-alert-banner" role="alert">
    <div className="tech-alert-copy">
     <BellRing size={18}/>
     <div>
      <strong>
       {tr(
        `${pendingInMyWardsFifo.length} नयाँ वडा अनुरोध (#१)`,
        `${pendingInMyWardsFifo.length} new ward request${pendingInMyWardsFifo.length>1?'s':''} (#1 next)`
       )}
      </strong>
      <small className="block">
       {displayName(firstFarmer,lang)}{firstFarmer?` · ${wardLabel(firstFarmer.ward,lang)}`:''} · {t(first.serviceType)}
       {firstNote?` · ${firstNote}`:''}
      </small>
     </div>
    </div>
    <div className="alert-controls-row">
     {firstTel&&firstFarmer?.phone&&<a className="call-action-pill" href={firstTel}><PhoneCall size={13}/> <span>{firstFarmer.phone}</span></a>}
     <button type="button" className="primary compact" disabled={acceptingId===first.id} onClick={()=>void handleAccept(first)}>
      <Check size={15}/> {tr('स्वीकार','Accept')}
     </button>
    </div>
   </div>
  })()}

  {mode==='technician'?<div className="chips">
   <button type="button" className={techTab==='ward'?'chip chosen':'chip'} onClick={()=>setTechTab('ward')}>
    {tr('वडा अनुरोध','Ward requests')} ({wardQueue.length})
   </button>
   <button type="button" className={techTab==='completed_tab'?'chip chosen':'chip'} onClick={()=>setTechTab('completed_tab')}>
    {tr('बाँकी काम','Pending work')} ({myAccepted.length})
   </button>
   <button
    type="button"
    className={
     'chip'
     +(myRejected.length>0?' chip-rejected-alert':'')
     +(techTab==='rejected'?' chosen':'')
    }
    onClick={()=>setTechTab('rejected')}
   >
    {tr('अस्वीकृत काम','Rejected work')} ({myRejected.length})
   </button>
   <button type="button" className={techTab==='history'?'chip chosen':'chip'} onClick={()=>setTechTab('history')}>
    {tr('इतिहास','History')} ({myHistory.length})
   </button>
  </div>:<>
   <div className="admin-req-buckets" role="group" aria-label={tr('अनुरोध समूह','Request groups')}>
    <button
     type="button"
     className={'req-bucket-card bucket-pending'+(adminTab==='pending_group'?' active':'')}
     aria-pressed={adminTab==='pending_group'}
     onClick={()=>selectAdminTab('pending_group')}
    >
     <span className="req-bucket-label">{tr('बाँकी किसान अनुरोधहरू','Pending farmer requests')}</span>
     <strong className="req-bucket-count">{adminBuckets.counts.pendingTotal}</strong>
     <small className="req-bucket-meta">
      {tr('प्रतीक्षामा','Waiting')}: {adminBuckets.counts.waiting} · {tr('जिम्मा लिइएको','Assigned')}: {adminBuckets.counts.assigned}
     </small>
    </button>
    <button
     type="button"
     className={'req-bucket-card bucket-completed'+(adminTab==='completed_group'?' active':'')}
     aria-pressed={adminTab==='completed_group'}
     onClick={()=>selectAdminTab('completed_group')}
    >
     <span className="req-bucket-label">{tr('सम्पन्न अनुरोधहरू','Completed requests')}</span>
     <strong className="req-bucket-count">{adminBuckets.counts.completedTotal}</strong>
     <small className="req-bucket-meta">
      {tr('समीक्षा बाँकी','Needs review')}: {adminBuckets.counts.pendingApproval} · {tr('स्वीकृत','Approved')}: {adminBuckets.counts.approved} · {tr('अस्वीकृत','Rejected')}: {adminBuckets.counts.rejected}
     </small>
    </button>
   </div>
   <div className="admin-toolbar admin-req-toolbar">
    <div className="admin-period-chips" role="group" aria-label={tr('अनुरोध स्थिति','Request stage')}>
     <button type="button" className={adminTab==='all'?'chip chosen':'chip'} aria-pressed={adminTab==='all'} onClick={()=>selectAdminTab('all')}>
      {tr('सबै','All')} ({adminBuckets.counts.total})
     </button>
     <button type="button" className={adminTab==='pending_group'?'chip chosen':'chip'} aria-pressed={adminTab==='pending_group'} onClick={()=>selectAdminTab('pending_group')}>
      {tr('बाँकी अनुरोध','Pending requests')} ({adminBuckets.counts.pendingTotal})
     </button>
     <button type="button" className={adminTab==='completed_group'?'chip chosen':'chip'} aria-pressed={adminTab==='completed_group'} onClick={()=>selectAdminTab('completed_group')}>
      {tr('सम्पन्न','Completed')} ({adminBuckets.counts.completedTotal})
     </button>
    </div>
    {adminTab==='pending_group'&&<div className="chips admin-sub-chips">
     <button type="button" className={adminSubFilter==='all'?'chip chosen':'chip'} onClick={()=>setAdminSubFilter('all')}>
      {tr('सबै बाँकी','All pending')} ({adminBuckets.counts.pendingTotal})
     </button>
     <button type="button" className={adminSubFilter==='waiting'?'chip chosen':'chip'} onClick={()=>setAdminSubFilter('waiting')}>
      {tr('प्रतीक्षामा','Waiting')} ({adminBuckets.counts.waiting})
     </button>
     <button type="button" className={adminSubFilter==='assigned'?'chip chosen':'chip'} onClick={()=>setAdminSubFilter('assigned')}>
      {tr('जिम्मा लिइएको','Assigned')} ({adminBuckets.counts.assigned})
     </button>
    </div>}
    {adminTab==='completed_group'&&<div className="chips admin-sub-chips">
     <button type="button" className={adminSubFilter==='all'?'chip chosen':'chip'} onClick={()=>setAdminSubFilter('all')}>
      {tr('सबै सम्पन्न','All completed')} ({adminBuckets.counts.completedTotal})
     </button>
     <button type="button" className={adminSubFilter==='pending_approval'?'chip chosen':'chip'} onClick={()=>setAdminSubFilter('pending_approval')}>
      {tr('समीक्षा बाँकी','Needs review')} ({adminBuckets.counts.pendingApproval})
     </button>
     <button type="button" className={adminSubFilter==='approved'?'chip chosen':'chip'} onClick={()=>setAdminSubFilter('approved')}>
      {tr('स्वीकृत','Approved')} ({adminBuckets.counts.approved})
     </button>
     <button type="button" className={adminSubFilter==='rejected'?'chip chosen':'chip'} onClick={()=>setAdminSubFilter('rejected')}>
      {tr('अस्वीकृत','Rejected')} ({adminBuckets.counts.rejected})
     </button>
    </div>}
   </div>
  </>}

  {(()=>{
   const renderAdminRequestCard=(req:TechnicianRequest)=>{
    const farmer=farmerMap.get(req.farmerId)
    const techUser=state.users.find(u=>u.id===(req.completedByUserId||req.acceptedByUserId))
    const approved=isApprovedRequest(req)
    const pendingReview=isPendingAdminApproval(req)
    const rejected=req.status==='completed'&&req.approvalStatus==='rejected'
    const statusClass=req.status==='pending'
     ?'pending'
     :req.status==='accepted'
     ?'in-progress'
     :approved
     ?'approved'
     :rejected
     ?'rejected'
     :'pending'
    const statusText=req.status==='pending'
     ?tr('बाँकी · प्रतीक्षामा','Pending · Waiting')
     :req.status==='accepted'
     ?tr('बाँकी · जिम्मा लिइएको','Pending · Assigned')
     :approved
     ?(req.autoApproved?tr('सम्पन्न · स्वतः स्वीकृत','Completed · Auto-approved'):tr('सम्पन्न · स्वीकृत','Completed · Approved'))
     :rejected
     ?tr('सम्पन्न · अस्वीकृत','Completed · Rejected')
     :tr('सम्पन्न · समीक्षा बाँकी','Completed · Needs review')
    const cardToneClass=req.status==='pending'
     ?' request-card-waiting'
     :req.status==='accepted'
     ?' request-card-assigned'
     :pendingReview
     ?' request-card-flagged'
     :rejected
     ?' request-card-rejected'
     :' request-card-completed'
    const secondary=req.status==='completed'&&req.completionLocation
     ?{
      lat:req.completionLocation.lat,
      lng:req.completionLocation.lng,
      label:tr('सम्पन्न स्थान','Completed location'),
      matched:approved
     }
     :null
    const fifoPos=fifoOrderMap.get(req.id)
    const distanceLabel=req.status==='completed'&&req.completionDistanceMeters!=null
     ?formatDistance(req.completionDistanceMeters,lang)
     :undefined
    const techName=techUser?displayName(techUser,lang):(req.completedByName||req.acceptedByName||'')
    const techPhone=techUser?.phone||req.completedByPhone||req.acceptedByPhone||''
    const techTel=buildTelHref(techPhone)
    const farmerTel=buildTelHref(farmer?.phone)
    const cleanFarmerNote=cleanRequestDisplayNote(req.notes,[t(req.serviceType)])
    const techNote=req.completionProblemNote||''
    const integrityFlags=(req.completionIntegrity?.flags||[]).filter(f=>f!=='web_fallback_unverified_os')
    return <article className={'follow-up-card request-card'+cardToneClass} key={req.id}>
     <div className="row-between">
      <small>
       {fifoPos&&<span className="fifo-badge">#{fifoPos}</span>}
       {req.requestedDate} · {new Date(req.requestedAt).toLocaleTimeString(lang==='ne'?'ne-NP':'en-GB',{hour:'2-digit',minute:'2-digit'})}
      </small>
      <span className={'status '+statusClass}>{statusText}</span>
     </div>

     <div className="admin-req-split">
      {/* LEFT SIDE: FARMER */}
      <div className="req-party-card party-farmer">
       <span className="party-kicker"><UserRound size={14}/> {tr('किसान','Farmer')}</span>
       <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{displayName(farmer,lang)}</span></p>
       <p className="party-row"><strong>{tr('ठेगाना','Address')}:</strong> <span>{farmer?`${wardLabel(farmer.ward,lang)}${farmer.tole?` · ${farmer.tole}`:''}`:'—'}</span></p>
       <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {farmerTel&&farmer?.phone?<a className="call-action-pill" href={farmerTel}><PhoneCall size={12}/> <span>{farmer.phone}</span></a>:<span>—</span>}</p>
       <p className="party-row">
        <strong>{tr('सेवा','Service')}:</strong>{' '}
        <span>{t(req.serviceType)}{req.animalSpecies?` · ${speciesLabel(req.animalSpecies)}`:''}{req.animalTag?` · ${req.animalTag}`:''}</span>
       </p>
       {cleanFarmerNote&&<div className="party-note-box">{cleanFarmerNote}</div>}
      </div>

      {/* RIGHT SIDE: TECHNICIAN */}
      <div className="req-party-card party-tech">
       <span className="party-kicker"><UserCheck size={14}/> {tr('प्राविधिक','Technician')}</span>
       <p className="party-row"><strong>{tr('नाम','Name')}:</strong> <span>{techName||tr('जिम्मा बाँकी','Not assigned yet')}</span></p>
       <p className="party-row"><strong>{tr('फोन','Phone')}:</strong> {techTel&&techPhone?<a className="call-action-pill" href={techTel}><PhoneCall size={12}/> <span>{techPhone}</span></a>:<span>—</span>}</p>
       <p className="party-row"><strong>{tr('लाइसेन्स नं.','License no.')}:</strong> <span>{techUser?.licenseNumber||'—'}</span></p>
       <p className="party-row"><strong>{tr('टिपोट','Note')}:</strong> <span>{techNote||'—'}</span></p>
       {req.completedAt&&<small>{tr('सम्पन्न समय','Completed')}: {new Date(req.completedAt).toLocaleString(lang==='ne'?'ne-NP':'en-GB',{dateStyle:'medium',timeStyle:'short'})}</small>}
       {integrityFlags.length>0&&<p className="problem-note-line">
        <b>{tr('सुरक्षा संकेत','Alert')}:</b> {integrityFlags.map(f=>integrityFlagLabel(f,lang)).join(' · ')}
       </p>}
       {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}</p>}
      </div>
     </div>

     {req.completionPhoto&&<div className="review-photo-card">
      <div className="completion-photo-head">
       <strong><Camera size={15}/> {tr('प्रमाण तस्बिर · किसान, नागरिकता र पशु','Combined proof photo · Farmer, citizenship & animal')}</strong>
      </div>
      <ServicePhoto value={req.completionPhoto}/>
     </div>}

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

   if(mode==='admin'){
    const showPendingSection=adminTab==='all'||adminTab==='pending_group'
    const showCompletedSection=adminTab==='all'||adminTab==='completed_group'
    return <>
     {showPendingSection&&<div className="admin-req-section req-section-pending">
      <div className="admin-req-section-head">
       <div>
        <h3>{tr('बाँकी किसान अनुरोधहरू','Pending farmer requests')} <span className="inline-count-pill">{visiblePending.length}</span></h3>
        <small className="panel-sub">{tr('प्राविधिकको प्रतीक्षामा वा सेवा चलिरहेको','Waiting for technician or visit in progress')}</small>
       </div>
      </div>
      {visiblePending.length
       ?<div className="follow-up-list">{visiblePending.map(renderAdminRequestCard)}</div>
       :<p className="chart-caption">{tr('अहिले कुनै बाँकी किसान अनुरोध छैन।','No pending farmer requests right now.')}</p>}
     </div>}
     {showCompletedSection&&<div className="admin-req-section req-section-completed">
      <div className="admin-req-section-head">
       <div>
        <h3>{tr('सम्पन्न अनुरोधहरू','Completed requests')} <span className="inline-count-pill pill-completed">{visibleCompleted.length}</span></h3>
        <small className="panel-sub">{tr('प्राविधिकले सेवा सम्पन्न गरिसकेका अनुरोधहरू','Service completed by technician')}</small>
       </div>
      </div>
      {visibleCompleted.length
       ?<div className="follow-up-list">{visibleCompleted.map(renderAdminRequestCard)}</div>
       :<p className="chart-caption">{tr('यस श्रेणीमा कुनै सम्पन्न अनुरोध छैन।','No completed requests in this view.')}</p>}
     </div>}
    </>
   }

   return <>
    {!visible.length&&<p>
     {techTab==='completed_tab'
      ?tr('अहिले कुनै बाँकी काम छैन।','No pending work right now.')
      :techTab==='rejected'
      ?tr('अहिले कुनै अस्वीकृत काम छैन।','No rejected work right now.')
      :techTab==='history'
      ?tr('अहिलेसम्म सम्पन्न अनुरोध छैन।','No completed requests yet.')
      :tr('पछिल्लो ३० दिनमा तपाईंको वडामा कुनै सेवा अनुरोध छैन।','No open service requests in your ward (last 30 days).')}
    </p>}
    <div className="follow-up-list">
     {visible.map(req=>{
      const farmer=farmerMap.get(req.farmerId)
      const acceptedBy=state.users.find(u=>u.id===req.acceptedByUserId)
      const blocked=blockedAttempts[req.id]
      const noteErr=noteErrors[req.id]
      const approved=isApprovedRequest(req)
      const pendingReview=isPendingAdminApproval(req)
      const rejected=isRejectedRequest(req)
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

      /* TECHNICIAN VIEW: Compact, scannable farmer name + phone call pill + requested service */
      const showTechMap=Boolean(mapOverrides[req.id])
      const farmerTel=buildTelHref(farmer?.phone)
      const cleanNote=cleanRequestDisplayNote(req.notes,[t(req.serviceType)])
      const timeStr=new Date(req.requestedAt).toLocaleTimeString(lang==='ne'?'ne-NP':'en-GB',{hour:'2-digit',minute:'2-digit'})
      return <article className={'follow-up-card request-card request-card-compact'+(pendingReview?' request-card-flagged':'')+(rejected?' request-card-rejected':'')} key={req.id}>
       <div className="req-compact-head">
        <div className="req-farmer-identity">
         <b>{fifoPos&&<span className="fifo-badge">#{fifoPos}</span>}{displayName(farmer,lang)}</b>
         {farmer&&<small className="req-ward-inline">{wardLabel(farmer.ward,lang)}{farmer.tole?` · ${farmer.tole}`:''}</small>}
        </div>
        <span className={'status '+statusClass}>{statusText}</span>
       </div>

       <div className="req-contact-row">
        <span className="req-service-inline">
         <b>{t(req.serviceType)}</b>
         {req.animalSpecies?` · ${speciesLabel(req.animalSpecies)}`:''}
         {req.animalTag?` · ${req.animalTag}`:''}
         <small> · {req.requestedDate&&req.requestedDate!==today?`${req.requestedDate} · `:''}{timeStr}</small>
        </span>
        {farmerTel&&farmer?.phone&&<a className="call-action-pill" href={farmerTel} aria-label={tr(`किसानलाई फोन गर्नुहोस् ${farmer.phone}`,`Call farmer ${farmer.phone}`)}>
         <PhoneCall size={13}/> <span>{farmer.phone}</span>
        </a>}
       </div>
       {cleanNote&&<p className="req-compact-note">{cleanNote}</p>}

       {/* TECHNICIAN ACTIONS: Accept OR Assigned OR Completed */}
       {req.status==='pending'&&<div className="inline-actions req-compact-actions">
        <button type="button" className="primary compact" disabled={acceptingId===req.id} onClick={()=>void handleAccept(req)}>
         <Check size={16}/> {acceptingId===req.id?tr('स्वीकार हुँदैछ…','Accepting…'):tr('स्वीकार गर्नुहोस्','Accept')}
        </button>
        {farmer&&<button type="button" className="text-button" onClick={()=>setHistoryTarget({farmer,tag:req.animalTag})}>
         <History size={14}/> {tr('पशु इतिहास','History')}
        </button>}
        <button type="button" className="text-button" onClick={()=>setMapOverrides(prev=>({...prev,[req.id]:!showTechMap}))}>
         <MapPin size={14}/> {showTechMap?tr('नक्सा लुकाउनुहोस्','Hide map'):tr('नक्सा','Map')}
        </button>
       </div>}

       {assignedToOther&&<div className="inline-actions req-compact-actions">
        <span className="assigned-locked-badge" role="status" aria-label={tr('जिम्मा लिइएको','Assigned')}>
         <Lock size={14}/> <UserCheck size={15}/> {tr('जिम्मा लिइएको','Assigned')}{(acceptedBy?` · ${displayName(acceptedBy,lang)}`:req.acceptedByName?` · ${req.acceptedByName}`:'')}
        </span>
       </div>}

       {assignedToMe&&<div className="tick-complete-area">
        <div className="completion-note-field">
         <div className="note-field-head">
          <label htmlFor={`tech-completion-note-${req.id}`}>{tr('प्राविधिक टिपोट (अनिवार्य)','Technician note (required)')}</label>
          <VoiceDictationControl
           lang={lang}
           value={completionNotes[req.id]||''}
           disabled={checkingId===req.id}
           onChange={nextVal=>{
            setCompletionNotes(prev=>({...prev,[req.id]:nextVal}))
            if(nextVal.trim()&&noteErr){
             setNoteErrors(prev=>{const copy={...prev};delete copy[req.id];return copy})
            }
           }}
          />
         </div>
         <textarea
          id={`tech-completion-note-${req.id}`}
          rows={2}
          required
          value={completionNotes[req.id]||''}
          onChange={e=>{
           const nextVal=e.target.value
           setCompletionNotes(prev=>({...prev,[req.id]:nextVal}))
           if(nextVal.trim()&&noteErr){
            setNoteErrors(prev=>{const copy={...prev};delete copy[req.id];return copy})
           }
          }}
          placeholder={tr('गरिएको सेवा, औषधी/सिमेन विवरण वा कारण लेख्नुहोस्','Write service details, medicine/straw info, or remarks')}
         />
        </div>
        {noteErr&&<p className="field-error" role="alert">{noteErr}</p>}
        {(()=>{
         const attachedPhoto=completionPhotos[req.id]||''
         const photoErr=photoErrors[req.id]||''
         const busyPhoto=photoBusyId===req.id
         const sizeBytes=attachedPhoto?estimateDataUrlBytes(attachedPhoto):0
         return <div className="completion-photo-box">
          <div className="completion-photo-head">
           <strong><Camera size={15}/> {tr('प्रमाण तस्बिर (अनिवार्य)','Proof photo (required)')}</strong>
           {attachedPhoto&&<span className="photo-size-pill">{formatPhotoSizeKb(sizeBytes,lang)} · {tr('वेबपी','WebP')}</span>}
          </div>
          <p className="completion-photo-hint">
           {tr(
            'किसान, नागरिकता र उपचार गरिएको पशुसँगै स्पष्ट देखिने १ वटा तस्बिर लिनुहोस्। (स्टोरेज बचाउन स्वतः कम्प्रेस हुन्छ)',
            'Take 1 combined photo with the farmer, their citizenship, and the treated animal. (Auto-compressed to save storage)'
           )}
          </p>
          <div className="inline-actions req-compact-actions" style={{margin:0}}>
           <label className="secondary compact file-button">
            <Camera size={14}/> {busyPhoto?tr('कम्प्रेस हुँदैछ…','Compressing…'):attachedPhoto?tr('तस्बिर बदल्नुहोस्','Retake photo'):tr('तस्बिर लिनुहोस्','Take / upload photo')}
            <input
             type="file"
             accept="image/*"
             capture="environment"
             disabled={busyPhoto||checkingId===req.id}
             onChange={e=>{const f=e.target.files?.[0];if(f)void handlePickCompletionPhoto(req.id,f);e.target.value=''}}
            />
           </label>
           {attachedPhoto&&<button
            type="button"
            className="text-button"
            style={{marginLeft:0,display:'inline-flex',alignItems:'center',gap:'.2rem'}}
            onClick={()=>setCompletionPhotos(prev=>{const next={...prev};delete next[req.id];return next})}
           >
            <X size={13}/> {tr('हटाउनुहोस्','Remove')}
           </button>}
          </div>
          {attachedPhoto&&<div className="completion-photo-preview">
           <ServicePhoto value={attachedPhoto}/>
          </div>}
          {photoErr&&<p className="field-error" role="alert" style={{margin:0}}>{photoErr}</p>}
         </div>
        })()}
        <div className="inline-actions req-compact-actions full">
         <button
          type="button"
          className="primary"
          style={{flex:1}}
          disabled={checkingId===req.id||photoBusyId===req.id}
          onClick={()=>void handleComplete(req)}
         >
          <SquareCheck size={18}/>
          <span>{checkingId===req.id?tr('प्रक्रिया हुँदैछ…','Submitting…'):tr('काम सम्पन्न भयो','Mark completed')}</span>
         </button>
         {farmer&&<button type="button" className="secondary compact" onClick={()=>setHistoryTarget({farmer,tag:req.animalTag})}>
          <History size={14}/> {tr('इतिहास','History')}
         </button>}
         <button type="button" className="secondary compact" onClick={()=>setMapOverrides(prev=>({...prev,[req.id]:!showTechMap}))}>
          <MapPin size={14}/> {showTechMap?tr('लुकाउनुहोस्','Hide'):tr('नक्सा','Map')}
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
        <div className="row-between">
         <div className={approved?'verified-note':'flagged-note'}>
          {approved?<CircleCheck size={16}/>:<TriangleAlert size={16}/>}
          <span>{approved?tr('स्वीकृत भयो','Approved'):rejected?tr('अस्वीकृत','Rejected'):tr('प्रशासन जाँचमा','Pending admin approval')}</span>
         </div>
         <button type="button" className="text-button" onClick={()=>setMapOverrides(prev=>({...prev,[req.id]:!showTechMap}))}>
          <MapPin size={13}/> {showTechMap?tr('लुकाउनुहोस्','Hide'):tr('नक्सा','Map')}
         </button>
        </div>
        {approved&&(()=>{
         const linked=req.linkedLogId?state.logs.find(l=>l.id===req.linkedLogId):state.logs.find(l=>l.requestId===req.id)
         const earning=typeof req.earnedAmountNpr==='number'&&Number.isFinite(req.earnedAmountNpr)
          ?req.earnedAmountNpr
          :(linked&&!linked.historical&&typeof linked.rate==='number'&&Number.isFinite(linked.rate)?linked.rate:null)
         return earning!==null?<span className="log-earning-badge">{tr('कमाई','Earning')}: {tr('रु.','NPR')} {earning.toFixed(2)}</span>:null
        })()}
        {req.completionProblemNote&&<p className="problem-note-line"><b>{tr('टिपोट','Note')}:</b> {req.completionProblemNote}</p>}
        {req.completionPhoto&&resubmitReqId!==req.id&&<div className="completion-photo-preview"><ServicePhoto value={req.completionPhoto}/></div>}
        {req.adminReviewNote&&<p className="problem-note-line"><b>{tr('प्रशासन कैफियत','Admin note')}:</b> {req.adminReviewNote}</p>}
        {rejected&&!req.adminReviewNote&&<p className="problem-note-line">{tr('कारण बिना अस्वीकृत — विवरण सुधार गरी पुनः पठाउनुहोस्।','Rejected without reason — update the details and re-request.')}</p>}
        {rejected&&(resubmitReqId===req.id?<div className="tick-complete-area">
         <div className="completion-note-field">
          <div className="note-field-head">
           <label htmlFor={`tech-resubmit-note-${req.id}`}>{tr('सुधारिएको विवरण / टिपोट (अनिवार्य)','Updated details / technician note (required)')}</label>
           <VoiceDictationControl
            lang={lang}
            value={resubmitNote}
            onChange={nextVal=>{setResubmitNote(nextVal);if(nextVal.trim()&&resubmitError)setResubmitError('')}}
           />
          </div>
          <textarea
           id={`tech-resubmit-note-${req.id}`}
           rows={2}
           value={resubmitNote}
           onChange={e=>{setResubmitNote(e.target.value);if(resubmitError)setResubmitError('')}}
           placeholder={tr('प्रशासनले मागेको आवश्यक विवरण वा सुधारिएको जानकारी लेख्नुहोस्','Enter the required correction, service details, or explanation')}
          />
         </div>
         <div className="completion-photo-box">
          <div className="completion-photo-head">
           <strong><Camera size={14}/> {tr('प्रमाण तस्बिर (किसान, नागरिकता र पशु)','Proof photo (farmer, citizenship & animal)')}</strong>
           {(resubmitPhoto||req.completionPhoto)&&resubmitPhoto.startsWith('data:image/')&&<span className="photo-size-pill">{formatPhotoSizeKb(estimateDataUrlBytes(resubmitPhoto),lang)} · {tr('वेबपी','WebP')}</span>}
          </div>
          <div className="inline-actions req-compact-actions" style={{margin:0}}>
           <label className="secondary compact file-button">
            <Camera size={14}/> {resubmitPhotoBusy?tr('कम्प्रेस हुँदैछ…','Compressing…'):(resubmitPhoto||req.completionPhoto)?tr('नयाँ तस्बिर लिनुहोस्','Retake photo'):tr('तस्बिर थप्नुहोस्','Add proof photo')}
            <input
             type="file"
             accept="image/*"
             capture="environment"
             disabled={resubmitPhotoBusy}
             onChange={e=>{const f=e.target.files?.[0];if(f)void handlePickResubmitPhoto(f);e.target.value=''}}
            />
           </label>
           {resubmitPhoto&&<button
            type="button"
            className="text-button"
            style={{marginLeft:0,display:'inline-flex',alignItems:'center',gap:'.2rem'}}
            onClick={()=>setResubmitPhoto('')}
           >
            <X size={13}/> {tr('रद्द','Clear')}
           </button>}
          </div>
          {(resubmitPhoto||req.completionPhoto)&&<div className="completion-photo-preview">
           <ServicePhoto value={resubmitPhoto||req.completionPhoto!}/>
          </div>}
         </div>
         <div className="inline-actions req-compact-actions">
          <button type="button" className="secondary compact" disabled={resubmitGpsBusy} onClick={()=>void captureResubmitGps()}>
           <MapPin size={14}/> {resubmitGpsBusy?tr('जीपीएस लिइँदैछ…','Capturing GPS…'):resubmitPoint?tr(`नयाँ जीपीएस: ${resubmitPoint.lat.toFixed(4)}, ${resubmitPoint.lng.toFixed(4)}`,`Fresh GPS: ${resubmitPoint.lat.toFixed(4)}, ${resubmitPoint.lng.toFixed(4)}`):tr('नयाँ जीपीएस (ऐच्छिक)','Fresh GPS (optional)')}
          </button>
         </div>
         {resubmitError&&<p className="field-error" role="alert">{resubmitError}</p>}
         <div className="inline-actions req-compact-actions">
          <button type="button" className="primary compact" disabled={resubmitPhotoBusy} onClick={()=>handleResubmitRequest(req)}>
           <RotateCcw size={15}/> {tr('पुनः समीक्षाको लागि पठाउनुहोस्','Resubmit for admin review')}
          </button>
          <button type="button" className="secondary compact" onClick={()=>{setResubmitReqId(null);setResubmitPhoto('');setResubmitError('')}}>
           {t('cancel')}
          </button>
         </div>
        </div>:<div className="inline-actions req-compact-actions">
         <button type="button" className="primary compact" onClick={()=>{setResubmitReqId(req.id);setResubmitNote(req.completionProblemNote||'');setResubmitPhoto('');setResubmitPoint(null);setResubmitError('')}}>
          <RotateCcw size={15}/> {tr('सुधार गरी पुनः पठाउनुहोस्','Update & re-request')}
         </button>
        </div>)}
       </div>}
       {showTechMap&&<MapPreview
        lat={req.applicantLocation.lat}
        lng={req.applicantLocation.lng}
        radiusMeters={DEFAULT_HOUSE_AREA_RADIUS_METERS}
        primaryLabel={tr('अनुरोध स्थान','Request location')}
        secondary={secondary}
        distanceLabel={distanceLabel}
        height={190}
       />}
      </article>
     })}
    </div>
    {historyTarget&&<FarmerAnimalHistoryModal farmer={historyTarget.farmer} initialTag={historyTarget.tag} onClose={()=>setHistoryTarget(null)}/>}
   </>
  })()}
 </section>
}

export function LocationSecurityAlertsPanel(){
 const {state,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const alerts=(state.locationAlerts||[]).slice().sort((a,b)=>b.detectedAt.localeCompare(a.detectedAt))
 if(!alerts.length)return null
 return <section className="panel security-panel">
  <h2><ShieldBan size={20}/> {tr('नक्कली जीपीएस / सुरक्षा चेतावनी','Mock GPS / security alerts')} <span className="status rejected">{alerts.length}</span></h2>
  <div className="follow-up-list">
   {alerts.map(alert=>{
    const tech=state.users.find(u=>u.id===alert.technicianUserId)
    const farmer=state.farmers.find(f=>f.id===alert.farmerId)
    return <article className="security-alert-box" key={alert.id}>
     <div className="row-between">
      <b>{displayName(tech,lang)} → {displayName(farmer,lang)}</b>
      <small>{new Date(alert.detectedAt).toLocaleString(lang==='ne'?'ne-NP':'en-GB',{dateStyle:'medium',timeStyle:'short'})}</small>
     </div>
     <p>{alert.flags.map(f=>integrityFlagLabel(f,lang)).join(' · ')}</p>
    </article>
   })}
  </div>
 </section>
}
