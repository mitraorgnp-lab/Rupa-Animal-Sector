import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {Language} from './store'

export function AdminVerification({client,lang,verified,signOut}:{
 client:SupabaseClient;lang:Language;verified:()=>void;signOut:()=>void
}){
 const [factor,setFactor]=useState('')
 const [qr,setQr]=useState('')
 const [setup,setSetup]=useState(false)
 const [busy,setBusy]=useState(true)
 const [error,setError]=useState(false)
 const ne=lang==='ne'
 useEffect(()=>{
  let active=true
  client.auth.mfa.listFactors().then(({data,error})=>{
   if(!active)return
   if(error)setError(true)
   else if(data.totp.length)setFactor(data.totp[0].id)
   else setSetup(true)
   setBusy(false)
  }).catch(()=>{if(active){setError(true);setBusy(false)}})
  return()=>{active=false}
 },[client])
 async function enroll(){
  setError(false);setBusy(true)
  try{
   const {data,error}=await client.auth.mfa.enroll({factorType:'totp',issuer:'Rupa Livestock'})
   if(error)throw error
   setFactor(data.id);setQr(data.totp.qr_code);setSetup(false)
  }catch{setError(true)}finally{setBusy(false)}
 }
 async function check(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  const code=String(new FormData(event.currentTarget).get('code'))
  setError(false);setBusy(true)
  try{
   const {error}=await client.auth.mfa.challengeAndVerify({factorId:factor,code})
   if(error)throw error
   verified()
  }catch{setError(true)}finally{setBusy(false)}
 }
 return <main className="workspace-start"><section className="workspace-body auth-card">
  <h1>{ne?'प्रशासक प्रमाणीकरण':'Administrator verification'}</h1>
  {setup&&<button className="primary" disabled={busy} onClick={enroll}>{ne?'प्रमाणीकरण एप जोड्नुहोस्':'Connect authenticator app'}</button>}
  {qr&&<><p>{ne?'प्रमाणीकरण एपबाट यो कोड स्क्यान गर्नुहोस्।':'Scan this code with your authenticator app. Keep it private.'}</p><img src={qr} width="220" alt={ne?'प्रमाणीकरण क्यूआर कोड':'Authenticator QR'}/></>}
  {factor&&<form className="workspace-form" onSubmit={check}>
   <label>{ne?'६ अङ्कको कोड':'Six-digit authenticator code'}<input name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}"/></label>
   <button className="primary" disabled={busy}>{ne?'प्रमाणित गर्नुहोस्':'Verify'}</button>
  </form>}
  {error&&<p role="alert" className="workspace-error">{ne?'प्रमाणीकरण असफल भयो।':'Could not verify. Retry or contact the project owner.'}</p>}
  <button className="secondary" onClick={signOut}>{ne?'लगआउट':'Sign out'}</button>
 </section></main>
}
