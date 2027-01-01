import {useEffect,useRef,useState} from 'react'
import {MapPin,Radio} from 'lucide-react'
import {readVisits,publishVisit,removeVisit,type LiveVisit} from '../lib/liveVisits'
import {feedbackLabel,type ServiceType} from '../data/records'
import {useApp,displayName,id} from './store'
import {MapPreview} from '../components/MapPreview'
export function useVisitTracker(farmerId:string,type:ServiceType,userId:string,feedback:string){
 const {notify,lang}=useApp()
 const [sharing,setSharing]=useState(false)
 const [point,setPoint]=useState<{lat:number;lng:number;accuracy:number}|null>(null)
 const visitRef=useRef<string|null>(null)
 const feedbackRef=useRef(feedback)
 feedbackRef.current=feedback
 useEffect(()=>{
  if(!sharing||!farmerId||!navigator.geolocation)return
  const visitId=id()
  visitRef.current=visitId
  let active=true
  const send=(p:typeof point)=>publishVisit({id:visitId,farmerId,userId,type,feedback:feedbackRef.current,lat:p?.lat??null,lng:p?.lng??null,accuracy:p?.accuracy??null,updated:Date.now()})
  send(null)
  let last:typeof point=null
  const watch=navigator.geolocation.watchPosition(p=>{
   if(!active)return
   last={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy}
   setPoint(last);send(last)
  },()=>{if(!active)return;notify(lang==='ne'?'जीपीएस अनुमति वा स्थान उपलब्ध छैन।':'GPS permission or location unavailable.');setSharing(false)},{enableHighAccuracy:true,maximumAge:10000,timeout:20000})
  const heartbeat=window.setInterval(()=>send(last),15000)
  const cleanup=()=>removeVisit(visitId)
  window.addEventListener('pagehide',cleanup)
  return()=>{active=false;visitRef.current=null;navigator.geolocation.clearWatch(watch);clearInterval(heartbeat);window.removeEventListener('pagehide',cleanup);cleanup()}
 // Tracking restarts when the selected visit changes.
 },[sharing,farmerId,type,userId])
 useEffect(()=>{
  if(sharing&&visitRef.current)publishVisit({id:visitRef.current,farmerId,userId,type,feedback,lat:point?.lat??null,lng:point?.lng??null,accuracy:point?.accuracy??null,updated:Date.now()})
 },[sharing,farmerId,type,userId,feedback,point])
 function start(){if(!farmerId||!navigator.geolocation){notify(lang==='ne'?'किसान र जीपीएस आवश्यक छन्।':'Select a farmer and use a GPS-capable device.');return}setPoint(null);setSharing(true)}
 function stop(){setSharing(false)}
 return {sharing,point,start,stop}
}
export function LiveVisits(){
 const {state,t,lang}=useApp()
 const [visits,setVisits]=useState<LiveVisit[]>(readVisits)
 const [selected,setSelected]=useState('')
 useEffect(()=>{
  const refresh=()=>setVisits(readVisits())
  window.addEventListener('storage',refresh);window.addEventListener('rupa-live-update',refresh)
  const timer=window.setInterval(refresh,10000)
  return()=>{clearInterval(timer);window.removeEventListener('storage',refresh);window.removeEventListener('rupa-live-update',refresh)}
 },[])
 const chosen=visits.find(v=>v.id===selected)
 return <section className="panel"><h2><Radio size={19}/> {lang==='ne'?'चालु भ्रमण':'Live visits'}</h2>
 <p className="chart-caption">{lang==='ne'?'यस ब्राउजरका ट्याबबीच मात्र देखिन्छ।':'Visible across tabs in this browser only.'}</p>
 {visits.length?visits.map(v=><button className="secondary full" key={v.id} onClick={()=>setSelected(v.id)}><MapPin size={17}/>{displayName(state.farmers.find(f=>f.id===v.farmerId),lang)} · {t(v.type)}</button>):<p>{lang==='ne'?'चालु भ्रमण छैन।':'No active visits.'}</p>}
 {chosen&&<p>{lang==='ne'?'प्राविधिक':'Technician'} · {displayName(state.users.find(u=>u.id===chosen.userId),lang)}</p>}
 {chosen?.feedback&&<p>{feedbackLabel(chosen.feedback,lang)}</p>}{chosen&&chosen.lat!==null&&chosen.lng!==null&&<MapPreview lat={chosen.lat} lng={chosen.lng}/>}</section>
}
