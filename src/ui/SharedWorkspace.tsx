import React,{useEffect,useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {changes,versioned,withVisit,type Batch} from '../lib/workspaceChanges'
import {outbox,readWorkspace,sendBatch} from '../lib/sharedDatabase'
import {supabaseUrl} from '../lib/supabaseConfig'
import {Context,id,type State,type Store,type Language} from './store'
import {words} from './strings'
import {AdminVerification} from './AdminVerification'
import './shared.css'

type Props={client:SupabaseClient;actor:string;lang:Language;setLang:Store['setLang'];signOut:()=>void;children:React.ReactNode}

// Mounted only after profile verification. Never reads the demonstration workspace.
export function SharedWorkspace({client,actor,lang,setLang,signOut,children}:Props){
 const owner=supabaseUrl+'|'+actor
 const [state,show]=useState<State>()
 const current=useRef<State|undefined>(undefined)
 const [online,setOnline]=useState(navigator.onLine)
 const [busy,setBusy]=useState(true)
 const [pending,setPending]=useState(0)
 const [error,setError]=useState('')
 const [verify,setVerify]=useState(false)
 const failedKey=useRef<number|null>(null)
 const [notice,setNotice]=useState('')
 const [installEvent,setInstall]=useState<{prompt:()=>Promise<void>}|null>(null)
 const mounted=useRef(true),running=useRef(false),writing=useRef(0),generation=useRef(0)
 const wake=useRef(false),toast=useRef<number|undefined>(undefined)
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const t:Store['t']=key=>words[lang][key]
 function notify(message:string){
  clearTimeout(toast.current)
  setNotice(message)
  toast.current=window.setTimeout(()=>setNotice(''),3500)
 }
 const queue=()=>outbox.where('owner').equals(owner)
 const failure=tr('सिङ्क हुन सकेन। जडान, अनुमति र अभिलेख जाँच्नुहोस्।','Sync failed. Check your connection, permissions and records.')
 async function refresh(){
  if(!mounted.current)return
  if(running.current||writing.current){wake.current=true;return}
  running.current=true;setBusy(true)
  let sending:Batch|undefined
  try{
   let count=await queue().count()
   setPending(count)
   if(!navigator.onLine)return
   while(count&&mounted.current){
    const batch=await queue().first()
    if(!batch)break
    sending=batch
    await sendBatch(client,batch)
    await outbox.delete(batch.key!)
    sending=undefined
    failedKey.current=null
    count=await queue().count()
    setPending(count)
   }
   if(!mounted.current||writing.current)return
   const version=generation.current
   const snapshot=await readWorkspace(client,actor)
   if(!mounted.current||generation.current!==version)return
   current.current=snapshot;show(snapshot);setError('');setVerify(false)
  }catch(e){
   const code=(e as {code?:string}).code
   const message=(e as {message?:string}).message
   const detail=code==='P0001'&&message?message:code==='23505'?tr('दोहोरो अभिलेख।','Duplicate tag, reference or service.'):code
   failedKey.current=sending?.key??null
   setError([failure,detail,sending?Array.from(new Set(sending.commands.map(c=>c.kind))).join(', '):''].filter(Boolean).join(' '))
   if(code==='PT403')setVerify(true)
   if(code==='P0002'||code==='42501'||code==='PT403'){
    current.current=undefined;show(undefined)
   }
  }finally{
   running.current=false;setBusy(false)
   if(wake.current&&!writing.current){wake.current=false;void refresh()}
  }
 }
 useEffect(()=>{
  mounted.current=true
  const update=()=>{setOnline(navigator.onLine);void refresh()}
  const install=(e:Event)=>{e.preventDefault();setInstall(e as Event&{prompt:()=>Promise<void>})}
  const timer=window.setInterval(()=>{if(!document.hidden)void refresh()},30000)
  window.addEventListener('online',update);window.addEventListener('offline',update)
  window.addEventListener('beforeinstallprompt',install)
  void refresh()
  return ()=>{
   mounted.current=false;window.clearInterval(timer);clearTimeout(toast.current)
   window.removeEventListener('online',update);window.removeEventListener('offline',update)
   window.removeEventListener('beforeinstallprompt',install)
  }
 },[owner,lang])

 async function enqueue(update:React.SetStateAction<State>){
  if(!current.current||!mounted.current)return false
  writing.current++;generation.current++
  try{
   const before=current.current
   const next=typeof update==='function'?update(before):update
   const commands=changes(before,next)
   if(!commands.length)return true
   const batch:Batch={owner,actor,commands,operation:id(),offline:!navigator.onLine}
   const optimistic=versioned(next,batch)
   current.current=optimistic
   await outbox.add(batch)
   if(mounted.current){
    show(current.current)
    setPending(n=>n+1)
    notify(tr('सिङ्कका लागि राखियो।','Queued for sync.'))
   }
   return true
  }catch{
   current.current=undefined;show(undefined)
   setError(tr('सुरक्षित भएन। ब्राउजर भण्डारण जाँच्नुहोस्।','Could not queue changes. Check browser storage.'))
   return false
  }finally{
   writing.current--
   if(!writing.current)void refresh()
  }
 }
 async function discard(){
  if(running.current||writing.current||failedKey.current===null||!navigator.onLine)return
  if(!window.confirm(tr('असफल भएको पहिलो परिवर्तन समूह त्याग्ने हो? यो कार्य उल्टाउन सकिँदैन।','Discard the first failed submission, including any rows imported together? This cannot be undone.')))return
  await outbox.delete(failedKey.current)
  failedKey.current=null;current.current=undefined;show(undefined);void refresh()
 }
 const shared={signOut,refresh,busy,pending,error,discard}
 if(verify)return <AdminVerification client={client} lang={lang} verified={()=>{setVerify(false);void refresh()}} signOut={signOut}/>
 if(!state)return <main className="workspace-start"><section className="workspace-body auth-card">
  <h1>{t('brand')}</h1>
  <p role="status">{error||(online?tr('अभिलेख लोड हुँदैछ…','Loading records…'):tr('सुरु गर्न इन्टरनेट चाहिन्छ।','Reconnect to open your workspace.'))}</p>
  <div className="inline-actions"><button className="primary" disabled={busy} onClick={refresh}>{t('sync')}</button>
   {pending>0&&error&&failedKey.current!==null&&<button className="secondary" disabled={busy||!online} onClick={discard}>{tr('असफल परिवर्तन त्याग्नुहोस्','Discard failed submission')}</button>}
   <button className="secondary" onClick={signOut}>{t('logout')}</button></div>
 </section></main>
 const value:Store={state,setState:update=>{void enqueue(update)},saveVisit:(log,existing,linked,completion)=>
   enqueue(s=>withVisit(s,log,existing,linked,completion)),
  lang,setLang,t,online,activeUserId:actor,workspaceUsers:state.users,setActiveUserId:()=>{},
  install:async()=>{if(installEvent)await installEvent.prompt();else notify(t('installGuide'))},
  notice,notify,shared}
 return <Context.Provider value={value}>{children}</Context.Provider>
}
