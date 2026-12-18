import React,{useState,useRef} from 'react'
import {Plus,MapPin,Camera,Download,LogOut,ClipboardPlus,UserRound,CheckCircle,Clock,Wallet,CalendarDays} from 'lucide-react'
import {useApp,displayName,id} from './store'
import {Heading,Status,Empty,Modal,LanguageSwitch} from './common'
import {FarmerModal} from './FarmerModal'
import {serviceTypes,localDate,wardLabel,type Log,type ServiceType} from '../data/records'
import {compressImage} from '../lib/imageCompress'
import {AgriHero} from './AgriHero'
import {AnimatedNumber} from './AnimatedNumber'
import {ConnectionCheck} from './ConnectionCheck'
import {motion} from 'motion/react'
import {useVisitTracker} from './LiveVisits'
import {ProfileAvatar} from './ProfileAvatar'
import {RecordReviewPanel} from './RecordReviewPanel'
import {AiDateSummary} from './AiDateSummary'
import {estimateAiDates} from '../lib/aiDates'
import {FollowUpResponses} from './FollowUpInbox'
type Page='home'|'log'|'logs'|'profile'
export function FieldScreen({page,navigate,onLogout,install}:{page:Page;navigate:(p:Page)=>void;onLogout:()=>void;install:()=>Promise<void>}){
 const {state,setState,t,lang,notify,activeUserId}=useApp()
 const [editing,setEditing]=useState<string|null>(()=>sessionStorage.getItem('rupa-edit-log'))
 const [filter,setFilter]=useState('all')
 const user=state.users.find(u=>u.id===activeUserId)
 const own=state.logs.filter(l=>l.userId===activeUserId)
 const selected=state.logs.find(l=>l.id===editing)
 const openLog=(log?:Log)=>{if(log)sessionStorage.setItem('rupa-edit-log',log.id);else sessionStorage.removeItem('rupa-edit-log');setEditing(log?.id||null);navigate('log')}
 const farmerName=(key:string)=>displayName(state.farmers.find(f=>f.id===key),lang)
 if(page==='log')return <><Heading title="log"/><LogForm key={editing||'new'} existing={selected} onSaved={()=>{sessionStorage.removeItem('rupa-edit-log');setEditing(null);navigate('logs')}}/></>
 if(page==='logs')return <><Heading title="logs"/><div className="chips">{['all','pending','approved','rejected'].map(k=><button key={k} className={filter===k?'chip chosen':'chip'} onClick={()=>setFilter(k)}>{t(k as 'all')}</button>)}</div><div className="log-list">{own.filter(l=>filter==='all'||l.status===filter).map(l=><article className="log-card" key={l.id}><div className="row-between"><span className="eyebrow">{t(l.type)}</span><Status status={l.status}/></div><h3>{farmerName(l.farmerId)}</h3><p><CalendarDays size={16}/> {l.date}</p><AiDateSummary log={l} lang={lang}/>{l.reason&&<p className="reason">{l.reason}</p>}{l.status!=='approved'&&<button className="secondary" onClick={()=>openLog(l)}>{t('resubmit')}</button>}</article>)}{!own.some(l=>filter==='all'||l.status===filter)&&<Empty/>}</div></>
 if(page==='profile')return <><Heading title="profile"/><section className="panel profile-panel"><ProfileAvatar role={user?.role||"technician"} size={88}/><h2>{displayName(user,lang)}</h2><p>{t('wards')} · {user?.wards.join(', ')}</p><p>{user?.email}</p><p><b>{t("license")}</b> · {user?.licenseNumber||t("licenseMissing")}</p><LanguageSwitch/><ConnectionCheck/><button className="secondary" onClick={()=>void install()}><Download size={18}/>{t('install')}</button><button className="secondary" onClick={()=>notify(t('syncInfo'))}>{t('sync')}</button><button className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button></section></>
 const approved=own.filter(l=>l.status==='approved')
 const kpis=[{label:'visits',value:own.filter(l=>l.date===localDate()).length,Icon:CalendarDays},{label:'pending',value:own.filter(l=>l.status==='pending').length,Icon:Clock},{label:'approved',value:approved.length,Icon:CheckCircle},{label:'allowance',value:'रु. '+approved.reduce((n,l)=>n+l.rate,0),Icon:Wallet}] as const
 return <><Heading title="home"/><AgriHero/><div className="kpi-grid">{kpis.map(({label,value,Icon})=><article className="kpi" key={label}><Icon size={23}/><small>{t(label)}</small><strong>{typeof value==='number'?<AnimatedNumber value={value}/>:value}</strong></article>)}</div><button className="primary full" onClick={()=>openLog()}><ClipboardPlus size={21}/>{t('newLog')}</button><FollowUpResponses technicianId={activeUserId}/><RecordReviewPanel kind="farmer_record"/><section className="install-banner"><Download size={22}/><div><b>{t('install')}</b><p>{t('installGuide')}</p></div><button className="secondary" onClick={()=>void install()}>{t('install')}</button></section></>
}
function LogForm({existing,onSaved}:{existing?:Log;onSaved:()=>void}){
 const {state,setState,t,lang,notify,activeUserId}=useApp()
 const [type,setType]=useState<ServiceType>(existing?.type||'ai')
 const [date,setDate]=useState(existing?.date||localDate()),[species,setSpecies]=useState(existing?.species||'cow')
 const [farmer,setFarmer]=useState(existing?.farmerId||''),[search,setSearch]=useState('')
 const [ward,setWard]=useState('all')
 const [feedback,setFeedback]=useState(existing?.feedback||'completed')
 const tracker=useVisitTracker(farmer,type,activeUserId,feedback)
 const [adding,setAdding]=useState(false),[gps,setGps]=useState<{lat:number;lng:number;accuracy:number}|null>(existing?.lat!=null&&existing.lng!=null?{lat:existing.lat,lng:existing.lng,accuracy:existing.accuracy||0}:null)
 const [photo,setPhoto]=useState<string|null>(existing?.photo||null)
 const [locating,setLocating]=useState(false)
 const locationRequest=useRef(0)
 function selectFarmer(next:string){locationRequest.current++;tracker.stop();setGps(null);setLocating(false);setFarmer(next)}
 function capture(){if(!navigator.geolocation){notify(t('error'));return}setLocating(true);const request=++locationRequest.current;navigator.geolocation.getCurrentPosition(p=>{if(request!==locationRequest.current)return;setLocating(false);setGps({lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy})},()=>{if(request!==locationRequest.current)return;setLocating(false);notify(t('error'))},{enableHighAccuracy:true,timeout:15000})}
 function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const val=(k:string)=>String(f.get(k)||'')
 const location=tracker.sharing?tracker.point:gps
 if(state.rates[type]===null){notify(lang==='ne'?'पहिले यस सेवाको दर तोक्नुहोस्।':'Set a rate for this service first.');return}
 const animalTag=val('animalTag').trim()
 const dates=estimateAiDates(type,val('species'),val('date'),feedback)
 const log:Log={...dates,animalTag:animalTag||undefined,id:existing?.id||id(),farmerId:farmer,userId:activeUserId,type,date:val('date'),species:val('species'),breed:val('breed'),bull:val('bull'),symptoms:val('symptoms'),medicine:val('medicine'),vaccine:val('vaccine'),dose:val('dose'),notes:val('notes'),lat:location?.lat??null,lng:location?.lng??null,accuracy:location?.accuracy??null,photo,status:'pending',reason:'',rate:state.rates[type]??0,feedback}
 setState(s=>({...s,farmers:s.farmers.map(f=>f.id===farmer&&animalTag&&!f.animals.includes(animalTag)?{...f,animals:[...f.animals,animalTag]}:f),logs:existing?s.logs.map(l=>l.id===existing.id?log:l):[log,...s.logs]}));notify(t('local'));onSaved()}
 const input=(key:'breed'|'bull'|'symptoms'|'medicine'|'vaccine'|'dose'|'notes',required=false)=><label>{t(key)}<input name={key} list={'choices-'+key} required={required} defaultValue={existing?.[key]||''}/><datalist id={'choices-'+key}>{Array.from(new Set(state.logs.map(l=>l[key]).filter(Boolean))).map(v=><option key={v} value={v}/>)}</datalist></label>
 const options=state.farmers.filter(f=>((ward==='all'||f.ward===Number(ward))&&[f.name,f.nameNe,f.phone,f.ward].join(' ').toLowerCase().includes(search.toLowerCase()))||f.id===farmer)
 return <><form className="panel form-grid" onSubmit={save}><label>{t('ward')}<select value={ward} onChange={e=>{setWard(e.target.value);selectFarmer('')}}><option value="all">{t('all')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label><label>{t('search')}<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>{t('farmer')}<select required value={farmer} onChange={e=>selectFarmer(e.target.value)}><option value="">{t('select')}</option>{options.map(f=><option key={f.id} value={f.id}>{displayName(f,lang)} · {f.ward} · {f.phone}</option>)}</select></label><button type="button" className="secondary" onClick={()=>setAdding(true)}><Plus size={18}/>{t('addFarmer')}</button>
 <fieldset><legend>{t('service')}</legend><div className="service-chips">{serviceTypes.map(k=><motion.button type="button" whileTap={{scale:.96}} animate={{scale:type===k?1.03:1}} transition={{type:"spring",stiffness:400,damping:26}} key={k} className={type===k?'chip chosen':'chip'} onClick={()=>setType(k)}><img className="service-art" src={"/services/"+k+".svg"} alt=""/>{t(k)}</motion.button>)}</div></fieldset>
 {state.rates[type]===null&&<p className="reason" role="status">{lang==='ne'?'यो सेवाको दर तोकिएको छैन। प्रशासनको दर र भुक्तानी रिपोर्टमा दर राख्नुहोस्।':'No rate is set for this service. Add it in the administration rates and reports page.'}</p>}
 <label>{t('date')}<input type="date" name="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
 <label>{t('species')}<select name="species" value={species} onChange={e=>setSpecies(e.target.value)}><option value="cow">🐄 {lang==='ne'?'गाई':'Cow'}</option><option value="buffalo">{lang==='ne'?'भैंसी':'Buffalo'}</option><option value="goat">{lang==='ne'?'बाख्रा':'Goat'}</option></select></label>
 {type==='ai'&&<label>{lang==='ne'?'पशुको ID / ट्याग नम्बर':'Animal ID / tag number'}<input key={farmer} name="animalTag" list="animal-tags" required defaultValue={existing?.animalTag||''}/><datalist id="animal-tags">{state.farmers.find(f=>f.id===farmer)?.animals.map(tag=><option key={tag} value={tag}/>)}</datalist></label>}
 <AiDateSummary log={{type,species,date,feedback}} lang={lang}/>
 {type==='ai'&&<>{input('breed',true)}{input('bull',true)}</>}{type==='vaccination'&&<>{input('vaccine',true)}{input('dose',true)}</>}{type==='treatment'&&<>{input('symptoms',true)}{input('medicine',true)}</>}
 <div className={'location-box '+(locating?'locating':'')}><button type="button" className="secondary" disabled={locating} onClick={capture}><MapPin size={19}/>{t('gps')}</button>{gps&&<small>{gps.lat.toFixed(6)}, {gps.lng.toFixed(6)} · ±{Math.round(gps.accuracy)} m</small>}</div>
 <div className="location-box"><button type="button" className="secondary" onClick={tracker.sharing?tracker.stop:tracker.start}>{tracker.sharing?(lang==='ne'?'प्रत्यक्ष स्थान रोक्नुहोस्':'Stop live location'):(lang==='ne'?'भ्रमणको स्थान साझा गर्नुहोस्':'Share visit location')}</button><small>{lang==='ne'?'यस फारम खुला हुँदा मात्र यस ब्राउजरमा साझा हुन्छ।':'Shared in this browser while this form is open.'}</small>{tracker.sharing&&tracker.point&&<small>{tracker.point.lat.toFixed(6)}, {tracker.point.lng.toFixed(6)} · ±{Math.round(tracker.point.accuracy)} m</small>}</div>
 <label className="photo-input"><Camera size={20}/>{t('photo')}<input type="file" accept="image/*" capture="environment" onChange={async e=>{const f=e.target.files?.[0];if(f)try{setPhoto(await compressImage(f))}catch{notify(t('error'))}}}/></label>{photo&&<img className="preview" src={photo} alt={t('photo')}/>}
 <label>{lang==='ne'?'भ्रमण प्रतिक्रिया':'Visit feedback'}<select value={feedback} onChange={e=>setFeedback(e.target.value)}><option value="completed">{lang==='ne'?'सम्पन्न':'Completed'}</option><option value="follow_up">{lang==='ne'?'पुनः भ्रमण आवश्यक':'Follow-up needed'}</option><option value="not_completed">{lang==='ne'?'सम्पन्न भएन':'Not completed'}</option></select></label>
 {input('notes')}<button className="primary">{t('save')}</button></form>{adding&&<FarmerModal onClose={()=>setAdding(false)} onAdded={selectFarmer}/>}</>
}
