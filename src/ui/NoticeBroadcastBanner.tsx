import {useCallback,useEffect,useRef,useState} from 'react'
import {BellRing,Megaphone,X} from 'lucide-react'
import {
 NOTICE_EVENT_NAME,
 NOTICE_FLOAT_DURATION_MS,
 findUnnotifiedNotices,
 loadLocalFallbackNotices,
 loadNotifiedNoticeIds,
 loadSessionShownNoticeIds,
 normalizeNoticeRow,
 saveNotifiedNoticeIds,
 saveSessionShownNoticeIds,
 selectNoticeForBroadcast,
 shouldReceiveBroadcastNotice,
 sortNoticesNewestFirst,
 type AppNotice
} from '../lib/notices'
import {
 getNotificationPermissionState,
 requestTechnicianAlertPermission,
 sendPhoneNotification
} from '../lib/wardAlertBrowser'
import {useApp} from './store'

export function NoticeBroadcastBanner(){
 const {state,activeUserId,workspaceUsers,lang,shared,client}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const user=workspaceUsers.find(u=>u.id===activeUserId&&u.active)
 const role=user?.role
 const eligible=Boolean(user&&shouldReceiveBroadcastNotice(role))

 const [remoteNotices,setRemoteNotices]=useState<AppNotice[]>([])
 const [floatingNotice,setFloatingNotice]=useState<AppNotice|null>(null)
 const [permState,setPermState]=useState(()=>getNotificationPermissionState())
 const hydratedUserRef=useRef<string>('')
 const sessionShownRef=useRef<Set<string>>(new Set())
 const notifiedRef=useRef<Set<string>>(new Set())
 const timerRef=useRef<number|undefined>(undefined)

 const showNoticeFor8Seconds=useCallback((notice:AppNotice,userId:string)=>{
  sessionShownRef.current.add(notice.id)
  saveSessionShownNoticeIds(userId,sessionShownRef.current)
  setFloatingNotice(notice)
  window.clearTimeout(timerRef.current)
  timerRef.current=window.setTimeout(()=>{
   setFloatingNotice(current=>current?.id===notice.id?null:current)
  },NOTICE_FLOAT_DURATION_MS)
 },[])

 const deliverAppNotification=useCallback((notice:AppNotice,userId:string,userRole:string)=>{
  if(notifiedRef.current.has(notice.id))return
  notifiedRef.current.add(notice.id)
  saveNotifiedNoticeIds(userId,notifiedRef.current)
  const prefix=lang==='ne'?'रूपा सूचना':'Rupa Notice'
  void sendPhoneNotification({
   title:`${prefix}: ${notice.title}`,
   body:notice.message,
   tag:`rupa-notice:${notice.id}`,
   url:userRole==='farmer'?'/farmer':'/field'
  })
 },[lang])

 const fetchRemoteNotices=useCallback(async()=>{
  if(!eligible||!shared||!client)return
  try{
   const {data,error}=await client.rpc('list_admin_notices')
   if(error){
    const code=String((error as {code?:string}).code||'')
    const msg=String((error as {message?:string}).message||'')
    if(code==='PGRST202'||code==='42883'||/Could not find the function|does not exist/i.test(msg)){
     setRemoteNotices(sortNoticesNewestFirst(loadLocalFallbackNotices()))
    }
    return
   }
   const rows=Array.isArray(data)
    ?data.map(normalizeNoticeRow).filter((x):x is AppNotice=>Boolean(x))
    :[]
   setRemoteNotices(sortNoticesNewestFirst(rows))
  }catch{/* ignore transient fetch error */}
 },[client,eligible,shared])

 useEffect(()=>{
  if(!eligible||!shared||!client)return
  void fetchRemoteNotices()
 },[client,eligible,fetchRemoteNotices,shared,shared?.lastSyncedAt])

 // Listen for instant realtime broadcast notices and local fallback updates.
 useEffect(()=>{
  if(!eligible||!user)return
  const onLive=(event:Event)=>{
   const item=normalizeNoticeRow((event as CustomEvent<AppNotice>).detail)
   if(!item||!item.active)return
   setRemoteNotices(prev=>sortNoticesNewestFirst([item,...prev.filter(n=>n.id!==item.id)]))
   showNoticeFor8Seconds(item,user.id)
   deliverAppNotification(item,user.id,user.role)
  }
  const onLocalFallback=(event:Event)=>{
   const list=(event as CustomEvent<AppNotice[]>).detail
   if(Array.isArray(list))setRemoteNotices(sortNoticesNewestFirst(list))
  }
  window.addEventListener('rupa-live-notice',onLive)
  window.addEventListener(NOTICE_EVENT_NAME,onLocalFallback)
  return ()=>{
   window.removeEventListener('rupa-live-notice',onLive)
   window.removeEventListener(NOTICE_EVENT_NAME,onLocalFallback)
  }
 },[deliverAppNotification,eligible,showNoticeFor8Seconds,user])

 useEffect(()=>()=>{
  window.clearTimeout(timerRef.current)
 },[])

 const notices=shared&&client?remoteNotices:sortNoticesNewestFirst(state.notices)
 const noticesSignature=notices.map(n=>`${n.id}:${n.active?1:0}`).join(',')

 useEffect(()=>{
  if(!eligible||!user)return
  let isLoginHydration=false
  if(hydratedUserRef.current!==user.id){
   sessionShownRef.current=loadSessionShownNoticeIds(user.id)
   notifiedRef.current=loadNotifiedNoticeIds(user.id)
   hydratedUserRef.current=user.id
   isLoginHydration=true
  }

  const nextToShow=selectNoticeForBroadcast({
   notices,
   role:user.role,
   sessionShownIds:sessionShownRef.current,
   isLoginHydration
  })
  if(nextToShow){
   showNoticeFor8Seconds(nextToShow,user.id)
  }

  const unnotified=findUnnotifiedNotices(notices,notifiedRef.current,user.role)
  for(const item of unnotified.slice(0,2)){
   deliverAppNotification(item,user.id,user.role)
  }
 },[deliverAppNotification,eligible,noticesSignature,showNoticeFor8Seconds,user?.id,user?.role])

 if(!eligible||!floatingNotice)return null

 function dismiss(){
  window.clearTimeout(timerRef.current)
  setFloatingNotice(null)
 }

 async function enableNotifications(){
  const res=await requestTechnicianAlertPermission()
  setPermState(res)
  if(res==='granted'&&floatingNotice&&user){
   const prefix=lang==='ne'?'रूपा सूचना':'Rupa Notice'
   void sendPhoneNotification({
    title:`${prefix}: ${floatingNotice.title}`,
    body:floatingNotice.message,
    tag:`rupa-notice:${floatingNotice.id}`,
    url:user.role==='farmer'?'/farmer':'/field'
   })
  }
 }

 return <div className="floating-notice-overlay" role="status" aria-live="polite">
  <article className="floating-notice-card">
   <div className="floating-notice-head">
    <div className="floating-notice-title-row">
     <span className="floating-notice-icon" aria-hidden="true"><Megaphone size={18}/></span>
     <div>
      <span className="floating-notice-kicker">{tr('प्रशासन सूचना','Admin Notice')}</span>
      <h3>{floatingNotice.title}</h3>
     </div>
    </div>
    <button
     type="button"
     className="floating-notice-close"
     aria-label={tr('सूचना बन्द गर्नुहोस्','Dismiss notice')}
     title={tr('बन्द गर्नुहोस्','Close')}
     onClick={dismiss}
    >
     <X size={18}/>
    </button>
   </div>
   <p className="floating-notice-body">{floatingNotice.message}</p>
   {permState==='default'&&<div className="floating-notice-footer">
    <button type="button" className="floating-notice-bell-btn" onClick={()=>void enableNotifications()}>
     <BellRing size={14}/> {tr('एप सूचना अनुमति दिनुहोस्','Enable app notifications')}
    </button>
   </div>}
   <div className="floating-notice-progress" aria-hidden="true">
    <span key={floatingNotice.id}/>
   </div>
  </article>
 </div>
}
