import {useCallback,useEffect,useState} from 'react'
import {Award,CheckCircle,Clock,Phone,RefreshCw,UserCheck} from 'lucide-react'
import {normalizeLicense} from '../lib/authValidation'
import {WardSelector} from './WardSelector'
import {useApp} from './store'

export type TechnicianApplicationRow={
 id:string
 full_name:string|null
 email:string
 phone?:string|null
 tole?:string|null
 license:string
 ward:number|null
 email_confirmed?:boolean
 status:'pending'|'rejected'
 submitted_at:string
}

const wards=[1,2,3,4,5,6,7]
const COUNT_EVENT='rupa-tech-apps-count'

function broadcastCount(count:number){
 if(typeof window!=='undefined'){
  window.dispatchEvent(new CustomEvent<number>(COUNT_EVENT,{detail:count}))
 }
}

export function usePendingTechApplicationsCount(enabled:boolean):number{
 const {client,shared}=useApp()
 const [count,setCount]=useState(0)

 useEffect(()=>{
  if(!enabled||!client||!shared){setCount(0);return}
  let mounted=true
  const fetchCount=async()=>{
   const {data,error}=await client.rpc('technician_applications')
   if(mounted&&!error&&Array.isArray(data)){
    setCount(data.length)
   }
  }
  const onUpdate=(event:Event)=>{
   const next=(event as CustomEvent<number>).detail
   if(mounted&&typeof next==='number')setCount(next)
  }
  window.addEventListener(COUNT_EVENT,onUpdate)
  void fetchCount()
  return()=>{mounted=false;window.removeEventListener(COUNT_EVENT,onUpdate)}
 },[client,enabled,shared,shared?.lastSyncedAt])

 return count
}

