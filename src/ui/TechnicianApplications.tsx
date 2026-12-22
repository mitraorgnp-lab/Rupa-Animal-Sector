import {useCallback,useEffect,useState} from 'react'
import {UserCheck} from 'lucide-react'
import {WardSelector} from './WardSelector'
import {useApp} from './store'

type Application={id:string;full_name:string|null;email:string;license:string;ward:number|null;status:'pending'|'rejected';submitted_at:string}
const wards=[1,2,3,4,5,6,7]

export function TechnicianApplications({admin=false}:{admin?:boolean}){
 const {client,lang,shared}=useApp()
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [rows,setRows]=useState<Application[]>()
 const [selectedWards,setSelectedWards]=useState<Record<string,number[]>>({})
 const [failed,setFailed]=useState(false)
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')
 const load=useCallback(async()=>{
  if(!client)return
  const {data,error}=await client.rpc('technician_applications')
  setFailed(Boolean(error))
  if(!error)setRows(data||[])
 },[client])
 useEffect(()=>{void load()},[load])
 if(!client||!shared)return null
 const current=rows?.[0]
 const pending=current?.status==='pending'
 async function apply(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!client||busy)return
  const form=new FormData(event.currentTarget)
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('request_technician_access',{
   license_number:String(form.get('license')).trim(),requested_ward:Number(form.get('ward'))
  })
  if(error)setFeedback(tr('Check your license number and connection.','लाइसेन्स नम्बर र इन्टरनेट जाँच्नुहोस्।'))
  await load()
  setBusy(false)
 }
 async function review(app:Application,approve:boolean){
  if(!client||busy)return
  const assigned=selectedWards[app.id]??(app.ward?[app.ward]:[])
  if(approve&&!assigned.length){
   setFeedback(tr('Select All wards or at least one ward (1–7) before accepting.','स्वीकृत गर्नुअघि सबै वडा वा कम्तीमा एउटा वडा (१–७) छान्नुहोस्।'))
   return
  }
  const verb=approve?tr('Accept','स्वीकृत'):tr('Reject','अस्वीकृत')
  if(!window.confirm(verb+' · '+app.email+' · '+app.license+'?'))return
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('review_technician_application',{application_id:app.id,approve,wards:approve?assigned:[]})
  if(error)setFeedback(tr('Review failed. Check the license and refresh the list.','निर्णय सुरक्षित भएन। लाइसेन्स जाँचेर सूची ताजा गर्नुहोस्।'))
  else{
   setFeedback(approve?tr('Accepted. The technician must sign in again.','स्वीकृत भयो। प्राविधिकले फेरि लगइन गर्नुपर्छ।'):tr('Request rejected.','अनुरोध अस्वीकृत भयो।'))
   setSelectedWards(prev=>{const next={...prev};delete next[app.id];return next})
   void shared?.refresh()
  }
  await load()
  setBusy(false)
 }
 return <section className="panel technician-applications">
  <div className="row-between">
   <h2>
    <UserCheck size={20}/>{' '}
    {admin?tr('Review requests','दर्ता अनुरोध समीक्षा'):tr('Technician access','प्राविधिक अनुमति')}
    {admin&&rows&&rows.length>0&&<> <span className="flagged-pill">{rows.length}</span></>}
   </h2>
   <button type="button" className="secondary compact" disabled={busy} onClick={()=>void load()}>{tr('Refresh','ताजा गर्नुहोस्')}</button>
  </div>
  {feedback&&<p role="status">{feedback}</p>}
  {failed?<p role="alert">{tr('Could not load requests. Please retry.','अनुरोध लोड हुन सकेन। फेरि प्रयास गर्नुहोस्।')}</p>:!rows?<p role="status">{tr('Loading…','लोड हुँदैछ…')}</p>:admin?<>
   <p>{rows.length?tr('Verify the applicant’s identity and license, assign wards, then accept or reject their technician registration request.','आवेदकको परिचय र लाइसेन्स जाँचेर वडा तोक्नुहोस् र प्राविधिक दर्ता अनुरोध स्वीकृत वा अस्वीकृत गर्नुहोस्।'):tr('No pending technician registration requests awaiting review.','समीक्षा गर्न बाँकी कुनै प्राविधिक दर्ता अनुरोध छैन।')}</p>
   {rows.length>0&&<div className="follow-up-list">{rows.map(app=>{
    const appWards=selectedWards[app.id]??(app.ward?[app.ward]:[])
    return <article className="follow-up-card" key={app.id}>
     <div className="row-between">
      <div>
       <strong>{app.full_name||app.email}</strong>
       <small className="block">{app.email}</small>
       <small className="block">{tr('License','लाइसेन्स')}: {app.license}{app.ward?` · ${tr('Ward','वडा')} ${app.ward}`:''} · {new Date(app.submitted_at).toLocaleDateString()}</small>
      </div>
      <div className="inline-actions">
       <button type="button" className="primary compact" disabled={busy||!appWards.length} onClick={()=>void review(app,true)}>{tr('Accept','स्वीकृत गर्नुहोस्')}</button>
       <button type="button" className="danger compact" disabled={busy} onClick={()=>void review(app,false)}>{tr('Reject','अस्वीकृत गर्नुहोस्')}</button>
      </div>
     </div>
     <WardSelector
      lang={lang}
      wards={appWards}
      compact
      legend={tr('Assign wards (All or individual 1–7)','वडा तोक्नुहोस् (सबै वा १–७)')}
      onChange={next=>setSelectedWards(prev=>({...prev,[app.id]:next}))}
     />
    </article>
   })}</div>}
  </>:pending?<p role="status">{current.license} · {tr('Awaiting administrator approval. Your farmer account remains active.','प्रशासकको स्वीकृति पर्खिँदैछ। किसान खाता सक्रिय छ।')}</p>:<>
   {current&&<p>{tr('Your previous request was declined. Check the license before reapplying.','अघिल्लो आवेदन अस्वीकृत भयो। फेरि आवेदन दिनुअघि लाइसेन्स जाँच्नुहोस्।')}</p>}
   <details><summary>{tr('Request technician approval','प्राविधिक स्वीकृतिका लागि आवेदन दिनुहोस्')}</summary>
    <form className="workspace-form" onSubmit={apply}>
     <label>{tr('License number','लाइसेन्स नम्बर')}<input name="license" required minLength={2} maxLength={80} defaultValue={current?.license}/></label>
     <label>{tr('Ward','वडा')}<select name="ward" required defaultValue={current?.ward||''}><option value="">{tr('Select ward','वडा छान्नुहोस्')}</option>{wards.map(w=><option key={w}>{w}</option>)}</select></label>
     <small>{tr('Approval changes your farmer account to a technician account.','स्वीकृत भएपछि किसान खाता प्राविधिक खातामा परिवर्तन हुनेछ।')}</small>
     <button className="primary" disabled={busy}>{tr('Submit request','आवेदन पठाउनुहोस्')}</button>
    </form>
   </details>
  </>}
 </section>
}
