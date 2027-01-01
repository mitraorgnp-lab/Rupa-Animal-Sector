import {useEffect,useRef,useState} from 'react'
import {Download} from 'lucide-react'
import {
 detectInstallPlatform,
 hasNativeInstallPrompt,
 isStandaloneApp,
 subscribePwaInstall,
 triggerNativeInstallPrompt,
 waitForNativeInstallPrompt
} from '../lib/pwaInstall'

export function InstallAppButton({
 lang,
 className,
 floating=true,
 lifted=false
}:{
 lang:'en'|'ne'
 className?:string
 floating?:boolean
 lifted?:boolean
}){
 const [standalone,setStandalone]=useState(()=>isStandaloneApp())
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const timerRef=useRef<number|undefined>(undefined)

 useEffect(()=>subscribePwaInstall(()=>{
  setStandalone(isStandaloneApp())
 }),[])

 useEffect(()=>()=>{
  if(timerRef.current!==undefined)window.clearTimeout(timerRef.current)
 },[])

 if(standalone)return null

 const tr=(en:string,ne:string)=>lang==='ne'?ne:en

 function showNotice(msg:string){
  if(timerRef.current!==undefined)window.clearTimeout(timerRef.current)
  setNotice(msg)
  timerRef.current=window.setTimeout(()=>{
   setNotice('')
   timerRef.current=undefined
  },4500)
 }

 async function handleInstall(){
  if(busy)return
  let outcome:'accepted'|'dismissed'|'unavailable'='unavailable'
  if(hasNativeInstallPrompt()){
   // Call prompt() synchronously within the user gesture with no prior await.
   outcome=await triggerNativeInstallPrompt()
  }else{
   setBusy(true)
   try{
    const ready=await waitForNativeInstallPrompt(2500)
    if(ready)outcome=await triggerNativeInstallPrompt()
   }finally{
    setBusy(false)
   }
  }
  if(outcome==='accepted'){
   setStandalone(true)
   setNotice('')
   return
  }
  if(outcome==='dismissed'){
   setNotice('')
   return
  }
  const platform=detectInstallPlatform()
  if(platform==='ios'){
   showNotice(tr(
    'Tap Share, then Add to Home Screen to install.',
    'इन्स्टल गर्न सेयर थिचेर गृह स्क्रिनमा थप्नुहोस् छान्नुहोस्।'
   ))
  }else if(platform==='android'){
   showNotice(tr(
    'Open browser menu (⋮) and tap Install app, or check if already installed.',
    'ब्राउजर मेनु (⋮) खोलेर एप इन्स्टल थिच्नुहोस् वा पहिले नै इन्स्टल भएको जाँच्नुहोस्।'
   ))
  }else{
   showNotice(tr(
    'Use the browser address bar Install icon (⊕), or check if already installed.',
    'ब्राउजरको ठेगाना बारमा रहेको इन्स्टल आइकन (⊕) थिच्नुहोस् वा पहिले नै इन्स्टल भएको जाँच्नुहोस्।'
   ))
  }
 }

 const buttonClass=className||(floating?`floating-install-fab${lifted?' floating-install-fab-lifted':''}`:'portal-install-btn')

 return <>
  <button
   type="button"
   className={buttonClass}
   disabled={busy}
   onClick={()=>void handleInstall()}
   aria-label={tr('Install app','एप इन्स्टल')}
   title={tr('Install app on Windows or Mobile','कम्प्युटर वा मोबाइलमा एप इन्स्टल गर्नुहोस्')}
  >
   <Download size={17}/>
   <span>{tr('Install app','एप इन्स्टल')}</span>
  </button>
  {notice&&<div className="toast" role="status">{notice}</div>}
 </>
}
