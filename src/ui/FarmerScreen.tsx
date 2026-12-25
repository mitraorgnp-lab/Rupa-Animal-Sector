import {useEffect,useMemo,useState} from 'react'
import {Award,CalendarDays,Check,ClipboardList,Download,LogOut,MapPin,Minus,PawPrint,PhoneCall,Plus,Stethoscope} from 'lucide-react'
import {Status,Empty,Heading} from './common'
import {useApp,displayName} from './store'
import {localDate,shortWardLabel,wardLabel,type AnimalSpecies,type LivestockCounts} from '../data/records'
import {
 getWardTechniciansForFarmer,
 initialLivestockCountsForFarmer,
 livestockSpeciesBreakdown,
 normalizeLivestockCounts,
 sumLivestockCounts,
 totalLivestockHeadcount
} from '../lib/farmerLivestock'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {buildTelHref} from '../lib/technicianRequests'
import {AiDateSummary} from './AiDateSummary'
import {ProbableHistoryPanel} from './ProbableHistoryPanel'
import {ProfileAvatar} from './ProfileAvatar'
import {FarmerCallPanel} from './TechnicianCallPanel'

export type FarmerPage='home'|'animals'|'technicians'|'profile'

const SPECIES_META:{key:AnimalSpecies;ne:string;en:string;icon:string}[]=[
 {key:'cow',ne:'गाई',en:'Cows',icon:'/animals/cow.svg'},
 {key:'buffalo',ne:'भैंसी',en:'Buffaloes',icon:'/animals/buffalo.svg'},
 {key:'goat',ne:'बाख्रा',en:'Goats',icon:'/animals/goat.svg'},
 {key:'other',ne:'अन्य',en:'Others',icon:'/animals/other.svg'}
]

