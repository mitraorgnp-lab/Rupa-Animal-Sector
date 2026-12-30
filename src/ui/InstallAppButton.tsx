import {useEffect,useState} from 'react'
import {Download,X} from 'lucide-react'
import {
 detectInstallPlatform,
 hasNativeInstallPrompt,
 isStandaloneApp,
 subscribePwaInstall,
 triggerNativeInstallPrompt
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
 const [canPrompt,setCanPrompt]=useState(()=>hasNativeInstallPrompt())
 const [guideOpen,setGuideOpen]=useState(false)

 useEffect(()=>subscribePwaInstall(()=>{
  setStandalone(isStandaloneApp())
  setCanPrompt(hasNativeInstallPrompt())
 }),[])

 useEffect(()=>{
  if(!guideOpen)return
  const onKey=(e:KeyboardEvent)=>{
   if(e.key==='Escape')setGuideOpen(false)
  }
  window.addEventListener('keydown',onKey)
  return()=>window.removeEventListener('keydown',onKey)
 },[guideOpen])

 if(standalone)return null

 const tr=(en:string,ne:string)=>lang==='ne'?ne:en

 async function handleInstall(){
  const outcome=await triggerNativeInstallPrompt()
  if(outcome==='accepted'){
   setStandalone(true)
   setCanPrompt(false)
   setGuideOpen(false)
   return
  }
  if(outcome==='unavailable'){
   setGuideOpen(true)
  }
 }

 const platform=guideOpen?detectInstallPlatform():'desktop'
 const modalTitle=tr('Install App (Windows / Mobile)','एप इन्स्टल गर्नुहोस् (Windows / मोबाइल)')
 const buttonClass=className||(floating?`floating-install-fab${lifted?' floating-install-fab-lifted':''}`:'portal-install-btn')

 return <>
  <button
   type="button"
   className={buttonClass}
   onClick={()=>void handleInstall()}
   aria-label={tr('Install app','एप इन्स्टल')}
   title={tr('Install app on Windows or Mobile','कम्प्युटर वा मोबाइलमा एप इन्स्टल गर्नुहोस्')}
  >
   <Download size={17}/>
   <span>{tr('Install app','एप इन्स्टल')}</span>
  </button>

  {guideOpen&&<div
   className="backdrop"
   onMouseDown={()=>setGuideOpen(false)}
  >
   <section
    className="modal"
    role="dialog"
    aria-modal="true"
    aria-label={modalTitle}
    onMouseDown={e=>e.stopPropagation()}
   >
    <div className="modal-head">
     <h2>{modalTitle}</h2>
     <button
      type="button"
      className="icon-button"
      aria-label={tr('Close','बन्द गर्नुहोस्')}
      onClick={()=>setGuideOpen(false)}
     >
      <X/>
     </button>
    </div>
    <div className="detail-list">
     {platform==='ios'
      ?<p>{tr('On iPhone or iPad, tap Share in Safari, then choose "Add to Home Screen".','iPhone वा iPad मा Safari को Share थिचेर "Add to Home Screen" छान्नुहोस्।')}</p>
      :platform==='android'
      ?<p>{tr('In Android Chrome, open the top-right ⋮ menu and tap "Install app" or "Add to Home screen".','Android Chrome मा माथि दायाँपट्टिको ⋮ मेनु खोलेर "Install app" वा "Add to Home screen" थिच्नुहोस्।')}</p>
      :<>
       <p><b>{tr('How to install on Windows (Chrome / Microsoft Edge):','Windows (Chrome / Microsoft Edge) मा एप इन्स्टल गर्ने तरिका:')}</b></p>
       <p>1. {tr('Click the Install icon (computer / ⊕ icon) on the right side of the browser address bar.','ब्राउजरको माथि एड्रेस बारको दायाँ छेउमा देखिने Install आइकन (⊕ / कम्प्युटर आइकन) थिच्नुहोस्।')}</p>
       <p>2. {tr('Or open the top-right browser menu (⋮ in Chrome / ⋯ in Edge) → Apps / Cast, save, and share → "Install Rupa Livestock Services".','वा माथि दायाँपट्टिको मेनु (⋮ Chrome / ⋯ Edge) → Apps / Cast, save, and share → "Install Rupa Livestock Services" छान्नुहोस्।')}</p>
       <p><small>{tr('Once installed, it appears in your Windows Start Menu and Desktop as a standalone desktop app.','इन्स्टल भएपछि डेस्कटप र Start Menu मा सिधै खोल्ने एप आइकन बन्नेछ।')}</small></p>
      </>}
     {canPrompt&&<button type="button" className="primary" onClick={()=>{setGuideOpen(false);void handleInstall()}}>
      <Download size={17}/> {tr('Install app','एप इन्स्टल')}
     </button>}
     <button type="button" className="secondary" onClick={()=>setGuideOpen(false)}>
      {tr('Close','बन्द गर्नुहोस्')}
     </button>
    </div>
   </section>
  </div>}
 </>
}
