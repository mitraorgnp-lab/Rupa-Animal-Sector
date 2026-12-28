import {useEffect,useState} from 'react'
import {X,ZoomIn} from 'lucide-react'
import {useApp} from './store'

// Only fetch private images while a technician edits or an administrator reviews.
export function ServicePhoto({value,zoomable=true}:{value:string;zoomable?:boolean}){
 const {shared,lang,t}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const [src,setSrc]=useState('')
 const [failed,setFailed]=useState(false)
 const [zoomed,setZoomed]=useState(false)
 const local=!shared||value.startsWith('data:image/webp;base64,')
 useEffect(()=>{
  if(local)return
  let active=true,url=''
  setSrc('');setFailed(false)
  async function download(){
   const {supabase}=await import('../lib/supabaseClient')
   const response=await supabase?.storage.from('service-photos').download(value)
   if(!active)return
   if(!response?.data){setFailed(true);return}
   url=URL.createObjectURL(response.data);setSrc(url)
  }
  void download().catch(()=>{if(active)setFailed(true)})
  return()=>{active=false;if(url)URL.revokeObjectURL(url)}
 },[value,local])
 useEffect(()=>{
  if(!zoomed)return
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setZoomed(false)}
  window.addEventListener('keydown',onKey)
  return()=>window.removeEventListener('keydown',onKey)
 },[zoomed])
 const resolved=local?value:src
 if(!local&&!src)return <small role="status">{failed?t('error'):'…'}</small>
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
