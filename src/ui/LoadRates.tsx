import {useState} from 'react'
import {Download} from 'lucide-react'
import {localDate,type ServiceType} from '../data/mockData'
import {useApp} from './store'

export function LoadRates(){
 const {lang,setState,notify}=useApp()
 const [busy,setBusy]=useState(false)
 async function load(){
  setBusy(true)
  try{
   const {loadGeneralRates}=await import('../lib/supabaseClient')
   const rows=await loadGeneralRates()
   const mapping:Partial<Record<string,ServiceType>>={ai:'ai',pd_check:'pd',vaccination:'vaccination',treatment:'treatment',other:'other'}
   const rates:Partial<Record<ServiceType,number>>={}
   for(const row of rows){
    const type=mapping[row.service_type]
    const amount=Number(row.rate_npr)
    if(type&&rates[type]===undefined&&row.effective_from<=localDate()&&Number.isFinite(amount)&&amount>=0)rates[type]=amount
   }
   if(!Object.keys(rates).length){notify(lang==='ne'?'लागू हुने दर भेटिएन।':'No applicable general rates found.');return}
   setState(s=>({...s,rates:{...s.rates,...rates}}))
   notify(lang==='ne'?'दरहरू स्थानीय रूपमा ल्याइयो।':'Rates loaded into this local workspace.')
  }catch{notify(lang==='ne'?'Supabase बाट दर ल्याउन सकिएन।':'Could not load Supabase rates.')}
  finally{setBusy(false)}
 }
 return <button className="secondary" disabled={busy} onClick={()=>void load()}><Download size={18}/>{lang==='ne'?'Supabase बाट दर ल्याउनुहोस्':'Load rates from Supabase'}</button>
}
