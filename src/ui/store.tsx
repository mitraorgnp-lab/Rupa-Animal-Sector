import React,{createContext,useContext,useState,useEffect} from 'react'
import {mockUsers,mockFarmers,mockLogs,mockRates,type User,type Farmer,type Log,type ServiceType} from '../data/mockData'
import {words,type Word} from './strings'
import type {FollowUpResponse} from '../lib/followUps'
export type Language='ne'|'en'
interface State {users:User[];farmers:Farmer[];logs:Log[];rates:Record<ServiceType,number>;followUpResponses?:FollowUpResponse[];readFollowUps?:string[]}
const initial=():State=>({users:mockUsers,farmers:mockFarmers,logs:mockLogs,rates:mockRates})
function load():State{try{const raw=localStorage.getItem('rupa-demo-v2');return raw?JSON.parse(raw):initial()}catch{return initial()}}
function useStoreValue(){
 const [state,setState]=useState<State>(load)
 const [activeUserId,setActiveUserId]=useState(()=>sessionStorage.getItem('rupa-demo-user')||'tech-1')
 useEffect(()=>{sessionStorage.setItem('rupa-demo-user',activeUserId)},[activeUserId])
 const [lang,setLang]=useState<Language>(()=>localStorage.getItem('rupa-language')==='en'?'en':'ne')
 const [online,setOnline]=useState(navigator.onLine)
 const [installEvent,setInstallEvent]=useState<InstallEvent|null>(null)
 const [notice,setNotice]=useState('')
 useEffect(()=>{localStorage.setItem('rupa-demo-v2',JSON.stringify(state))},[state])
 useEffect(()=>{
  const receive=(e:StorageEvent)=>{if(e.key==='rupa-demo-v2'&&e.newValue)try{setState(JSON.parse(e.newValue))}catch{/* Ignore malformed local data. */}}
  window.addEventListener('storage',receive);return()=>window.removeEventListener('storage',receive)
 },[])
 useEffect(()=>{localStorage.setItem('rupa-language',lang);document.documentElement.lang=lang},[lang])
 useEffect(()=>{
  const connection=()=>setOnline(navigator.onLine)
  const install=(e:Event)=>{e.preventDefault();setInstallEvent(e as InstallEvent)}
  const installed=()=>setInstallEvent(null)
  window.addEventListener('online',connection);window.addEventListener('offline',connection);window.addEventListener('beforeinstallprompt',install);window.addEventListener('appinstalled',installed)
  return()=>{window.removeEventListener('online',connection);window.removeEventListener('offline',connection);window.removeEventListener('beforeinstallprompt',install);window.removeEventListener('appinstalled',installed)}
 },[])
 const t=(key:Word)=>words[lang][key]
 const notify=(s:string)=>{setNotice(s);window.setTimeout(()=>setNotice(''),3500)}
 const install=async()=>{if(installEvent){await installEvent.prompt();setInstallEvent(null)}else notify(t('installGuide'))}
 const linkedFarmers=new Set(state.users.filter(u=>u.role==='farmer').map(u=>u.farmerId))
 const demoUsers=[...state.users,...state.farmers.filter(f=>!linkedFarmers.has(f.id)).map(f=>({id:'account-'+f.id,name:f.name,nameNe:f.nameNe,phone:f.phone,email:'',role:'farmer' as const,wards:[f.ward],active:true,farmerId:f.id}))]
 return {state,setState,lang,setLang,online,t,notify,notice,install,activeUserId,setActiveUserId,demoUsers}
}
interface InstallEvent extends Event {prompt:()=>Promise<void>}
type Store=ReturnType<typeof useStoreValue>
const Context=createContext<Store|null>(null)
export function StoreProvider({children}:{children:React.ReactNode}){const value=useStoreValue();return <Context.Provider value={value}>{children}</Context.Provider>}
export function useApp(){const c=useContext(Context);if(!c)throw Error('Missing provider');return c}
export const id=()=>crypto.randomUUID()
export function displayName(item:{name:string;nameNe:string}|undefined,lang:Language){return item?(lang==='ne'?item.nameNe||item.name:item.name):'—'}
