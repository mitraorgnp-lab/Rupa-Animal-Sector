import {
 LONG_BEEP_SEGMENTS,
 LONG_BEEP_VIBRATE_PATTERN,
 generateLongBeepWavBytes
} from './wardAlertLogic'

const SOUND_PREF_KEY='rupa-ward-alert-sound-v1'
const SEEN_PREFIX='rupa-seen-ward-reqs-v1:'

let sharedAudioCtx:AudioContext|null=null
let cachedWavUrl:string|null=null
let cachedAudioEl:HTMLAudioElement|null=null
let unlockAttached=false

export type AlertPermissionState='granted'|'denied'|'default'|'unsupported'

export function getNotificationPermissionState():AlertPermissionState{
 if(typeof window==='undefined'||typeof Notification==='undefined')return 'unsupported'
 return Notification.permission
}

export function isWardSoundEnabled():boolean{
 try{
  return localStorage.getItem(SOUND_PREF_KEY)!=='off'
 }catch{
  return true
 }
}

export function setWardSoundEnabled(enabled:boolean):void{
 try{
  localStorage.setItem(SOUND_PREF_KEY,enabled?'on':'off')
 }catch{/* ignore storage errors */}
}

function getAudioContext():AudioContext|null{
 if(typeof window==='undefined')return null
 const Ctx=window.AudioContext||(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext
 if(!Ctx)return null
 if(!sharedAudioCtx){
  try{
   sharedAudioCtx=new Ctx()
  }catch{
   return null
  }
 }
 return sharedAudioCtx
}

function getWavAudioElement():HTMLAudioElement|null{
 if(typeof window==='undefined'||typeof Audio==='undefined')return null
 if(!cachedWavUrl){
  try{
   const wavBytes=generateLongBeepWavBytes()
   const blob=new Blob([wavBytes.buffer as ArrayBuffer],{type:'audio/wav'})
   cachedWavUrl=URL.createObjectURL(blob)
  }catch{
   return null
  }
 }
 if(!cachedAudioEl){
  cachedAudioEl=new Audio(cachedWavUrl)
  cachedAudioEl.preload='auto'
 }
 return cachedAudioEl
}

// Unlock audio on the technician's very first tap/key anywhere in the app so mobile browsers
// allow the unique long-beep tone to ring immediately when a farmer submits a request.
export function unlockWardAlertAudio():void{
 const ctx=getAudioContext()
 if(ctx&&ctx.state==='suspended'){
  void ctx.resume().catch(()=>{/* retry on next gesture */})
 }
 // Prime the fallback WAV element so iOS/Android Safari/Chrome allow playback later.
 getWavAudioElement()
}

export function attachAutoAudioUnlock():()=>void{
 if(typeof window==='undefined'||unlockAttached)return ()=>{}
 unlockAttached=true
 const onGesture=()=>{
  unlockWardAlertAudio()
  if(sharedAudioCtx&&sharedAudioCtx.state==='running'){
   cleanup()
  }
 }
 const cleanup=()=>{
  unlockAttached=false
  window.removeEventListener('pointerdown',onGesture,true)
  window.removeEventListener('touchstart',onGesture,true)
  window.removeEventListener('keydown',onGesture,true)
 }
 window.addEventListener('pointerdown',onGesture,{capture:true,passive:true})
 window.addEventListener('touchstart',onGesture,{capture:true,passive:true})
 window.addEventListener('keydown',onGesture,{capture:true,passive:true})
 return cleanup
}

function playViaWebAudio(ctx:AudioContext):boolean{
 try{
  const master=ctx.createGain()
  master.gain.value=0.92
  master.connect(ctx.destination)

  let offsetSec=ctx.currentTime+0.02
  for(const seg of LONG_BEEP_SEGMENTS){
   const durSec=seg.durationMs/1000
   if(seg.freqHz>0&&seg.gain>0){
    const segGain=ctx.createGain()
    const attack=0.015
    const release=0.02
    segGain.gain.setValueAtTime(0.0001,offsetSec)
    segGain.gain.linearRampToValueAtTime(seg.gain,offsetSec+attack)
    segGain.gain.setValueAtTime(seg.gain,Math.max(offsetSec+attack,offsetSec+durSec-release))
    segGain.gain.exponentialRampToValueAtTime(0.0001,offsetSec+durSec)
    segGain.connect(master)

    const osc1=ctx.createOscillator()
    osc1.type='sine'
    osc1.frequency.setValueAtTime(seg.freqHz,offsetSec)
    osc1.connect(segGain)
    osc1.start(offsetSec)
    osc1.stop(offsetSec+durSec+0.01)

    if(seg.harmonicHz>0){
     const harmGain=ctx.createGain()
     harmGain.gain.value=0.28
     harmGain.connect(segGain)
     const osc2=ctx.createOscillator()
     osc2.type='triangle'
     osc2.frequency.setValueAtTime(seg.harmonicHz,offsetSec)
     osc2.connect(harmGain)
     osc2.start(offsetSec)
     osc2.stop(offsetSec+durSec+0.01)
    }
   }
   offsetSec+=durSec
  }
  return true
 }catch{
  return false
 }
}

// Plays the unique 3-pulse long-beep dispatch tone and triggers Android phone vibration.
export async function playUniqueLongBeep(options?:{force?:boolean}):Promise<boolean>{
 if(!options?.force&&!isWardSoundEnabled())return false

 // Synchronized haptic vibration for mobile phones
 try{
  if(typeof navigator!=='undefined'&&typeof navigator.vibrate==='function'){
   navigator.vibrate([...LONG_BEEP_VIBRATE_PATTERN])
  }
 }catch{/* ignore vibration restriction */}

 const ctx=getAudioContext()
 if(ctx){
  if(ctx.state==='suspended'){
   try{
    await ctx.resume()
   }catch{/* fall through to WAV element */}
  }
  if(ctx.state==='running'&&playViaWebAudio(ctx)){
   return true
  }
 }

 // Fallback to in-memory PCM WAV <audio> element
 const audio=getWavAudioElement()
 if(audio){
  try{
   audio.currentTime=0
   await audio.play()
   return true
  }catch{/* blocked until user gesture */}
 }
 return false
}

// Shows an OS system notification using ServiceWorkerRegistration.showNotification() first
// (required on Android Chrome / mobile PWAs where `new Notification()` throws Illegal constructor),
// falling back cleanly to `new Notification()` on desktop browsers without an active SW.
export async function sendPhoneNotification(payload:{
 title:string
 body:string
 tag:string
 url?:string
}):Promise<boolean>{
 if(getNotificationPermissionState()!=='granted')return false

 const swOptions={
  body:payload.body,
  tag:payload.tag,
  icon:'/icon-192.png',
  badge:'/icon-192.png',
  renotify:true,
  requireInteraction:true,
  silent:false,
  vibrate:[...LONG_BEEP_VIBRATE_PATTERN],
  data:{url:payload.url||'/field'}
 } as NotificationOptions

 if(typeof navigator!=='undefined'&&'serviceWorker' in navigator){
  try{
   const registration=await Promise.race<ServiceWorkerRegistration|null>([
    navigator.serviceWorker.ready,
    new Promise<null>(resolve=>window.setTimeout(()=>resolve(null),1500))
   ])
   if(registration&&typeof registration.showNotification==='function'){
    await registration.showNotification(payload.title,swOptions)
    return true
   }
  }catch{/* try desktop Notification fallback */}
 }

 try{
  new Notification(payload.title,{
   body:payload.body,
   tag:payload.tag,
   icon:'/icon-192.png',
   silent:false
  })
  return true
 }catch{
  return false
 }
}

export async function requestTechnicianAlertPermission():Promise<AlertPermissionState>{
 unlockWardAlertAudio()
 if(typeof Notification==='undefined')return 'unsupported'
 try{
  const result=await Notification.requestPermission()
  return result
 }catch{
  return getNotificationPermissionState()
 }
}

export function loadSeenWardRequestIds(userId:string,todayAd:string):{ids:Set<string>;hadStoredKey:boolean}{
 const key=`${SEEN_PREFIX}${userId}:${todayAd}`
 try{
  // Clean up previous-day keys so localStorage stays lean.
  for(let i=localStorage.length-1;i>=0;i--){
   const k=localStorage.key(i)
   if(k&&k.startsWith(SEEN_PREFIX)&&k!==key)localStorage.removeItem(k)
  }
  const raw=localStorage.getItem(key)
  if(raw===null)return {ids:new Set(),hadStoredKey:false}
  const parsed=JSON.parse(raw)
  return {ids:new Set(Array.isArray(parsed)?parsed.filter((x):x is string=>typeof x==='string'):[]),hadStoredKey:true}
 }catch{
  return {ids:new Set(),hadStoredKey:false}
 }
}

export function saveSeenWardRequestIds(userId:string,todayAd:string,ids:Set<string>):void{
 const key=`${SEEN_PREFIX}${userId}:${todayAd}`
 try{
  localStorage.setItem(key,JSON.stringify(Array.from(ids).slice(-200)))
 }catch{/* ignore storage quota errors */}
}
