import React,{useCallback,useEffect,useState} from 'react'
import {BellRing,Eye,EyeOff,Megaphone,Plus,Send,Trash2} from 'lucide-react'
import {
 NOTICE_MESSAGE_MAX,
 NOTICE_TITLE_MAX,
 dispatchLocalNoticeUpdate,
 loadLocalFallbackNotices,
 normalizeNoticeRow,
 saveLocalFallbackNotices,
 sortNoticesNewestFirst,
 validateNoticeDraft,
 type AppNotice
} from '../lib/notices'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {formatBilingualDate} from '../lib/nepaliDates'
import {Heading,Empty} from './common'
import {useApp,displayName,id as newId} from './store'

export function AdminNotices(){
 const {state,setState,lang,notify,shared,client,activeUserId,workspaceUsers}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [title,setTitle]=useState('')
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [loading,setLoading]=useState(Boolean(shared&&client))
 const [missingMigration,setMissingMigration]=useState(false)
 const [remoteNotices,setRemoteNotices]=useState<AppNotice[]>([])

 const actorProfile=workspaceUsers.find(u=>u.id===activeUserId)
 const actorName=displayName(actorProfile,lang)||tr('प्रशासक','Admin')

 const loadRemote=useCallback(async()=>{
  if(!shared||!client)return
  setLoading(true)
  try{
   const {data,error:rpcError}=await client.rpc('list_admin_notices')
   if(rpcError){
    const code=String((rpcError as {code?:string}).code||'')
    const msg=String((rpcError as {message?:string}).message||'')
    const isMissing=code==='PGRST202'||code==='42883'||/Could not find the function|does not exist/i.test(msg)
    setMissingMigration(isMissing)
    if(isMissing){
     setRemoteNotices(sortNoticesNewestFirst(loadLocalFallbackNotices()))
    }
    return
   }
   setMissingMigration(false)
   const rows=Array.isArray(data)
    ?data.map(normalizeNoticeRow).filter((x):x is AppNotice=>Boolean(x))
    :[]
   setRemoteNotices(sortNoticesNewestFirst(rows))
  }finally{
   setLoading(false)
  }
 },[client,shared])

 useEffect(()=>{
  if(shared&&client)void loadRemote()
 },[client,loadRemote,shared,shared?.lastSyncedAt])

 const notices=shared&&client
  ?remoteNotices
  :sortNoticesNewestFirst(state.notices)

 async function handlePublish(e:React.FormEvent){
  e.preventDefault()
  setError('')
  const check=validateNoticeDraft(title,message)
  if(!check.ok){
   const msgMap={
    empty_title:tr('सूचनाको शीर्षक लेख्नुहोस्।','Please enter a notice title.'),
    empty_message:tr('सूचनाको सन्देश लेख्नुहोस्।','Please enter the notice message.'),
    title_too_long:tr(`शीर्षक अधिकतम ${NOTICE_TITLE_MAX} अक्षरको हुनुपर्छ।`,`Title must be at most ${NOTICE_TITLE_MAX} characters.`),
    message_too_long:tr(`सन्देश अधिकतम ${NOTICE_MESSAGE_MAX} अक्षरको हुनुपर्छ।`,`Message must be at most ${NOTICE_MESSAGE_MAX} characters.`)
   }
   setError(msgMap[check.reason])
   return
  }

  setBusy(true)
  try{
   let created:AppNotice|null=null
   if(shared&&client){
    const {data,error:rpcError}=await client.rpc('create_admin_notice',{
     p_title:check.title,
     p_message:check.message
    })
    if(rpcError){
     const code=String((rpcError as {code?:string}).code||'')
     const msg=String((rpcError as {message?:string}).message||'')
     const isMissing=code==='PGRST202'||code==='42883'||/Could not find the function|does not exist/i.test(msg)
     if(isMissing){
      setMissingMigration(true)
      created={
       id:newId(),
       title:check.title,
       message:check.message,
       createdAt:new Date().toISOString(),
       createdBy:activeUserId,
       createdByName:actorName,
       active:true
      }
      const next=sortNoticesNewestFirst([created,...remoteNotices])
      setRemoteNotices(next)
      saveLocalFallbackNotices(next)
      dispatchLocalNoticeUpdate(next)
     }else{
      setError(msg||tr('सूचना सुरक्षित हुन सकेन।','Could not publish notice.'))
      return
     }
    }else{
     created=normalizeNoticeRow(data)||{
      id:newId(),
      title:check.title,
      message:check.message,
      createdAt:new Date().toISOString(),
      createdBy:activeUserId,
      createdByName:actorName,
      active:true
     }
     setRemoteNotices(prev=>sortNoticesNewestFirst([created!,...prev.filter(n=>n.id!==created!.id)]))
    }
    if(created){
     shared.broadcastNotice?.(created)
     shared.notifyPeers?.()
    }
   }else{
    created={
     id:newId(),
     title:check.title,
     message:check.message,
     createdAt:new Date().toISOString(),
     createdBy:activeUserId,
     createdByName:actorName,
     active:true
    }
    setState(s=>({...s,notices:sortNoticesNewestFirst([created!,...(s.notices||[])])}))
    broadcastWorkspaceUpdate('state')
   }
   setTitle('')
   setMessage('')
   notify(tr('सूचना सबै लगइन किसान र प्राविधिकलाई प्रसारण गरियो।','Notice published and broadcast to all logged-in farmers and technicians.'))
  }finally{
   setBusy(false)
  }
 }

 async function handleToggle(item:AppNotice){
  const nextActive=!item.active
  if(shared&&client&&!missingMigration){
   const {error:rpcError}=await client.rpc('toggle_admin_notice',{p_id:item.id,p_active:nextActive})
   if(rpcError){
    notify(tr('सूचना अद्यावधिक हुन सकेन।','Could not update notice.'))
    return
   }
   setRemoteNotices(prev=>prev.map(n=>n.id===item.id?{...n,active:nextActive}:n))
   shared.notifyPeers?.()
  }else if(shared&&client){
   const next=remoteNotices.map(n=>n.id===item.id?{...n,active:nextActive}:n)
   setRemoteNotices(next)
   saveLocalFallbackNotices(next)
   dispatchLocalNoticeUpdate(next)
  }else{
   setState(s=>({...s,notices:(s.notices||[]).map(n=>n.id===item.id?{...n,active:nextActive}:n)}))
   broadcastWorkspaceUpdate('state')
  }
  notify(nextActive?tr('सूचना सक्रिय गरियो।','Notice activated.'):tr('सूचना लुकाइयो।','Notice hidden.'))
 }

 async function handleDelete(item:AppNotice){
  if(!window.confirm(tr('यो सूचना हटाउने हो?','Delete this notice?')))return
  if(shared&&client&&!missingMigration){
   const {error:rpcError}=await client.rpc('delete_admin_notice',{p_id:item.id})
   if(rpcError){
    notify(tr('सूचना हटाउन सकिएन।','Could not delete notice.'))
    return
   }
   setRemoteNotices(prev=>prev.filter(n=>n.id!==item.id))
   shared.notifyPeers?.()
  }else if(shared&&client){
   const next=remoteNotices.filter(n=>n.id!==item.id)
   setRemoteNotices(next)
   saveLocalFallbackNotices(next)
   dispatchLocalNoticeUpdate(next)
  }else{
   setState(s=>({...s,notices:(s.notices||[]).filter(n=>n.id!==item.id)}))
   broadcastWorkspaceUpdate('state')
  }
  notify(tr('सूचना हटाइयो।','Notice deleted.'))
 }

 return <div className="stack">
  <Heading title="notices"/>
  <p className="chart-caption" style={{margin:'-.4rem 0 .25rem'}}>
   {tr(
    'यहाँ थपिएको सूचना सबै लगइन किसान र प्राविधिकलाई तुरुन्तै ८ सेकेन्डसम्म स्क्रिनमा देखिनेछ र एप सूचनामा पनि जानेछ।',
    'Notices added here are broadcast to all logged-in farmers and technicians, float for 8 seconds after login, and trigger app notifications.'
   )}
  </p>

  {missingMigration&&<div className="auth-notice" role="status">
   <strong>{tr('डाटाबेस माइग्रेसन आवश्यक छ','Database migration recommended')}</strong>
   <p>
    {tr(
     'सबै उपकरणमा सूचना स्थायी रूपमा सुरक्षित गर्न Supabase SQL Editor मा supabase/admin-notices.sql चलाउनुहोस्। अहिले लाइभ प्रसारण सक्रिय छ।',
     'Run supabase/admin-notices.sql in the Supabase SQL Editor to persist notices across all devices. Live broadcast to active sessions is currently working.'
    )}
   </p>
  </div>}

  <section className="panel">
   <h2 style={{display:'flex',alignItems:'center',gap:'.45rem',marginBottom:'.75rem'}}>
    <Plus size={19}/> {tr('नयाँ सूचना थप्नुहोस्','Add notice')}
   </h2>
   <form className="form-grid" onSubmit={handlePublish}>
    <label className="full">
     {tr('सूचना शीर्षक','Notice title')}
     <input
      required
      maxLength={NOTICE_TITLE_MAX}
      value={title}
      onChange={e=>setTitle(e.target.value)}
      placeholder={tr('जस्तै: खोप अभियान तथा सेवा समय सम्बन्धी सूचना','e.g. Vaccination camp & service schedule notice')}
     />
    </label>
    <label className="full">
     {tr('सूचना सन्देश','Notice message')}
     <textarea
      required
      rows={4}
      maxLength={NOTICE_MESSAGE_MAX}
      value={message}
      onChange={e=>setMessage(e.target.value)}
      placeholder={tr(
       'किसान र प्राविधिकलाई पठाउने स्पष्ट सूचना लेख्नुहोस्…',
       'Write the announcement to broadcast to all logged-in farmers and technicians…'
      )}
     />
    </label>
    {error&&<p className="reason full" role="alert">{error}</p>}
    <div className="full inline-actions" style={{justifyContent:'space-between',alignItems:'center'}}>
     <small style={{display:'inline-flex',alignItems:'center',gap:'.35rem',color:'var(--muted)'}}>
      <BellRing size={14}/>
      {tr('८ सेकेन्ड फ्लोट + X बाट छिटो बन्द + एप सूचना','Floats for 8s + dismiss with X + app notification')}
     </small>
     <button type="submit" className="primary" disabled={busy}>
      <Send size={16}/> {busy?tr('प्रसारण हुँदैछ…','Broadcasting…'):tr('सूचना थप्नुहोस् र पठाउनुहोस्','Add & Broadcast Notice')}
     </button>
    </div>
   </form>
  </section>

  <section className="panel">
   <h2 style={{display:'flex',alignItems:'center',gap:'.45rem',marginBottom:'.75rem'}}>
    <Megaphone size={19}/> {tr('प्रकाशित सूचनाहरू','Published notices')} ({notices.length})
   </h2>
   {loading&&!notices.length?<p className="chart-caption">{tr('सूचना लोड हुँदैछ…','Loading notices…')}</p>
    :!notices.length?<Empty/>
    :<div className="stack">
     {notices.map(item=>{
      const dateStr=item.createdAt.slice(0,10)
      return <article key={item.id} className={'notice-admin-card'+(item.active?'':' notice-admin-card-hidden')}>
       <div className="notice-admin-head">
        <div>
         <div style={{display:'flex',alignItems:'center',gap:'.5rem',flexWrap:'wrap'}}>
          <strong>{item.title}</strong>
          <span className={'status '+(item.active?'approved':'rejected')}>
           {item.active?tr('सक्रिय','Active'):tr('लुकाइएको','Hidden')}
          </span>
         </div>
         <small style={{color:'var(--muted)'}}>
          {formatBilingualDate(dateStr,lang)}
          {item.createdByName?` · ${item.createdByName}`:''}
         </small>
        </div>
        <div className="inline-actions">
         <button type="button" className="secondary compact" onClick={()=>void handleToggle(item)}>
          {item.active?<><EyeOff size={14}/> {tr('लुकाउनुहोस्','Hide')}</>:<><Eye size={14}/> {tr('सक्रिय गर्नुहोस्','Activate')}</>}
         </button>
         <button type="button" className="danger compact" onClick={()=>void handleDelete(item)} aria-label={tr('हटाउनुहोस्','Delete')}>
          <Trash2 size={14}/> {tr('हटाउनुहोस्','Delete')}
         </button>
        </div>
       </div>
       <p className="notice-admin-body">{item.message}</p>
      </article>
     })}
    </div>}
  </section>
 </div>
}
