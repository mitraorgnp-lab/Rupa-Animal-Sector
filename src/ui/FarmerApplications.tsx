import {useCallback,useEffect,useState} from 'react'
import {CheckCircle,MapPin,PhoneCall,RefreshCw,UserCheck,XCircle} from 'lucide-react'
import {shortWardLabel,type Farmer,type User} from '../data/records'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {buildTelHref} from '../lib/technicianRequests'
import {id,useApp} from './store'

export type FarmerApplicationRow={
 id:string
 applicant_id:string
 full_name:string|null
 email:string
 username?:string|null
 phone?:string|null
 ward:number
 tole?:string|null
 status:'pending'|'approved'|'rejected'
 submitted_at:string
}

const COUNT_EVENT='rupa-farmer-apps-count'

function broadcastCount(count:number){
 if(typeof window!=='undefined'){
  window.dispatchEvent(new CustomEvent<number>(COUNT_EVENT,{detail:count}))
 }
}

export function usePendingFarmerApplicationsCount(enabled:boolean,wards?:number[]):number{
 const {state,client,shared}=useApp()
 const [sharedCount,setSharedCount]=useState(0)

 useEffect(()=>{
  if(!enabled||!client||!shared){setSharedCount(0);return}
  let mounted=true
  const fetchCount=async()=>{
   const {data,error}=await client.rpc('farmer_applications')
   if(mounted&&!error&&Array.isArray(data)){
    setSharedCount(data.length)
   }
  }
  const onUpdate=(event:Event)=>{
   const next=(event as CustomEvent<number>).detail
   if(mounted&&typeof next==='number')setSharedCount(next)
  }
  window.addEventListener(COUNT_EVENT,onUpdate)
  void fetchCount()
  return()=>{mounted=false;window.removeEventListener(COUNT_EVENT,onUpdate)}
 },[client,enabled,shared,shared?.lastSyncedAt])

 if(!enabled)return 0
 if(shared)return sharedCount
 const wardSet=wards?new Set(wards):null
 return (state.farmerApplications||[]).filter(a=>a.status==='pending'&&(!wardSet||wardSet.has(a.ward))).length
}

