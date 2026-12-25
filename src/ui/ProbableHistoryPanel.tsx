import {useEffect,useMemo,useState,type FormEvent} from 'react'
import {BellRing,CalendarClock,CalendarDays,PhoneCall,SlidersHorizontal} from 'lucide-react'
import {wardLabel} from '../data/records'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {
 buildProbableHistoryEntries,
 normalizeAiProbableRange,
 validateAiProbableRange,
 type AiProbableRange
} from '../lib/probableHistory'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {useApp} from './store'
import {useLocalToday} from './useLocalToday'

type FilterTab='in_window'|'upcoming'|'passed'|'all'

export function ProbableHistoryPanel({
 mode,
 farmerId
}:{
 mode:'technician'|'admin'|'farmer'
 farmerId?:string
}){
 const {state,setState,activeUserId,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=useLocalToday()
 const actor=state.users.find(u=>u.id===activeUserId)
 const activeRange=useMemo(()=>normalizeAiProbableRange(state.aiProbableRange),[state.aiProbableRange])

 const [cowMin,setCowMin]=useState(String(activeRange.cowMinDays))
 const [cowMax,setCowMax]=useState(String(activeRange.cowMaxDays))
 const [buffaloMin,setBuffaloMin]=useState(String(activeRange.buffaloMinDays))
 const [buffaloMax,setBuffaloMax]=useState(String(activeRange.buffaloMaxDays))
 const [rangeError,setRangeError]=useState('')

 useEffect(()=>{
  setCowMin(String(activeRange.cowMinDays))
  setCowMax(String(activeRange.cowMaxDays))
  setBuffaloMin(String(activeRange.buffaloMinDays))
  setBuffaloMax(String(activeRange.buffaloMaxDays))
 },[activeRange.cowMinDays,activeRange.cowMaxDays,activeRange.buffaloMinDays,activeRange.buffaloMaxDays])

 const entries=useMemo(()=>buildProbableHistoryEntries({
  logs:state.logs,
  technicianRequests:state.technicianRequests,
  farmers:state.farmers,
  users:state.users,
  range:activeRange,
  todayAd:today,
  scopeRole:mode,
  actorUserId:activeUserId,
  actorFarmerId:farmerId||actor?.farmerId,
  actorWards:actor?.wards
 }),[state.logs,state.technicianRequests,state.farmers,state.users,activeRange,today,mode,activeUserId,farmerId,actor?.farmerId,actor?.wards])

 const dueNow=entries.filter(e=>e.status==='in_window')
 const upcoming=entries.filter(e=>e.status==='upcoming')
 const passed=entries.filter(e=>e.status==='passed')

 const [tab,setTab]=useState<FilterTab>(()=>dueNow.length>0?'in_window':'all')
 const visible=tab==='all'?entries:entries.filter(e=>e.status===tab)

 function saveRange(e:FormEvent){
  e.preventDefault()
  const candidate:AiProbableRange={
   cowMinDays:Number(cowMin),
   cowMaxDays:Number(cowMax),
   buffaloMinDays:Number(buffaloMin),
   buffaloMaxDays:Number(buffaloMax)
  }
  const checked=validateAiProbableRange(candidate)
  if(!checked.ok){
   setRangeError(checked.reason==='invalid_cow_range'
    ?tr('गाईको दिन दायरा मान्य हुनुपर्छ (१–३६५ र सुरु दिन ≤ अन्त्य दिन)।','Cow day range must be valid (1–365 and from ≤ to).')
    :tr('भैंसीको दिन दायरा मान्य हुनुपर्छ (१–३६५ र सुरु दिन ≤ अन्त्य दिन)।','Buffalo day range must be valid (1–365 and from ≤ to).'))
   return
  }
  setRangeError('')
  setState(s=>({...s,aiProbableRange:checked.range}))
  broadcastWorkspaceUpdate('state')
  notify(tr(
   `सम्भावित दिन दायरा सुरक्षित भयो (गाई ${toNepaliDigits(String(checked.range.cowMinDays))}–${toNepaliDigits(String(checked.range.cowMaxDays))} दिन · भैंसी ${toNepaliDigits(String(checked.range.buffaloMinDays))}–${toNepaliDigits(String(checked.range.buffaloMaxDays))} दिन)।`,
   `Probable day ranges saved (Cow ${checked.range.cowMinDays}–${checked.range.cowMaxDays} d · Buffalo ${checked.range.buffaloMinDays}–${checked.range.buffaloMaxDays} d).`
  ))
 }

 const fmtDay=(n:number)=>lang==='ne'?toNepaliDigits(String(n)):String(n)

 return <section className="panel probable-history-panel" id="probable-history">
  <div className="row-between">
   <div>
    <small className="eyebrow"><CalendarClock size={13}/> {tr('कृत्रिम गर्भधान सूचना प्यानल','Insemination notification panel')}</small>
    <h2>
     <BellRing size={20}/> {tr('सम्भावित इतिहास (गाई र भैंसी)','Probable history (Cow & Buffalo)')}
     {dueNow.length>0&&<span className="flagged-pill">{dueNow.length} {tr('जाँच अवधिमा','in window')}</span>}
    </h2>
   </div>
   <span className="range-pill">
    {tr(
     `गाई ${fmtDay(activeRange.cowMinDays)}–${fmtDay(activeRange.cowMaxDays)} दिन · भैंसी ${fmtDay(activeRange.buffaloMinDays)}–${fmtDay(activeRange.buffaloMaxDays)} दिन`,
     `Cow ${activeRange.cowMinDays}–${activeRange.cowMaxDays}d · Buffalo ${activeRange.buffaloMinDays}–${activeRange.buffaloMaxDays}d`
    )}
   </span>
  </div>

  <p className="chart-caption">
   {mode==='technician'
    ?tr(
     'यो केवल सूचना प्यानल हो — गाई वा भैंसी गर्भाधानपछि तोकिएको दिन दायरामा पुगेपछि लक्षण देखियो वा देखिएन भनी किसानलाई फोन गरी म्यानुअल जाँच गर्नुहोस्।',
     'Notification panel — when an inseminated cow or buffalo reaches this day range, manually phone the farmer to verify whether any symptoms appeared.'
    )
    :mode==='admin'
    ?tr(
     'गाई र भैंसीको कृत्रिम गर्भधानपछिको सम्भावित जाँच दिन दायरा (X–Y दिन) यहाँबाट तय गर्नुहोस् र सबै वडाका जाँच अवधिमा रहेका पशुहरू हेर्नुहोस्।',
     'Set the Cow and Buffalo post-insemination check range (X–Y days) here and monitor animals due for manual technician phone verification across all wards.'
    )
    :tr(
     'तपाईंको गाई वा भैंसीको कृत्रिम गर्भधानपछिको सम्भावित जाँच अवधि यहाँ देखिन्छ। यस अवधिमा उल्टी वा अन्य लक्षण देखिएमा ध्यान दिनुहोस् — प्राविधिकले फोन गरी सोधपुछ गर्नेछन्।',
     'Shows the probable check window after your cow or buffalo was inseminated. Watch for any symptoms during this range — your technician will call you to verify.'
    )}
  </p>

  {mode==='admin'&&<form className="probable-range-form" onSubmit={saveRange}>
   <div className="probable-range-head">
    <SlidersHorizontal size={16}/>
    <strong>{tr('गाई र भैंसीको सम्भावित दिन दायरा (X–Y दिन)','Cow & Buffalo probable day range (X–Y days)')}</strong>
   </div>
   <div className="probable-range-grid">
    <fieldset>
     <legend>{tr('गाई (Cow)','Cow')}</legend>
     <div className="range-pair">
      <label>
       <small>{tr('सुरु दिन (X)','From day (X)')}</small>
       <input type="number" min={1} max={365} required value={cowMin} onChange={e=>setCowMin(e.target.value)}/>
      </label>
      <label>
       <small>{tr('अन्त्य दिन (Y)','To day (Y)')}</small>
       <input type="number" min={1} max={365} required value={cowMax} onChange={e=>setCowMax(e.target.value)}/>
      </label>
     </div>
    </fieldset>
    <fieldset>
     <legend>{tr('भैंसी (Buffalo)','Buffalo')}</legend>
     <div className="range-pair">
      <label>
       <small>{tr('सुरु दिन (X)','From day (X)')}</small>
       <input type="number" min={1} max={365} required value={buffaloMin} onChange={e=>setBuffaloMin(e.target.value)}/>
      </label>
      <label>
       <small>{tr('अन्त्य दिन (Y)','To day (Y)')}</small>
       <input type="number" min={1} max={365} required value={buffaloMax} onChange={e=>setBuffaloMax(e.target.value)}/>
      </label>
     </div>
    </fieldset>
   </div>
   {rangeError&&<p className="field-error" role="alert">{rangeError}</p>}
   <div className="inline-actions">
    <button type="submit" className="primary compact">
     {tr('दिन दायरा सुरक्षित गर्नुहोस्','Save day range')}
    </button>
   </div>
  </form>}

  <div className="chips">
   <button type="button" className={tab==='in_window'?'chip chosen':'chip'} onClick={()=>setTab('in_window')}>
    {tr('जाँच अवधिमा','In check window')} ({dueNow.length})
   </button>
   <button type="button" className={tab==='upcoming'?'chip chosen':'chip'} onClick={()=>setTab('upcoming')}>
    {tr('आगामी','Upcoming')} ({upcoming.length})
   </button>
   <button type="button" className={tab==='passed'?'chip chosen':'chip'} onClick={()=>setTab('passed')}>
    {tr('अवधि सकिएको','Passed')} ({passed.length})
   </button>
   <button type="button" className={tab==='all'?'chip chosen':'chip'} onClick={()=>setTab('all')}>
    {tr('सबै','All')} ({entries.length})
   </button>
  </div>

  {!visible.length?<p className="empty">
   {tab==='in_window'
    ?tr('अहिले सम्भावित जाँच अवधिभित्र परेको कुनै गाई वा भैंसी छैन।','No inseminated cows or buffaloes are currently inside the check window.')
    :tr('यस श्रेणीमा गाई वा भैंसीको कृत्रिम गर्भधान अभिलेख छैन।','No cow or buffalo insemination records in this view.')}
  </p>:<div className="follow-up-list">
   {visible.map(item=>{
    const speciesText=item.species==='cow'?tr('गाई','Cow'):tr('भैंसी','Buffalo')
    const farmerDisplay=lang==='ne'?item.farmerNameNe:item.farmerName
    const techDisplay=lang==='ne'?item.technicianNameNe:item.technicianName
    const statusClass=item.status==='in_window'?'pending':item.status==='upcoming'?'approved':'rejected'
    const statusLabel=item.status==='in_window'
     ?tr(`अहिले फोन जाँच · दिन ${fmtDay(item.daysSinceAi)}`,`Verify by phone · Day ${item.daysSinceAi}`)
     :item.status==='upcoming'
     ?tr(`${fmtDay(item.daysUntilStart)} दिनमा सुरु`,`Starts in ${item.daysUntilStart}d`)
     :tr(`अवधि सकियो · दिन ${fmtDay(item.daysSinceAi)}`,`Window passed · Day ${item.daysSinceAi}`)

    return <article className={'follow-up-card probable-card'+(item.status==='in_window'?' request-card-flagged':'')} key={item.id}>
     <div className="row-between">
      <div className="probable-card-title">
       <span className={'species-chip species-'+item.species}>{speciesText}</span>
       {item.animalTag&&<b>{item.animalTag}</b>}
       {mode!=='farmer'&&<span>· <b>{farmerDisplay}</b></span>}
      </div>
      <span className={'status '+statusClass}>{statusLabel}</span>
     </div>

     <div className="probable-meta-grid">
      {mode!=='farmer'&&<p className="party-row">
       <strong>{tr('ठेगाना','Address')}:</strong>{' '}
       <span>{item.ward?`${wardLabel(item.ward,lang)}${item.tole?` · ${item.tole}`:''}`:'—'}</span>
      </p>}
      <p className="party-row">
       <strong>{tr('कृत्रिम गर्भधान मिति','Insemination date')}:</strong>{' '}
       <span><CalendarDays size={14}/> {formatBilingualDate(item.aiDate,lang)} ({tr(`दिन ${fmtDay(item.daysSinceAi)}`,`Day ${item.daysSinceAi}`)})</span>
      </p>
      <p className="party-row">
       <strong>{tr(`सम्भावित जाँच अवधि (${fmtDay(item.minDays)}–${fmtDay(item.maxDays)} दिन)`,`Probable check window (Day ${item.minDays}–${item.maxDays})`)}:</strong>{' '}
       <span>{formatBilingualDate(item.windowStartDate,lang)} — {formatBilingualDate(item.windowEndDate,lang)}</span>
      </p>
      {mode!=='technician'&&<p className="party-row">
       <strong>{tr('प्राविधिक','Technician')}:</strong>{' '}
       <span>
        {techDisplay}
        {item.technicianPhone?<> · <a className="phone-link" href={`tel:${item.technicianPhone}`}>{item.technicianPhone}</a></>:null}
       </span>
      </p>}
      {item.note&&<p className="party-row">
       <strong>{tr('टिपोट','Note')}:</strong> <span>{item.note}</span>
      </p>}
     </div>

     {mode!=='farmer'&&item.farmerPhone&&<div className="inline-actions">
      <a className={item.status==='in_window'?'primary compact probable-call-btn':'secondary compact probable-call-btn'} href={`tel:${item.farmerPhone}`}>
       <PhoneCall size={15}/> {tr(`किसानलाई फोन गर्नुहोस् · ${item.farmerPhone}`,`Call farmer · ${item.farmerPhone}`)}
      </a>
     </div>}
    </article>
   })}
  </div>}
 </section>
}