export function TechnicianApplications({
 admin=false,
 hideWhenEmpty=false
}:{
 admin?:boolean
 hideWhenEmpty?:boolean
}){
 const {client,lang,shared}=useApp()
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const [rows,setRows]=useState<TechnicianApplicationRow[]>()
 const [selectedWards,setSelectedWards]=useState<Record<string,number[]>>({})
 const [errorKind,setErrorKind]=useState<''|'missing_migration'|'generic'>('')
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')

 const load=useCallback(async()=>{
  if(!client)return
  const {data,error}=await client.rpc('technician_applications')
  if(error){
   const code=String((error as {code?:string}).code||'')
   const msg=String((error as {message?:string}).message||'')
   const missing=code==='PGRST202'||code==='42883'||/Could not find the function|does not exist/i.test(msg)
   setErrorKind(missing?'missing_migration':'generic')
   return
  }
  setErrorKind('')
  const list=Array.isArray(data)?(data as TechnicianApplicationRow[]):[]
  setRows(list)
  if(admin)broadcastCount(list.length)
 },[admin,client])

 useEffect(()=>{void load()},[load,shared?.lastSyncedAt])

 useEffect(()=>{
  if(!client||!shared)return
  const onVisible=()=>{if(!document.hidden&&navigator.onLine)void load()}
  const timer=window.setInterval(()=>{if(!document.hidden&&navigator.onLine)void load()},30000)
  document.addEventListener('visibilitychange',onVisible)
  return()=>{
   window.clearInterval(timer)
   document.removeEventListener('visibilitychange',onVisible)
  }
 },[client,load,shared])

 if(!client||!shared)return null
 if(hideWhenEmpty&&!errorKind&&(!rows||rows.length===0)&&!feedback)return null

 const current=rows?.[0]
 const pending=current?.status==='pending'

 async function apply(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!client||busy)return
  const form=new FormData(event.currentTarget)
  const cleanLicense=normalizeLicense(String(form.get('license')||''))
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('request_technician_access',{
   license_number:cleanLicense,
   requested_ward:Number(form.get('ward'))
  })
  if(error)setFeedback(tr('Check your license number and connection.','लाइसेन्स नम्बर र इन्टरनेट जाँच्नुहोस्।'))
  else setFeedback(tr('Technician request sent to Administration for review.','प्राविधिक आवेदन प्रशासनमा पठाइयो।'))
  await load()
  setBusy(false)
 }
 async function review(app:TechnicianApplicationRow,approve:boolean){
  if(!client||busy)return
  const assigned=selectedWards[app.id]??(app.ward?[app.ward]:[])
  if(approve&&!assigned.length){
   setFeedback(tr('Select All wards or at least one ward (1–7) before accepting.','स्वीकृत गर्नुअघि सबै वडा वा कम्तीमा एउटा वडा (१–७) छान्नुहोस्।'))
   return
  }
  const verb=approve?tr('Accept','स्वीकृत'):tr('Reject','अस्वीकृत')
  if(!window.confirm(`${verb} · ${app.full_name||app.email} (${app.license})?`))return
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('review_technician_application',{application_id:app.id,approve,wards:approve?assigned:[]})
  if(error){
   const code=String((error as {code?:string}).code||'')
   const msg=String((error as {message?:string}).message||'')
   if(code==='23505'||/duplicate/i.test(msg)){
    setFeedback(tr('This license number is already assigned to another technician.','यो लाइसेन्स नम्बर अर्को प्राविधिकलाई पहिले नै दिइएको छ।'))
   }else{
    setFeedback(tr('Review failed. Check the license and refresh the list.','निर्णय सुरक्षित भएन। लाइसेन्स जाँचेर सूची ताजा गर्नुहोस्।'))
   }
  }else{
   setFeedback(approve
    ?tr('Accepted! The technician can now sign in directly with their password.','स्वीकृत भयो! प्राविधिक अब पासवर्डले सिधै लगइन गर्न सक्नुहुन्छ।')
    :tr('Request rejected.','अनुरोध अस्वीकृत भयो।'))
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
   <button type="button" className="secondary compact" disabled={busy} onClick={()=>void load()}>
    <RefreshCw size={15}/> {tr('Refresh','ताजा गर्नुहोस्')}
   </button>
  </div>
  {feedback&&<p role="status">{feedback}</p>}
  {errorKind==='missing_migration'?<p className="workspace-error" role="alert">
   {tr(
    'Database update required: run supabase/technician-applications.sql in your Supabase SQL Editor so technician registrations appear here.',
    'डाटाबेस अद्यावधिक आवश्यक: प्राविधिक दर्ता आवेदन हेर्न Supabase SQL Editor मा supabase/technician-applications.sql चलाउनुहोस्।'
   )}
  </p>:errorKind?<p className="workspace-error" role="alert">
   {tr('Could not load requests. Please retry.','अनुरोध लोड हुन सकेन। फेरि प्रयास गर्नुहोस्।')}
  </p>:!rows?<p role="status">{tr('Loading…','लोड हुँदैछ…')}</p>:admin?<>
   <p>{rows.length?tr('Verify the applicant’s identity and license, assign wards, then accept or reject their technician registration request.','आवेदकको परिचय र लाइसेन्स जाँचेर वडा तोक्नुहोस् र प्राविधिक दर्ता अनुरोध स्वीकृत वा अस्वीकृत गर्नुहोस्।'):tr('No pending technician registration requests awaiting review.','समीक्षा गर्न बाँकी कुनै प्राविधिक दर्ता अनुरोध छैन।')}</p>
   {rows.length>0&&<div className="follow-up-list">{rows.map(app=>{
    const appWards=selectedWards[app.id]??(app.ward?[app.ward]:[])
    const confirmed=app.email_confirmed!==false
    return <article className="follow-up-card" key={app.id}>
     <div className="row-between">
      <div>
       <strong>{app.full_name||app.email}</strong>
       <small className="block">{app.email} · {confirmed?<><CheckCircle size={12}/> {tr('Email confirmed','इमेल पुष्टि भयो')}</>:<><Clock size={12}/> {tr('Will confirm on approval','स्वीकृत हुँदा पुष्टि हुन्छ')}</>}</small>
       <small className="block"><Award size={12}/> {tr('License','लाइसेन्स')}: {app.license}{app.ward?` · ${tr('Ward','वडा')} ${app.ward}`:''}{app.phone?` · `:''}{app.phone&&<><Phone size={12}/> {app.phone}</>} · {new Date(app.submitted_at).toLocaleDateString()}</small>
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
   {current&&<p className="workspace-error" role="status">{tr('Your previous request was declined. Check the license before reapplying.','अघिल्लो आवेदन अस्वीकृत भयो। फेरि आवेदन दिनुअघि लाइसेन्स जाँच्नुहोस्।')}</p>}
   <details><summary>{tr('Request technician approval','प्राविधिक स्वीकृतिका लागि आवेदन दिनुहोस्')}</summary>
    <form className="workspace-form" onSubmit={apply}>
     <label>{tr('License number','लाइसेन्स नम्बर')}<input name="license" required minLength={2} maxLength={80} defaultValue={current?.license}/></label>
     <label>{tr('Ward','वडा')}<select name="ward" required defaultValue={current?.ward||''}><option value="">{tr('Select ward','वडा छान्नुहोस्')}</option>{wards.map(w=><option key={w}>{w}</option>)}</select></label>
     <small>{tr('Approval upgrades your farmer account to a technician account.','स्वीकृत भएपछि किसान खाता प्राविधिक खातामा परिणत हुनेछ।')}</small>
     <button className="primary" disabled={busy}>{tr('Submit request to Admin','प्रशासनमा आवेदन पठाउनुहोस्')}</button>
    </form>
   </details>
  </>}
 </section>
}
