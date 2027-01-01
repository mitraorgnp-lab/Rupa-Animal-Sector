interface BeforeInstallPromptEvent extends Event {
 prompt:()=>Promise<{outcome?:'accepted'|'dismissed'}|void>
 userChoice?:Promise<{outcome:'accepted'|'dismissed'}>
}

interface RupaInstallWindow extends Window {
 __rupaBip?:BeforeInstallPromptEvent|null
 __rupaInstalled?:boolean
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

function getInstallWindow():RupaInstallWindow|null{
 return typeof window==='undefined'?null:window as RupaInstallWindow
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

function syncFromEarlyCapture():void{
 const w=getInstallWindow()
 if(!w)return
 if(w.__rupaInstalled){
  installed=true
  deferredPrompt=null
 }else if(!deferredPrompt&&w.__rupaBip){
  deferredPrompt=w.__rupaBip
 }
}

export function isStandaloneApp():boolean{
 if(typeof window==='undefined')return false
 syncFromEarlyCapture()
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
   const w=getInstallWindow()
   if(w){w.__rupaBip=null;w.__rupaInstalled=true}
   emit()
  }
 }catch{/* ignore unsupported or cross-origin error */}
}

export function initPwaInstallCapture():void{
 const w=getInstallWindow()
 if(!w)return
 syncFromEarlyCapture()
 if(initialized)return
 initialized=true
 w.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault()
  deferredPrompt=event as BeforeInstallPromptEvent
  w.__rupaBip=deferredPrompt
  emit()
 })
 w.addEventListener('appinstalled',()=>{
  installed=true
  deferredPrompt=null
  w.__rupaBip=null
  w.__rupaInstalled=true
  emit()
 })
 if(typeof w.matchMedia==='function'){
  try{
   const mq=w.matchMedia('(display-mode: standalone)')
   const onModeChange=()=>{
    if(matchesInstalledDisplayMode()){
     installed=true
     deferredPrompt=null
     w.__rupaBip=null
     w.__rupaInstalled=true
    }
    emit()
   }
   if(typeof mq.addEventListener==='function')mq.addEventListener('change',onModeChange)
  }catch{/* ignore */}
 }
 void checkInstalledRelatedApps()
}

export function hasNativeInstallPrompt():boolean{
 syncFromEarlyCapture()
 return Boolean(deferredPrompt)&&!isStandaloneApp()
}

export function subscribePwaInstall(listener:()=>void):()=>void{
 initPwaInstallCapture()
 listeners.add(listener)
 return ()=>{listeners.delete(listener)}
}

export function waitForNativeInstallPrompt(timeoutMs=2500):Promise<boolean>{
 if(hasNativeInstallPrompt())return Promise.resolve(true)
 if(isStandaloneApp()||typeof window==='undefined')return Promise.resolve(false)
 initPwaInstallCapture()
 return new Promise(resolve=>{
  let settled=false
  const finish=(ready:boolean)=>{
   if(settled)return
   settled=true
   window.clearTimeout(timer)
   listeners.delete(onChange)
   resolve(ready)
  }
  const onChange=()=>{
   if(hasNativeInstallPrompt())finish(true)
   else if(isStandaloneApp())finish(false)
  }
  const timer=window.setTimeout(()=>finish(hasNativeInstallPrompt()),timeoutMs)
  listeners.add(onChange)
 })
}

export async function triggerNativeInstallPrompt():Promise<'accepted'|'dismissed'|'unavailable'>{
 syncFromEarlyCapture()
 if(!deferredPrompt)return 'unavailable'
 const w=getInstallWindow()
 const promptEvent=deferredPrompt
 deferredPrompt=null
 if(w)w.__rupaBip=null
 try{
  const result=await promptEvent.prompt()
  const directOutcome=result&&typeof result==='object'&&'outcome' in result?result.outcome:undefined
  const choice=directOutcome?{outcome:directOutcome}:(promptEvent.userChoice?await promptEvent.userChoice:null)
  if(choice?.outcome==='accepted'){
   installed=true
   if(w)w.__rupaInstalled=true
  }
  emit()
  return choice?.outcome==='accepted'?'accepted':'dismissed'
 }catch{
  emit()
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

if(typeof window!=='undefined'){
 initPwaInstallCapture()
}
