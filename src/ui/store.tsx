import React,{createContext,useContext,useState,useEffect} from 'react'
import {localDate,type User,type Farmer,type FarmerApplication,type Log,type PaymentBatchRecord,type ServiceType} from '../data/records'
import {buildDemoSeedState} from '../lib/demoSeed'
import {localDemo} from '../lib/supabaseConfig'
import {words,type Word} from './strings'
import type {FollowUpResponse} from '../lib/followUps'
import type {RecordReview} from '../lib/recordReviews'
import type {TechnicianRequest} from '../lib/technicianRequests'
import type {AiProbableRange} from '../lib/probableHistory'
import type {AppNotice} from '../lib/notices'
import type {LocationSecurityAlert} from '../lib/locationIntegrity'
import type {Batch} from '../lib/workspaceChanges'
import {LIVE_CHANNEL_NAME} from '../lib/liveSync'
import {initPwaInstallCapture,triggerNativeInstallPrompt} from '../lib/pwaInstall'
import type {SupabaseClient} from '@supabase/supabase-js'
export type Language='ne'|'en'
export interface State {users:User[];farmers:Farmer[];logs:Log[];rates:Record<ServiceType,number|null>;followUpResponses?:FollowUpResponse[];readFollowUps?:string[];recordReviews?:RecordReview[];technicianRequests?:TechnicianRequest[];locationAlerts?:LocationSecurityAlert[];paymentBatches?:PaymentBatchRecord[];farmerApplications?:FarmerApplication[];notices?:AppNotice[];houseAreaRadiusMeters?:number;requireAndroidAppForCompletion?:boolean;aiProbableRange?:AiProbableRange}
const initial=():State=>({users:[],farmers:[],logs:[],rates:{ai:null,pd:null,vaccination:null,treatment:null,other:null},technicianRequests:[],locationAlerts:[],paymentBatches:[],farmerApplications:[],notices:[]})
function load():State{
 try{
  const raw=localStorage.getItem('rupa-workspace-v3')
  if(raw){
   const parsed=JSON.parse(raw) as State
   const empty=!parsed?.farmers?.length&&!parsed?.logs?.length&&!(parsed?.technicianRequests?.length)
   if(localDemo&&empty)return buildDemoSeedState(localDate(),0)
   return parsed
  }
  return localDemo?buildDemoSeedState(localDate(),0):initial()
 }catch{
  return localDemo?buildDemoSeedState(localDate(),0):initial()
 }
}
function useStoreValue(){
 const [state,setState]=useState<State>(load)
 const latest=React.useRef(state)
 React.useLayoutEffect(()=>{latest.current=state},[state])
 // A checkout may take several seconds. Include intervening changes and confirm
 // storage succeeded before dismissing the form.
 async function saveVisit(log:Log,existing?:Log,linked?:TechnicianRequest,completion?:TechnicianRequest|null){
  const current=latest.current
  if(linked&&JSON.stringify(current.technicianRequests?.find(r=>r.id===linked.id))!==JSON.stringify(linked))return false
  if(!current.farmers.some(f=>f.id===log.farmerId)||current.rates[log.type]!==log.rate||
    (existing&&JSON.stringify(current.logs.find(l=>l.id===log.id))!==JSON.stringify(existing)))return false
  const tag=log.animalTag
  const next={...current,
   technicianRequests:current.technicianRequests?.map(r=>{
    if(completion&&r.id===completion.id)return completion
    if(linked&&r.id===linked.id&&!r.linkedLogId)return {...r,linkedLogId:log.id}
    return r
   }),
   farmers:current.farmers.map(f=>f.id===log.farmerId&&tag&&!f.animals.includes(tag)?{...f,animals:[...f.animals,tag]}:f),
   logs:existing?current.logs.map(l=>l.id===log.id?log:l):[log,...current.logs]}
  try{localStorage.setItem('rupa-workspace-v3',JSON.stringify(next))}catch{return false}
  setState(next)
  return true
 }
 const [activeUserId,setActiveUserId]=useState(()=>{
  try{return localStorage.getItem('rupa-workspace-user')||sessionStorage.getItem('rupa-workspace-user')||''}catch{return ''}
 })
 useEffect(()=>{
  try{
   if(activeUserId)localStorage.setItem('rupa-workspace-user',activeUserId)
   else localStorage.removeItem('rupa-workspace-user')
   sessionStorage.setItem('rupa-workspace-user',activeUserId)
  }catch{/* ignore */}
 },[activeUserId])
 const [lang,setLang]=useState<Language>(()=>localStorage.getItem('rupa-language')==='en'?'en':'ne')
 const [online,setOnline]=useState(navigator.onLine)
 const [notice,setNotice]=useState('')
 useEffect(()=>{try{localStorage.setItem('rupa-workspace-v3',JSON.stringify(state))}catch{setNotice(lang==='ne'?'स्थानीय भण्डारण भरिएको वा उपलब्ध छैन। हालका परिवर्तन सुरक्षित भएनन्।':'Local storage is full or unavailable. Recent changes are not saved.')}},[state,lang])
 useEffect(()=>{
  const syncFromStorage=()=>{try{const raw=localStorage.getItem('rupa-workspace-v3');if(raw)setState(JSON.parse(raw))}catch{/* Ignore malformed local data. */}}
  const receive=(e:StorageEvent)=>{if(e.key==='rupa-workspace-v3'&&e.newValue)try{setState(JSON.parse(e.newValue))}catch{/* Ignore malformed local data. */}}
  const onVisible=()=>{if(document.visibilityState==='visible')syncFromStorage()}
  let channel:BroadcastChannel|null=null
  if(typeof BroadcastChannel!=='undefined'){
   try{
    channel=new BroadcastChannel(LIVE_CHANNEL_NAME)
    channel.onmessage=()=>syncFromStorage()
   }catch{/* ignore */}
  }
  window.addEventListener('storage',receive)
  window.addEventListener('focus',syncFromStorage)
  document.addEventListener('visibilitychange',onVisible)
  return()=>{
   channel?.close()
   window.removeEventListener('storage',receive)
   window.removeEventListener('focus',syncFromStorage)
   document.removeEventListener('visibilitychange',onVisible)
  }
 },[])
 useEffect(()=>{localStorage.setItem('rupa-language',lang);document.documentElement.lang=lang;document.title=lang==='ne'?'रूपा गाउँपालिका · पशु सेवा व्यवस्थापन':'Rupa Rural Municipality · Livestock Services'},[lang])
 useEffect(()=>{
  initPwaInstallCapture()
  const connection=()=>setOnline(navigator.onLine)
  window.addEventListener('online',connection);window.addEventListener('offline',connection)
  return()=>{window.removeEventListener('online',connection);window.removeEventListener('offline',connection)}
 },[])
 const t=(key:Word)=>words[lang][key]
 const notify=(s:string)=>{setNotice(s);window.setTimeout(()=>setNotice(''),3500)}
 const install=async()=>{
  const outcome=await triggerNativeInstallPrompt()
  if(outcome==='accepted')notify(lang==='ne'?'एप सफलतापूर्वक इन्स्टल भयो।':'App installed successfully.')
  else if(outcome==='unavailable')notify(t('installGuide'))
 }
 const workspaceUsers=state.users
 return {state,setState,saveVisit,lang,setLang,online,t,notify,notice,install,activeUserId,setActiveUserId,workspaceUsers}
}
export type Store=ReturnType<typeof useStoreValue>&{client?:SupabaseClient;shared?:{
 signOut:()=>void;refresh:()=>Promise<void>|void;notifyPeers?:()=>void;broadcastNotice?:(notice:AppNotice)=>void;busy:boolean;pending:number;error:string;discard:()=>void;lastSyncedAt:string|null;queuedBatches:Batch[]
}}
export const Context=createContext<Store|null>(null)
export function StoreProvider({children}:{children:React.ReactNode}){const value=useStoreValue();return <Context.Provider value={value}>{children}</Context.Provider>}
export function useApp(){const c=useContext(Context);if(!c)throw Error('Missing provider');return c}
export const id=()=>crypto.randomUUID()
export function displayName(item:{name:string;nameNe:string}|undefined,lang:Language){return item?(lang==='ne'?item.nameNe||item.name:item.name):'—'}
