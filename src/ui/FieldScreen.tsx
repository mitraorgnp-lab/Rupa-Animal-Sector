import {useState,lazy,Suspense} from 'react'
import {Download,LogOut,ClipboardPlus,CheckCircle,Clock,Wallet,CalendarDays,ShieldCheck,TriangleAlert} from 'lucide-react'
import {useApp,displayName} from './store'
import {Heading,Status,Empty,LanguageSwitch} from './common'
import {localDate,type Log} from '../data/records'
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
 if(page==='log')return <><Heading title="log"/><ServiceWizard key={editing||activeRequestId||(preset?`preset-${preset.farmerId}-${preset.animalTag||''}-${preset.type}`:'new')} existing={selected} initialRequest={activeRequest} preset={preset} onSaved={()=>{sessionStorage.removeItem('rupa-edit-log');sessionStorage.removeItem('rupa-request-id');setEditing(null);setActiveRequestId(null);setPreset(undefined);navigate('logs')}}/></>
 if(page==='logs')return <><Heading title="logs"/><div className="chips">{['all','pending','approved','rejected'].map(k=><button key={k} className={filter===k?'chip chosen':'chip'} onClick={()=>setFilter(k)}>{t(k as 'all')}</button>)}</div><div className="log-list">{own.filter(l=>filter==='all'||l.status===filter).map(l=><article className="log-card" key={l.id}><div className="row-between"><span className="eyebrow">{t(l.type)}</span><Status status={l.status}/>{l.historical&&<small>{tr('ऐतिहासिक','Historical')}</small>}</div><h3>{farmerName(l.farmerId)}</h3><p><CalendarDays size={16}/> {l.date}{l.animalTag?` · ${l.animalTag}`:''}</p>{l.locationVerification&&(l.locationVerification.verified?<p className="verified-note"><ShieldCheck size={15}/> {l.locationVerification.distanceMeters!=null?tr(`स्थान प्रमाणित · ${formatDistance(l.locationVerification.distanceMeters,'ne')}`,`Location verified · ${formatDistance(l.locationVerification.distanceMeters,'en')}`):tr('स्थान प्रमाणित','Location verified')}</p>:<p className="flagged-note"><TriangleAlert size={15}/> {tr('स्थान फरक · प्रशासन जाँच','Location mismatch · Admin review')}</p>)}<AiDateSummary log={l} lang={lang}/>{l.reason&&<p className="reason">{l.reason}</p>}{l.status!=='approved'&&<button className="secondary" onClick={()=>l.historical?navigate('history'):openLog(l)}>{t('resubmit')}</button>}</article>)}{!own.some(l=>filter==='all'||l.status===filter)&&<Empty/>}</div></>
 if(page==='profile')return <><Heading title="profile"/><section className="panel profile-panel"><ProfileAvatar role={user?.role||"technician"} size={88}/><h2>{displayName(user,lang)}</h2><p>{t('wards')} · {user?.wards.join(', ')}</p><p>{user?.email}</p><p><b>{t("license")}</b> · {user?.licenseNumber||t("licenseMissing")}</p><LanguageSwitch/>{!shared&&<ConnectionCheck/>}<button className="secondary" onClick={()=>void install()}><Download size={18}/>{t('install')}</button><button className="secondary" onClick={shared?shared.refresh:()=>notify(t('syncInfo'))}>{t('sync')}</button><button className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button></section>{ownBatches.length>0&&<section className="panel"><h2><Wallet size={20}/> {tr('मेरो भुक्तानी ब्याच','My payout batches')}</h2><div className="table-scroll"><table><thead><tr><th>{tr('अवधि','Period')}</th><th>{t('count')}</th><th>{t('total')} NPR</th><th>{t('status')}</th></tr></thead><tbody>{ownBatches.map(b=><tr key={b.id}><td>{b.periodLabel}</td><td>{b.totalApprovedCount}</td><td>{Number(b.totalAmountNpr).toFixed(2)}</td><td><span className={'status '+(b.status==='paid'?'approved':'pending')}>{b.status==='paid'?tr('भुक्तानी भयो','Paid'):tr('मस्यौदा','Draft')}</span></td></tr>)}</tbody></table></div></section>}</>
 const approved=own.filter(l=>l.status==='approved'&&!l.historical)
 const kpis=[{label:'visits',value:own.filter(l=>l.date===localDate()).length,Icon:CalendarDays},{label:'pending',value:own.filter(l=>l.status==='pending').length,Icon:Clock},{label:'approved',value:own.filter(l=>l.status==='approved').length,Icon:CheckCircle},{label:'allowance',value:'रु. '+approved.reduce((n,l)=>n+l.rate,0),Icon:Wallet}] as const
 return <><Heading title="home"/><button className="primary full" onClick={()=>openLog()}><ClipboardPlus size={21}/>{t('newLog')}</button><button className="secondary full" onClick={()=>navigate('history')}>{tr('पुराना AI सेवा दर्ता','Enter historical AI services')}</button><div className="kpi-grid">{kpis.map(({label,value,Icon})=><article className="kpi" key={label}><Icon size={23}/><small>{t(label)}</small><strong>{typeof value==='number'?<AnimatedNumber value={value}/>:value}</strong></article>)}</div><TechnicianCallsQueue mode="technician" onOpenService={req=>openLog(undefined,req)}/><UpcomingFollowUps technicianId={activeUserId} onStartVisit={p=>openLog(undefined,undefined,p)}/><details className="easy-secondary"><summary>{tr('थप दृश्य','More views')}</summary><AgriHero/></details><details className="easy-secondary"><summary>{tr('किसानका जवाफ र समीक्षा','Farmer responses and reviews')}</summary><FollowUpResponses technicianId={activeUserId}/><RecordReviewPanel kind="farmer_record"/></details><section className="install-banner"><Download size={22}/><div><b>{t('install')}</b><p>{t('installGuide')}</p></div><button className="secondary" onClick={()=>void install()}>{t('install')}</button></section></>
}
