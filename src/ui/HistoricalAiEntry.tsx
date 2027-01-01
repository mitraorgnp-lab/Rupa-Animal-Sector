import {useState} from 'react'
import {Download,FileUp,ClipboardList} from 'lucide-react'
import {useApp,displayName,id} from './store'
import {localDate} from '../data/records'
import {csvLine,historyColumns,historyExportLines,readHistoryRows,validateHistoryRows,historicalLog,FY_2083_START,type HistoryRow} from '../lib/historicalAi'
import {bsToAd} from '../lib/nepaliDates'

function downloadCsv(name:string,lines:string[]){
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const emptyRow=(technician:string):HistoryRow=>({reference:'',farmer_id:'',animal_tag:'',species:'cow',service_date:'',technician_id:technician,breed:'',bull_reference:'',source_date_bs:'',outcome:'unknown',outcome_date:'',notes:''})
export function HistoricalAiEntry(){
 const {state,setState,activeUserId,lang,notify,shared}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [mode,setMode]=useState<'single'|'csv'>('single')
 const [draft,setDraft]=useState<HistoryRow>(()=>emptyRow(activeUserId))
 const [rows,setRows]=useState<HistoryRow[]>([]),[error,setError]=useState(''),[fileName,setFileName]=useState('')
 const [editing,setEditing]=useState<string|null>(null),[search,setSearch]=useState('')
 const today=localDate()
 const checked=validateHistoryRows(rows,state.farmers,state.users,state.logs.filter(l=>l.id!==editing),activeUserId,today)
 const valid=checked.length>0&&checked.every(r=>!r.errors.length)
 const update=(key:keyof HistoryRow,value:string)=>{setDraft(d=>({...d,[key]:value,...(key==='outcome'&&value==='unknown'?{outcome_date:''}:{}),...(key==='source_date_bs'?{service_date:bsToAd(value)||''}:{}),...(key==='service_date'&&d.source_date_bs&&bsToAd(d.source_date_bs)!==value?{source_date_bs:''}:{})}));setRows([]);setError('')}
 const messages:Record<string,string>={
  reference:tr('स्रोत सन्दर्भ आवश्यक','Source reference required'),duplicate_reference:tr('सन्दर्भ दोहोरियो','Duplicate reference'),farmer_id:tr('किसान आईडी भेटिएन','Farmer ID not found'),animal_tag:tr('पशु ट्याग आवश्यक','Animal tag required'),species:tr('गाई वा भैंसी छान्नुहोस्','Choose cow or buffalo'),service_date:tr('आर्थिक वर्षको सुरु देखि आजसम्मको मान्य मिति चाहिन्छ','Use a valid date from fiscal year start through today'),source_date_bs:tr('नेपाली मिति अमान्य वा ई.सं. मितिसँग फरक छ','BS date is invalid or differs from AD'),technician_id:tr('प्राविधिक आईडी भेटिएन','Technician ID not found'),outcome:tr('नतिजा अमान्य','Invalid outcome'),outcome_date:tr('नतिजाको मान्य मिति आवश्यक','Valid outcome date required'),duplicate_event:tr('यही किसान, ट्याग र मितिको एआई पहिले छ','AI already exists for this farmer, tag and date')
 }
 function preview(e:React.FormEvent){e.preventDefault();setRows([{...draft}]);setError('')}
 async function load(file:File){setRows([]);setError('');setFileName(file.name)
  try{if(file.size>2_000_000)throw new Error('size');const parsed=readHistoryRows(await file.text());if(!parsed.length)throw new Error('empty');setRows(parsed)}
  catch{setError(tr('सीएसभी पढ्न सकिएन। डाउनलोड गरिएको ढाँचा प्रयोग गर्नुहोस् (अधिकतम २ एमबी, २००० पङ्क्ति)।','Could not read CSV. Use the downloaded template (maximum 2 MB, 2,000 rows).'))}
 }
 function save(){const fresh=validateHistoryRows(rows,state.farmers,state.users,state.logs.filter(l=>l.id!==editing),activeUserId,localDate());if(!fresh.length||fresh.some(r=>r.errors.length)){setError(tr('पहिले त्रुटि सुधार्नुहोस्।','Correct the errors first.'));return}
  const logs=fresh.map(r=>historicalLog(r.row,r.technician,r.outcome,editing||id()))
  setState(s=>({...s,logs:editing?s.logs.map(l=>l.id===editing?logs[0]:l):[...logs,...s.logs],farmers:s.farmers.map(f=>({...f,animals:[...new Set([...f.animals,...logs.filter(l=>l.farmerId===f.id).map(l=>l.animalTag!).filter(Boolean)])]}))}))
  if(!shared)notify(tr('ऐतिहासिक अभिलेख स्थानीय रूपमा सुरक्षित भयो।','Historical records saved locally.'));setEditing(null);setRows([]);setError('');setFileName('');setDraft(d=>({...d,reference:'',animal_tag:'',service_date:'',source_date_bs:'',outcome:'unknown',outcome_date:'',notes:''}))
 }
 function template(){downloadCsv('rupa-ai-history-template.csv',[csvLine(historyColumns)])}
 function roster(){downloadCsv('rupa-history-reference-ids.csv',[csvLine(['record_type','id','name','ward','animal_tags']),...state.farmers.map(f=>csvLine(['farmer',f.id,displayName(f,lang),String(f.ward),f.animals.join(' | ')])),...state.users.filter(u=>u.role==='technician').map(u=>csvLine(['technician',u.id,displayName(u,lang),u.wards.join(' | '),'']))])}
 function exportHistory(){downloadCsv('rupa-ai-history-export.csv',historyExportLines(state.logs.filter(l=>l.historical&&l.userId===activeUserId)))}
 const own=state.logs.filter(l=>l.historical&&l.userId===activeUserId&&[l.historical.reference,l.animalTag,state.farmers.find(f=>f.id===l.farmerId)?.name,state.farmers.find(f=>f.id===l.farmerId)?.nameNe].join(' ').toLowerCase().includes(search.toLowerCase())).slice().sort((a,b)=>b.date.localeCompare(a.date))
 function edit(log:typeof state.logs[number]){if(!log.historical)return;setEditing(log.id);setMode('single');setRows([]);setError('');setDraft({reference:log.historical.reference,farmer_id:log.farmerId,animal_tag:log.animalTag||'',species:log.species,service_date:log.date,technician_id:log.userId,breed:log.breed,bull_reference:log.bull,source_date_bs:log.historical.sourceDateBs||'',outcome:log.historical.outcome,outcome_date:log.historical.outcomeDate||'',notes:log.notes});window.scrollTo(0,0)}
 const field=(key:keyof HistoryRow,label:string,required=false,type='text')=><label>{label}<input type={type} required={required&&!(key==='service_date'&&draft.source_date_bs)} value={draft[key]} placeholder={key==='source_date_bs'?'2083-04-01':undefined} min={key==='service_date'?FY_2083_START:key==='outcome_date'?draft.service_date:undefined} max={type==='date'?today:undefined} onChange={e=>update(key,e.target.value)}/></label>
 return <section className="panel history-entry"><h2><ClipboardList size={22}/> {tr('पुराना एआई सेवा अभिलेख','Historical AI records')}</h2>
 <p>{tr('आ.व. २०८३/८४ · १ साउन २०८३ देखि आजसम्म','FY 2083/84 · 17 July 2026 through today')}</p>
 <p className="chart-caption">{shared?tr('पुराना सेवाले सूचना वा भत्ता सिर्जना गर्दैनन्।','Historical services do not generate reminders or payments.'):tr('अहिले स्थानीय भण्डारण मात्र उपलब्ध छ। वास्तविक व्यक्तिगत विवरण नराख्नुहोस्। पुराना सेवाले सूचना वा भत्ता सिर्जना गर्दैनन्।','Storage is local only. Do not enter real personal data. Historical services do not create reminders or payments.')}</p>
 {editing&&<p className="selection-note">{tr('अभिलेख सम्पादन गर्दै','Editing record')} · {draft.reference} <button className="secondary compact" onClick={()=>{setEditing(null);setRows([]);setDraft(emptyRow(activeUserId));setError('')}}>{tr('रद्द','Cancel')}</button></p>}
 <div className="inline-actions"><button className={mode==='single'?'primary':'secondary'} onClick={()=>{setMode('single');setRows([]);setError('')}}>{tr('एक–एक गरी','Enter one')}</button><button disabled={!!editing} className={mode==='csv'?'primary':'secondary'} onClick={()=>{setMode('csv');setRows([]);setError('')}}>{tr('सीएसभीबाट धेरै','Import CSV')}</button></div>
 {mode==='single'?<form className="form-grid" onSubmit={preview}>
 {field('reference',tr('मूल रजिस्टर / घटना सन्दर्भ नम्बर','Source register / event reference'),true)}
 <label>{tr('किसान','Farmer')}<select required value={draft.farmer_id} onChange={e=>update('farmer_id',e.target.value)}><option value="">{tr('किसान छान्नुहोस्','Choose farmer')}</option>{state.farmers.map(f=><option key={f.id} value={f.id}>{displayName(f,lang)} · {f.ward}</option>)}</select></label>
 <label>{tr('प्राविधिक','Technician')}<select value={draft.technician_id} onChange={e=>update('technician_id',e.target.value)}>{state.users.filter(u=>u.role==='technician').map(u=><option key={u.id} value={u.id}>{displayName(u,lang)}</option>)}</select></label>
 <label>{tr('प्रजाति','Species')}<select value={draft.species} onChange={e=>update('species',e.target.value)}><option value="cow">{tr('गाई','Cow')}</option><option value="buffalo">{tr('भैंसी','Buffalo')}</option></select></label>
 <label>{tr('पशुको ट्याग','Animal tag')}<input required list="history-tags" value={draft.animal_tag} onChange={e=>update('animal_tag',e.target.value)}/><datalist id="history-tags">{state.farmers.find(f=>f.id===draft.farmer_id)?.animals.map(a=><option key={a} value={a}/>)}</datalist></label>
 {field('service_date',tr('एआई मिति (ई.सं.)','AI date (AD)'),true,'date')}{field('source_date_bs',tr('मूल नेपाली मिति (छ भने)','Original BS date (optional)'))}
 {field('breed',tr('नस्ल (छ भने)','Breed (optional)'))}{field('bull_reference',tr('साँढे / सिमेन सन्दर्भ (छ भने)','Semen reference (optional)'))}
 <label>{tr('अभिलेखमा भएको नतिजा','Recorded outcome')}<select value={draft.outcome} onChange={e=>update('outcome',e.target.value)}><option value="unknown">{tr('थाहा छैन','Unknown')}</option><option value="pregnant">{tr('गर्भ पुष्टि','Pregnancy confirmed')}</option><option value="not_pregnant">{tr('गर्भ छैन भनी पुष्टि','Not pregnant confirmed')}</option><option value="calved">{tr('ब्यायो','Calved')}</option></select></label>
 {draft.outcome!=='unknown'&&field('outcome_date',tr('नतिजा मिति (ई.सं.)','Outcome date (AD)'),true,'date')}{field('notes',tr('कैफियत','Notes'))}
 <button className="primary" type="submit">{tr('जाँच गर्नुहोस्','Preview')}</button></form>:<div className="history-import">
 <div className="inline-actions"><button className="secondary" onClick={template}><Download size={18}/>{tr('सीएसभी ढाँचा','CSV template')}</button><button className="secondary" onClick={roster}><Download size={18}/>{tr('आईडी सूची','Reference IDs')}</button></div>
 <p>{tr('किसान आईडी, ट्याग, गाई वा भैंसी, ई.सं. वा वि.सं. मिति र स्रोत सन्दर्भ भर्नुहोस्। वि.सं. ढाँचा २०८३-०४-०१ हो। प्राविधिक आईडी खाली भए हालको प्राविधिक प्रयोग हुन्छ।','Enter farmer ID, tag, cow or buffalo, an AD or BS date and source reference. Use YYYY-MM-DD for BS. Blank technician ID uses the current technician.')}</p>
 <label className="secondary file-button"><FileUp size={18}/>{tr('सीएसभी छान्नुहोस्','Choose CSV')}<input type="file" accept=".csv,text/csv" onChange={e=>{const f=e.target.files?.[0];if(f)void load(f);e.target.value=''}}/></label>{fileName&&<small>{fileName}</small>}</div>}
 {error&&<p role="alert" className="reason">{error}</p>}
 {!!checked.length&&<section className="history-preview"><h3>{tr('आयात अघि जाँच','Import preview')}</h3><p>{checked.filter(r=>!r.errors.length).length} / {checked.length} {tr('मान्य पङ्क्ति','valid rows')}</p>
 <div className="table-scroll"><table><thead><tr><th>{tr('पङ्क्ति','Row')}</th><th>{tr('सन्दर्भ','Reference')}</th><th>{tr('मिति','Date')}</th><th>{tr('अवस्था','Status')}</th></tr></thead><tbody>{checked.slice(0,100).map(r=><tr key={r.index}><td>{r.index}</td><td>{r.row.reference}</td><td>{r.row.service_date}</td><td>{r.errors.length?r.errors.map(e=>messages[e]||e).join(' · '):tr('मान्य','Valid')}</td></tr>)}</tbody></table></div>
 {checked.length>100&&<small>{tr('पहिलो १०० पङ्क्ति देखाइएको छ।','Showing the first 100 rows.')}</small>}
 <button className="primary" disabled={!valid} onClick={save}>{tr('समीक्षाका लागि सुरक्षित गर्नुहोस्','Save for review')}</button></section>}
 <button className="secondary" onClick={exportHistory}><Download size={18}/>{tr('आफ्ना ऐतिहासिक अभिलेख निर्यात','Export my historical records')}</button>
 <details className="easy-secondary"><summary>{tr('आफ्ना ऐतिहासिक अभिलेख सम्पादन','Edit my historical records')} ({own.length})</summary><label>{tr('खोज्नुहोस्','Search')}<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>{own.slice(0,100).map(l=><article className="follow-up-card" key={l.id}><b>{l.historical?.reference}</b><p>{l.date} · {l.animalTag} · {l.status}</p><button className="secondary" disabled={!!shared&&l.status==='approved'} onClick={()=>edit(l)}>{tr('सम्पादन','Edit')}</button></article>)}{own.length>100&&<p>{tr('थपका लागि खोज प्रयोग गर्नुहोस्।','Search to find more records.')}</p>}</details>
 </section>
}
