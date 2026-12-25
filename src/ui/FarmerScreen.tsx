import {Beef,CalendarDays,ClipboardList,MapPin,PhoneCall,UserRound} from 'lucide-react'
import {Status,Empty} from './common'
import {useApp,displayName} from './store'
import {localDate,wardLabel} from '../data/records'
import {formatBilingualDate} from '../lib/nepaliDates'
import {AiDateSummary} from './AiDateSummary'
import {ProbableHistoryPanel} from './ProbableHistoryPanel'
import {FarmerCallPanel} from './TechnicianCallPanel'

export function FarmerScreen(){
 const {state,activeUserId,workspaceUsers,t,lang,shared}=useApp()
 const user=workspaceUsers.find(u=>u.id===activeUserId)
 const farmerId=user?.farmerId
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const logs=state.logs.filter(l=>l.farmerId===farmerId).slice().sort((a,b)=>b.date.localeCompare(a.date))
 const openCalls=(state.technicianRequests||[]).filter(r=>r.farmerId===farmerId&&(r.status==='pending'||r.status==='accepted')).length
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const speciesLabel=(sp?:string)=>sp==='cow'?tr('गाई','Cow'):sp==='buffalo'?tr('भैंसी','Buffalo'):sp==='goat'?tr('बाख्रा','Goat'):tr('पशु','Animal')
 const animalList=farmer?.animalDetails?.length
  ?farmer.animalDetails
  :(farmer?.animals||[]).map(tag=>({tag,species:'other' as const,breed:'',ageMonths:null}))
 return <div className="farmer-dashboard-stack">
  <section className="role-banner farmer-banner">
   <div className="role-banner-top">
    <div>
     <span className="role-banner-eyebrow">{tr('रूपा गाउँपालिका · किसान घरधुरी पोर्टल','Rupa Rural Municipality · Farmer Household Portal')}</span>
     <h1>{tr('नमस्ते','Hello')}{farmer?` · ${displayName(farmer,lang)}`:''}</h1>
     <div className="role-meta-pills">
      <span><CalendarDays size={14}/> {formatBilingualDate(localDate(),lang)}</span>
      {farmer&&<span><MapPin size={14}/> {wardLabel(farmer.ward,lang)}{farmer.tole?` · ${farmer.tole}`:''}</span>}
      {farmer?.phone&&<span><PhoneCall size={14}/> {farmer.phone}</span>}
     </div>
    </div>
   </div>
   <div className="farmer-stat-strip">
    <div className="stat-meadow"><strong>{animalList.length}</strong><small>{tr('दर्ता पशु','Registered animals')}</small></div>
    <div className="stat-sky"><strong>{logs.length}</strong><small>{tr('सेवा अभिलेख','Service records')}</small></div>
    <div className="stat-amber"><strong>{openCalls}</strong><small>{tr('चालु प्राविधिक अनुरोध','Open technician calls')}</small></div>
   </div>
  </section>

  {farmerId?<FarmerCallPanel farmerId={farmerId}/>:<Empty/>}
  {farmerId&&<ProbableHistoryPanel mode="farmer" farmerId={farmerId}/>}

  <section className="panel" id="farmer-animals">
   <div className="row-between">
    <h2><Beef size={21}/> {tr('मेरा पशु विवरण','My registered animals')}</h2>
    <span className="range-pill">{animalList.length} {tr('पशु','head')}</span>
   </div>
   {animalList.length?<div className="easy-choices farmer-animal-grid">{animalList.map(animal=>{
    const latest=logs.find(l=>l.animalTag===animal.tag)
    return <article className="easy-choice animal-card" key={animal.tag}>
     <div className="row-between full">
      <span className="animal-tag-pill"><Beef size={17}/> {animal.tag}</span>
      <small className={'species-chip species-'+(animal.species||'other')}>{speciesLabel(animal.species)}</small>
     </div>
     {(animal.breed||animal.ageMonths!=null)&&<small>{animal.breed||speciesLabel(animal.species)}{animal.ageMonths!=null?` · ${animal.ageMonths} ${tr('महिना','mo')}`:''}</small>}
     <small>{tr('पछिल्लो सेवा','Latest service')}: <b>{latest?`${t(latest.type)} (${formatBilingualDate(latest.date,lang)})`:'—'}</b></small>
    </article>
   })}</div>:<p>{tr('पशु विवरण दर्ता भएको छैन। प्राविधिक वा पशु सेवा शाखाबाट ट्याग दर्ता गराउनुहोस्।','No animals recorded yet. Ask your ward technician or Livestock Section to register animal tags.')}</p>}
  </section>

  <details className="easy-secondary" id="farmer-history" open={logs.length>0&&logs.length<=5}><summary><ClipboardList size={19}/> {tr('सेवा इतिहास र प्रजनन मिति','Service history & breeding dates')} ({logs.length})</summary><div className="log-list">{logs.map(l=><article className="log-card" key={l.id}><div className="row-between"><b>{t(l.type)}</b><Status status={l.status}/></div><p>{formatBilingualDate(l.date,lang)} · {l.animalTag||'—'}</p><AiDateSummary log={l} lang={lang}/>{l.reason&&<p>{l.reason}</p>}</article>)}{!logs.length&&<Empty/>}</div></details>
  <details className="easy-secondary"><summary><UserRound size={19}/> {tr('मेरो घरधुरी विवरण','My household details')}</summary><div className="detail-list"><p><b>{t('farmer')}:</b> {displayName(farmer,lang)}</p><p><b>{t('phone')}:</b> {farmer?.phone||'—'}</p><p><b>{t('ward')}:</b> {farmer?wardLabel(farmer.ward,lang):'—'}{farmer?.tole?` · ${farmer.tole}`:''}</p></div></details>
  {!shared&&<p className="chart-caption">{tr('यो स्थानीय प्रदर्शन कार्यक्षेत्र हो।','This view uses local browser demonstration records.')}</p>}
 </div>
}
