import {useEffect,useState} from 'react'
import {RefreshCw,X,ZoomIn} from 'lucide-react'
import {useApp} from './store'

// Only fetch private images while a technician edits or an administrator reviews.
export function ServicePhoto({value,zoomable=true}:{value:string;zoomable?:boolean}){
 const {shared,lang,t,client}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [src,setSrc]=useState('')
 const [failed,setFailed]=useState(false)
 const [errorDetail,setErrorDetail]=useState('')
 const [attempt,setAttempt]=useState(0)
 const [zoomed,setZoomed]=useState(false)
 const local=!shared||value.startsWith('data:image/webp;base64,')

 useEffect(()=>{
  if(local)return
  let active=true,objectUrl=''
  setSrc('')
  setFailed(false)
  setErrorDetail('')
  async function load(){
   const activeClient=client||(await import('../lib/supabaseClient')).supabase
   if(!activeClient){
    if(active){setFailed(true);setErrorDetail('No active session')}
    return
   }
   const response=await activeClient.storage.from('service-photos').download(value)
   if(!active)return
   if(response.data){
    objectUrl=URL.createObjectURL(response.data)
    setSrc(objectUrl)
    return
   }
   const signed=await activeClient.storage.from('service-photos').createSignedUrl(value,300)
   if(!active)return
   if(signed.data?.signedUrl){
    setSrc(signed.data.signedUrl)
    return
   }
   setFailed(true)
   setErrorDetail(response.error?.message||signed.error?.message||'')
  }
  void load().catch((err:unknown)=>{
   if(!active)return
   setFailed(true)
   setErrorDetail(err instanceof Error?err.message:'')
  })
  return()=>{
   active=false
   if(objectUrl)URL.revokeObjectURL(objectUrl)
  }
 },[value,local,client,attempt])

 useEffect(()=>{
  if(!zoomed)return
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setZoomed(false)}
  window.addEventListener('keydown',onKey)
  return()=>window.removeEventListener('keydown',onKey)
 },[zoomed])

 const resolved=local?value:src
 if(!local&&!src){
  if(failed){
   return <div className="inline-actions" role="status" style={{margin:0}}>
    <small style={{color:'#b42318'}}>
     {tr('तस्बिर लोड हुन सकेन।','Unable to load photo.')}{errorDetail?` (${errorDetail})`:''}
    </small>
    <button
     type="button"
     className="secondary compact"
     onClick={()=>setAttempt(a=>a+1)}
    >
     <RefreshCw size={13}/> {tr('फेरि प्रयास','Retry')}
    </button>
   </div>
  }
  return <small role="status">{tr('तस्बिर खुल्दैछ…','Loading photo…')}</small>
 }
 if(!zoomable)return <img className="preview" src={resolved} alt={t('photo')}/>
 return <>
  <button
   type="button"
   className="photo-zoom-trigger"
   onClick={()=>setZoomed(true)}
   aria-label={tr('तस्बिर ठूलो बनाएर हेर्नुहोस्','Zoom photo to inspect details')}
   title={tr('ठूलो हेर्न क्लिक गर्नुहोस्','Click to zoom')}
  >
   <img className="preview" src={resolved} alt={t('photo')}/>
   <span className="photo-zoom-hint"><ZoomIn size={13}/> {tr('ठूलो हेर्न क्लिक गर्नुहोस्','Click to zoom')}</span>
  </button>
  {zoomed&&<div
   className="photo-lightbox-backdrop"
   role="dialog"
   aria-modal="true"
   aria-label={tr('प्रमाण तस्बिर ठूलो दृश्य','Zoomed proof photo')}
   onClick={()=>setZoomed(false)}
  >
   <button
    type="button"
    className="photo-lightbox-close"
    onClick={()=>setZoomed(false)}
    aria-label={tr('बन्द गर्नुहोस्','Close')}
   >
    <X size={20}/>
   </button>
   <img
    className="photo-lightbox-img"
    src={resolved}
    alt={t('photo')}
    onClick={e=>e.stopPropagation()}
   />
  </div>}
 </>
}
