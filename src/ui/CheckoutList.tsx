import {useState} from 'react'
import {MapPin} from 'lucide-react'
import {MapPreview} from '../components/MapPreview'
import type {Log,ServiceType} from '../data/records'
import {checkoutTime,type CheckoutPoint} from '../lib/checkout'
import {toNepaliDigits} from '../lib/nepaliDates'
import {displayName,useApp,type Language} from './store'
import {words} from './strings'
import './checkout.css'

export interface CheckoutRow extends CheckoutPoint {
 id:string
 userId:string
 technician:string
 ward:number
 type:ServiceType
 detail?:string
 capturedAt?:string
}

export function CheckoutList({rows,lang}:{rows:CheckoutRow[];lang:Language}){
 const [technician,setTechnician]=useState('')
 const [selected,setSelected]=useState('')
 const [limit,setLimit]=useState(5)
 const ne=lang==='ne',t=words[lang]
 const technicians=new Map(rows.map(row=>[row.userId,row.technician]))
 const active=technicians.has(technician)?technician:''
 const visible=rows.filter(row=>!active||row.userId===active)
 return <section className="panel checkout-list">
  <div className="checkout-heading">
   <h2><MapPin size={21}/>{ne?'प्राविधिक चेकआउट':'Technician checkouts'}</h2>
   {technicians.size>0&&<select aria-label={t.technician} value={active} onChange={event=>{
    setTechnician(event.target.value);setLimit(5);setSelected('')
   }}>
    <option value="">{ne?'सबै प्राविधिक':'All technicians'}</option>
    {[...technicians].map(([id,name])=><option key={id} value={id}>{name}</option>)}
   </select>}
  </div>
  {!visible.length?<p>{ne?'अहिलेसम्म कुनै चेकआउट छैन।':'No checkouts yet.'}</p>:
   <small>{ne?'चेकआउट समय नेपाल समयअनुसार छ।':'Checkout times are shown in Nepal time.'}</small>}
  {visible.slice(0,limit).map(row=><article key={row.id}>
   <div className="checkout-summary">
    <div>
     <strong>{row.technician}</strong> · <time dateTime={row.checkedOutAt}>{checkoutTime(row.checkedOutAt,lang)}</time>
     <p>{t[row.type]} · {t.ward} {row.ward}{row.detail&&' · '+row.detail}</p>
     <small>{row.lat.toFixed(6)}, {row.lng.toFixed(6)} · ±{ne?toNepaliDigits(String(Math.ceil(row.accuracy))):Math.ceil(row.accuracy)} {ne?'मि.':'m'}</small>
     {row.capturedAt&&Math.abs(Date.parse(row.checkedOutAt)-Date.parse(row.capturedAt))>=60000&&
      <p><small>{ne?'उपकरणले स्थान लिएको समय':'Device GPS time'} · {checkoutTime(row.capturedAt,lang)}</small></p>}
    </div>
    <button className="secondary compact" type="button" aria-expanded={selected===row.id}
     onClick={()=>setSelected(selected===row.id?'':row.id)}>
     <MapPin size={16}/>{selected===row.id?(ne?'नक्सा लुकाउनुहोस्':'Hide map'):(ne?'नक्सामा हेर्नुहोस्':'View map')}
    </button>
   </div>
   {selected===row.id&&<MapPreview lat={row.lat} lng={row.lng}/>}
  </article>)}
  {visible.length>limit&&<button className="secondary" onClick={()=>setLimit(limit+10)}>{ne?'थप देखाउनुहोस्':'Show more'}</button>}
 </section>
}

export function LocalCheckouts(){
 const {state,lang,t}=useApp()
 const users=new Map(state.users.map(u=>[u.id,u]))
 const farmers=new Map(state.farmers.map(f=>[f.id,f]))
 const logIds=new Set(state.logs.map(l=>l.id))
 const linkedRequestIds=new Set(state.logs.map(l=>l.requestId).filter(Boolean))
 const logRows=state.logs.flatMap((log:Log):CheckoutRow[]=>{
  const {id,userId,lat,lng,accuracy,checkedOutAt,type}=log
  if(log.historical||!checkedOutAt||lat==null||lng==null||accuracy==null)return []
  const farmer=farmers.get(log.farmerId)
  return [{id,userId,lat,lng,accuracy,checkedOutAt,type,ward:farmer?.ward??0,
   technician:users.has(userId)?displayName(users.get(userId),lang):userId,
   detail:[displayName(farmer,lang),farmer?.tole,t(log.status)].filter(Boolean).join(' · ')}]
 })
 const requestRows=(state.technicianRequests||[]).flatMap((req):CheckoutRow[]=>{
  if(req.status!=='completed'||!req.completedAt||!req.completionLocation)return []
  if(linkedRequestIds.has(req.id)||(req.linkedLogId&&logIds.has(req.linkedLogId)))return []
  const userId=req.completedByUserId||req.acceptedByUserId||''
  const farmer=farmers.get(req.farmerId)
  const reqStatus=req.approvalStatus==='approved'?'approved':req.approvalStatus==='rejected'?'rejected':'pending'
  return [{
   id:'req-co-'+req.id,
   userId,
   lat:req.completionLocation.lat,
   lng:req.completionLocation.lng,
   accuracy:req.completionLocation.accuracy??0,
   checkedOutAt:req.completedAt,
   type:req.serviceType,
   ward:farmer?.ward??0,
   technician:users.has(userId)?displayName(users.get(userId),lang):(userId||'—'),
   detail:[displayName(farmer,lang),farmer?.tole,t(reqStatus)].filter(Boolean).join(' · ')
  }]
 })
 const rows=[...logRows,...requestRows].sort((a,b)=>b.checkedOutAt.localeCompare(a.checkedOutAt))
 return <CheckoutList rows={rows} lang={lang}/>
}
