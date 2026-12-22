import {useEffect,useRef,useState} from 'react'
import {Bell,BellOff,BellRing,PhoneCall,Volume2,VolumeX,X} from 'lucide-react'
import {
 attachAutoAudioUnlock,
 getNotificationPermissionState,
 isWardSoundEnabled,
 loadSeenWardRequestIds,
 playUniqueLongBeep,
 requestTechnicianAlertPermission,
 saveSeenWardRequestIds,
 sendPhoneNotification,
 setWardSoundEnabled,
 unlockWardAlertAudio,
 type AlertPermissionState
} from '../lib/wardAlertBrowser'
import {
 buildWardAlertPayload,
 findNewWardRequestsForTechnician,
 getResponsiblePendingRequests,
 type WardAlertPayload
} from '../lib/wardAlertLogic'
import {useApp} from './store'
import {useLocalToday} from './useLocalToday'

// Mounted app-wide for technicians (across Home, My logs, Register, and Profile) so incoming
// ward requests trigger phone OS notifications, the unique long-beep sound, vibration, and a
// live top banner regardless of which tab the technician currently has open.
export function TechnicianWardAlerts({
 onOpenRequests,
 showOpenButton
}:{
 onOpenRequests:()=>void
 showOpenButton:boolean
}){
 const {state,activeUserId,lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=useLocalToday()
 const user=state.users.find(u=>u.id===activeUserId)
 const isTechnician=Boolean(user&&user.role==='technician'&&user.active)

 const [activeAlert,setActiveAlert]=useState<WardAlertPayload|null>(null)
 const [permission,setPermission]=useState<AlertPermissionState>(()=>getNotificationPermissionState())
 const [soundOn,setSoundOn]=useState<boolean>(()=>isWardSoundEnabled())
 const hydratedKeyRef=useRef<string>('')
 const seenRef=useRef<Set<string>>(new Set())

 // Unlock mobile audio on the technician's very first tap anywhere in the app.
 useEffect(()=>{
  if(!isTechnician)return
  return attachAutoAudioUnlock()
 },[isTechnician])

 // Sync permission state when returning from browser site settings.
 useEffect(()=>{
  if(!isTechnician)return
  const refreshPerm=()=>setPermission(getNotificationPermissionState())
  window.addEventListener('focus',refreshPerm)
  document.addEventListener('visibilitychange',refreshPerm)
  return ()=>{
   window.removeEventListener('focus',refreshPerm)
   document.removeEventListener('visibilitychange',refreshPerm)
  }
 },[isTechnician])

 const pendingResponsible=isTechnician
  ?getResponsiblePendingRequests({
    requests:state.technicianRequests,
    farmers:state.farmers,
    technician:user,
    todayAd:today
   })
  :[]
 const pendingSignature=pendingResponsible.map(r=>r.id).join(',')

 useEffect(()=>{
  if(!isTechnician||!user)return
  const dayKey=`${user.id}:${today}`
  let isFirstHydration=false
  if(hydratedKeyRef.current!==dayKey){
   const loaded=loadSeenWardRequestIds(user.id,today)
   seenRef.current=loaded.ids
   isFirstHydration=!loaded.hadStoredKey
   hydratedKeyRef.current=dayKey
  }

  const newlyArrived=findNewWardRequestsForTechnician({
   requests:state.technicianRequests,
   farmers:state.farmers,
   technician:user,
   todayAd:today,
   seenIds:seenRef.current,
   isInitialHydration:isFirstHydration
  })

  // Record all currently visible pending ward requests so tab switches or refreshes never re-beep.
  let changedSeen=false
  for(const req of pendingResponsible){
   if(!seenRef.current.has(req.id)){
    seenRef.current.add(req.id)
    changedSeen=true
   }
  }
  if(changedSeen||isFirstHydration){
   saveSeenWardRequestIds(user.id,today,seenRef.current)
  }

  if(!newlyArrived.length)return

  const farmerMap=new Map(state.farmers.map(f=>[f.id,f]))
  const latest=newlyArrived[newlyArrived.length-1]
  const latestPayload=buildWardAlertPayload(latest,farmerMap.get(latest.farmerId),lang)

  setActiveAlert(latestPayload)
  notify(`${latestPayload.title}: ${latestPayload.body}`)

  // Ring the unique long-beep sound + phone vibration.
  void playUniqueLongBeep()

  // Deliver real OS phone notifications via ServiceWorkerRegistration.showNotification().
  for(const req of newlyArrived.slice(-3)){
   const payload=buildWardAlertPayload(req,farmerMap.get(req.farmerId),lang)
   void sendPhoneNotification({
    title:payload.title,
    body:payload.body,
    tag:payload.tag,
    url:'/field'
   })
  }
 },[isTechnician,user?.id,today,pendingSignature,lang])

 // Clear banner automatically if the alerted request is accepted/completed/cancelled.
 useEffect(()=>{
  if(!activeAlert)return
  if(!pendingResponsible.some(r=>r.id===activeAlert.requestId)){
   setActiveAlert(null)
  }
 },[activeAlert,pendingSignature])

 if(!isTechnician)return null

 async function handleEnablePhoneAlerts(){
  unlockWardAlertAudio()
  const result=await requestTechnicianAlertPermission()
  setPermission(result)
  setWardSoundEnabled(true)
  setSoundOn(true)
  await playUniqueLongBeep({force:true})
  if(result==='granted'){
   void sendPhoneNotification({
    title:tr('वडा अलर्ट सक्रिय भयो','Ward alerts enabled'),
    body:tr('तपाईंको वडामा किसानले अनुरोध पठाउँदा सूचना र लामो बिप बज्नेछ।','You will receive a phone notification and long-beep alert for new ward requests.'),
    tag:'rupa-alerts-ready',
    url:'/field'
   })
   notify(tr('फोन सूचना र लामो बिप अलर्ट सक्रिय भयो।','Phone notifications and long-beep alert enabled.'))
  }else if(result==='denied'){
   notify(tr('ब्राउजर सेटिङबाट सूचना अनुमति खोल्नुहोस्। लामो बिप ध्वनि एपभित्र बज्नेछ।','Allow notifications in browser settings. In-app long-beep sound is active.'))
  }else{
   notify(tr('लामो बिप अलर्ट ध्वनि सक्रिय भयो।','Long-beep alert sound enabled.'))
  }
 }

 const hasVisibleBanner=permission==='default'||permission==='denied'||Boolean(activeAlert)
 if(!hasVisibleBanner)return null

 return <div className="ward-alert-stack">
  {permission==='default'&&<div className="alert-setup-banner" role="region" aria-label={tr('फोन अलर्ट सेटअप','Phone alert setup')}>
   <div className="tech-alert-copy">
    <BellRing size={19}/>
    <div>
     <strong>{tr('फोन सूचना र लामो बिप अलर्ट खोल्नुहोस्','Enable phone notifications & long-beep alert')}</strong>
     <small className="block">
      {tr('तपाईंको वडामा किसानले अनुरोध पठाउनेबित्तिकै फोनमा सूचना र लामो बिप बज्नेछ।','Get instant phone notifications with a unique long beep whenever a farmer in your ward sends a request.')}
     </small>
    </div>
   </div>
   <button type="button" className="primary compact" onClick={()=>void handleEnablePhoneAlerts()}>
    <Bell size={16}/> {tr('अलर्ट खोल्नुहोस्','Enable alerts')}
   </button>
  </div>}

  {permission==='denied'&&<div className="alert-denied-note" role="status">
   <BellOff size={16}/>
   <span>
    {tr(
     'फोन सूचना ब्लक छ — ब्राउजर सेटिङमा Notifications Allow गर्नुहोस्। एप खुला हुँदा लामो बिप ध्वनि बज्नेछ।',
     'Phone notifications are blocked — allow Notifications in browser site settings. In-app long beep still rings while open.'
    )}
   </span>
  </div>}

  {activeAlert&&<div className="live-ward-alert-bar" role="alert" aria-live="assertive">
   <div className="tech-alert-copy">
    <span className="alert-pulse-icon" aria-hidden="true"><PhoneCall size={20}/></span>
    <div>
     <strong>{activeAlert.title}</strong>
     <p>{activeAlert.body}</p>
    </div>
   </div>
   <div className="inline-actions">
    {showOpenButton&&<button type="button" className="primary compact" onClick={()=>{onOpenRequests();setActiveAlert(null)}}>
     {tr('अनुरोध खोल्नुहोस्','Open request')}
    </button>}
    <button type="button" className="secondary compact" onClick={()=>void playUniqueLongBeep({force:true})}>
     <Volume2 size={15}/> {tr('ध्वनि','Beep')}
    </button>
    <button
     type="button"
     className="icon-button"
     aria-label={tr('बन्द गर्नुहोस्','Dismiss')}
     onClick={()=>setActiveAlert(null)}
    ><X size={16}/></button>
   </div>
  </div>}
 </div>
}

export function TechnicianAlertControls(){
 const {lang,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [soundOn,setSoundOn]=useState<boolean>(()=>isWardSoundEnabled())
 const [permission,setPermission]=useState<AlertPermissionState>(()=>getNotificationPermissionState())

 useEffect(()=>{
  const sync=()=>setPermission(getNotificationPermissionState())
  window.addEventListener('focus',sync)
  return ()=>window.removeEventListener('focus',sync)
 },[])

 async function toggleSound(){
  const next=!soundOn
  setSoundOn(next)
  setWardSoundEnabled(next)
  if(next){
   unlockWardAlertAudio()
   await playUniqueLongBeep({force:true})
   notify(tr('लामो बिप अलर्ट ध्वनि चालु भयो।','Long-beep alert sound turned ON.'))
  }else{
   notify(tr('अलर्ट ध्वनि मौन गरियो।','Alert sound muted.'))
  }
 }

 async function testBeepAndNotif(){
  unlockWardAlertAudio()
  let perm=permission
  if(perm==='default'){
   perm=await requestTechnicianAlertPermission()
   setPermission(perm)
  }
  await playUniqueLongBeep({force:true})
  if(perm==='granted'){
   void sendPhoneNotification({
    title:tr('नमुना वडा अलर्ट','Test Ward Request Alert'),
    body:tr('तपाईंको फोनमा सूचना र लामो बिप ठीकसँग काम गरिरहेको छ।','Phone notifications and long-beep sound are working on this device.'),
    tag:'rupa-test-alert',
    url:'/field'
   })
  }
 }

 return <div className="alert-controls-row">
  <button type="button" className="secondary compact" onClick={()=>void toggleSound()}>
   {soundOn?<Volume2 size={15}/>:<VolumeX size={15}/>}
   {soundOn?tr('ध्वनि चालु','Sound ON'):tr('मौन','Muted')}
  </button>
  <button type="button" className="secondary compact" onClick={()=>void testBeepAndNotif()}>
   <BellRing size={15}/> {tr('अलर्ट परीक्षण','Test alert')}
  </button>
 </div>
}
