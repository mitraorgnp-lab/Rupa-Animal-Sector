import {useState} from 'react'
import {Award,CalendarDays,CheckCircle,Clock,Download,LogOut,MapPin,ShieldCheck,TriangleAlert,Wallet} from 'lucide-react'
import {useApp,displayName} from './store'
import {Heading,Status,Empty} from './common'
import {localDate,wardLabel} from '../data/records'
import {formatBilingualDate} from '../lib/nepaliDates'
import {formatDistance} from '../lib/technicianRequests'
import {AnimatedNumber} from './AnimatedNumber'
import {ProfileAvatar} from './ProfileAvatar'
import {AiDateSummary} from './AiDateSummary'
import {TechnicianCallsQueue} from './TechnicianCallPanel'
import {RegisterAccountForm} from './RegisterAccountForm'

type Page='home'|'logs'|'register'|'profile'

export function FieldScreen({page,onLogout,install}:{page:Page;onLogout:()=>void;install:()=>Promise<void>}){
 const {state,t,lang,activeUserId}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [filter,setFilter]=useState('all')
 const user=state.users.find(u=>u.id===activeUserId)
 const own=state.logs.filter(l=>l.userId===activeUserId)
 const ownBatches=(state.paymentBatches||[]).filter(b=>b.technicianId===activeUserId).slice().sort((a,b)=>b.generatedAt.localeCompare(a.generatedAt))
 const farmerName=(key:string)=>displayName(state.farmers.find(f=>f.id===key),lang)

 if(page==='logs'){
  return <>
   <Heading title="logs"/>
   <div className="chips">
    {['all','pending','approved','rejected'].map(k=><button key={k} className={filter===k?'chip chosen':'chip'} onClick={()=>setFilter(k)}>{t(k as 'all')}</button>)}
   </div>
   <div className="log-list">
    {own.filter(l=>filter==='all'||l.status===filter).map(l=><article className="log-card" key={l.id}>
     <div className="row-between">
      <span className="eyebrow">{t(l.type)}</span>
      <Status status={l.status}/>
     </div>
     <h3>{farmerName(l.farmerId)}</h3>
     <p><CalendarDays size={16}/> {formatBilingualDate(l.date,lang)}{l.animalTag?` · ${l.animalTag}`:''}</p>
     {l.locationVerification&&(l.locationVerification.verified
      ?<p className="verified-note"><ShieldCheck size={15}/> {l.locationVerification.distanceMeters!=null?tr(`स्थान प्रमाणित · ${formatDistance(l.locationVerification.distanceMeters,'ne')}`,`Location verified · ${formatDistance(l.locationVerification.distanceMeters,'en')}`):tr('स्थान प्रमाणित','Location verified')}</p>
      :<p className="flagged-note"><TriangleAlert size={15}/> {tr('स्थान फरक · प्रशासन जाँच','Location mismatch · Admin review')}</p>)}
     <AiDateSummary log={l} lang={lang}/>
     {l.reason&&<p className="reason">{l.reason}</p>}
    </article>)}
    {!own.some(l=>filter==='all'||l.status===filter)&&<Empty/>}
   </div>
  </>
 }

 if(page==='register'){
  return <>
   <Heading title="register"/>
   <section className="panel">
    <h2>{tr('नयाँ किसान खाता दर्ता गर्नुहोस् (वडा १–७)','Register a farmer account (any ward 1–7)')}</h2>
    <p className="chart-caption">
     {tr(
      'जुनसुकै वडाको किसानको पूरा विवरण, १० अङ्कको फोन नम्बर, ठेगाना, वडा र पासवर्डसहित खाता दर्ता गर्नुहोस्। किसानले तुरुन्त लगइन गर्न सक्नेछन्।',
      'Any technician can register a farmer account for any ward (1–7) with phone number, address, ward, and login password.'
     )}
    </p>
    <RegisterAccountForm role="farmer"/>
   </section>
  </>
 }

 if(page==='profile'){
  return <>
   <Heading title="profile"/>
   <section className="panel profile-panel">
    <ProfileAvatar role={user?.role||'technician'} size={84}/>
    <h2>{displayName(user,lang)}</h2>
    <p>{t('wards')} · {user?.wards.map(w=>wardLabel(w,lang)).join(', ')||'—'}</p>
    {user?.phone&&<p>{t('phone')} · {user.phone}</p>}
    {user?.email&&<p>{user.email}</p>}
    <p><b>{t('license')}</b> · {user?.licenseNumber||t('licenseMissing')}</p>
    <div className="inline-actions">
     <button className="secondary" onClick={()=>void install()}><Download size={18}/>{t('install')}</button>
     <button className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button>
    </div>
   </section>
   {ownBatches.length>0&&<section className="panel">
    <h2><Wallet size={20}/> {tr('मेरो भुक्तानी ब्याच','My payout batches')}</h2>
    <div className="table-scroll">
     <table>
      <thead><tr><th>{tr('अवधि','Period')}</th><th>{t('count')}</th><th>{t('total')} NPR</th><th>{t('status')}</th></tr></thead>
      <tbody>{ownBatches.map(b=><tr key={b.id}><td>{b.periodLabel}</td><td>{b.totalApprovedCount}</td><td>{Number(b.totalAmountNpr).toFixed(2)}</td><td><span className={'status '+(b.status==='paid'?'approved':'pending')}>{b.status==='paid'?tr('भुक्तानी भयो','Paid'):tr('मस्यौदा','Draft')}</span></td></tr>)}</tbody>
     </table>
    </div>
   </section>}
  </>
 }

 const approved=own.filter(l=>l.status==='approved'&&!l.historical)
 const kpis=[
  {label:'visits',value:own.filter(l=>l.date===localDate()).length,Icon:CalendarDays,tone:'kpi-sky'},
  {label:'pending',value:own.filter(l=>l.status==='pending').length,Icon:Clock,tone:'kpi-amber'},
  {label:'approved',value:own.filter(l=>l.status==='approved').length,Icon:CheckCircle,tone:'kpi-meadow'},
  {label:'allowance',value:'रु. '+approved.reduce((n,l)=>n+l.rate,0),Icon:Wallet,tone:'kpi-gold'}
 ] as const

 return <>
  <section className="role-banner tech-banner admin-strap">
   <div className="strap-row">
    <div>
     <h1>{t('welcome')} · {displayName(user,lang)}</h1>
     <p className="strap-sub">{tr('मैदानी प्राविधिक कार्यक्षेत्र · स्वीकार र सम्पन्न','Field Technician Workspace · Accept & Completed')}</p>
    </div>
    <div className="role-meta-pills">
     <span><CalendarDays size={14}/> {formatBilingualDate(localDate(),lang)}</span>
     {user?.wards?.length?<span><MapPin size={14}/> {user.wards.map(w=>wardLabel(w,lang)).join(' · ')}</span>:null}
     {user?.licenseNumber&&<span><Award size={14}/> {user.licenseNumber}</span>}
    </div>
   </div>
  </section>

  <TechnicianCallsQueue mode="technician"/>
  <div className="kpi-grid">{kpis.map(({label,value,Icon,tone})=><article className={'kpi '+tone} key={label}><Icon size={22}/><small>{t(label)}</small><strong>{typeof value==='number'?<AnimatedNumber value={value}/>:value}</strong></article>)}</div>
 </>
}
