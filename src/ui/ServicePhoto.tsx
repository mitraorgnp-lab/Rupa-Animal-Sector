import {useEffect,useState} from 'react'
import {useApp} from './store'

// Only fetch private images while a technician edits or an administrator reviews.
export function ServicePhoto({value}:{value:string}){
 const {shared,t}=useApp()
 const [src,setSrc]=useState('')
 const [failed,setFailed]=useState(false)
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
 if(!local&&!src)return <small role="status">{failed?t('error'):'…'}</small>
 return <img className="preview" src={local?value:src} alt={t('photo')}/>
}
