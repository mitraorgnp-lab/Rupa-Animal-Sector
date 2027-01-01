import {useEffect,useState} from 'react'
import {Bell,CalendarClock,Check,ClipboardPlus,MapPin,MessageCircle} from 'lucide-react'
import {localDate,wardLabel,type ServiceType} from '../data/records'
import {dueFollowUps,upcomingFollowUps,followUpKindLabels,followUpMessages,followUpChoices,type FollowUpChoice,type FollowUpKind} from '../lib/followUps'
import {formatBilingualDate} from '../lib/nepaliDates'
import {animalDisplayLabel} from '../lib/farmerLivestock'
import {captureCurrentLocation,geolocationErrorMessage} from '../lib/geolocation'
import {clampHouseRadius,createTechnicianRequest,formatCoordinates} from '../lib/technicianRequests'
import {useApp,displayName,id} from './store'

function serviceForFollowUp(kind:FollowUpKind):ServiceType{
 if(kind==='non_return')return 'pd'
 if(kind.startsWith('calving'))return 'treatment'
 return 'ai'
}

export function FollowUpInbox({farmerId}:{farmerId:string}){
 const {state,setState,activeUserId,lang,notify}=useApp()
 const [today,setToday]=useState(localDate)
 const [locatingEventId,setLocatingEventId]=useState<string|null>(null)
 const [error,setError]=useState('')
 useEffect(()=>{const timer=window.setInterval(()=>setToday(localDate()),60000);return()=>clearInterval(timer)},[])
 const events=dueFollowUps(state.logs.filter(l=>l.farmerId===farmerId),today,state.followUpResponses)
 const l=lang==='ne'?0:1
 const permittedRadius=clampHouseRadius(state.houseAreaRadiusMeters)

 async function respond(event:typeof events[number],choice:FollowUpChoice){
  setError('')
  if(choice==='request_technician'){
   if(locatingEventId)return
   setLocatingEventId(event.id)
   const captured=await captureCurrentLocation()
   setLocatingEventId(null)
   if(!captured.ok){
    setError(geolocationErrorMessage(captured.reason,lang))
    return
   }
   const existingPending=(state.technicianRequests||[]).find(r=>r.followUpEventId===event.id&&r.status==='pending')
   const created=existingPending
    ?{ok:true as const,request:{...existingPending,applicantLocation:captured.point,requestedAt:new Date().toISOString(),requestedDate:localDate(),permittedRadiusMeters:permittedRadius}}
    :createTechnicianRequest({
     farmerId:event.farmerId,
     requestedByUserId:activeUserId,
     serviceType:serviceForFollowUp(event.kind),
     animalTag:event.animalTag,
     notes:followUpMessages[event.kind][l],
     followUpEventId:event.id,
     requestedDate:localDate(),
     requestedAt:new Date().toISOString(),
     applicantLocation:captured.point,
     permittedRadiusMeters:permittedRadius
    },id)
   if(!created.ok){
    setError(l===0?'प्राविधिक बोलाउन जीपीएस स्थान आवश्यक छ।':'GPS location is required to request a technician.')
    return
   }
   setState(s=>({
    ...s,
    farmers:s.farmers.map(f=>f.id===farmerId?{...f,gpsLat:captured.point.lat,gpsLng:captured.point.lng}:f),
    technicianRequests:existingPending
     ?(s.technicianRequests||[]).map(r=>r.id===existingPending.id?created.request:r)
     :[created.request,...(s.technicianRequests||[])],
    followUpResponses:[
     ...(s.followUpResponses||[]).filter(r=>r.eventId!==event.id||r.choice!==choice),
     {
      eventId:event.id,
      logId:event.logId,
      farmerId:event.farmerId,
      technicianId:event.technicianId,
      choice,
      respondedAt:new Date().toISOString(),
      respondedOn:localDate(),
      requestId:created.request.id,
      applicantLat:captured.point.lat,
      applicantLng:captured.point.lng,
      applicantAccuracy:captured.point.accuracy
     }
    ],
    readFollowUps:[...new Set([...(s.readFollowUps||[]),event.id])]
   }))
   notify(l===0?'तपाईंको स्थानसहित प्राविधिक अनुरोध पठाइयो।':'Technician requested with your saved location.')
   return
  }

  setState(s=>({...s,
   followUpResponses:[...(s.followUpResponses||[]).filter(r=>r.eventId!==event.id||(r.choice!==choice&&!(['heat_seen','heat_not_seen'].includes(r.choice)&&['heat_seen','heat_not_seen'].includes(choice)))),{eventId:event.id,logId:event.logId,farmerId:event.farmerId,technicianId:event.technicianId,choice,respondedAt:new Date().toISOString(),respondedOn:localDate()}],
   readFollowUps:[...new Set([...(s.readFollowUps||[]),event.id])]
  }))
 }

 const read=(eventId:string)=>setState(s=>({...s,readFollowUps:[...new Set([...(s.readFollowUps||[]),eventId])]}))
 const unread=events.filter(e=>!state.readFollowUps?.includes(e.id)).length
 return <section id="farmer-notifications" className="panel follow-up-panel"><h2><Bell size={20}/> {l===0?'सूचना सूची':'Notifications'} {unread>0&&<span className="follow-up-count">{unread}</span>}</h2>
 {error&&<p className="reason" role="alert">{error}</p>}
 {!events.length&&<p>{l===0?'अहिलेसम्म कुनै सूचना छैन।':'No notifications yet.'}</p>}
 <div className="follow-up-list">{events.map(event=>{
  const responses=state.followUpResponses?.filter(r=>r.eventId===event.id)||[]
  const choices:FollowUpChoice[]=event.kind==='heat_check'||event.kind==='non_return'?['heat_seen','heat_not_seen','request_technician']:event.kind.startsWith('calving')?['calved','request_technician']:['request_technician']
  return <article className="follow-up-card" key={event.id}><div className="row-between"><small>{event.date} {event.animalTag?' · '+event.animalTag:''}</small>{!state.readFollowUps?.includes(event.id)&&<span className="follow-up-new">{l===0?'नयाँ':'New'}</span>}</div>
   <p>{followUpMessages[event.kind][l]}</p>
   <div aria-live="polite">{responses.map(r=><p key={r.choice}><Check size={16}/> {l===0?'जवाफ सुरक्षित भयो':'Response saved'} · {followUpChoices[r.choice][l]}{r.applicantLat!=null&&r.applicantLng!=null?` · ${formatCoordinates({lat:r.applicantLat,lng:r.applicantLng})}`:''}</p>)}</div>
   <div className="inline-actions">{choices.map(choice=><button key={choice} type="button" disabled={locatingEventId===event.id} aria-pressed={responses.some(r=>r.choice===choice)} className={responses.some(r=>r.choice===choice)?'primary compact':'secondary compact'} onClick={()=>void respond(event,choice)}>{choice==='request_technician'&&locatingEventId===event.id?(l===0?'स्थान लिइँदैछ…':'Locating…'):followUpChoices[choice][l]}</button>)}
   {!state.readFollowUps?.includes(event.id)&&<button className="text-button" onClick={()=>read(event.id)}>{l===0?'पढियो':'Mark read'}</button>}</div></article>
 })}</div><p className="chart-caption">{l===0?'सूचना अभिलेखका मितिबाट यस उपकरणमा देखिन्छ। प्राविधिक बोलाउँदा तपाईंको जीपीएस स्थान सुरक्षित हुन्छ।':'Notifications appear on this device from record dates. Requesting a technician saves your GPS location for visit verification.'}</p></section>
}

