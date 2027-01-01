import {useEffect,useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {MapPin} from 'lucide-react'
import {serviceTypes,type ServiceType} from '../data/records'
import {captureCheckout,checkoutError,checkoutTime} from '../lib/checkout'
import {CheckoutList,type CheckoutRow} from './CheckoutList'
import type {Language} from './store'
import {words} from './strings'

type Props={client:SupabaseClient;lang:Language}
type Submission={id:string;service_type:string;ward_no:number;gps_lat:number;gps_lng:number;gps_accuracy_m:number;gps_captured_at:string}

export function SharedCheckoutForm({client,lang,wards,userId}:Props&{wards:number[];userId:string}){
 const ne=lang==='ne',t=words[lang]
 const [ward,setWard]=useState(wards.length===1?String(wards[0]):'')
 const [service,setService]=useState<ServiceType|''>('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [confirmed,setConfirmed]=useState('')
 const [pending,setPending]=useState<Submission|null>(null)
 const mounted=useRef(true)
 const sending=useRef(false)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])

 async function submit(event:React.FormEvent){
  event.preventDefault()
  if(sending.current||!service||!wards.includes(Number(ward)))return
  sending.current=true
  setBusy(true);setError('');setConfirmed('')
  try{
   let row=pending
   if(!row){
    const point=await captureCheckout(navigator.geolocation).catch(()=>null)
    if(!point){setError(checkoutError(lang));return}
    if(!mounted.current)return
    row={id:crypto.randomUUID(),ward_no:Number(ward),service_type:service==='pd'?'pd_check':service,
     gps_lat:point.lat,gps_lng:point.lng,gps_accuracy_m:point.accuracy,gps_captured_at:point.checkedOutAt}
    setPending(row)
   }
   const session=await client.auth.getSession()
   if(!mounted.current)return
   if(session.data.session?.user.id!==userId)throw new Error('session changed')
   const table=client.from('technician_checkouts')
   const result=await table.insert(row).select('checked_out_at').single()
   // If a response was lost, retry the same ID and verify the original receipt.
   const receipt=result.error?.code==='23505'
    ?await table.select('checked_out_at').eq('id',row.id).eq('technician_id',userId).single()
    :result
   if(receipt.error||!receipt.data)throw new Error('unconfirmed')
   setConfirmed(receipt.data.checked_out_at);setPending(null);setService('')
  }catch{
   setError(ne?'चेकआउट पुष्टि भएन। जडान र सेटअप जाँचेर फेरि पठाउनुहोस्।':'Checkout unconfirmed. Check your connection and database setup, then retry sending.')
  }finally{sending.current=false;setBusy(false)}
 }

 return <form className="workspace-form" onSubmit={submit}>
  <h2>{ne?'सेवा सम्पन्न भएपछि चेकआउट':'Check out after a service'}</h2>
  <label>{t.ward}<select required value={ward} disabled={busy||!!pending} onChange={event=>setWard(event.target.value)}>
   <option value="">{t.select}</option>
   {wards.map(n=><option key={n} value={n}>{t.ward} {n}</option>)}
  </select></label>
  <label>{t.service}<select required value={service} disabled={busy||!!pending} onChange={event=>{setService(event.target.value as ServiceType);setConfirmed('')}}>
   <option value="">{t.select}</option>
   {serviceTypes.map(k=><option key={k} value={k}>{t[k]}</option>)}
  </select></label>
  <p className="checkout-note"><MapPin size={20}/>{ne?
   'चेकआउट गर्दा तपाईंको नाम, सेवा, वडा, हालको जीपीएस स्थान, शुद्धता र समय प्रशासनलाई पठाइन्छ।':
   'Checkout shares your name, service, ward, current GPS location, accuracy and time with administration.'}</p>
  {!wards.length&&<p role="alert">{ne?'प्रशासनसँग वडा तोक्न अनुरोध गर्नुहोस्।':'Ask administration to assign your wards.'}</p>}
  {error&&<p className="workspace-error" role="alert">{error}</p>}
  {confirmed&&<p className="workspace-success" role="status">{ne?'प्रशासनलाई चेकआउट पठाइयो।':'Checkout sent to administration.'} {checkoutTime(confirmed,lang)}</p>}
  <button className="primary" disabled={busy||!wards.length}>
   {busy?(ne?'चेकआउट हुँदैछ…':'Checking out…'):pending?(ne?'फेरि पठाउनुहोस्':'Retry sending'):(ne?'चेकआउट गर्नुहोस्':'Check out')}
  </button>
  {pending&&!busy&&<button type="button" className="secondary" onClick={()=>{setPending(null);setError('')}}>{t.cancel}</button>}
 </form>
}

export function SharedCheckoutHistory({client,lang}:Props){
 const [rows,setRows]=useState<CheckoutRow[]>([])
 const [failed,setFailed]=useState(false)
 const [busy,setBusy]=useState(true)
 const [refresh,setRefresh]=useState(0)
 useEffect(()=>{
  let active=true
  let timer:number
  async function load(){
   try{
    const {data,error}=await client.from('technician_checkouts')
     .select('id,technician_id,ward_no,service_type,gps_lat,gps_lng,gps_accuracy_m,gps_captured_at,checked_out_at,technician:profiles!technician_id(full_name,full_name_ne)')
     .order('checked_out_at',{ascending:false}).limit(100)
    if(!active)return
    if(error)throw error
    setRows(data.map(row=>{
     const profile=Array.isArray(row.technician)?row.technician[0]:row.technician
     return {id:row.id,userId:row.technician_id,ward:row.ward_no,
      technician:(lang==='ne'&&profile?.full_name_ne)||profile?.full_name||row.technician_id,
      type:row.service_type==='pd_check'?'pd':row.service_type,
      lat:row.gps_lat,lng:row.gps_lng,accuracy:row.gps_accuracy_m,capturedAt:row.gps_captured_at,checkedOutAt:row.checked_out_at}
    }))
    setFailed(false)
   }catch{if(active){setFailed(true);setRows([])}}
   finally{if(active){setBusy(false);timer=window.setTimeout(load,30000)}}
  }
  void load()
  return()=>{active=false;clearTimeout(timer)}
 },[client,lang,refresh])
 const ne=lang==='ne'
 return <>
  <p>{ne?'पछिल्ला १०० चेकआउट हरेक ३० सेकेन्डमा अद्यावधिक हुन्छन्।':'The latest 100 checkouts refresh every 30 seconds.'}</p>
  {failed?<p role="alert" className="workspace-error">{ne?'चेकआउट लोड भएन। जडान र सेटअप जाँच्नुहोस्।':'Could not load checkouts. Check the connection and database setup.'}</p>:
   !busy&&<CheckoutList rows={rows} lang={lang}/>}
  <button className="secondary" disabled={busy} onClick={()=>{setBusy(true);setRefresh(n=>n+1)}}>{busy?(ne?'लोड हुँदैछ…':'Loading…'):(ne?'अद्यावधिक गर्नुहोस्':'Refresh')}</button>
 </>
}
