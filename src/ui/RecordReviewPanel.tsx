import {useState} from 'react'
import {ClipboardCheck} from 'lucide-react'
import {latestRecordReview,type RecordReviewKind,type RecordReviewResult} from '../lib/recordReviews'
import {useApp,displayName} from './store'

export function RecordReviewPanel({kind}:{kind:RecordReviewKind}){
 const {state,setState,activeUserId,lang}=useApp()
 const [search,setSearch]=useState(''),[selected,setSelected]=useState(''),[note,setNote]=useState('')
 const tr=(n:string,e:string)=>lang==='ne'?n:e
 const reviewer=state.users.find(u=>u.id===activeUserId)
 const rows=kind==='technician_license'
  ?state.users.filter(u=>u.role==='technician').map(u=>({id:u.id,name:displayName(u,lang),detail:[u.licenseNumber||'—',u.wards.join(', ')].join(' · '),snapshot:JSON.stringify([u.name,u.nameNe,u.licenseNumber,u.wards])}))
  :state.farmers.filter(f=>!reviewer?.wards.length||reviewer.wards.includes(f.ward)).map(f=>({id:f.id,name:displayName(f,lang),detail:[f.phone,f.ward,f.tole,f.animals.join(', ')].filter(Boolean).join(' · '),snapshot:JSON.stringify([f.name,f.nameNe,f.phone,f.ward,f.tole,f.animals])}))
 const filtered=rows.filter(r=>(r.name+' '+r.detail).toLowerCase().includes(search.toLowerCase()))
 const current=rows.find(r=>r.id===selected)
 function save(result:RecordReviewResult){
  if(!current||!activeUserId||(result==='needs_correction'&&!note.trim()))return
  const review={kind,recordId:current.id,reviewerId:activeUserId,result,note:note.trim(),reviewedAt:new Date().toISOString(),recordSnapshot:current.snapshot}
  setState(s=>({...s,recordReviews:[...(s.recordReviews||[]),review]}));setSelected('');setNote('')
 }
 return <section className="panel record-review"><h2><ClipboardCheck size={20}/> {kind==='technician_license'?tr('प्राविधिक लाइसेन्स समीक्षा','Technician license review'):tr('किसान विवरण समीक्षा','Farmer record review')}</h2>
 <label>{tr('खोज्नुहोस्','Search')}<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
 {!filtered.length&&<p>{tr('समीक्षा गर्न विवरण छैन।','No records to review.')}</p>}
 <div className="follow-up-list">{filtered.slice(0,30).map(row=>{const review=latestRecordReview(state.recordReviews||[],kind,row.id);const currentReview=review?.recordSnapshot===row.snapshot?review:undefined
  return <article className="follow-up-card" key={row.id}><b>{row.name}</b><p>{row.detail||'—'}</p><small>{currentReview?(currentReview.result==='verified'?tr('विवरण समीक्षा सम्पन्न','Details reviewed'):tr('सुधार आवश्यक','Correction needed')):tr('समीक्षा बाँकी','Pending review')}</small>
  {currentReview?.note&&<p>{currentReview.note}</p>}<button className="secondary compact" onClick={()=>{setSelected(row.id);setNote('')}}>{tr('समीक्षा गर्नुहोस्','Review')}</button></article>})}</div>
 {filtered.length>30&&<p>{tr('थप विवरणका लागि खोज प्रयोग गर्नुहोस्।','Search to find more records.')}</p>}
 {current&&<div className="follow-up-card"><h3>{current.name}</h3><p>{current.detail}</p><label>{tr('कैफियत','Note')}<textarea value={note} onChange={e=>setNote(e.target.value)}/></label><div className="inline-actions"><button className="primary" onClick={()=>save('verified')}>{tr('विवरण सही छ','Details correct')}</button><button className="secondary" disabled={!note.trim()} onClick={()=>save('needs_correction')}>{tr('सुधार आवश्यक','Needs correction')}</button><button className="text-button" onClick={()=>setSelected('')}>{tr('रद्द','Cancel')}</button></div></div>}
 </section>
}
