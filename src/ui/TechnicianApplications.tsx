import {useCallback,useEffect,useState} from 'react'
import {Award,CheckCircle,Clock,MapPin,Phone,RefreshCw,UserCheck} from 'lucide-react'
import {normalizeLicense} from '../lib/authValidation'
import {useApp} from './store'

export type TechnicianApplicationRow={
 id:string
 full_name:string|null
 email:string
 phone?:string|null
 tole?:string|null
 license:string
 ward:number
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

 async function review(event:React.FormEvent<HTMLFormElement>,app:TechnicianApplicationRow){
  event.preventDefault()
  if(!client||busy)return
  const approve=((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value==='approve'
  const selected=new FormData(event.currentTarget).getAll('wards').map(Number)
  if(approve&&!selected.length){
   setFeedback(tr('Select at least one ward before approving.','स्वीकृत गर्नुअघि कम्तीमा एउटा वडा छान्नुहोस्।'))
   return
  }
  const verb=approve?tr('Approve','स्वीकृत'):tr('Reject','अस्वीकृत')
  if(!window.confirm(`${verb} · ${app.full_name||app.email} (${app.license})?`))return
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('review_technician_application',{application_id:app.id,approve,wards:selected})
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
    ?tr('Technician approved! Once their email is confirmed, they can sign in straight to the Technician Portal.','प्राविधिक स्वीकृत भयो! इमेल पुष्टि भएपछि सिधै प्राविधिक पोर्टलमा लगइन गर्न सक्छन्।')
    :tr('Technician application rejected.','प्राविधिक आवेदन अस्वीकृत गरियो।'))
   void shared?.refresh()
  }
  await load()
  setBusy(false)
 }

 return <section className="panel technician-applications">
  <div className="row-between">
   <h2>
    <UserCheck size={20}/>{' '}
    {admin?tr('Technician registration requests','प्राविधिक दर्ता आवेदनहरू'):tr('Technician access','प्राविधिक अनुमति')}
    {admin&&rows&&rows.length>0&&<span className="nav-badge" style={{marginLeft:8}}>{rows.length}</span>}
   </h2>
   <button type="button" className="secondary compact" disabled={busy} onClick={()=>void load()}>
    <RefreshCw size={15}/> {tr('Refresh','ताजा गर्नुहोस्')}
   </button>
  </div>

  {feedback&&<p className="workspace-success" role="status">{feedback}</p>}

  {errorKind==='missing_migration'?<p className="workspace-error" role="alert">
   {tr(
    'Database update required: run supabase/technician-applications.sql in your Supabase SQL Editor so technician registrations appear here.',
    'डाटाबेस अद्यावधिक आवश्यक: प्राविधिक दर्ता आवेदन हेर्न Supabase SQL Editor मा supabase/technician-applications.sql चलाउनुहोस्।'
   )}
  </p>:errorKind?<p className="workspace-error" role="alert">
   {tr('Could not load technician applications. Please retry.','प्राविधिक आवेदन लोड हुन सकेन। फेरि प्रयास गर्नुहोस्।')}
  </p>:!rows?<p role="status">{tr('Loading applications…','आवेदन लोड हुँदैछ…')}</p>:admin?<>
   <p className="chart-caption">
    {rows.length
     ?tr('Verify the applicant’s identity and license number, choose their assigned wards, and approve or reject.','आवेदकको परिचय र लाइसेन्स नम्बर जाँचेर वडा तोकी स्वीकृत वा अस्वीकृत गर्नुहोस्।')
     :tr('No pending technician registrations awaiting review.','समीक्षा गर्न बाँकी कुनै प्राविधिक दर्ता आवेदन छैन।')}
   </p>
   {rows.map(app=>{
    const confirmed=app.email_confirmed!==false
    return <form className="workspace-form" key={app.id} onSubmit={e=>void review(e,app)}>
     <div className="row-between" style={{flexWrap:'wrap',gap:'.5rem'}}>
      <strong>{app.full_name||tr('Unnamed applicant','नाम नखुलेको आवेदक')} · {app.email}</strong>
      <span className={'status '+(confirmed?'approved':'pending')}>
       {confirmed?<><CheckCircle size={13}/> {tr('Email confirmed','इमेल पुष्टि भयो')}</>:<><Clock size={13}/> {tr('Awaiting email confirmation','इमेल पुष्टि बाँकी')}</>}
      </span>
     </div>
     <div className="inline-actions" style={{margin:'.15rem 0',fontSize:'.88rem',color:'#334155'}}>
      <span><Award size={15}/> <b>{tr('License','लाइसेन्स')}:</b> {app.license}</span>
      <span>· <MapPin size={15}/> <b>{tr('Ward','वडा')}:</b> {app.ward}{app.tole?` (${app.tole})`:''}</span>
      {app.phone&&<span>· <Phone size={15}/> {app.phone}</span>}
      <span>· {new Date(app.submitted_at).toLocaleString()}</span>
     </div>
     <fieldset>
      <legend>{tr('Assigned wards','तोकिएका वडा')}</legend>
      <div className="inline-actions">
       {wards.map(n=><label key={n} style={{display:'inline-flex',alignItems:'center',gap:'.35rem'}}>
        <input name="wards" type="checkbox" value={n} defaultChecked={n===app.ward} style={{width:'auto',minHeight:'auto'}}/>
        {tr(`Ward ${n}`,`वडा ${n}`)}
       </label>)}
      </div>
     </fieldset>
     <div className="inline-actions">
      <button className="primary" disabled={busy} value="approve">{tr('Approve technician','प्राविधिक स्वीकृत गर्नुहोस्')}</button>
      <button className="danger" disabled={busy} value="reject">{tr('Reject','अस्वीकृत गर्नुहोस्')}</button>
     </div>
    </form>
   })}
  </>:pending?<p role="status">
   <b>{current.license}</b> · {tr('Your technician application has been sent to Administration and is awaiting review. Your farmer workspace remains active meanwhile.','तपाईंको प्राविधिक आवेदन प्रशासनमा पठाइएको छ र समीक्षाको क्रममा छ। तबसम्म किसान कार्यक्षेत्र सक्रिय रहनेछ।')}
  </p>:<>
   {current&&<p className="workspace-error" role="status">{tr('Your previous technician request was declined. Verify your license number before applying again.','तपाईंको अघिल्लो प्राविधिक आवेदन अस्वीकृत भयो। लाइसेन्स नम्बर जाँचेर पुनः आवेदन दिनुहोस्।')}</p>}
   <details>
    <summary>{tr('Request technician approval','प्राविधिक स्वीकृतिका लागि आवेदन दिनुहोस्')}</summary>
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
