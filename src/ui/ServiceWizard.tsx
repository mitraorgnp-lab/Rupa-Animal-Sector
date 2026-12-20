import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Camera,MapPin,Plus,Check} from 'lucide-react'
import {serviceTypes,localDate,wardLabel,type Log,type ServiceType} from '../data/records'
import {estimateAiDates} from '../lib/aiDates'
import {compressImage} from '../lib/imageCompress'
import {captureCheckout,checkoutError,checkoutTime,needsCheckout} from '../lib/checkout'
import {validateServiceStep} from '../lib/wizardValidation'
import {useApp,displayName,id} from './store'
import {FarmerModal} from './FarmerModal'
import {AiDateSummary} from './AiDateSummary'
import {useVisitTracker} from './LiveVisits'
import './easy-use.css'

type Details={breed:string;bull:string;symptoms:string;medicine:string;vaccine:string;dose:string;notes:string}
const detailKeys=['breed','bull','symptoms','medicine','vaccine','dose','notes'] as const
export function ServiceWizard({existing,onSaved}:{existing?:Log;onSaved:()=>void}){
 const {state,saveVisit,t,lang,notify,activeUserId}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [step,setStep]=useState(0),[error,setError]=useState(''),[adding,setAdding]=useState(false)
 const [farmer,setFarmer]=useState(existing?.farmerId||''),[search,setSearch]=useState(''),[ward,setWard]=useState('all')
 const [species,setSpecies]=useState(existing?.species||'cow'),[tag,setTag]=useState(existing?.animalTag||'')
 const [type,setType]=useState<ServiceType>(existing?.type||'ai'),[date,setDate]=useState(existing?.date||localDate())
 const [feedback,setFeedback]=useState(existing?.feedback||'completed')
 const [details,setDetails]=useState<Details>(()=>Object.fromEntries(detailKeys.map(k=>[k,existing?.[k]||''])) as Details)
 const [gps,setGps]=useState<{lat:number;lng:number;accuracy:number}|null>(existing?.lat!=null&&existing.lng!=null?{lat:existing.lat,lng:existing.lng,accuracy:existing.accuracy||0}:null)
 const [photo,setPhoto]=useState<string|null>(existing?.photo||null),[locating,setLocating]=useState(false)
 const saving=useRef(false),locationRequest=useRef(0)
 const [checkingOut,setCheckingOut]=useState(false)
 const checkout=needsCheckout(feedback,farmer,activeUserId,existing)
 const keepCheckout=feedback==='completed'&&!!existing?.checkedOutAt&&!checkout
 useEffect(()=>()=>{locationRequest.current++},[])
 const formRef=useRef<HTMLFormElement>(null)
 useEffect(()=>{const heading=formRef.current?.querySelector<HTMLElement>('h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}},[step])
 const tracker=useVisitTracker(farmer,type,activeUserId,feedback)
 const selected=state.farmers.find(f=>f.id===farmer)
 const visibleDetails:readonly (keyof Details)[]=type==='ai'?['breed','bull','notes']:type==='vaccination'?['vaccine','dose','notes']:type==='treatment'?['symptoms','medicine','notes']:['notes']
 const matches=state.farmers.filter(f=>(ward==='all'||f.ward===Number(ward))&&[f.name,f.nameNe,f.phone,String(f.ward)].join(' ').toLowerCase().includes(search.toLowerCase()))
 const labels=[tr('किसान','Farmer'),tr('पशु','Animal'),tr('सेवा','Service'),tr('जाँच र सुरक्षित','Review and save')]
 function chooseFarmer(next:string){if(next===farmer){setAdding(false);return}locationRequest.current++;tracker.stop();setGps(null);setPhoto(null);setLocating(false);setTag('');setFarmer(next);setAdding(false);setError('')}
 function validate(at:number){
  const issue=validateServiceStep(at,{hasFarmer:!!selected,tag,type,date,today:localDate(),details})
  const messages={farmer:tr('पहिले किसान छान्नुहोस्।','Choose a farmer first.'),tag:tr('पशुको ट्याग नम्बर छान्नुहोस् वा लेख्नुहोस्।','Choose or enter the animal tag.'),date:tr('आज वा अघिको सेवा मिति छान्नुहोस्।','Choose today or an earlier service date.'),details:tr('आवश्यक सेवा विवरण पूरा गर्नुहोस्।','Complete the required service details.')}
  return issue?messages[issue]:''
 }
 function advance(){const issue=validate(step);if(issue){setError(issue);return}setError('');setStep(s=>Math.min(3,s+1));window.scrollTo(0,0)}
 function back(){setError('');setStep(s=>Math.max(0,s-1));window.scrollTo(0,0)}
 function capture(){if(!navigator.geolocation){setError(tr('GPS उपलब्ध छैन।','GPS is unavailable.'));return}setLocating(true);const request=++locationRequest.current;navigator.geolocation.getCurrentPosition(p=>{if(request!==locationRequest.current)return;setLocating(false);setGps({lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy})},()=>{if(request!==locationRequest.current)return;setLocating(false);setError(tr('GPS अनुमति वा स्थान उपलब्ध छैन। GPS बिना पनि सुरक्षित गर्न सक्नुहुन्छ।','Location unavailable. You can save without GPS.'))},{enableHighAccuracy:true,timeout:15000})}
 async function save(){for(let i=0;i<3;i++){const issue=validate(i);if(issue){setStep(i);setError(issue);return}}
  if(state.rates[type]===null){setError(tr('प्रशासनले पहिले यस सेवाको दर तोक्नुपर्छ।','Administration must set the service rate first.'));return}
  if(saving.current||locating)return
  saving.current=true
  setError('')
  let location=keepCheckout?existing:tracker.sharing?tracker.point||gps:gps
  let checkedOutAt=keepCheckout?existing?.checkedOutAt:undefined
  if(checkout){
   setCheckingOut(true)
   const request=++locationRequest.current
   try{
    const point=await captureCheckout(navigator.geolocation)
    if(request!==locationRequest.current)return
    location=point
    checkedOutAt=point.checkedOutAt
   }catch{
    if(request===locationRequest.current)setError(checkoutError(lang))
    saving.current=false
    return
   }finally{if(request===locationRequest.current)setCheckingOut(false)}
  }
  const cleanDetails=Object.fromEntries(detailKeys.map(k=>[k,visibleDetails.includes(k)?details[k].trim():''])) as Details
  const log:Log={...estimateAiDates(type,species,date,feedback),...cleanDetails,id:existing?.id||id(),farmerId:farmer,userId:activeUserId,type,date,species,animalTag:tag.trim()||undefined,feedback,lat:location?.lat??null,lng:location?.lng??null,accuracy:location?.accuracy??null,checkedOutAt,photo,status:'pending',reason:'',rate:state.rates[type]??0}
  if(!saveVisit(log,existing)){
   saving.current=false
   setError(tr('सुरक्षित भएन। भण्डारण र अभिलेखमा भएका परिवर्तन जाँच्नुहोस्।','Could not save. Check browser storage and whether the record or rate changed.'))
   return
  }
  tracker.stop()
  notify(checkedOutAt?tr('चेकआउट यस ब्राउजरमा सुरक्षित भयो।','Checkout saved on this browser.'):t('local'))
  onSaved()
 }
 function detail(k:keyof Details,required=false){const breeds=species==='buffalo'?['Local','Murrah','Crossbred']:species==='cow'?['Local','Jersey','Holstein Friesian','Crossbred']:['Local','Crossbred'];const suggestions=[...new Set([...(k==='breed'?breeds:[]),...state.logs.map(l=>l[k]).filter(Boolean)])];return <div className="wizard-detail">{k==='breed'&&<div className="easy-choices">{suggestions.map(v=><button type="button" key={v} aria-pressed={details[k]===v} className={details[k]===v?'easy-choice selected':'easy-choice'} onClick={()=>setDetails(d=>({...d,[k]:v}))}>{v}</button>)}</div>}<label>{t(k)}{required&&<small>{tr('अनिवार्य','Required')}</small>}<input value={details[k]} onChange={e=>setDetails(d=>({...d,[k]:e.target.value}))} list={'wizard-'+k}/><datalist id={'wizard-'+k}>{suggestions.map(v=><option key={v} value={v}/>)}</datalist></label></div>}
 return <><form ref={formRef} className="panel easy-wizard" onSubmit={e=>{e.preventDefault();step===3?save():advance()}} noValidate>
 <div className="wizard-progress" aria-label={tr('सेवा दर्ताका चरण','Service entry steps')}><span>{tr('चरण','Step')} {step+1} / 4</span><progress value={step+1} max={4}/><strong>{labels[step]}</strong></div>
 {step===0&&<><h2>{tr('किसान छान्नुहोस्','Choose a farmer')}</h2><label>{tr('वडा','Ward')}<select value={ward} onChange={e=>setWard(e.target.value)}><option value="all">{t('all')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label>
 <label>{tr('नाम वा फोनबाट खोज्नुहोस्','Search by name or phone')}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <div className="easy-choices">{matches.slice(0,20).map(f=><button type="button" key={f.id} className={farmer===f.id?'easy-choice selected':'easy-choice'} aria-pressed={farmer===f.id} onClick={()=>chooseFarmer(f.id)}><b>{displayName(f,lang)}</b><small>{t('ward')} {f.ward} · {f.phone||'—'}</small></button>)}</div>
 {!matches.length&&<p>{tr('किसान भेटिएन। खोज बदल्नुहोस् वा नयाँ किसान थप्नुहोस्।','No farmers found. Change the search or add a farmer.')}</p>}{matches.length>20&&<p>{tr('थप नतिजाका लागि खोज साँघुरो गर्नुहोस्।','Refine the search for more results.')}</p>}
 {selected&&<p className="selection-note"><Check size={18}/> {displayName(selected,lang)}</p>}<button type="button" className="secondary" onClick={()=>setAdding(true)}><Plus size={18}/>{t('addFarmer')}</button></>}
 {step===1&&<><h2>{tr('पशु छान्नुहोस्','Choose the animal')}</h2><div className="easy-choices">{[['cow',tr('गाई','Cow')],['buffalo',tr('भैंसी','Buffalo')],['goat',tr('बाख्रा','Goat')]].map(([v,label])=><button type="button" key={v} aria-pressed={species===v} className={species===v?'easy-choice selected':'easy-choice'} onClick={()=>setSpecies(v)}>{label}</button>)}</div>
 <div className="easy-choices">{selected?.animals.map(a=><button type="button" key={a} aria-pressed={tag===a} className={tag===a?'easy-choice selected':'easy-choice'} onClick={()=>setTag(a)}>{a}</button>)}</div>
 <label>{tr('पशुको ट्याग नम्बर','Animal tag number')}<input value={tag} onChange={e=>setTag(e.target.value)} placeholder={tr('नयाँ ट्याग भए लेख्नुहोस्','Enter a new tag if needed')}/></label></>}
 {step===2&&<><h2>{tr('सेवाको विवरण','Service details')}</h2><div className="easy-choices">{serviceTypes.map(k=><button type="button" key={k} aria-pressed={type===k} className={type===k?'easy-choice selected':'easy-choice'} onClick={()=>setType(k)}><img className="service-art" src={'/services/'+k+'.svg'} alt=""/>{t(k)}</button>)}</div>
 <label>{t('date')}<input type="date" max={localDate()} value={date} onChange={e=>setDate(e.target.value)}/></label>
 {type==='ai'&&<>{detail('breed',true)}{detail('bull',true)}</>}{type==='vaccination'&&<>{detail('vaccine',true)}{detail('dose',true)}</>}{type==='treatment'&&<>{detail('symptoms',true)}{detail('medicine',true)}</>}
 <fieldset><legend>{tr('भ्रमण प्रतिक्रिया','Visit feedback')}</legend><div className="easy-choices">{[['completed',tr('सम्पन्न','Completed')],['follow_up',tr('पुनः भ्रमण आवश्यक','Follow-up needed')],['not_completed',tr('सम्पन्न भएन','Not completed')]].map(([value,label])=><button type="button" key={value} aria-pressed={feedback===value} className={feedback===value?'easy-choice selected':'easy-choice'} onClick={()=>setFeedback(value)}>{label}</button>)}</div></fieldset>
 {detail('notes')}</>}
 {step===3&&<><h2>{tr('विवरण जाँच्नुहोस्','Review details')}</h2><dl className="wizard-summary"><div><dt>{t('farmer')}</dt><dd>{displayName(selected,lang)}</dd></div><div><dt>{t('animals')}</dt><dd>{tag||'—'} · {species==='cow'?tr('गाई','Cow'):species==='buffalo'?tr('भैंसी','Buffalo'):tr('बाख्रा','Goat')}</dd></div><div><dt>{t('service')}</dt><dd>{t(type)}</dd></div><div><dt>{t('date')}</dt><dd>{date}</dd></div>{visibleDetails.filter(k=>details[k]).map(k=><div key={k}><dt>{t(k)}</dt><dd>{details[k]}</dd></div>)}</dl>
 <AiDateSummary log={{type,species,date,feedback}} lang={lang}/>
 {checkout?<p className="checkout-note"><MapPin size={20}/>{tr('चेकआउट गर्दा अहिलेको GPS स्थान, समय र शुद्धता यस ब्राउजरमा प्रशासनलाई देखिने गरी सुरक्षित हुन्छ।','Checkout records your current GPS location, time and accuracy for administration on this browser only.')}</p>
 :keepCheckout?<p className="checkout-note"><MapPin size={20}/>{tr('पहिलेको चेकआउट स्थान र समय कायम रहनेछ।','Original checkout location and time will be retained.')} {checkoutTime(existing!.checkedOutAt!,lang)}</p>
 :<><button type="button" className="secondary" disabled={locating} onClick={capture}><MapPin size={20}/>{tr('GPS लिनुहोस्','Capture GPS')}</button>{gps&&<small>±{Math.round(gps.accuracy)} m</small>}</>}
 {!keepCheckout&&<button type="button" className="secondary" disabled={checkingOut} onClick={tracker.sharing?tracker.stop:tracker.start}>{tracker.sharing?tr('स्थान साझा गर्न रोक्नुहोस्','Stop sharing location'):tr('भ्रमणको स्थान साझा गर्नुहोस्','Share visit location')}</button>}
 <label className="photo-input"><Camera size={20}/>{t('photo')}<input type="file" accept="image/*" capture="environment" onChange={async e=>{const f=e.target.files?.[0];if(f)try{setPhoto(await compressImage(f))}catch{notify(t('error'))}}}/></label>{photo&&<img className="preview" src={photo} alt={t('photo')}/>}
 {state.rates[type]===null&&<p className="reason">{tr('प्रशासनको रिपोर्ट पृष्ठमा यो सेवाको दर तोक्नुहोस्।','Set this service rate in administration reports first.')}</p>}</>}
 {error&&<p className="reason" role="alert">{error}</p>}
 <div className="wizard-actions">{step>0&&<button type="button" disabled={checkingOut||locating} className="secondary" onClick={back}><ArrowLeft size={20}/>{tr('पछाडि','Back')}</button>}<button className="primary" type="submit" disabled={checkingOut||locating}>{step===3?<><Check size={20}/>{checkingOut?tr('स्थान लिँदै…','Locating…'):checkout?tr('चेकआउट र सुरक्षित','Check out and save'):t('save')}</>:<>{tr('अगाडि','Next')} <ArrowRight size={20}/></>}</button></div>
 </form>{adding&&<FarmerModal onClose={()=>setAdding(false)} onAdded={chooseFarmer}/>}</>
}