export function FarmerScreen({
 page='home',
 onNavigate,
 onLogout,
 install
}:{
 page?:FarmerPage
 onNavigate?:(p:FarmerPage)=>void
 onLogout?:()=>void
 install?:()=>Promise<void>
}){
 const {state,setState,activeUserId,workspaceUsers,t,lang,shared,notify}=useApp()
 const user=workspaceUsers.find(u=>u.id===activeUserId)
 const farmerId=user?.farmerId
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const logs=state.logs.filter(l=>l.farmerId===farmerId).slice().sort((a,b)=>b.date.localeCompare(a.date))
 const openCalls=(state.technicianRequests||[]).filter(r=>r.farmerId===farmerId&&(r.status==='pending'||r.status==='accepted')).length
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const speciesLabel=(sp?:string)=>sp==='cow'?tr('गाई','Cow'):sp==='buffalo'?tr('भैंसी','Buffalo'):sp==='goat'?tr('बाख्रा','Goat'):tr('अन्य','Other')

 const animalList=farmer?.animalDetails?.length
  ?farmer.animalDetails
  :(farmer?.animals||[]).map(tag=>({tag,species:'other' as const,breed:'',ageMonths:null}))

 const wardTechnicians=useMemo(
  ()=>getWardTechniciansForFarmer(farmer,state.users),
  [farmer,state.users]
 )

 const savedCounts=useMemo(()=>initialLivestockCountsForFarmer(farmer),[farmer])
 const [counts,setCounts]=useState<LivestockCounts>(savedCounts)
 const [savingCounts,setSavingCounts]=useState(false)

 useEffect(()=>{
  setCounts(savedCounts)
 },[savedCounts])

 const headcount=totalLivestockHeadcount(farmer)
 const draftTotal=sumLivestockCounts(counts)
 const countsDirty=JSON.stringify(normalizeLivestockCounts(counts))!==JSON.stringify(savedCounts)
 const breakdown=useMemo(()=>livestockSpeciesBreakdown(farmer),[farmer])

 function adjustSpecies(key:AnimalSpecies,delta:number){
  setCounts(prev=>{
   const nextVal=Math.max(0,Math.min(9999,(prev[key]||0)+delta))
   return {...prev,[key]:nextVal}
  })
 }

 function setSpeciesDirect(key:AnimalSpecies,raw:string){
  const digits=raw.replace(/[^\d]/g,'')
  const num=digits?Math.min(9999,parseInt(digits,10)):0
  setCounts(prev=>({...prev,[key]:num}))
 }

 function saveLivestockCounts(e:React.FormEvent){
  e.preventDefault()
  if(!farmerId||savingCounts)return
  setSavingCounts(true)
  try{
   const normalized=normalizeLivestockCounts(counts)
   setState(prev=>({
    ...prev,
    farmers:prev.farmers.map(f=>f.id===farmerId?{...f,livestockCounts:normalized}:f)
   }))
   broadcastWorkspaceUpdate('state')
   notify(tr('पशु संख्या सफलतापूर्वक सुरक्षित गरियो।','Livestock counts saved successfully.'))
  }finally{
   setSavingCounts(false)
  }
 }

 if(page==='animals'){
  return <div className="farmer-dashboard-stack">
   <Heading title="myHerd"/>
   <section className="panel livestock-counter-panel" id="farmer-livestock-counts">
    <div className="row-between">
     <h2><PawPrint size={20}/> {tr('मेरा पशु संख्या','My livestock counts')}</h2>
     <span className="range-pill">
      {lang==='ne'?toNepaliDigits(String(draftTotal)):draftTotal} {tr('पशु','total')}
     </span>
    </div>
    <p className="chart-caption">
     {tr('आफ्नो गोठमा भएका गाई, भैंसी, बाख्रा र अन्य पशुको संख्या थप्नुहोस् वा अद्यावधिक गर्नुहोस्।','Add or update the number of cows, buffaloes, goats, and other livestock in your farm.')}
    </p>

    {farmerId?<form className="livestock-count-form" onSubmit={saveLivestockCounts}>
     <div className="livestock-counter-grid">
      {SPECIES_META.map(item=><div className="livestock-species-card" key={item.key}>
       <div className="livestock-species-head">
        <img className="livestock-species-icon" src={item.icon} alt="" aria-hidden="true"/>
        <strong>{lang==='ne'?item.ne:item.en}</strong>
       </div>
       <div className="livestock-stepper">
        <button
         type="button"
         className="secondary stepper-btn"
         aria-label={tr(`${item.ne} घटाउनुहोस्`,`Decrease ${item.en}`)}
         disabled={(counts[item.key]||0)<=0}
         onClick={()=>adjustSpecies(item.key,-1)}
        ><Minus size={16}/></button>
        <input
         type="number"
         inputMode="numeric"
         min={0}
         max={9999}
         aria-label={lang==='ne'?item.ne:item.en}
         value={String(counts[item.key]||0)}
         onChange={e=>setSpeciesDirect(item.key,e.target.value)}
        />
        <button
         type="button"
         className="secondary stepper-btn"
         aria-label={tr(`${item.ne} थप्नुहोस्`,`Increase ${item.en}`)}
         onClick={()=>adjustSpecies(item.key,1)}
        ><Plus size={16}/></button>
       </div>
      </div>)}
     </div>

     {counts.other>0&&<label className="livestock-other-note">
      {tr('अन्य पशुको नाम / विवरण (ऐच्छिक)','Other animal names / details (optional)')}
      <input
       maxLength={120}
       value={counts.otherNote||''}
       onChange={e=>setCounts(prev=>({...prev,otherNote:e.target.value}))}
       placeholder={tr('जस्तै: बङ्गुर २, कुखुरा १०, भेडा ३','e.g. Pig 2, Poultry 10, Sheep 3')}
      />
     </label>}

     <button type="submit" className="primary full" disabled={savingCounts||!countsDirty}>
      <Check size={18}/> {savingCounts?tr('सुरक्षित हुँदैछ…','Saving…'):countsDirty?tr('पशु संख्या सुरक्षित गर्नुहोस्','Save livestock counts'):tr('सुरक्षित छ','Saved')}
     </button>
    </form>:<Empty/>}
   </section>

   <section className="panel" id="farmer-animals">
    <div className="row-between">
     <h2><ClipboardList size={20}/> {tr('ट्याग दर्ता भएका पशुहरू','Ear-tagged animals')}</h2>
     <span className="range-pill">{animalList.length} {tr('ट्याग','tagged')}</span>
    </div>
    {animalList.length?<div className="easy-choices farmer-animal-grid">{animalList.map(animal=>{
     const latest=logs.find(l=>l.animalTag===animal.tag)
     return <article className="easy-choice animal-card" key={animal.tag}>
      <div className="row-between full">
       <span className="animal-tag-pill"><PawPrint size={16}/> {animal.tag}</span>
       <small className={'species-chip species-'+(animal.species||'other')}>{speciesLabel(animal.species)}</small>
      </div>
      {(animal.breed||animal.ageMonths!=null)&&<small>{animal.breed||speciesLabel(animal.species)}{animal.ageMonths!=null?` · ${animal.ageMonths} ${tr('महिना','mo')}`:''}</small>}
      <small>{tr('पछिल्लो सेवा','Latest service')}: <b>{latest?`${t(latest.type)} (${formatBilingualDate(latest.date,lang)})`:'—'}</b></small>
     </article>
    })}</div>:<p className="chart-caption">{tr('अहिलेसम्म कुनै पशु ट्याग दर्ता भएको छैन। प्राविधिकले सेवा दिँदा ट्याग थप्न सक्नुहुन्छ।','No ear-tagged animals recorded yet. Your ward technician can add tags during visits.')}</p>}
   </section>
  </div>
 }

 if(page==='technicians'){
  return <div className="farmer-dashboard-stack">
   <Heading title="wardTechs"/>
   <section className="panel" id="farmer-ward-technicians">
    <div className="row-between">
     <h2><Stethoscope size={20}/> {tr('मेरो वडाका प्राविधिकहरू','My ward technicians')}</h2>
     {farmer&&<span className="ward-tech-badge ward-badge-soft"><MapPin size={12}/> {shortWardLabel(farmer.ward,lang)}</span>}
    </div>
    <p className="chart-caption">
     {farmer
      ?tr(
        `${wardLabel(farmer.ward,lang)} मा खटिएका सक्रिय पशु सेवा प्राविधिकहरूको सूची। फोन गर्न सिधै नम्बरमा थिच्नुहोस्।`,
        `Active livestock technicians assigned to ${wardLabel(farmer.ward,lang)}. Tap a phone number to call directly.`
      )
      :tr('वडा विवरण उपलब्ध छैन।','Ward details not available.')}
    </p>

    {wardTechnicians.length>0?<div className="ward-tech-list">
     {wardTechnicians.map(tech=>{
      const tel=buildTelHref(tech.phone)
      return <article className="ward-tech-card" key={tech.id}>
       <div className="ward-tech-main">
        <div className="ward-tech-avatar" aria-hidden="true">
         <ProfileAvatar role="technician" size={44}/>
        </div>
        <div className="ward-tech-info">
         <strong className="ward-tech-name">{displayName(tech,lang)}</strong>
         <div className="ward-tech-meta">
          {tech.licenseNumber&&<span className="ward-tech-badge"><Award size={12}/> {tech.licenseNumber}</span>}
          <span className="ward-tech-badge ward-badge-soft">
           <MapPin size={12}/> {tech.wards.length===7
            ?tr('सबै वडा (१–७)','All wards (1–7)')
            :`${t('ward')} ${tech.wards.map(w=>lang==='ne'?toNepaliDigits(String(w)):String(w)).join(', ')}`}
          </span>
         </div>
        </div>
       </div>
       <div className="ward-tech-actions">
        {tel?<a className="call-action-pill ward-tech-call" href={tel} aria-label={tr(`${displayName(tech,lang)} लाई फोन गर्नुहोस्`,`Call ${displayName(tech,lang)}`)}>
         <PhoneCall size={14}/> <span>{tech.phone}</span>
        </a>:<span className="chart-caption">{tr('फोन उपलब्ध छैन','No phone listed')}</span>}
       </div>
      </article>
     })}
    </div>:<div className="empty">
     <p>{tr('तपाईंको वडामा अहिले सक्रिय प्राविधिक सूचीबद्ध छैनन्। पशु सेवा शाखामा सम्पर्क गर्नुहोस्।','No active technicians are assigned to your ward yet. Contact the Livestock Section.')}</p>
    </div>}

    {onNavigate&&<div className="inline-actions" style={{marginTop:'.75rem'}}>
     <button type="button" className="primary full" onClick={()=>onNavigate('home')}>
      <PhoneCall size={17}/> {tr('सेवा अनुरोध पठाउनुहोस्','Send a service call request')}
     </button>
    </div>}
   </section>
  </div>
 }

 if(page==='profile'){
  return <div className="farmer-dashboard-stack">
   <Heading title="profile"/>
   <section className="panel profile-panel">
    <ProfileAvatar role="farmer" size={84}/>
    <h2>{displayName(farmer||user,lang)}</h2>
    <p>{t('ward')} · {farmer?wardLabel(farmer.ward,lang):'—'}{farmer?.tole?` · ${farmer.tole}`:''}</p>
    {(farmer?.phone||user?.phone)&&<p>{t('phone')} · {farmer?.phone||user?.phone}</p>}
    {user?.username&&<p>{tr('प्रयोगकर्ता नाम','Username')} · {user.username}</p>}
    {breakdown.length>0&&<div className="livestock-summary-pills">
     {breakdown.map(item=><span className="livestock-mini-pill" key={item.species}>
      <img src={'/animals/'+item.species+'.svg'} alt="" aria-hidden="true"/>
      <span>{speciesLabel(item.species)}: <b>{lang==='ne'?toNepaliDigits(String(item.count)):item.count}</b></span>
     </span>)}
    </div>}
    <div className="inline-actions">
     {install&&<button type="button" className="secondary" onClick={()=>void install()}><Download size={18}/>{t('install')}</button>}
     {onLogout&&<button type="button" className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button>}
    </div>
   </section>

   <section className="panel" id="farmer-history">
    <div className="row-between">
     <h2><ClipboardList size={20}/> {tr('सेवा इतिहास र प्रजनन मिति','Service history & breeding dates')} ({logs.length})</h2>
    </div>
    <div className="log-list">
     {logs.map(l=><article className="log-card" key={l.id}>
      <div className="row-between"><b>{t(l.type)}</b><Status status={l.status}/></div>
      <p>{formatBilingualDate(l.date,lang)} · {l.animalTag||'—'}</p>
      <AiDateSummary log={l} lang={lang}/>
      {l.reason&&<p>{l.reason}</p>}
     </article>)}
     {!logs.length&&<Empty/>}
    </div>
   </section>
  </div>
 }

 return <div className="farmer-dashboard-stack">
  <section className="role-banner farmer-banner farmer-banner-compact">
   <div className="farmer-compact-head">
    <h1>{tr('नमस्ते','Hello')}{farmer?` · ${displayName(farmer,lang)}`:''}</h1>
    {farmer&&<span className="meta-pill-ward"><MapPin size={12}/> <span>{shortWardLabel(farmer.ward,lang)}{farmer.tole?` · ${farmer.tole}`:''}</span></span>}
   </div>
   <div className="farmer-compact-sub">
    <span className="meta-pill-date"><CalendarDays size={12}/> <span>{formatBilingualDate(localDate(),lang)}</span></span>
    {farmer?.phone&&<span className="meta-pill-phone"><PhoneCall size={12}/> <span>{farmer.phone}</span></span>}
   </div>
   <div className="farmer-stat-strip farmer-stat-compact">
    <button type="button" className="stat-meadow stat-btn" onClick={()=>onNavigate?.('animals')}>
     <strong>{headcount}</strong><small>{tr('पशु','Animals')}</small>
    </button>
    <button type="button" className="stat-sky stat-btn" onClick={()=>onNavigate?.('technicians')}>
     <strong>{wardTechnicians.length}</strong><small>{tr('प्राविधिक','Ward techs')}</small>
    </button>
    <button type="button" className="stat-amber stat-btn" onClick={()=>document.getElementById('farmer-call-section')?.scrollIntoView({behavior:'smooth'})}>
     <strong>{openCalls}</strong><small>{tr('चालु अनुरोध','Open calls')}</small>
    </button>
   </div>
  </section>

  <div id="farmer-call-section">
   {farmerId?<FarmerCallPanel farmerId={farmerId}/>:<Empty/>}
  </div>
  {farmerId&&<ProbableHistoryPanel mode="farmer" farmerId={farmerId}/>}
  {!shared&&<p className="chart-caption">{tr('यो स्थानीय प्रदर्शन कार्यक्षेत्र हो।','This view uses local browser demonstration records.')}</p>}
 </div>
}