export function FarmerApplications({
 mode='technician',
 hideWhenEmpty=false
}:{
 mode?:'technician'|'admin'
 hideWhenEmpty?:boolean
}){
 const {state,setState,activeUserId,client,lang,shared,notify}=useApp()
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 const actor=state.users.find(u=>u.id===activeUserId)
 const wardSet=new Set((actor?.wards||[]).filter(w=>w>=1&&w<=7))
 const [remoteRows,setRemoteRows]=useState<FarmerApplicationRow[]>()
 const [errorKind,setErrorKind]=useState<''|'missing_migration'|'generic'>('')
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')

 const load=useCallback(async()=>{
  if(!client||!shared)return
  const {data,error}=await client.rpc('farmer_applications')
  if(error){
   const code=String((error as {code?:string}).code||'')
   const msg=String((error as {message?:string}).message||'')
   const missing=code==='PGRST202'||code==='42883'||/Could not find the function|does not exist/i.test(msg)
   setErrorKind(missing?'missing_migration':'generic')
   return
  }
  setErrorKind('')
  const list=Array.isArray(data)?(data as FarmerApplicationRow[]):[]
  setRemoteRows(list)
  broadcastCount(list.length)
 },[client,shared])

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

 const localRows:FarmerApplicationRow[]=(state.farmerApplications||[])
  .filter(a=>a.status==='pending'&&(mode==='admin'||wardSet.has(a.ward)))
  .map(a=>({
   id:a.id,
   applicant_id:a.applicantId,
   full_name:a.fullName,
   email:a.email,
   username:a.username,
   phone:a.phone,
   ward:a.ward,
   tole:a.tole,
   status:a.status,
   submitted_at:a.submittedAt
  }))

 const rows=shared?remoteRows:localRows
 if(hideWhenEmpty&&!errorKind&&(!rows||rows.length===0)&&!feedback)return null

 async function review(app:FarmerApplicationRow,approve:boolean){
  if(busy)return
  const verb=approve?tr('Approve','स्वीकृत गर्नुहोस्'):tr('Reject','अस्वीकृत गर्नुहोस्')
  if(!window.confirm(`${verb} · ${app.full_name||app.username||app.email} (${shortWardLabel(app.ward,lang)})?`))return
  setBusy(true);setFeedback('')
  try{
   if(shared&&client){
    const {error}=await client.rpc('review_farmer_application',{application_id:app.id,approve})
    if(error){
     const msg=String((error as {message?:string}).message||'')
     if(/already reviewed/i.test(msg)){
      setFeedback(tr('Already reviewed by another ward technician.','यो दर्ता अर्को वडा प्राविधिकले पहिले नै समीक्षा गरिसक्नुभएको छ।'))
     }else if(/outside technician assignment/i.test(msg)){
      setFeedback(tr('This farmer is outside your assigned wards.','यो किसान तपाईंको तोकिएको वडाबाहिर छन्।'))
     }else{
      setFeedback(tr('Review could not be completed. Refresh and try again.','समीक्षा सुरक्षित भएन। ताजा गरेर फेरि प्रयास गर्नुहोस्।'))
     }
    }else{
     const okMsg=approve
      ?tr('Farmer approved! They can now log in and request services.','किसान दर्ता स्वीकृत भयो! अब किसानले लगइन गरेर सेवा अनुरोध गर्न सक्नुहुन्छ।')
      :tr('Farmer registration declined.','किसान दर्ता अनुरोध अस्वीकृत भयो।')
     setFeedback(okMsg)
     notify(okMsg)
     await shared.refresh()
    }
    await load()
    return
   }

   // Local demo mode: approve adds farmer to state.farmers + active user; reject marks application rejected.
   const newFarmerId=id()
   const cleanName=(app.full_name||'Farmer').trim()
   const newFarmer:Farmer={
    id:newFarmerId,
    name:cleanName,
    nameNe:cleanName,
    phone:app.phone||'',
    ward:app.ward,
    tole:app.tole||'',
    animals:[],
    livestockCounts:{cow:0,buffalo:0,goat:0,other:0}
   }
   const newUser:User={
    id:app.applicant_id||id(),
    name:cleanName,
    nameNe:cleanName,
    phone:app.phone||'',
    email:app.email,
    username:app.username||undefined,
    role:'farmer',
    wards:[app.ward],
    active:true,
    farmerId:newFarmerId
   }
   setState(prev=>({
    ...prev,
    farmerApplications:(prev.farmerApplications||[]).map(item=>
     item.id===app.id
      ?{...item,status:approve?'approved':'rejected',reviewedBy:activeUserId,reviewedAt:new Date().toISOString()}
      :item
    ),
    farmers:approve?[newFarmer,...prev.farmers]:prev.farmers,
    users:approve&&!prev.users.some(u=>u.id===newUser.id)?[...prev.users,newUser]:prev.users
   }))
   broadcastWorkspaceUpdate('state')
   const okMsg=approve
    ?tr(`Approved ${cleanName} (${shortWardLabel(app.ward,lang)}).`,`${cleanName} (${shortWardLabel(app.ward,lang)}) स्वीकृत भयो।`)
    :tr(`Declined registration for ${cleanName}.`,`${cleanName} को दर्ता अस्वीकृत भयो।`)
   setFeedback(okMsg)
   notify(okMsg)
  }finally{
   setBusy(false)
  }
 }

 return <section className="panel farmer-applications-panel" id="farmer-approval-queue">
  <div className="row-between">
   <h2>
    <UserCheck size={20}/>{' '}
    {mode==='technician'
     ?tr('Pending farmer approvals (your wards)','किसान दर्ता स्वीकृति (तपाईंको वडा)')
     :tr('Pending farmer registrations','स्वीकृति बाँकी किसान दर्ताहरू')}
    {rows&&rows.length>0&&<> <span className="flagged-pill">{rows.length}</span></>}
   </h2>
   {shared&&<button type="button" className="secondary compact" disabled={busy} onClick={()=>void load()}>
    <RefreshCw size={15}/> {tr('Refresh','ताजा गर्नुहोस्')}
   </button>}
  </div>

  {feedback&&<p className="workspace-success" role="status">{feedback}</p>}

  {errorKind==='missing_migration'?<p className="workspace-error" role="alert">
   {tr(
    'Database update required: run supabase/farmer-ward-approval.sql in Supabase SQL Editor so ward farmer registration requests appear here.',
    'डाटाबेस अद्यावधिक आवश्यक: वडा किसान दर्ता स्वीकृतिका लागि Supabase SQL Editor मा supabase/farmer-ward-approval.sql चलाउनुहोस्।'
   )}
  </p>:errorKind?<p className="workspace-error" role="alert">
   {tr('Could not load farmer registration requests. Please retry.','किसान दर्ता अनुरोध लोड हुन सकेन। फेरि प्रयास गर्नुहोस्।')}
  </p>:!rows?<p role="status">{tr('Loading…','लोड हुँदैछ…')}</p>:<>
   <p className="chart-caption">
    {rows.length
     ?mode==='technician'
      ?tr(
        'Any technician assigned to this ward can approve a new farmer registration. Once approved by one technician, the farmer account activates for everyone.',
        'यस वडामा तोकिएको कुनै पनि प्राविधिकले नयाँ किसान दर्ता स्वीकृत गर्न सक्नुहुन्छ। एक जनाले स्वीकृत गरेपछि खाता तुरुन्त सक्रिय हुन्छ।'
      )
      :tr(
        'Self-registered farmers await approval from any technician assigned to their ward (or an administrator).',
        'स्वयं दर्ता भएका किसानहरू आफ्नो वडाका प्राविधिक वा प्रशासकको स्वीकृतिको प्रतीक्षामा छन्।'
      )
     :tr(
       'No pending farmer registration requests in your assigned wards right now.',
       'तपाईंको तोकिएको वडामा अहिले स्वीकृति बाँकी कुनै किसान दर्ता छैन।'
     )}
   </p>

   {rows.length>0&&<div className="follow-up-list request-list-compact">
    {rows.map(app=>{
     const tel=buildTelHref(app.phone)
     return <article className="follow-up-card request-card request-card-compact farmer-app-card" key={app.id}>
      <div className="req-compact-head">
       <div className="req-farmer-identity">
        <b>{app.full_name||app.username||app.email}</b>
        <span className="ward-tech-badge ward-badge-soft"><MapPin size={11}/> {shortWardLabel(app.ward,lang)}{app.tole?` · ${app.tole}`:''}</span>
       </div>
       <span className="status pending">{tr('Pending','स्वीकृति बाँकी')}</span>
      </div>
      <div className="req-compact-meta">
       <small>
        {app.username?`@${app.username}`:app.email}
        {' · '}
        {new Date(app.submitted_at).toLocaleDateString()}
       </small>
       {tel&&<a className="call-action-pill" href={tel}><PhoneCall size={13}/> <span>{app.phone}</span></a>}
      </div>
      <div className="inline-actions farmer-app-actions">
       <button type="button" className="primary compact" disabled={busy} onClick={()=>void review(app,true)}>
        <CheckCircle size={15}/> {tr('Approve farmer','किसान स्वीकृत गर्नुहोस्')}
       </button>
       <button type="button" className="danger compact" disabled={busy} onClick={()=>void review(app,false)}>
        <XCircle size={15}/> {tr('Reject','अस्वीकृत')}
       </button>
      </div>
     </article>
    })}
   </div>}
  </>}
 </section>
}
