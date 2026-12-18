import {useEffect,useState} from 'react'
import {Bell,Check,MessageCircle} from 'lucide-react'
import {localDate} from '../data/records'
import {dueFollowUps,followUpMessages,followUpChoices,type FollowUpChoice} from '../lib/followUps'
import {useApp,displayName} from './store'

export function FollowUpInbox({farmerId}:{farmerId:string}){
 const {state,setState,lang}=useApp()
 const [today,setToday]=useState(localDate)
 useEffect(()=>{const timer=window.setInterval(()=>setToday(localDate()),60000);return()=>clearInterval(timer)},[])
 const events=dueFollowUps(state.logs.filter(l=>l.farmerId===farmerId),today,state.followUpResponses)
 const l=lang==='ne'?0:1
 const respond=(event:typeof events[number],choice:FollowUpChoice)=>setState(s=>({...s,
  followUpResponses:[...(s.followUpResponses||[]).filter(r=>r.eventId!==event.id||(r.choice!==choice&&!(['heat_seen','heat_not_seen'].includes(r.choice)&&['heat_seen','heat_not_seen'].includes(choice)))),{eventId:event.id,logId:event.logId,farmerId:event.farmerId,technicianId:event.technicianId,choice,respondedAt:new Date().toISOString(),respondedOn:localDate()}],
  readFollowUps:[...new Set([...(s.readFollowUps||[]),event.id])]
 }))
 const read=(eventId:string)=>setState(s=>({...s,readFollowUps:[...new Set([...(s.readFollowUps||[]),eventId])]}))
 const unread=events.filter(e=>!state.readFollowUps?.includes(e.id)).length
 return <section id="farmer-notifications" className="panel follow-up-panel"><h2><Bell size={20}/> {l===0?'सूचना सूची':'Notifications'} {unread>0&&<span className="follow-up-count">{unread}</span>}</h2>
 {!events.length&&<p>{l===0?'अहिलेसम्म कुनै सूचना छैन।':'No notifications yet.'}</p>}
 <div className="follow-up-list">{events.map(event=>{
  const responses=state.followUpResponses?.filter(r=>r.eventId===event.id)||[]
  const choices:FollowUpChoice[]=event.kind==='heat_check'||event.kind==='non_return'?['heat_seen','heat_not_seen','request_technician']:event.kind.startsWith('calving')?['calved','request_technician']:['request_technician']
  return <article className="follow-up-card" key={event.id}><div className="row-between"><small>{event.date} {event.animalTag?' · '+event.animalTag:''}</small>{!state.readFollowUps?.includes(event.id)&&<span className="follow-up-new">{l===0?'नयाँ':'New'}</span>}</div>
   <p>{followUpMessages[event.kind][l]}</p>
   <div aria-live="polite">{responses.map(r=><p key={r.choice}><Check size={16}/> {l===0?'जवाफ सुरक्षित भयो':'Response saved'} · {followUpChoices[r.choice][l]}</p>)}</div>
   <div className="inline-actions">{choices.map(choice=><button key={choice} type="button" aria-pressed={responses.some(r=>r.choice===choice)} className={responses.some(r=>r.choice===choice)?'primary compact':'secondary compact'} onClick={()=>respond(event,choice)}>{followUpChoices[choice][l]}</button>)}
   {!state.readFollowUps?.includes(event.id)&&<button className="text-button" onClick={()=>read(event.id)}>{l===0?'पढियो':'Mark read'}</button>}</div></article>
 })}</div><p className="chart-caption">{l===0?'सूचना अभिलेखका मितिबाट यस उपकरणमा देखिन्छ। गर्भ पुष्टि प्राविधिकबाट गराउनुहोस्।':'Notifications appear on this device from record dates. Ask a technician to confirm pregnancy.'}</p></section>
}

export function FollowUpResponses({technicianId}:{technicianId?:string}){
 const {state,lang}=useApp()
 const l=lang==='ne'?0:1
 const responses=(state.followUpResponses||[]).filter(r=>!technicianId||r.technicianId===technicianId).slice().sort((a,b)=>b.respondedAt.localeCompare(a.respondedAt))
 return <section className="panel follow-up-panel"><h2><MessageCircle size={20}/> {l===0?'किसानका जवाफ':'Farmer responses'}</h2>
 {!responses.length&&<p>{l===0?'अहिलेसम्म कुनै जवाफ छैन।':'No responses yet.'}</p>}
 <div className="follow-up-list">{responses.map(r=>{const farmer=state.farmers.find(f=>f.id===r.farmerId);const log=state.logs.find(x=>x.id===r.logId);return <article className="follow-up-card" key={r.eventId+':'+r.choice}><b>{displayName(farmer,lang)}</b><p>{r.respondedOn} · {followUpChoices[r.choice][l]}</p><small>{log?.animalTag||log?.species||'—'} · AI {log?.date||'—'}</small></article>})}</div></section>
}