export function FollowUpResponses({technicianId}:{technicianId?:string}){
 const {state,lang}=useApp()
 const l=lang==='ne'?0:1
 const responses=(state.followUpResponses||[]).filter(r=>!technicianId||r.technicianId===technicianId).slice().sort((a,b)=>b.respondedAt.localeCompare(a.respondedAt))
 return <section className="panel follow-up-panel"><h2><MessageCircle size={20}/> {l===0?'किसानका जवाफ':'Farmer responses'}</h2>
 {!responses.length&&<p>{l===0?'अहिलेसम्म कुनै जवाफ छैन।':'No responses yet.'}</p>}
 <div className="follow-up-list">{responses.map(r=>{const farmer=state.farmers.find(f=>f.id===r.farmerId);const log=state.logs.find(x=>x.id===r.logId);const sp=log?.species;const speciesText=sp==='cow'||sp==='buffalo'||sp==='goat'||sp==='other'?animalDisplayLabel({species:sp,breed:log?.breed},lang):sp;return <article className="follow-up-card" key={r.eventId+':'+r.choice}><b>{displayName(farmer,lang)}</b><p>{r.respondedOn} · {followUpChoices[r.choice][l]}</p>{r.applicantLat!=null&&r.applicantLng!=null&&<p className="location-meta"><MapPin size={14}/> {formatCoordinates({lat:r.applicantLat,lng:r.applicantLng})}</p>}<small>{log?.animalTag||speciesText||'—'} · {l===0?'एआई':'AI'} {log?.date||'—'}</small></article>})}</div></section>
}

