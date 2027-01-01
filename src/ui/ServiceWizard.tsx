import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Camera,MapPin,Pencil,Plus,Check,ShieldAlert,ShieldCheck,TriangleAlert,X} from 'lucide-react'
import {serviceTypes,localDate,wardLabel,type Log,type ServiceType} from '../data/records'
import {estimateAiDates} from '../lib/aiDates'
import {captureCurrentLocation,detectLocationBridge,geolocationErrorMessage} from '../lib/geolocation'
import {captureCheckout,checkoutError,checkoutTime,needsCheckout} from '../lib/checkout'
import {ServicePhoto} from './ServicePhoto'
import {compressImage,estimateDataUrlBytes,formatPhotoSizeKb} from '../lib/imageCompress'
import {
 evaluateWebIntegrity,
 integrityFlagLabel,
 isNativeAndroidSource,
 type LocationIntegrity,
 type LocationSecurityAlert,
 type VerifiedGeoPoint
} from '../lib/locationIntegrity'
import {
 clampHouseRadius,
 completeTechnicianRequest,
 formatCoordinates,
 formatDistance,
 isFlaggedCompletion,
 verifyCompletionLocation,
 type TechnicianRequest
} from '../lib/technicianRequests'
import {validateServiceStep} from '../lib/wizardValidation'
import {MapPreview} from '../components/MapPreview'
import {useApp,displayName,id} from './store'
import {FarmerModal} from './FarmerModal'
import {AiDateSummary} from './AiDateSummary'
import {VoiceDictationControl} from './VoiceDictationControl'
import {useVisitTracker} from './LiveVisits'
import {LOCATION_PROBLEM_REASONS} from './TechnicianCallPanel'
import type {FollowUpVisitPreset} from './FollowUpInbox'
import './easy-use.css'

