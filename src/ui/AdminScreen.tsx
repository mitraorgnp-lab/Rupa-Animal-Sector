import React,{useEffect,useState,lazy,Suspense} from 'react'
import {Users,ClipboardList,Clock,UserCheck,Wallet,Plus,FileSpreadsheet,Printer,MapPin,ShieldCheck,Smartphone,TriangleAlert} from 'lucide-react'
import {useApp,displayName,id} from './store'
import {Heading,Status,Modal,Empty} from './common'
import {FarmerModal} from './FarmerModal'
import {serviceTypes,localDate,feedbackLabel,type User,type Log,type ServiceType,type Farmer} from '../data/records'
import {integrityFlagLabel,locationSourceLabel} from '../lib/locationIntegrity'
import {clampHouseRadius,formatCoordinates,formatDistance,MAX_HOUSE_AREA_RADIUS_METERS,MIN_HOUSE_AREA_RADIUS_METERS} from '../lib/technicianRequests'
import {MapPreview} from '../components/MapPreview'
import {SharedUsers,SharedRates} from './SharedAdmin'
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
import {FollowUpResponses} from './FollowUpInbox'
import {LocationSecurityAlertsPanel,TechnicianCallsQueue} from './TechnicianCallPanel'
const HistoricalAiSummary=lazy(()=>import('./HistoricalAiSummary').then(m=>({default:m.HistoricalAiSummary})))
type Page='overview'|'queue'|'users'|'directory'|'reports'
export function AdminScreen({page}:{page:Page}){
 const {state,setState,t,lang,notify,shared}=useApp()
 const [review,setReview]=useState<Log|null>(null),[reason,setReason]=useState('')
 const [userModal,setUserModal]=useState<User|'new'|null>(null),[remove,setRemove]=useState<User|null>(null),[farmerModal,setFarmerModal]=useState(false)
 const [search,setSearch]=useState(''),[ward,setWard]=useState('all'),[tole,setTole]=useState(''),[index,setIndex]=useState(0)
 const [tech,setTech]=useState('all'),[type,setType]=useState('all'),[status,setStatus]=useState('all'),[from,setFrom]=useState(''),[to,setTo]=useState('')
 const [month,setMonth]=useState(localDate().slice(0,7))
 const farmer=(key:string)=>displayName(state.farmers.find(f=>f.id===key),lang)
 const user=(key:string)=>displayName(state.users.find(u=>u.id===key),lang)
 const wardOf=(l:Log)=>state.farmers.find(f=>f.id===l.farmerId)?.ward||0
 const decide=(next:'approved'|'rejected')=>{
  if(!review)return
  const current=state.logs.find(l=>l.id===review.id)
  if(shared&&(!current||current.revision!==review.revision)){
   setReview(null);setReason('')
   notify(lang==='ne'?'अभिलेख फेरिएको छ। फेरि समीक्षा गर्नुहोस्।':'This service changed. Open it again before reviewing.')
   return
  }
  setState(s=>({...s,logs:s.logs.map(l=>l.id===review.id?{...l,status:next,reason:next==='rejected'?reason:''}:l)}))
  setReview(null);setReason('');if(!shared)notify(t('saved'))
 }
 const show=(l:Log)=>{setReview(l);setReason(l.reason)}
 const current=state.logs.filter(l=>l.date.startsWith(localDate().slice(0,7)))
 const approved=state.logs.filter(l=>l.status==='approved')
 const rows=state.logs.filter(l=>(tech==='all'||l.userId===tech)&&(ward==='all'||wardOf(l)===Number(ward))&&(type==='all'||l.type===type)&&(status==='all'||l.status===status)&&(!from||l.date>=from)&&(!to||l.date<=to))
 const directory=state.farmers.filter(f=>[f.name,f.nameNe,f.phone].join(' ').toLowerCase().includes(search.toLowerCase())&&(ward==='all'||f.ward===Number(ward))&&f.tole.toLowerCase().includes(tole.toLowerCase()))
 const payment=approved.filter(l=>!l.historical&&l.date.startsWith(month))
 const payouts=state.users.filter(u=>u.role==='technician').map(u=>({user:u,logs:payment.filter(l=>l.userId===u.id),total:payment.filter(l=>l.userId===u.id).reduce((n,l)=>n+l.rate,0)}))
 const wards=<select aria-label={t('ward')} value={ward} onChange={e=>{setWard(e.target.value);setIndex(0)}}><option value="all">{t('ward')} · {t('all')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{t('ward')} {n}</option>)}</select>
 const table=(logs:Log[]) => <div className="table-scroll"><table><thead><tr><th>{t('farmer')}</th><th>{t('technician')}</th><th>{t('ward')}</th><th>{t('service')}</th><th>{t('date')}</th><th>{t('status')}</th><th/></tr></thead><tbody>{logs.map(l=><tr key={l.id}><td>{farmer(l.farmerId)}</td><td>{user(l.userId)}</td><td>{wardOf(l)}</td><td>{t(l.type)}</td><td>{l.date}</td><td><Status status={l.status}/></td><td><button className="secondary compact" onClick={()=>show(l)}>{t('review')}</button></td></tr>)}</tbody></table>{!logs.length&&<Empty/>}</div>
 async function importFile(file:File){
  try{const XLSX=await import('xlsx');const book=XLSX.read(await file.arrayBuffer());const data=XLSX.utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]])
  const imported:Farmer[]=data.map(r=>({id:id(),name:String(r.name||r.full_name||''),nameNe:String(r.name_ne||''),phone:String(r.phone||''),ward:Number(r.ward||r.ward_no),tole:String(r.tole||''),animals:[]}))
  if(!imported.length||imported.some(f=>!f.name||!Number.isInteger(f.ward)||f.ward<1||f.ward>7)){notify(t('invalid'));return}
  setState(s=>({...s,farmers:[...imported,...s.farmers]}));notify(t('imported'))
  }catch{notify(t('invalid'))}
 }
 async function exportReport(){const XLSX=await import('xlsx');const sheet=XLSX.utils.json_to_sheet(payouts.map(p=>({Technician:displayName(p.user,lang),Approved:p.logs.length,Total_NPR:p.total,Month:month})));const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,sheet,'Payout');XLSX.writeFile(book,'rupa-payout-'+month+'.xlsx')}
 return <><Heading title={page}/>
 {page==='overview'&&<><LocalCheckouts/><section className="panel"><h2>{t('queue')}</h2>{table(state.logs.filter(l=>l.status==='pending'))}</section><div className="kpi-grid admin-kpis">{([{key:'totalFarmers',value:state.farmers.length,Icon:Users},{key:'monthServices',value:current.length,Icon:ClipboardList},{key:'pending',value:state.logs.filter(l=>l.status==='pending').length,Icon:Clock},{key:'activeTech',value:state.users.filter(u=>u.role==='technician'&&u.active).length+' / '+state.users.filter(u=>u.role==='technician').length,Icon:UserCheck},{key:'payout',value:'रु. '+approved.reduce((n,l)=>n+l.rate,0),Icon:Wallet}] as const).map(({key,value,Icon})=><article className="kpi" key={key}><Icon size={22}/><small>{t(key)}</small><strong>{typeof value==='number'?<AnimatedNumber value={value}/>:value}</strong></article>)}</div>
 <div className="chart-grid"><WardChart counts={[1,2,3,4,5,6,7].map(w=>current.filter(l=>wardOf(l)===w).length)}/><section className="panel"><h2>{t('breakdown')}</h2>{serviceTypes.map(k=><div className="summary-row" key={k}><span>{t(k)}</span><b>{current.filter(l=>l.type===k).length}</b></div>)}</section></div>
 <LocationSecurityAlertsPanel/>
 <TechnicianCallsQueue mode="admin"/>
 <details className="easy-secondary"><summary>{lang==='ne'?'प्राविधिक समीक्षा र चालु भ्रमण':'Reviews and live visits'}</summary>{!shared&&<LiveVisits/>}<FollowUpResponses/><RecordReviewPanel kind="technician_license"/></details>
 <details className="easy-secondary"><summary>{lang==='ne'?'थप दृश्य':'More views'}</summary><AgriHero compact/></details></>}
 {page==='queue'&&<section className="panel"><div className="filter-grid"><label>{t('technician')}<select value={tech} onChange={e=>setTech(e.target.value)}><option value="all">{t('all')}</option>{state.users.filter(u=>u.role==='technician').map(u=><option key={u.id} value={u.id}>{displayName(u,lang)}</option>)}</select></label><label>{t('ward')}{wards}</label><label>{t('service')}<select value={type} onChange={e=>setType(e.target.value)}><option value="all">{t('all')}</option>{serviceTypes.map(k=><option key={k} value={k}>{t(k)}</option>)}</select></label><label>{t('status')}<select value={status} onChange={e=>setStatus(e.target.value)}>{['all','pending','approved','rejected'].map(k=><option key={k} value={k}>{t(k as 'all')}</option>)}</select></label><label>{t('from')}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t('to')}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>{table(rows)}</section>}
 {page==='users'&&shared&&<SharedUsers/>}
 {page==='users'&&!shared&&<section className="panel"><button className="primary" onClick={()=>setUserModal('new')}><Plus size={18}/>{t('addUser')}</button><div className="table-scroll"><table><thead><tr><th>{t('name')}</th><th>{t('role')}</th><th>{t('wards')}</th><th>{t('status')}</th><th/></tr></thead><tbody>{state.users.map(u=><tr key={u.id}><td><div className="identity-cell"><ProfileAvatar role={u.role} size={42}/><div>{displayName(u,lang)}<small className="block">{u.email}</small>{u.role==="technician"&&<small className="block">{t("license")} · {u.licenseNumber||t("licenseMissing")}</small>}</div></div></td><td>{t(u.role==='admin'?'administrator':u.role)}</td><td>{u.wards.join(', ')}</td><td>{t(u.active?'active':'inactive')}</td><td><div className="inline-actions"><button className="secondary compact" onClick={()=>setUserModal(u)}>{t('edit')}</button><button className="secondary compact" onClick={()=>setState(s=>({...s,users:s.users.map(x=>x.id===u.id?{...x,active:!x.active}:x)}))}>{t(u.active?'deactivate':'activate')}</button><button className="danger compact" onClick={()=>setRemove(u)}>{t('remove')}</button></div></td></tr>)}</tbody></table></div></section>}
 {page==='directory'&&<section className="panel"><div className="inline-actions"><button className="primary" onClick={()=>setFarmerModal(true)}><Plus size={18}/>{t('addFarmer')}</button><label className="secondary file-button"><FileSpreadsheet size={18}/>{t('import')}<input type="file" accept=".xlsx,.xls,.csv" onChange={e=>{const f=e.target.files?.[0];if(f)void importFile(f);e.target.value=''}}/></label></div><div className="filter-grid"><input placeholder={t('search')} value={search} onChange={e=>{setSearch(e.target.value);setIndex(0)}}/>{wards}<input placeholder={t('tole')} value={tole} onChange={e=>{setTole(e.target.value);setIndex(0)}}/></div><div className="table-scroll"><table><thead><tr><th>{t('farmer')}</th><th>{t('ward')}</th><th>{t('tole')}</th><th>{t('phone')}</th><th>{t('animals')}</th></tr></thead><tbody>{directory.slice(index*20,index*20+20).map(f=><tr key={f.id}><td>{displayName(f,lang)}</td><td>{f.ward}</td><td>{f.tole}</td><td>{f.phone}</td><td>{f.animals.join(', ')||'—'}</td></tr>)}</tbody></table>{!directory.length&&<Empty/>}</div><div className="inline-actions"><button className="secondary" disabled={!index} onClick={()=>setIndex(index-1)}>{t('previous')}</button>{index+1}<button className="secondary" disabled={(index+1)*20>=directory.length} onClick={()=>setIndex(index+1)}>{t('next')}</button></div></section>}
 {page==='reports'&&<><Suspense fallback={<p>…</p>}><HistoricalAiSummary/></Suspense><ServiceAnalytics/><HouseRadiusPanel/><section className="panel"><h2>{t('rates')}</h2>{shared?<SharedRates/>:<><LoadRates/><div className="rate-grid">{serviceTypes.map(k=><label key={k}>{t(k)}<input type="number" min="0" step=".01" value={state.rates[k]??''} onChange={e=>{const n=e.target.value===''?null:Number(e.target.value);if(n===null||n>=0)setState(s=>({...s,rates:{...s.rates,[k]:n}}))}}/></label>)}</div></>}</section><section className="panel print-report"><h2>{t('payout')}</h2><div className="inline-actions"><label>{t('month')}<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><button className="secondary" onClick={()=>void exportReport()}><FileSpreadsheet size={18}/>{t('export')}</button><button className="secondary" onClick={()=>window.print()}><Printer size={18}/>{t('print')}</button></div><div className="table-scroll"><table><thead><tr><th>{t('technician')}</th><th>{t('count')}</th><th>{t('total')} NPR</th></tr></thead><tbody>{payouts.map(p=><tr key={p.user.id}><td>{displayName(p.user,lang)}</td><td>{p.logs.length}</td><td>{p.total.toFixed(2)}</td></tr>)}</tbody></table></div></section></>}
 {review&&<Modal drawer title={t('details')} onClose={()=>setReview(null)}><div className="detail-list"><Status status={review.status}/><p>{t('farmer')} · {farmer(review.farmerId)}</p><p>{t('technician')} · {user(review.userId)}</p><p>{t('ward')} · {wardOf(review)}</p><p>{t('service')} · {t(review.type)}</p><p>{t('date')} · {review.date}</p>{review.historical&&<><p>{lang==='ne'?'ऐतिहासिक सन्दर्भ':'Historical reference'} · {review.historical.reference}</p><p>{lang==='ne'?'नतिजा':'Outcome'} · {review.historical.outcome} · {review.historical.outcomeDate||'—'}</p></>}<AiDateSummary log={review} lang={lang}/>{review.feedback&&<p>{feedbackLabel(review.feedback,lang)}</p>}{(['species','breed','bull','symptoms','medicine','vaccine','dose','notes'] as const).map(k=>review[k]?<p key={k}>{t(k)} · {review[k]}</p>:null)}{review.checkedOutAt&&<p>{lang==='ne'?'चेकआउट':'Checkout'} · {checkoutTime(review.checkedOutAt,lang)}</p>}{review.photo&&<ServicePhoto value={review.photo}/>}{review.locationVerification?<>{review.locationVerification.verified?<p className="verified-note"><ShieldCheck size={17}/> {review.locationVerification.distanceMeters!=null?(lang==='ne'?`निवेदकको स्थानसँग मिलान प्रमाणित · ${formatDistance(review.locationVerification.distanceMeters,'ne')} / ${review.locationVerification.permittedRadiusMeters} मि.`:`Location verified against applicant · ${formatDistance(review.locationVerification.distanceMeters,'en')} / ${review.locationVerification.permittedRadiusMeters} m`):(lang==='ne'?'स्थान प्रमाणित':'Location verified')}{review.locationVerification.integrity?` · ${locationSourceLabel(review.locationVerification.integrity.source,lang)}`:''}</p>:<div className="flagged-complete-box"><p className="flagged-note"><TriangleAlert size={17}/> {review.locationVerification.status==='gps_unavailable_override'?(lang==='ne'?'GPS बिना समस्यासहित सम्पन्न':'Completed with GPS problem'):review.locationVerification.status==='out_of_range_override'?(lang==='ne'?`घर क्षेत्र बाहिरबाट सम्पन्न · ${review.locationVerification.distanceMeters!=null?formatDistance(review.locationVerification.distanceMeters,'ne'):'—'} / ${review.locationVerification.permittedRadiusMeters} मि.`:`Completed outside house area · ${review.locationVerification.distanceMeters!=null?formatDistance(review.locationVerification.distanceMeters,'en'):'—'} / ${review.locationVerification.permittedRadiusMeters} m`):(lang==='ne'?'शंकास्पद स्थान गतिविधि':'Suspicious location activity')}</p>{review.lat!==null&&review.lng!==null&&<p className="answered-location"><MapPin size={15}/> <b>{lang==='ne'?'सम्पन्न गरिएको स्थान':'Location marked completed'}:</b> {formatCoordinates({lat:review.lat,lng:review.lng})}{review.accuracy!==null&&` (±${Math.round(review.accuracy)} m)`}</p>}{review.locationVerification.integrity&&<p className="problem-note-line"><b>{lang==='ne'?'स्रोत':'Source'}:</b> {locationSourceLabel(review.locationVerification.integrity.source,lang)}{review.locationVerification.integrity.flags.filter(f=>f!=='web_fallback_unverified_os').length>0?` · ${review.locationVerification.integrity.flags.filter(f=>f!=='web_fallback_unverified_os').map(f=>integrityFlagLabel(f,lang)).join(' · ')}`:''}</p>}{review.locationVerification.problemNote&&<p className="problem-note-line"><b>{lang==='ne'?'समस्याको कारण':'Problem note'}:</b> {review.locationVerification.problemNote}</p>}</div>}<MapPreview lat={review.locationVerification.applicantLat} lng={review.locationVerification.applicantLng} radiusMeters={review.locationVerification.permittedRadiusMeters} primaryLabel={lang==='ne'?'निवेदकको स्थान':'Applicant location'} secondary={review.lat!==null&&review.lng!==null?{lat:review.lat,lng:review.lng,label:review.locationVerification.verified?(lang==='ne'?'प्राविधिक प्रमाणित स्थान':'Technician verified location'):(lang==='ne'?'सम्पन्न गरिएको स्थान (प्रशासन जाँच)':'Marked completed here (admin review)'),matched:review.locationVerification.verified}:null}/></>:review.lat!==null&&review.lng!==null&&<><p><MapPin size={16}/> {review.lat}, {review.lng}{review.accuracy!=null&&' · ±'+Math.ceil(review.accuracy)+' m'}</p><MapPreview lat={review.lat} lng={review.lng}/></>}{review.status==='pending'?<><ReasonChoices value={reason} onChange={setReason}/><label>{t('reason')}<textarea value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="inline-actions"><button className="primary" onClick={()=>decide('approved')}>{t('approve')}</button><button className="danger" disabled={!reason.trim()} onClick={()=>decide('rejected')}>{t('reject')}</button></div></>:<p>{review.reason}</p>}</div></Modal>}
 {userModal&&<UserModal user={userModal==='new'?undefined:userModal} onClose={()=>setUserModal(null)}/>}
 {remove&&<Modal title={t('deleteConfirm')} onClose={()=>setRemove(null)}><p>{displayName(remove,lang)}</p><div className="inline-actions"><button className="danger" onClick={()=>{setState(s=>({...s,users:s.users.filter(u=>u.id!==remove.id)}));setRemove(null)}}>{t('confirm')}</button><button className="secondary" onClick={()=>setRemove(null)}>{t('cancel')}</button></div></Modal>}
 {farmerModal&&<FarmerModal onClose={()=>setFarmerModal(false)}/>}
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
  <p className="chart-caption">{lang==='ne'?`किसानले प्राविधिक बोलाउँदा सुरक्षित भएको स्थानबाट प्राविधिक कति मिटर भित्र हुँदा सम्पन्न चिन्ह लगाउन पाउने (${MIN_HOUSE_AREA_RADIUS_METERS}–${MAX_HOUSE_AREA_RADIUS_METERS} मि.)।`:`Maximum distance in meters from the farmer's request coordinates allowed when a technician marks a call completed (${MIN_HOUSE_AREA_RADIUS_METERS}–${MAX_HOUSE_AREA_RADIUS_METERS} m).`}</p>
  <div className="chips">
   {[25,35,50,75,100].map(m=><button type="button" key={m} className={current===m?'chip chosen':'chip'} onClick={()=>apply(m)}>{m} m</button>)}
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
 const {state,setState,t,notify,lang}=useApp()
 const [role,setRole]=useState<User['role']>(user?.role||'technician')
 const [wards,setWards]=useState<number[]>(user?.wards||[])
 function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const license=String(f.get("licenseNumber")||"").trim();if(role==="technician"&&state.users.some(x=>x.id!==user?.id&&x.licenseNumber?.toLowerCase()===license.toLowerCase())){notify(t("invalid"));return}const u:User={id:user?.id||id(),name:String(f.get('name')),nameNe:String(f.get('nameNe')),phone:String(f.get('phone')),email:String(f.get('email')),role,licenseNumber:role==="technician"?String(f.get("licenseNumber")||"").trim():undefined,farmerId:role==='farmer'?String(f.get('farmerId')):undefined,wards,active:user?.active??true};setState(s=>({...s,users:user?s.users.map(x=>x.id===user.id?u:x):[...s.users,u]}));notify(t('saved'));onClose()}
 return <Modal title={t(user?'edit':'addUser')} onClose={onClose}><form className="form-grid" onSubmit={save}>{(['name','nameNe','phone','email'] as const).map(k=><label key={k}>{t(k)}<input name={k} type={k==='email'?'email':'text'} required={k==='name'||(k==='email'&&role!=='farmer')} defaultValue={user?.[k]||''}/></label>)}<label>{t('role')}<select name="role" value={role} onChange={e=>setRole(e.target.value as User['role'])}><option value="technician">{t('technician')}</option><option value="admin">{t('administrator')}</option><option value="farmer">{t('farmer')}</option></select></label>{role==='farmer'&&<label>{t('farmer')}<select name="farmerId" required defaultValue={user?.farmerId||''}><option value="">{t('select')}</option>{state.farmers.map(f=><option key={f.id} value={f.id}>{displayName(f,lang)}</option>)}</select></label>}{role==="technician"&&<label>{t("license")}<input name="licenseNumber" required defaultValue={user?.licenseNumber||""}/></label>}<fieldset><legend>{t('wards')}</legend><div className="chips">{[1,2,3,4,5,6,7].map(n=><button type="button" key={n} className={wards.includes(n)?'chip chosen':'chip'} onClick={()=>setWards(a=>a.includes(n)?a.filter(x=>x!==n):[...a,n].sort())}>{n}</button>)}</div></fieldset><button className="primary">{t('save')}</button></form></Modal>
}
