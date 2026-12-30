import React,{useEffect,useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {changes,versioned,withVisit,type Batch} from '../lib/workspaceChanges'
import {clearOwnerSnapshot,listQueuedBatches,loadSnapshot,outbox,readWorkspace,saveSnapshot,sendBatch} from '../lib/sharedDatabase'
import {supabaseUrl} from '../lib/supabaseConfig'
import {initPwaInstallCapture,triggerNativeInstallPrompt} from '../lib/pwaInstall'
import {normalizeNoticeRow,type AppNotice} from '../lib/notices'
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
 const [queuedBatches,setQueuedBatches]=useState<Batch[]>([])
 const [lastSyncedAt,setLastSyncedAt]=useState<string|null>(null)
 const [error,setError]=useState('')
 const [verify,setVerify]=useState(false)
 const failedKey=useRef<number|null>(null)
 const liveChannel=useRef<ReturnType<SupabaseClient['channel']>|null>(null)
 const [notice,setNotice]=useState('')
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

 async function syncQueueCounts(){
  const batches=await listQueuedBatches(owner)
  if(!mounted.current)return batches.length
  setQueuedBatches(batches)
  setPending(batches.length)
  return batches.length
 }

 async function hydrateFromCache(){
  if(current.current)return
  const cached=await loadSnapshot(owner)
  if(!mounted.current||current.current)return
  if(cached?.state){
   current.current=cached.state
   show(cached.state)
   if(cached.lastSyncedAt)setLastSyncedAt(cached.lastSyncedAt)
  }
 }

 function notifyPeers(){
  try{
   void liveChannel.current?.send({type:'broadcast',event:'changed',payload:{ts:Date.now(),actor}})
  }catch{/* Realtime broadcast is best-effort; polling fallback still runs. */}
 }

 function broadcastNotice(item:AppNotice){
  try{
   void liveChannel.current?.send({type:'broadcast',event:'notice',payload:item})
  }catch{/* Realtime broadcast is best-effort; polling fallback still runs. */}
 }

 async function refresh(){
  if(!mounted.current)return
  if(running.current||writing.current){wake.current=true;return}
  running.current=true;setBusy(true)
  let sending:Batch|undefined
  let sentAny=false
  try{
   await hydrateFromCache()
   let count=await syncQueueCounts()
   if(!navigator.onLine)return
   while(count&&mounted.current){
    const batch=await queue().first()
    if(!batch)break
    sending=batch
    await sendBatch(client,batch)
    await outbox.delete(batch.key!)
    sentAny=true
    sending=undefined
    failedKey.current=null
    count=await syncQueueCounts()
   }
   if(sentAny)notifyPeers()
   if(!mounted.current||writing.current)return
   const version=generation.current
   const snapshot=await readWorkspace(client,actor)
   if(!mounted.current||generation.current!==version)return
   const syncedAt=new Date().toISOString()
   current.current=snapshot;show(snapshot);setLastSyncedAt(syncedAt);setError('');setVerify(false)
   await saveSnapshot(owner,snapshot,{lastSyncedAt:syncedAt})
  }catch(e){
   const code=(e as {code?:string}).code
   const message=(e as {message?:string}).message
   const detail=code==='P0001'&&message?message:code==='23505'?tr('दोहोरो अभिलेख।','Duplicate tag, reference or service.'):code
   failedKey.current=sending?.key??null
   setError([failure,detail,sending?Array.from(new Set(sending.commands.map(c=>c.kind))).join(', '):''].filter(Boolean).join(' '))
   if(code==='P0002'||code==='42501'||code==='PT403'){
    current.current=undefined;show(undefined)
    await clearOwnerSnapshot(owner)
    const {data:role,error:denied}=await client.rpc('verified_role')
    if(!mounted.current)return
    if(!denied&&!role)signOut()
    else if(code==='PT403'&&role==='admin')setVerify(true)
   }
  }finally{
   running.current=false;setBusy(false)
   if(wake.current&&!writing.current){wake.current=false;void refresh()}
  }
 }

 useEffect(()=>{
  mounted.current=true
  initPwaInstallCapture()
  const update=()=>{setOnline(navigator.onLine);void refresh()}
  const onVisible=()=>{if(!document.hidden&&navigator.onLine)void refresh()}
  const timer=window.setInterval(()=>{if(!document.hidden&&navigator.onLine)void refresh()},6000)
  const bgTimer=window.setInterval(()=>{if(document.hidden&&navigator.onLine)void refresh()},25000)
  const channel=client
   .channel('rupa-workspace-sync',{config:{broadcast:{self:false}}})
   .on('broadcast',{event:'changed'},()=>{
    if(mounted.current&&navigator.onLine)void refresh()
   })
   .on('broadcast',{event:'notice'},({payload})=>{
    const normalized=normalizeNoticeRow(payload)
    if(mounted.current&&normalized){
     window.dispatchEvent(new CustomEvent<AppNotice>('rupa-live-notice',{detail:normalized}))
    }
   })
  liveChannel.current=channel
  channel.subscribe()
  window.addEventListener('online',update);window.addEventListener('offline',update)
  document.addEventListener('visibilitychange',onVisible)
  void refresh()
  return ()=>{
   mounted.current=false;window.clearInterval(timer);window.clearInterval(bgTimer);clearTimeout(toast.current)
   liveChannel.current=null
   void client.removeChannel(channel)
   window.removeEventListener('online',update);window.removeEventListener('offline',update)
   document.removeEventListener('visibilitychange',onVisible)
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
   const batch:Batch={owner,actor,commands,operation:id(),offline:!navigator.onLine,queuedAt:new Date().toISOString()}
   const optimistic=versioned(next,batch)
   current.current=optimistic
   await outbox.add(batch)
   await saveSnapshot(owner,optimistic)
   if(mounted.current){
    show(current.current)
    await syncQueueCounts()
    notify(navigator.onLine?tr('सिङ्कका लागि राखियो।','Queued for sync.'):tr('अफलाइन सुरक्षित भयो — इन्टरनेट आएपछि स्वतः सिङ्क हुन्छ।','Saved offline — will sync automatically when online.'))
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

 const shared={signOut,refresh,notifyPeers,broadcastNotice,busy,pending,error,discard,lastSyncedAt,queuedBatches}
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
  install:async()=>{
   const outcome=await triggerNativeInstallPrompt()
   if(outcome==='accepted')notify(tr('एप सफलतापूर्वक इन्स्टल भयो।','App installed successfully.'))
   else if(outcome==='unavailable')notify(t('installGuide'))
  },
  notice,notify,client,shared}
 return <Context.Provider value={value}>{children}</Context.Provider>
}
