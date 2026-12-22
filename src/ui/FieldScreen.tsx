import {useState,lazy,Suspense} from 'react'
import {Award,CalendarDays,CheckCircle,ClipboardPlus,Clock,Download,History,LogOut,MapPin,ShieldCheck,TriangleAlert,Wallet} from 'lucide-react'
import {useApp,displayName} from './store'
import {Heading,Status,Empty,LanguageSwitch} from './common'
import {localDate,serviceTypes,wardLabel,type Log} from '../data/records'
import {formatBilingualDate} from '../lib/nepaliDates'
import {formatDistance,type TechnicianRequest} from '../lib/technicianRequests'
import {AgriHero} from './AgriHero'
import {AnimatedNumber} from './AnimatedNumber'
import {ConnectionCheck} from './ConnectionCheck'
import {ProfileAvatar} from './ProfileAvatar'
import {RecordReviewPanel} from './RecordReviewPanel'
import {AiDateSummary} from './AiDateSummary'
import {FollowUpResponses,UpcomingFollowUps,type FollowUpVisitPreset} from './FollowUpInbox'
import {ServiceWizard} from './ServiceWizard'
import {TechnicianCallsQueue} from './TechnicianCallPanel'
const HistoricalAiEntry=lazy(()=>import('./HistoricalAiEntry').then(m=>({default:m.HistoricalAiEntry})))
type Page='home'|'log'|'logs'|'profile'|'history'
export function FieldScreen({page,navigate,onLogout,install}:{page:Page;navigate:(p:Page)=>void;onLogout:()=>void;install:()=>Promise<void>}){
 const {state,t,lang,notify,activeUserId,shared}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [editing,setEditing]=useState<string|null>(()=>sessionStorage.getItem('rupa-edit-log'))
 const [activeRequestId,setActiveRequestId]=useState<string|null>(()=>sessionStorage.getItem('rupa-request-id'))
 const [preset,setPreset]=useState<FollowUpVisitPreset|undefined>(undefined)
 const [filter,setFilter]=useState('all')
 const user=state.users.find(u=>u.id===activeUserId)
 const own=state.logs.filter(l=>l.userId===activeUserId)
 const ownBatches=(state.paymentBatches||[]).filter(b=>b.technicianId===activeUserId).slice().sort((a,b)=>b.generatedAt.localeCompare(a.generatedAt))
 const selected=own.find(l=>l.id===editing&&!l.historical&&l.status!=='approved')
 const activeRequest=(state.technicianRequests||[]).find(r=>r.id===activeRequestId)
 const openLog=(log?:Log,request?:TechnicianRequest,visitPreset?:FollowUpVisitPreset)=>{
  if(log)sessionStorage.setItem('rupa-edit-log',log.id);else sessionStorage.removeItem('rupa-edit-log')
  if(request)sessionStorage.setItem('rupa-request-id',request.id);else sessionStorage.removeItem('rupa-request-id')
  setEditing(log?.id||null);setActiveRequestId(request?.id||null);setPreset(visitPreset);navigate('log')
 }
 const farmerName=(key:string)=>displayName(state.farmers.find(f=>f.id===key),lang)
 if(page==='history')return <><Heading title="logs"/><Suspense fallback={<p>{tr('लोड हुँदैछ…','Loading…')}</p>}><HistoricalAiEntry/></Suspense></>
 if(page==='log')return <><Heading title="log"/><ServiceWizard key={editing||activeRequestId||(preset?`preset-${preset.farmerId||''}-${preset.animalTag||''}-${preset.type}`:'new')} existing={selected} initialRequest={activeRequest} preset={preset} onSaved={()=>{sessionStorage.removeItem('rupa-edit-log');sessionStorage.removeItem('rupa-request-id');setEditing(null);setActiveRequestId(null);setPreset(undefined);navigate('logs')}}/></>
 if(page==='logs')return <><Heading title="logs"/><div className="chips">{['all','pending','approved','rejected'].map(k=><button key={k} className={filter===k?'chip chosen':'chip'} onClick={()=>setFilter(k)}>{t(k as 'all')}</button>)}</div><div className="log-list">{own.filter(l=>filter==='all'||l.status===filter).map(l=><article className="log-card" key={l.id}><div className="row-between"><span className="eyebrow">{t(l.type)}</span><Status status={l.status}/>{l.historical&&<small className="os-badge os-web">{tr('ऐतिहासिक','Historical')}</small>}</div><h3>{farmerName(l.farmerId)}</h3><p><CalendarDays size={16}/> {formatBilingualDate(l.date,lang)}{l.animalTag?` · ${l.animalTag}`:''}</p>{l.locationVerification&&(l.locationVerification.verified?<p className="verified-note"><ShieldCheck size={15}/> {l.locationVerification.distanceMeters!=null?tr(`स्थान प्रमाणित · ${formatDistance(l.locationVerification.distanceMeters,'ne')}`,`Location verified · ${formatDistance(l.locationVerification.distanceMeters,'en')}`):tr('स्थान प्रमाणित','Location verified')}</p>:<p className="flagged-note"><TriangleAlert size={15}/> {tr('स्थान फरक · प्रशासन जाँच','Location mismatch · Admin review')}</p>)}<AiDateSummary log={l} lang={lang}/>{l.reason&&<p className="reason">{l.reason}</p>}{l.status!=='approved'&&<button className="secondary" onClick={()=>l.historical?navigate('history'):openLog(l)}>{t('resubmit')}</button>}</article>)}{!own.some(l=>filter==='all'||l.status===filter)&&<Empty/>}</div></>
 if(page==='profile')return <><Heading title="profile"/><section className="panel profile-panel"><ProfileAvatar role={user?.role||"technician"} size={88}/><h2>{displayName(user,lang)}</h2><p>{t('wards')} · {user?.wards.map(w=>wardLabel(w,lang)).join(', ')||'—'}</p>{user?.email&&<p>{user.email}</p>}<p><b>{t("license")}</b> · {user?.licenseNumber||t("licenseMissing")}</p><LanguageSwitch/>{!shared&&<ConnectionCheck/>}<button className="secondary" onClick={()=>void install()}><Download size={18}/>{t('install')}</button><button className="secondary" onClick={shared?shared.refresh:()=>notify(t('syncInfo'))}>{t('sync')}</button><button className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button></section>{ownBatches.length>0&&<section className="panel"><h2><Wallet size={20}/> {tr('मेरो भुक्तानी ब्याच','My payout batches')}</h2><div className="table-scroll"><table><thead><tr><th>{tr('अवधि','Period')}</th><th>{t('count')}</th><th>{t('total')} NPR</th><th>{t('status')}</th></tr></thead><tbody>{ownBatches.map(b=><tr key={b.id}><td>{b.periodLabel}</td><td>{b.totalApprovedCount}</td><td>{Number(b.totalAmountNpr).toFixed(2)}</td><td><span className={'status '+(b.status==='paid'?'approved':'pending')}>{b.status==='paid'?tr('भुक्तानी भयो','Paid'):tr('मस्यौदा','Draft')}</span></td></tr>)}</tbody></table></div></section>}</>
 const approved=own.filter(l=>l.status==='approved'&&!l.historical)
 const kpis=[{label:'visits',value:own.filter(l=>l.date===localDate()).length,Icon:CalendarDays},{label:'pending',value:own.filter(l=>l.status==='pending').length,Icon:Clock},{label:'approved',value:own.filter(l=>l.status==='approved').length,Icon:CheckCircle},{label:'allowance',value:'रु. '+approved.reduce((n,l)=>n+l.rate,0),Icon:Wallet}] as const
 return <>
  <section className="role-banner tech-banner">
   <div className="role-banner-top">
    <div>
     <span className="role-banner-eyebrow">{tr('मैदानी प्राविधिक कार्यक्षेत्र · GPS चेकआउट','Field Technician Workspace · GPS Checkout')}</span>
     <h1>{t('welcome')} · {displayName(user,lang)}</h1>
     <div className="role-meta-pills">
      <span><CalendarDays size={14}/> {formatBilingualDate(localDate(),lang)}</span>
      {user?.wards?.length?<span><MapPin size={14}/> {user.wards.map(w=>wardLabel(w,lang)).join(' · ')}</span>:null}
      {user?.licenseNumber&&<span><Award size={14}/> {t('license')}: {user.licenseNumber}</span>}
     </div>
    </div>
   </div>
   <div className="role-banner-actions">
    <button className="hero-cta-primary" onClick={()=>openLog()}><ClipboardPlus size={20}/> {t('newLog')}</button>
    <button className="hero-cta-secondary" onClick={()=>navigate('history')}><History size={18}/> {tr('पुराना AI सेवा दर्ता (आ.व. २०८३/८४)','Historical AI Registry (FY 2083/84)')}</button>
   </div>
  </section>

  <section className="quick-service-strip" aria-label={tr('छिटो सेवा छान्नुहोस्','Quick service launch')}>
   <div className="section-caption-row">
    <small>{tr('सेवाको प्रकार छानेर सिधै दर्ता सुरु गर्नुहोस्','Tap a service category to start a visit directly')}</small>
   </div>
   <div className="service-launch-grid">
    {serviceTypes.map(s=><button type="button" className="service-launch-card" key={s} onClick={()=>openLog(undefined,undefined,{type:s})}>
     <img src={`/services/${s}.svg`} alt="" aria-hidden="true"/>
     <span>{t(s)}</span>
    </button>)}
   </div>
  </section>

  <div className="kpi-grid">{kpis.map(({label,value,Icon})=><article className="kpi" key={label}><Icon size={23}/><small>{t(label)}</small><strong>{typeof value==='number'?<AnimatedNumber value={value}/>:value}</strong></article>)}</div>
  <TechnicianCallsQueue mode="technician" onOpenService={req=>openLog(undefined,req)}/>
  <UpcomingFollowUps technicianId={activeUserId} onStartVisit={p=>openLog(undefined,undefined,p)}/>
  <details className="easy-secondary"><summary>{tr('रूपा वडा १–७ दृश्य र ३D नमुना','Rupa Ward 1–7 landscape & 3D view')}</summary><AgriHero/></details>
  <details className="easy-secondary"><summary>{tr('किसानका जवाफ र विवरण समीक्षा','Farmer responses and registry reviews')}</summary><FollowUpResponses technicianId={activeUserId}/><RecordReviewPanel kind="farmer_record"/></details>
  <section className="install-banner"><Download size={22}/><div><b>{t('install')}</b><p>{t('installGuide')}</p></div><button className="secondary" onClick={()=>void install()}>{t('install')}</button></section>
 </>
}
