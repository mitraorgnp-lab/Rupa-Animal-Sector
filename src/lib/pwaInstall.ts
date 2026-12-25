interface BeforeInstallPromptEvent extends Event {
 prompt:()=>Promise<void>
 userChoice?:Promise<{outcome:'accepted'|'dismissed'}>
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

export function isStandaloneApp():boolean{
 if(typeof window==='undefined')return false
 if(installed)return true
 const standaloneMatch=typeof window.matchMedia==='function'&&window.matchMedia('(display-mode: standalone)').matches
 const iosStandalone=Boolean((navigator as Navigator&{standalone?:boolean}).standalone)
 return standaloneMatch||iosStandalone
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