type Details={breed:string;bull:string;symptoms:string;medicine:string;vaccine:string;dose:string;notes:string}
const detailKeys=['breed','bull','symptoms','medicine','vaccine','dose','notes'] as const
export function ServiceWizard({existing,initialRequest,preset,onSaved}:{existing?:Log;initialRequest?:TechnicianRequest;preset?:FollowUpVisitPreset;onSaved:()=>void}){
 const {state,setState,saveVisit,shared,t,lang,notify,activeUserId}=useApp()
 const original=useRef(existing)
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [step,setStep]=useState(0),[error,setError]=useState(''),[adding,setAdding]=useState(false),[editingFarmer,setEditingFarmer]=useState(false)
 const [farmer,setFarmer]=useState(existing?.farmerId||initialRequest?.farmerId||preset?.farmerId||''),[search,setSearch]=useState(''),[ward,setWard]=useState('all')
 const [linkedRequestId,setLinkedRequestId]=useState(existing?.requestId||initialRequest?.id||'')
 const [species,setSpecies]=useState(existing?.species||preset?.species||'cow'),[tag,setTag]=useState(existing?.animalTag||initialRequest?.animalTag||preset?.animalTag||'')
 const [type,setType]=useState<ServiceType>(existing?.type||initialRequest?.serviceType||preset?.type||'ai'),[date,setDate]=useState(existing?.date||localDate())
 const feedback='completed'
 const [details,setDetails]=useState<Details>(()=>Object.fromEntries(detailKeys.map(k=>[k,existing?.[k]||(k==='notes'?initialRequest?.notes||'':'')])) as Details)
 const [gps,setGps]=useState<VerifiedGeoPoint|null>(
  existing?.lat!=null&&existing.lng!=null
   ?{lat:existing.lat,lng:existing.lng,accuracy:existing.accuracy??null,integrity:existing.locationVerification?.integrity||{source:'web_browser',riskLevel:'unverified_web',flags:['web_fallback_unverified_os'],isMockOs:null,mockAppEnabled:null,playIntegrityPassed:null,deviceRooted:null}}
   :initialRequest?.status==='completed'&&initialRequest.completionLocation
   ?{...initialRequest.completionLocation,integrity:initialRequest.completionIntegrity||{source:'web_browser',riskLevel:'unverified_web',flags:['web_fallback_unverified_os'],isMockOs:null,mockAppEnabled:null,playIntegrityPassed:null,deviceRooted:null}}
   :null
 )
 const [photo,setPhoto]=useState<string|null>(existing?.photo||null),[locating,setLocating]=useState(false)
 const [gpsProblem,setGpsProblem]=useState(false)
 const [overrideProblem,setOverrideProblem]=useState(false)
 const [problemNote,setProblemNote]=useState('')
 const saving=useRef(false),locationRequest=useRef(0)
 const [checkingOut,setCheckingOut]=useState(false)
 useEffect(()=>()=>{locationRequest.current++},[])
 const formRef=useRef<HTMLFormElement>(null)
 useEffect(()=>{const heading=formRef.current?.querySelector<HTMLElement>('h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}},[step])
 const tracker=useVisitTracker(farmer,type,activeUserId,feedback)
 const selected=state.farmers.find(f=>f.id===farmer)
 const farmerOpenRequests=(state.technicianRequests||[]).filter(r=>r.farmerId===farmer&&r.status==='pending')
 const linkedRequest=(state.technicianRequests||[]).find(r=>r.id===linkedRequestId)
 const permittedRadius=clampHouseRadius(state.houseAreaRadiusMeters??linkedRequest?.permittedRadiusMeters)
 const requireAndroidApp=Boolean(state.requireAndroidAppForCompletion)
 const effectiveLocation:VerifiedGeoPoint|null=tracker.sharing&&tracker.point
  ?{...tracker.point,integrity:evaluateWebIntegrity(tracker.point)}
  :gps
 const requiresLocationMatch=Boolean(linkedRequest&&linkedRequest.status==='pending'&&feedback==='completed')
 const checkout=requiresLocationMatch||(!linkedRequest&&needsCheckout(feedback,farmer,activeUserId,existing))
 const keepCheckout=feedback==='completed'&&!!existing?.checkedOutAt&&!checkout
 const liveCheck=linkedRequest&&effectiveLocation
  ?verifyCompletionLocation(linkedRequest.applicantLocation,effectiveLocation,permittedRadius)
  :null
 const hasSpoofBlock=Boolean(effectiveLocation?.integrity?.riskLevel==='spoofed')
 const hasLocationProblem=requiresLocationMatch&&!hasSpoofBlock&&(gpsProblem||(liveCheck!==null&&!liveCheck.allowed))
 const visibleDetails:readonly (keyof Details)[]=type==='ai'?['breed','bull','notes']:type==='vaccination'?['vaccine','dose','notes']:type==='treatment'?['symptoms','medicine','notes']:['notes']
 const matches=state.farmers.filter(f=>(ward==='all'||f.ward===Number(ward))&&[f.name,f.nameNe,f.phone,String(f.ward)].join(' ').toLowerCase().includes(search.toLowerCase()))
 const labels=[tr('किसान','Farmer'),tr('पशु','Animal'),tr('सेवा','Service'),tr('जाँच र सुरक्षित','Review and save')]

 function chooseFarmer(next:string){
  if(next===farmer){setAdding(false);return}
  locationRequest.current++;tracker.stop();setGps(null);setPhoto(null);setLocating(false);setTag('');setFarmer(next);setAdding(false);setError('')
  setGpsProblem(false);setOverrideProblem(false);setProblemNote('')
  const openForFarmer=(state.technicianRequests||[]).find(r=>r.farmerId===next&&r.status==='pending')
  setLinkedRequestId(openForFarmer?.id||'')
  if(openForFarmer){
   setType(openForFarmer.serviceType)
   if(openForFarmer.animalTag)setTag(openForFarmer.animalTag)
  }
 }

 function validate(at:number){
  const issue=validateServiceStep(at,{hasFarmer:!!selected,tag,type,date,today:localDate(),details})
  const messages={farmer:tr('पहिले किसान छान्नुहोस्।','Choose a farmer first.'),tag:tr('पशुको ट्याग नम्बर छान्नुहोस् वा लेख्नुहोस्।','Choose or enter the animal tag.'),date:tr('आज वा अघिको सेवा मिति छान्नुहोस्।','Choose today or an earlier service date.'),details:tr('आवश्यक सेवा विवरण पूरा गर्नुहोस्।','Complete the required service details.')}
  return issue?messages[issue]:''
 }
 function advance(){const issue=validate(step);if(issue){setError(issue);return}setError('');setStep(s=>Math.min(3,s+1));window.scrollTo(0,0)}
 function back(){setError('');setStep(s=>Math.max(0,s-1));window.scrollTo(0,0)}

 async function capture():Promise<VerifiedGeoPoint|null>{
  setLocating(true)
  setError('')
  const request=++locationRequest.current
  const res=await captureCurrentLocation()
  if(request!==locationRequest.current)return null
  setLocating(false)
  if(!res.ok){
   setGpsProblem(true)
   setError(requiresLocationMatch
    ?geolocationErrorMessage(res.reason,lang)
    :tr('जीपीएस अनुमति वा स्थान उपलब्ध छैन। जीपीएस बिना पनि सुरक्षित गर्न सक्नुहुन्छ।','Location unavailable. You can save without GPS.'))
   return null
  }
  setGpsProblem(false)
  setGps(res.point)
  return res.point
 }

 function logSecurityAlert(req:TechnicianRequest,integrity:LocationIntegrity,loc?:VerifiedGeoPoint|null){
  const alert:LocationSecurityAlert={
   id:id(),
   requestId:req.id,
   farmerId:req.farmerId,
   technicianUserId:activeUserId,
   detectedAt:new Date().toISOString(),
   source:integrity.source,
   riskLevel:integrity.riskLevel,
   flags:integrity.flags,
   ...(loc?{reportedLocation:{lat:loc.lat,lng:loc.lng,accuracy:loc.accuracy}}:{}),
   ...(integrity.travelSpeedKmh?{travelSpeedKmh:integrity.travelSpeedKmh}:{})
  }
  setState(s=>({...s,locationAlerts:[alert,...(s.locationAlerts||[])]}))
 }

 async function save(){
  if(shared&&original.current?.revision!==existing?.revision){
   setError(tr('अभिलेख फेरिएको छ। फेरि खोल्नुहोस्।','The record changed while editing. Reopen it to continue.'))
   return
  }
  for(let i=0;i<3;i++){const issue=validate(i);if(issue){setStep(i);setError(issue);return}}
  if(feedback==='completed'&&!(photo||'').trim()){
   setError(tr(
    'काम सम्पन्न सुरक्षित गर्नुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
    'Please capture 1 combined proof photo showing the farmer, citizenship, and treated animal before saving as completed.'
   ))
   return
  }
  if(state.rates[type]===null){setError(tr('प्रशासनले पहिले यस सेवाको दर तोक्नुपर्छ।','Administration must set the service rate first.'));return}
  if(saving.current||locating)return
  saving.current=true
  let completed=false
  try{
   let location=keepCheckout?gps:effectiveLocation
   let checkedOutAt=keepCheckout?existing?.checkedOutAt:undefined
   if(checkout){
    setCheckingOut(true)
    setError('')
    if(!linkedRequest){
     const request=++locationRequest.current
     try{
      const point=await captureCheckout(navigator.geolocation)
      if(request!==locationRequest.current)return
      location={...point,integrity:evaluateWebIntegrity(point)}
      checkedOutAt=point.checkedOutAt
     }catch{
      if(request===locationRequest.current)setError(checkoutError(lang))
      return
     }
    }
   }
   let verifiedMeta:Log['locationVerification']=linkedRequest&&existing?.requestId===linkedRequest.id?existing.locationVerification:undefined
   let completedRequestUpdate:TechnicianRequest|null=null
   const logId=existing?.id||id()

   if(requiresLocationMatch&&linkedRequest){
    const runtimeSource=detectLocationBridge()
    const skipRedundantGps=overrideProblem&&gpsProblem&&!location&&!isNativeAndroidSource(runtimeSource)
    if(!skipRedundantGps){
     const request=locationRequest.current+1
     location=await capture()
     if(request!==locationRequest.current)return
    }
    const check=verifyCompletionLocation(linkedRequest.applicantLocation,location,permittedRadius)
    const baseOptions={
     permittedRadiusMeters:permittedRadius,
     linkedLogId:logId,
     problemNote:problemNote.trim()||details.notes.trim()||t(type),
     completionPhoto:photo||undefined,
     requireCompletionPhoto:true,
     integrity:location?.integrity,
     priorCompletions:state.technicianRequests||[],
     requireAndroidApp
    }
    if(check.allowed&&location&&check.distanceMeters!==null){
     const result=completeTechnicianRequest(linkedRequest,activeUserId,location,new Date().toISOString(),baseOptions)
     if(!result.ok){
      if(result.reason==='missing_completion_photo'){
       setError(tr(
        'काम सम्पन्न सुरक्षित गर्नुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
        'Please capture 1 combined proof photo showing the farmer, citizenship, and treated animal before saving as completed.'
       ))
       return
      }
      if(result.reason==='mock_location_detected'&&result.integrity){
       logSecurityAlert(linkedRequest,result.integrity,location)
       setError(tr(
        `नक्कली जीपीएस रोकियो (${result.integrity.flags.map(f=>integrityFlagLabel(f,'ne')).join(' · ')})। डेभलपर विकल्पबाट नक्कली स्थान बन्द गर्नुहोस्।`,
        `Mock / fake GPS blocked (${result.integrity.flags.map(f=>integrityFlagLabel(f,'en')).join(' · ')}). Disable mock locations in Android Developer Options.`
       ))
       return
      }
      if(result.reason==='android_app_required'){
       setError(tr('प्रशासनले एन्ड्रोइड एपबाट मात्र कार्य सम्पन्न गर्न अनुमति दिएको छ।','Administration requires the Rupa Android App (OS-level mock check) to save completed calls.'))
       return
      }
      setError(tr('स्थान प्रमाणित हुन सकेन।','Location verification failed.'))
      return
     }
     completedRequestUpdate=result.request
     const flagged=isFlaggedCompletion(result.request)
     verifiedMeta={
      applicantLat:linkedRequest.applicantLocation.lat,
      applicantLng:linkedRequest.applicantLocation.lng,
      distanceMeters:check.distanceMeters,
      permittedRadiusMeters:check.permittedRadiusMeters,
      verified:!flagged,
      status:'verified',
      ...(result.request.completionIntegrity?{integrity:result.request.completionIntegrity}:{})
     }
    }else if(overrideProblem){
     const trimmedNote=problemNote.trim()
     if(!trimmedNote){
      setError(tr('समस्याको कारण छान्नुहोस् वा लेख्नुहोस्।','Please select or enter the reason for the location problem.'))
      return
     }
     const result=completeTechnicianRequest(linkedRequest,activeUserId,location??null,new Date().toISOString(),{
      ...baseOptions,
      allowProblemOverride:true,
      problemNote:trimmedNote
     })
     if(!result.ok){
      if(result.reason==='missing_completion_photo'){
       setError(tr(
        'काम सम्पन्न सुरक्षित गर्नुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
        'Please capture 1 combined proof photo showing the farmer, citizenship, and treated animal before saving as completed.'
       ))
       return
      }
      if(result.reason==='mock_location_detected'&&result.integrity){
       logSecurityAlert(linkedRequest,result.integrity,location)
       setError(tr('नक्कली जीपीएस प्रयोग गर्दा समस्या विकल्प मान्य हुँदैन।','Mock GPS detected — problem override is blocked.'))
       return
      }
      if(result.reason==='android_app_required'){
       setError(tr('प्रशासनले एन्ड्रोइड एपबाट मात्र कार्य सम्पन्न गर्न अनुमति दिएको छ।','Administration requires the Rupa Android App to complete calls.'))
       return
      }
      setError(tr('सेवा सम्पन्न सुरक्षित गर्न सकिएन।','Could not save problem completion.'))
      return
     }
     completedRequestUpdate=result.request
     verifiedMeta={
      applicantLat:linkedRequest.applicantLocation.lat,
      applicantLng:linkedRequest.applicantLocation.lng,
      distanceMeters:check.distanceMeters,
      permittedRadiusMeters:check.permittedRadiusMeters,
      verified:false,
      status:result.request.completionLocationStatus,
      problemNote:trimmedNote,
      ...(result.request.completionIntegrity?{integrity:result.request.completionIntegrity}:{})
     }
    }else{
     if(requireAndroidApp&&!isNativeAndroidSource(location?.integrity?.source)){
      setError(tr('प्रशासनले एन्ड्रोइड एपबाट मात्र कार्य सम्पन्न गर्न अनुमति दिएको छ।','Administration requires the Rupa Android App (OS-level mock check) to complete calls.'))
      return
     }
     if(location?.integrity?.riskLevel==='spoofed'){
      logSecurityAlert(linkedRequest,location.integrity,location)
      setError(tr(
       `नक्कली जीपीएस रोकियो (${location.integrity.flags.map(f=>integrityFlagLabel(f,'ne')).join(' · ')})।`,
       `Mock / fake GPS blocked (${location.integrity.flags.map(f=>integrityFlagLabel(f,'en')).join(' · ')}).`
      ))
      return
     }
     const dist=check.distanceMeters
     setError(check.reason==='out_of_range'&&dist!=null
      ?tr(
       `स्थान मिलेन! तपाईं निवेदकको घरबाट ${formatDistance(dist,'ne')} टाढा हुनुहुन्छ (अधिकतम ${check.permittedRadiusMeters} मि.)। समस्या परेको भए तल कारण लेखेर सम्पन्न गर्न सक्नुहुन्छ — तपाईंको स्थान प्रशासनले हेर्नेछ।`,
       `Location mismatch! You are ${formatDistance(dist,'en')} away from the applicant's house (max ${check.permittedRadiusMeters} m). If a problem occurred, enable the problem option below to still complete — administration will see your completion location.`
      )
      :tr(
       'जीपीएस स्थान लिन सकिएन। समस्या परेको भए तल कारण लेखेर सम्पन्न गर्न सक्नुहुन्छ।',
       'GPS location could not be captured. If a problem occurred, enable the problem option below to still complete.'
      ))
     return
    }
   }else if(linkedRequest?.status==='completed'){
    const flagged=isFlaggedCompletion(linkedRequest)
    verifiedMeta={
     applicantLat:linkedRequest.applicantLocation.lat,
     applicantLng:linkedRequest.applicantLocation.lng,
     distanceMeters:linkedRequest.completionDistanceMeters??null,
     permittedRadiusMeters:linkedRequest.permittedRadiusMeters,
     verified:!flagged,
     status:linkedRequest.completionLocationStatus??'verified',
     ...(linkedRequest.completionProblemNote?{problemNote:linkedRequest.completionProblemNote}:{}),
     ...(linkedRequest.completionIntegrity?{integrity:linkedRequest.completionIntegrity}:{})
    }
    if(linkedRequest.completionLocation){
     location={...linkedRequest.completionLocation,integrity:linkedRequest.completionIntegrity||{source:'web_browser',riskLevel:'unverified_web',flags:['web_fallback_unverified_os'],isMockOs:null,mockAppEnabled:null,playIntegrityPassed:null,deviceRooted:null}}
    }
   }

   const completedCall=completedRequestUpdate||(linkedRequest?.status==='completed'?linkedRequest:null)
   if(completedCall&&feedback==='completed')checkedOutAt=completedCall.completedAt
   const cleanDetails=Object.fromEntries(detailKeys.map(k=>[k,visibleDetails.includes(k)?details[k].trim():''])) as Details
   const log:Log={
    ...estimateAiDates(type,species,date,feedback),
    ...cleanDetails,
    id:logId,
    farmerId:farmer,
    userId:activeUserId,
    type,
    date,
    species,
    animalTag:tag.trim()||undefined,
    feedback,
    lat:location?.lat??null,
    lng:location?.lng??null,
    accuracy:location?.accuracy??null,
    checkedOutAt,
    photo,
    status:'pending',
    reason:'',
    rate:state.rates[type]??0,
    ...(linkedRequest?{requestId:linkedRequest.id}:{}),
    ...(verifiedMeta?{locationVerification:verifiedMeta}:{})
   }
   if(!await saveVisit(log,existing,linkedRequest,completedRequestUpdate)){
    setError(tr('सुरक्षित भएन। भण्डारण र अभिलेखमा भएका परिवर्तन जाँच्नुहोस्।','Could not save. Check browser storage and whether the record, call or rate changed.'))
    return
   }
   tracker.stop()
   completed=true
   if(!shared)notify(completedRequestUpdate
    ?(isFlaggedCompletion(completedRequestUpdate)
     ?tr('सम्पन्न सुरक्षित गरियो। तपाईंले सम्पन्न गरेको स्थान प्रशासनले हेर्न सक्नेछ।','Completed and saved. Your completion location is recorded for administration review.')
     :tr('स्थान प्रमाणित भयो र सेवा सुरक्षित गरियो।','Location verified and service saved.'))
    :checkedOutAt?tr('चेकआउट यस ब्राउजरमा सुरक्षित भयो।','Checkout saved on this browser.'):t('local'))
   onSaved()
  }finally{
   setCheckingOut(false)
   if(!completed)saving.current=false
  }
 }

 function detail(k:keyof Details,required=false){const breeds=species==='buffalo'?['Local','Murrah','Crossbred']:species==='cow'?['Local','Jersey','Holstein Friesian','Crossbred']:['Local','Crossbred'];const suggestions=[...new Set([...(k==='breed'?breeds:[]),...state.logs.map(l=>l[k]).filter(Boolean)])];return <div className="wizard-detail">{k==='breed'&&<div className="easy-choices">{suggestions.map(v=><button type="button" key={v} aria-pressed={details[k]===v} className={details[k]===v?'easy-choice selected':'easy-choice'} onClick={()=>setDetails(d=>({...d,[k]:v}))}>{v}</button>)}</div>}{k==='notes'?<div className="completion-note-field"><div className="note-field-head"><label htmlFor="wizard-notes-input">{t(k)}{required&&<small>{tr('अनिवार्य','Required')}</small>}</label><VoiceDictationControl lang={lang} value={details.notes} onChange={v=>setDetails(d=>({...d,notes:v}))}/></div><input id="wizard-notes-input" value={details[k]} onChange={e=>setDetails(d=>({...d,[k]:e.target.value}))} list={'wizard-'+k}/><datalist id={'wizard-'+k}>{suggestions.map(v=><option key={v} value={v}/>)}</datalist></div>:<label>{t(k)}{required&&<small>{tr('अनिवार्य','Required')}</small>}<input value={details[k]} onChange={e=>setDetails(d=>({...d,[k]:e.target.value}))} list={'wizard-'+k}/><datalist id={'wizard-'+k}>{suggestions.map(v=><option key={v} value={v}/>)}</datalist></label>}</div>}
 return <><form ref={formRef} className="panel easy-wizard" onSubmit={e=>{e.preventDefault();if(step===3)void save();else advance()}} noValidate>
 <div className="wizard-progress" aria-label={tr('सेवा दर्ताका चरण','Service entry steps')}><span>{tr('चरण','Step')} {step+1} / 4</span><progress value={step+1} max={4}/><strong>{labels[step]}</strong></div>
 {step===0&&<><h2>{tr('किसान छान्नुहोस्','Choose a farmer')}</h2><label>{tr('वडा','Ward')}<select value={ward} onChange={e=>setWard(e.target.value)}><option value="all">{t('all')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label>
 <label>{tr('नाम वा फोनबाट खोज्नुहोस्','Search by name or phone')}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <div className="easy-choices">{matches.slice(0,20).map(f=><button type="button" key={f.id} className={farmer===f.id?'easy-choice selected':'easy-choice'} aria-pressed={farmer===f.id} onClick={()=>chooseFarmer(f.id)}><b>{displayName(f,lang)}</b><small>{t('ward')} {f.ward} · {f.phone||'—'}</small></button>)}</div>
 {!matches.length&&<p>{tr('किसान भेटिएन। खोज बदल्नुहोस् वा नयाँ किसान थप्नुहोस्।','No farmers found. Change the search or add a farmer.')}</p>}{matches.length>20&&<p>{tr('थप नतिजाका लागि खोज साँघुरो गर्नुहोस्।','Refine the search for more results.')}</p>}
 {selected&&<p className="selection-note"><Check size={18}/> {displayName(selected,lang)}</p>}
 {(farmerOpenRequests.length>0||initialRequest)&&<label>
  {tr('किसानको प्राविधिक अनुरोधसँग जोड्नुहोस्','Link to farmer technician call')}
  <select value={linkedRequestId} onChange={e=>setLinkedRequestId(e.target.value)} disabled={Boolean(initialRequest)}>
   {!initialRequest&&<option value="">{tr('छुट्टै भ्रमण (अनुरोध बिना)','Separate visit (no call linked)')}</option>}
   {initialRequest&&!farmerOpenRequests.some(r=>r.id===initialRequest.id)&&<option value={initialRequest.id}>{t(initialRequest.serviceType)} · {initialRequest.requestedDate} ({initialRequest.status})</option>}
   {farmerOpenRequests.map(r=><option key={r.id} value={r.id}>{t(r.serviceType)}{r.animalTag?` · ${r.animalTag}`:''} · {r.requestedDate} ({tr(`दायरा ${permittedRadius} मि.`,`Range ${permittedRadius} m`)})</option>)}
  </select>
 </label>}
 <div className="inline-actions"><button type="button" className="secondary" onClick={()=>setAdding(true)}><Plus size={18}/>{t('addFarmer')}</button>{selected&&<button type="button" className="secondary" onClick={()=>setEditingFarmer(true)}><Pencil size={16}/>{tr('किसान / पशु सम्पादन','Edit farmer / animals')}</button>}</div></>}
 {step===1&&<><h2>{tr('पशु छान्नुहोस्','Choose the animal')}</h2><div className="easy-choices">{[['cow',tr('गाई','Cow')],['buffalo',tr('भैंसी','Buffalo')],['goat',tr('बाख्रा','Goat')]].map(([v,label])=><button type="button" key={v} aria-pressed={species===v} className={species===v?'easy-choice selected':'easy-choice'} onClick={()=>setSpecies(v)}>{label}</button>)}</div>
 <div className="easy-choices">{selected?.animals.map(a=><button type="button" key={a} aria-pressed={tag===a} className={tag===a?'easy-choice selected':'easy-choice'} onClick={()=>setTag(a)}>{a}</button>)}</div>
 <label>{tr('पशुको ट्याग नम्बर','Animal tag number')}<input value={tag} onChange={e=>setTag(e.target.value)} placeholder={tr('नयाँ ट्याग भए लेख्नुहोस्','Enter a new tag if needed')}/></label></>}
 {step===2&&<><h2>{tr('सेवाको विवरण','Service details')}</h2><div className="easy-choices">{serviceTypes.map(k=><button type="button" key={k} aria-pressed={type===k} className={type===k?'easy-choice selected':'easy-choice'} onClick={()=>setType(k)}><img className="service-art" src={'/services/'+k+'.svg'} alt=""/>{t(k)}</button>)}</div>
 <label>{t('date')}<input type="date" max={localDate()} value={date} onChange={e=>setDate(e.target.value)}/></label>
 {type==='ai'&&<>{detail('breed',true)}{detail('bull',true)}</>}{type==='vaccination'&&<>{detail('vaccine',true)}{detail('dose',true)}</>}{type==='treatment'&&<>{detail('symptoms',true)}{detail('medicine',true)}</>}
 {detail('notes')}</>}
 {step===3&&<><h2>{tr('विवरण जाँच्नुहोस्','Review details')}</h2><dl className="wizard-summary"><div><dt>{t('farmer')}</dt><dd>{displayName(selected,lang)}</dd></div><div><dt>{t('animals')}</dt><dd>{tag||'—'} · {species==='cow'?tr('गाई','Cow'):species==='buffalo'?tr('भैंसी','Buffalo'):tr('बाख्रा','Goat')}</dd></div><div><dt>{t('service')}</dt><dd>{t(type)}</dd></div><div><dt>{t('date')}</dt><dd>{date}</dd></div>{visibleDetails.filter(k=>details[k]).map(k=><div key={k}><dt>{t(k)}</dt><dd>{details[k]}</dd></div>)}</dl>
 <AiDateSummary log={{type,species,date,feedback}} lang={lang}/>
 {linkedRequest&&<div className="location-capture-box">
  <b><MapPin size={18}/> {tr('निवेदकको स्थान प्रमाणीकरण','Applicant location verification')}</b>
  <p className="location-meta">
   {tr('निवेदकको स्थान','Applicant coordinates')}: {formatCoordinates(linkedRequest.applicantLocation)} · {tr(`अनुमति दायरा ${permittedRadius} मि.`,`Permitted house range ${permittedRadius} m`)}
  </p>
  {linkedRequest.status==='completed'?(isFlaggedCompletion(linkedRequest)?<p className="flagged-note">
   <TriangleAlert size={17}/> {tr('स्थान फरक सहित सम्पन्न (प्रशासन जाँच)','Completed with location problem (admin review)')}
  </p>:<p className="verified-note">
   <ShieldCheck size={17}/> {linkedRequest.completionDistanceMeters!=null?tr(`स्थान पहिले नै प्रमाणित भयो (${formatDistance(linkedRequest.completionDistanceMeters,'ne')})`,`Already location-verified (${formatDistance(linkedRequest.completionDistanceMeters,'en')})`):tr('स्थान प्रमाणित भयो','Location verified')}
  </p>):requiresLocationMatch?<>
   {liveCheck?.allowed&&liveCheck.distanceMeters!=null&&<p className="verified-note">
    <ShieldCheck size={17}/> {tr(`स्थान मिल्यो · निवेदकको घरबाट ${formatDistance(liveCheck.distanceMeters,'ne')} (${permittedRadius} मि. भित्र)`,`Location matches · ${formatDistance(liveCheck.distanceMeters,'en')} from applicant (within ${permittedRadius} m)`)}
   </p>}
   {liveCheck&&!liveCheck.allowed&&liveCheck.distanceMeters!=null&&<p className="reason location-mismatch">
    <ShieldAlert size={17}/> {tr(`दायरा बाहिर · निवेदकको घरबाट ${formatDistance(liveCheck.distanceMeters,'ne')} टाढा (अधिकतम ${permittedRadius} मि.)`,`Out of range · ${formatDistance(liveCheck.distanceMeters,'en')} away (max ${permittedRadius} m)`)}
   </p>}
   {!liveCheck&&!gpsProblem&&<p className="chart-caption">
    {tr(`"सम्पन्न" सुरक्षित गर्दा निवेदकको घरबाट ${permittedRadius} मि. भित्र जाँच हुन्छ। समस्या परेमा तपाईंले सम्पन्न गरेको स्थान प्रशासनमा रेकर्ड हुन्छ।`,`Saving as Completed checks GPS within ${permittedRadius} m of the applicant's house. If a problem occurs, your completion location is recorded for administration.`)}
   </p>}
   {hasLocationProblem&&<div className="problem-override-box">
    <button
     type="button"
     className={overrideProblem?'warning-btn':'secondary'}
     aria-pressed={overrideProblem}
     onClick={()=>{setOverrideProblem(v=>!v);setError('')}}
    >
     <TriangleAlert size={17}/> {overrideProblem?tr('समस्यासहित सम्पन्न सक्रिय छ (स्थान प्रशासनमा जान्छ)','Problem override enabled (location sent to admin)'):tr('समस्या भयो — अझै सम्पन्न चिन्ह लगाउनुहोस् (स्थान प्रशासनमा जान्छ)','Problem occurred — still complete (send location to admin)')}
    </button>
    {overrideProblem&&<>
     <div className="chips">
      {LOCATION_PROBLEM_REASONS.map(([ne,en])=>{
       const label=lang==='ne'?ne:en
       return <button type="button" key={en} className={problemNote===label?'chip chosen':'chip'} onClick={()=>{setProblemNote(label);setError('')}}>{label}</button>
      })}
     </div>
     <label>
      {tr('समस्याको कारण','Problem reason')}
      <input value={problemNote} onChange={e=>{setProblemNote(e.target.value);setError('')}} placeholder={tr('के समस्या भयो लेख्नुहोस्','Explain the location problem')}/>
     </label>
    </>}
   </div>}
  </>:<p className="chart-caption">
   {tr('भ्रमण सम्पन्न नभएको हुँदा स्थान मिलान अनिवार्य छैन।','Location match is checked when marking the visit completed.')}
  </p>}
  <MapPreview
   lat={linkedRequest.applicantLocation.lat}
   lng={linkedRequest.applicantLocation.lng}
   radiusMeters={permittedRadius}
   primaryLabel={tr('निवेदकको घर/गोठ','Applicant house/farm')}
   secondary={effectiveLocation?{
    lat:effectiveLocation.lat,
    lng:effectiveLocation.lng,
    label:tr('प्राविधिकको स्थान','Technician location'),
    matched:liveCheck?.allowed??true
   }:null}
   height={190}
  />
 </div>}
 {checkout?<p className="checkout-note"><MapPin size={20}/>{shared?tr('चेकआउट गर्दा स्थान, समय र शुद्धता प्रशासनलाई पठाइन्छ।','Checkout sends your location, time and accuracy to administration when synced.'):tr('चेकआउट गर्दा अहिलेको जीपीएस स्थान, समय र शुद्धता यस ब्राउजरमा प्रशासनलाई देखिने गरी सुरक्षित हुन्छ।','Checkout records your current GPS location, time and accuracy for administration on this browser only.')}</p>
 :keepCheckout?<p className="checkout-note"><MapPin size={20}/>{tr('पहिलेको चेकआउट स्थान र समय कायम रहनेछ।','Original checkout location and time will be retained.')} {checkoutTime(existing!.checkedOutAt!,lang)}</p>:null}
 {!keepCheckout&&(!checkout||requiresLocationMatch)&&<><button type="button" className="secondary" disabled={locating||checkingOut} onClick={()=>void capture()}><MapPin size={20}/>{locating?tr('जीपीएस लिइँदैछ…','Capturing GPS…'):tr('जीपीएस लिनुहोस्','Capture GPS')}</button>{gps&&<small>{formatCoordinates(gps)}{gps.accuracy!==null?` · ±${Math.round(gps.accuracy)} ${tr('मि.','m')}`:''}</small>}</>}
 {!shared&&!keepCheckout&&<button type="button" disabled={checkingOut} className="secondary" onClick={tracker.sharing?tracker.stop:tracker.start}>{tracker.sharing?tr('स्थान साझा गर्न रोक्नुहोस्','Stop sharing location'):tr('भ्रमणको स्थान साझा गर्नुहोस्','Share visit location')}</button>}
 <div className="completion-photo-box">
  <div className="completion-photo-head">
   <strong><Camera size={15}/> {feedback==='completed'?tr('प्रमाण तस्बिर (अनिवार्य)','Proof photo (required)'):tr('प्रमाण तस्बिर (ऐच्छिक)','Proof photo (optional)')}</strong>
   {photo&&photo.startsWith('data:image/')&&<span className="photo-size-pill">{formatPhotoSizeKb(estimateDataUrlBytes(photo),lang)} · {tr('वेबपी','WebP')}</span>}
  </div>
  <p className="completion-photo-hint">
   {tr(
    'किसान, नागरिकता र उपचार गरिएको पशुसँगै स्पष्ट देखिने १ वटा तस्बिर लिनुहोस्। (स्टोरेज बचाउन स्वतः कम्प्रेस हुन्छ)',
    'Take 1 combined photo with the farmer, their citizenship, and the treated animal. (Auto-compressed to save storage)'
   )}
  </p>
  <div className="inline-actions req-compact-actions" style={{margin:0}}>
   <label className="secondary compact file-button">
    <Camera size={14}/> {photo?tr('तस्बिर बदल्नुहोस्','Retake photo'):tr('तस्बिर लिनुहोस्','Take / upload photo')}
    <input type="file" accept="image/*" capture="environment" onChange={async e=>{const f=e.target.files?.[0];if(f)try{setPhoto(await compressImage(f));setError('')}catch{notify(t('error'))}e.target.value=''}}/>
   </label>
   {photo&&<button type="button" className="text-button" style={{marginLeft:0,display:'inline-flex',alignItems:'center',gap:'.2rem'}} onClick={()=>setPhoto(null)}>
    <X size={13}/> {tr('हटाउनुहोस्','Remove')}
   </button>}
  </div>
  {photo&&<div className="completion-photo-preview"><ServicePhoto value={photo}/></div>}
 </div>
 {state.rates[type]===null&&<p className="reason">{tr('प्रशासनको रिपोर्ट पृष्ठमा यो सेवाको दर तोक्नुहोस्।','Set this service rate in administration reports first.')}</p>}</>}
 {error&&<p className="reason" role="alert">{error}</p>}
 <div className="wizard-actions">{step>0&&<button type="button" disabled={checkingOut||locating} className="secondary" onClick={back}><ArrowLeft size={20}/>{tr('पछाडि','Back')}</button>}<button className="primary" type="submit" disabled={checkingOut||locating}>{step===3?<><Check size={20}/>{checkingOut?tr('स्थान लिँदै…','Locating…'):checkout?tr('चेकआउट र सुरक्षित','Check out and save'):t('save')}</>:<>{tr('अगाडि','Next')} <ArrowRight size={20}/></>}</button></div>
 </form>{adding&&<FarmerModal onClose={()=>setAdding(false)} onAdded={chooseFarmer}/>}{editingFarmer&&selected&&<FarmerModal existing={selected} onClose={()=>setEditingFarmer(false)}/>}</>
}
