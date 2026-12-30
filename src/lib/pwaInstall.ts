interface BeforeInstallPromptEvent extends Event {
 prompt:()=>Promise<void>
 userChoice?:Promise<{outcome:'accepted'|'dismissed'}>
}

interface RelatedApp {
 id?:string
 platform?:string
 url?:string
}

let deferredPrompt:BeforeInstallPromptEvent|null=null
let installed=false
let initialized=false
const listeners=new Set<()=>void>()

function emit(){
 for(const fn of listeners){
  try{fn()}catch{/* ignore listener error */}
 }
}

function matchesInstalledDisplayMode():boolean{
 if(typeof window==='undefined'||typeof window.matchMedia!=='function')return false
 return (
  window.matchMedia('(display-mode: standalone)').matches||
  window.matchMedia('(display-mode: minimal-ui)').matches||
  window.matchMedia('(display-mode: fullscreen)').matches||
  window.matchMedia('(display-mode: window-controls-overlay)').matches
 )
}

export function isStandaloneApp():boolean{
 if(typeof window==='undefined')return false
 if(installed)return true
 const iosStandalone=Boolean((navigator as Navigator&{standalone?:boolean}).standalone)
 const androidTwa=typeof document!=='undefined'&&typeof document.referrer==='string'&&document.referrer.startsWith('android-app://')
 return matchesInstalledDisplayMode()||iosStandalone||androidTwa
}

async function checkInstalledRelatedApps():Promise<void>{
 if(typeof navigator==='undefined')return
 const nav=navigator as Navigator&{getInstalledRelatedApps?:()=>Promise<RelatedApp[]>}
 if(typeof nav.getInstalledRelatedApps!=='function')return
 try{
  const related=await nav.getInstalledRelatedApps()
  if(Array.isArray(related)&&related.length>0&&!installed){
   installed=true
   deferredPrompt=null
   emit()
  }
 }catch{/* ignore unsupported or cross-origin error */}
}

export function initPwaInstallCapture():void{
 if(typeof window==='undefined'||initialized)return
 initialized=true
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault()
  deferredPrompt=event as BeforeInstallPromptEvent
  emit()
 })
 window.addEventListener('appinstalled',()=>{
  installed=true
  deferredPrompt=null
  emit()
 })
 if(typeof window.matchMedia==='function'){
  try{
   const mq=window.matchMedia('(display-mode: standalone)')
   const onModeChange=()=>{
    if(matchesInstalledDisplayMode()){
     installed=true
     deferredPrompt=null
    }
    emit()
   }
   if(typeof mq.addEventListener==='function')mq.addEventListener('change',onModeChange)
  }catch{/* ignore */}
 }
 void checkInstalledRelatedApps()
}

export function hasNativeInstallPrompt():boolean{
 return Boolean(deferredPrompt)&&!isStandaloneApp()
}

export function subscribePwaInstall(listener:()=>void):()=>void{
 initPwaInstallCapture()
 listeners.add(listener)
 return ()=>{listeners.delete(listener)}
}

export async function triggerNativeInstallPrompt():Promise<'accepted'|'dismissed'|'unavailable'>{
 if(!deferredPrompt)return 'unavailable'
 const promptEvent=deferredPrompt
 try{
  await promptEvent.prompt()
  const choice=promptEvent.userChoice?await promptEvent.userChoice:null
  deferredPrompt=null
  if(choice?.outcome==='accepted')installed=true
  emit()
  return choice?.outcome==='accepted'?'accepted':'dismissed'
 }catch{
  return 'unavailable'
 }
}

export type InstallPlatform='windows'|'android'|'ios'|'desktop'

export function detectInstallPlatform():InstallPlatform{
 if(typeof navigator==='undefined')return 'desktop'
 const ua=navigator.userAgent||''
 if(/iPhone|iPad|iPod/i.test(ua))return 'ios'
 if(/Android/i.test(ua))return 'android'
 if(/Windows/i.test(ua))return 'windows'
 return 'desktop'
}