export interface FollowUpVisitPreset {
 farmerId?:string
 animalTag?:string
 type:ServiceType
 species?:string
}

export function UpcomingFollowUps({farmerId,technicianId,onStartVisit}:{farmerId?:string;technicianId?:string;onStartVisit?:(preset:FollowUpVisitPreset)=>void}){
 const {state,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const l=lang==='ne'?0:1
 const [daysAhead,setDaysAhead]=useState(14)
 const scopedLogs=state.logs.filter(log=>(!farmerId||log.farmerId===farmerId)&&(!technicianId||log.userId===technicianId))
 const events=upcomingFollowUps(scopedLogs,localDate(),daysAhead,state.followUpResponses)
 return <section className="panel follow-up-panel">
  <div className="row-between">
   <h2><CalendarClock size={20}/> {tr('आगामी एआई फलोअप तालिका','AI follow-up schedule')} {events.length>0&&<span className="follow-up-count">{events.length}</span>}</h2>
   <div className="chips">
    {[7,14,30].map(d=><button key={d} type="button" className={daysAhead===d?'chip chosen':'chip'} onClick={()=>setDaysAhead(d)}>{tr(`${d} दिन`,`${d}d`)}</button>)}
   </div>
  </div>
  {!events.length?<p>{tr(`आगामी ${daysAhead} दिनभित्र कुनै एआई फलोअप छैन।`,`No AI follow-ups due within the next ${daysAhead} days.`)}</p>:<div className="follow-up-list">
   {events.map(ev=>{
    const farmer=state.farmers.find(f=>f.id===ev.farmerId)
    const timing=ev.daysUntil<0
     ?tr(`${Math.abs(ev.daysUntil)} दिन ढिलो`,`${Math.abs(ev.daysUntil)}d overdue`)
     :ev.daysUntil===0?tr('आज','Today')
     :tr(`${ev.daysUntil} दिन बाँकी`,`In ${ev.daysUntil}d`)
    return <article className="follow-up-card" key={ev.id}>
     <div className="row-between">
      <b>{followUpKindLabels[ev.kind][l]}{ev.animalTag?` · ${ev.animalTag}`:''}</b>
      <span className={'status '+(ev.daysUntil<=0?'rejected':'pending')}>{timing}</span>
     </div>
     <p><small>{formatBilingualDate(ev.date,lang)}</small></p>
     {!farmerId&&farmer&&<p>
      <b>{displayName(farmer,lang)}</b> · {wardLabel(farmer.ward,lang)}
      {farmer.phone?<> · <a className="phone-link" href={`tel:${farmer.phone}`}>{farmer.phone}</a></>:null}
     </p>}
     {onStartVisit&&<div className="inline-actions">
      <button type="button" className="secondary compact" onClick={()=>onStartVisit({
       farmerId:ev.farmerId,
       animalTag:ev.animalTag,
       type:serviceForFollowUp(ev.kind),
       species:ev.species
      })}>
       <ClipboardPlus size={15}/> {ev.kind==='non_return'?tr('गर्भ परीक्षण दर्ता','Log PD check'):tr('फलोअप सेवा दर्ता','Log follow-up visit')}
      </button>
     </div>}
    </article>
   })}
  </div>}
 </section>
}
