import {useCallback,useEffect,useState} from 'react'
import {useApp} from './store'

type Application={id:string;full_name:string|null;email:string;license:string;ward:number|null;status:'pending'|'rejected';submitted_at:string}
const wards=[1,2,3,4,5,6,7]

export function TechnicianApplications({admin=false}:{admin?:boolean}){
 const {client,lang,shared}=useApp()
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [rows,setRows]=useState<Application[]>()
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
 async function review(event:React.FormEvent<HTMLFormElement>,app:Application){
  event.preventDefault()
  if(!client||busy)return
  const approve=((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value==='approve'
  const selected=new FormData(event.currentTarget).getAll('wards').map(Number)
  if(approve&&!selected.length){
   setFeedback(tr('Select at least one ward.','कम्तीमा एउटा वडा छान्नुहोस्।'))
   return
  }
  const verb=approve?tr('Approve','स्वीकृत'):tr('Reject','अस्वीकृत')
  if(!window.confirm(verb+' · '+app.email+' · '+app.license+'?'))return
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('review_technician_application',{application_id:app.id,approve,wards:selected})
  if(error)setFeedback(tr('Review failed. Check the license and refresh the list.','निर्णय सुरक्षित भएन। लाइसेन्स जाँचेर सूची ताजा गर्नुहोस्।'))
  else{
   setFeedback(approve?tr('Approved. The technician must sign in again.','स्वीकृत भयो। प्राविधिकले फेरि लगइन गर्नुपर्छ।'):tr('Application rejected.','आवेदन अस्वीकृत भयो।'))
   void shared?.refresh()
  }
  await load()
  setBusy(false)
 }
 return <section className="panel technician-applications">
  <div className="row-between">
   <h2>{admin?tr('Technician applications','प्राविधिक आवेदनहरू'):tr('Technician access','प्राविधिक अनुमति')}</h2>
   <button type="button" className="secondary compact" disabled={busy} onClick={()=>void load()}>{tr('Refresh','ताजा गर्नुहोस्')}</button>
  </div>
  {feedback&&<p role="status">{feedback}</p>}
  {failed?<p role="alert">{tr('Could not load applications. Please retry.','आवेदन उपलब्ध भएन। फेरि प्रयास गर्नुहोस्।')}</p>:!rows?<p role="status">{tr('Loading…','लोड हुँदैछ…')}</p>:admin?<>
   <p>{rows.length?tr('Check the applicant’s identity and license, then select their assigned wards.','आवेदकको परिचय र लाइसेन्स जाँचेर कार्यक्षेत्रका वडा छान्नुहोस्।'):tr('No confirmed applications awaiting review.','समीक्षा गर्न बाँकी आवेदन छैन।')}</p>
   {rows.map(app=><form className="workspace-form" key={app.id} onSubmit={e=>void review(e,app)}>
    <strong>{app.full_name} · {app.email}</strong>
    <span>{tr('License','लाइसेन्स')} {app.license} · {app.ward&&<>{tr('Ward','वडा')} {app.ward} · </>}{new Date(app.submitted_at).toLocaleDateString()}</span>
    <fieldset><legend>{tr('Assigned wards','तोकिएका वडा')}</legend>
     <div className="inline-actions">{wards.map(n=><label key={n}><input name="wards" type="checkbox" value={n} defaultChecked={n===app.ward}/>{n}</label>)}</div>
    </fieldset>
    <div className="inline-actions">
     <button className="primary" disabled={busy} value="approve">{tr('Approve','स्वीकृत गर्नुहोस्')}</button>
     <button className="secondary" disabled={busy} value="reject">{tr('Reject','अस्वीकृत गर्नुहोस्')}</button>
    </div>
   </form>)}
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
