import {useState} from 'react'
import {Database} from 'lucide-react'
import {useApp} from './store'

export function ConnectionCheck(){
 const {lang,notify}=useApp()
 const [busy,setBusy]=useState(false)
 async function check(){
  setBusy(true)
  try{
   const {checkProjectConnection}=await import('../lib/supabaseClient')
   const result=await checkProjectConnection()
   const messages=lang==='ne'
    ? {unconfigured:'Supाबेस परियोजना सेट गरिएको छैन।',reachable:'Supabase तालिका उपलब्ध छ।',unavailable:'Supabase तालिका उपलब्ध छैन।'}
    : {unconfigured:'Supabase project is not configured.',reachable:'Supabase table is reachable.',unavailable:'Supabase table is unavailable.'}
   notify(messages[result])
  }catch{notify(lang==='ne'?'जाँच हुन सकेन।':'Connection check failed.')}
  finally{setBusy(false)}
 }
 return <button className="secondary" disabled={busy} onClick={()=>void check()}><Database size={18}/>{lang==='ne'?'Supabase जडान जाँच्नुहोस्':'Check Supabase connection'}</button>
}
