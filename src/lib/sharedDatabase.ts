import Dexie,{type Table} from 'dexie'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {Batch,Change} from './workspaceChanges'
import type {State} from '../ui/store'

export interface CachedProfile {
 id:string
 role:'admin'|'technician'|'farmer'
 is_active:true
 full_name:string|null
 wards:number[]
}

export interface CachedSnapshot {
 owner:string
 state?:State
 savedAt:string
 lastSyncedAt?:string
 profile?:CachedProfile
}

const db=new Dexie('rupa-pending-v1')
db.version(1).stores({outbox:'++key,owner'})
db.version(2).stores({outbox:'++key,owner',snapshots:'owner'})
export const outbox:Table<Batch,number>=db.table('outbox')
export const snapshots:Table<CachedSnapshot,string>=db.table('snapshots')

export async function saveSnapshot(owner:string,state:State,meta?:{lastSyncedAt?:string;profile?:CachedProfile}){
 try{
  const prev=await snapshots.get(owner)
  await snapshots.put({
   owner,
   state,
   savedAt:new Date().toISOString(),
   lastSyncedAt:meta?.lastSyncedAt??prev?.lastSyncedAt,
   profile:meta?.profile??prev?.profile
  })
 }catch{/* Ignore IndexedDB quota/private-mode errors for non-critical cache. */}
}

export async function saveCachedProfile(owner:string,profile:CachedProfile){
 try{
  const prev=await snapshots.get(owner)
  await snapshots.put({
   owner,
   state:prev?.state,
   savedAt:prev?.savedAt||new Date().toISOString(),
   lastSyncedAt:prev?.lastSyncedAt,
   profile
  })
 }catch{/* Ignore cache errors. */}
}

export async function loadSnapshot(owner:string):Promise<CachedSnapshot|undefined>{
 try{return await snapshots.get(owner)}catch{return undefined}
}

export async function clearOwnerSnapshot(owner:string){
 try{await snapshots.delete(owner)}catch{/* Ignore cache errors. */}
}

export async function listQueuedBatches(owner:string):Promise<Batch[]>{
 try{return await outbox.where('owner').equals(owner).sortBy('key')}catch{return []}
}

export async function readWorkspace(client:SupabaseClient,actor:string):Promise<State>{
 const {data,error}=await client.rpc('workspace_snapshot')
 if(error)throw error
 const state=data as State
 if(!state?.users?.some(u=>u.id===actor&&u.active)||!Array.isArray(state.logs)||!Array.isArray(state.farmers)){
  throw new Error('Invalid workspace')
 }
 return state
}

export async function sendBatch(client:SupabaseClient,batch:Batch){
 const {data:{session}}=await client.auth.getSession()
 if(session?.user.id!==batch.actor)throw new Error('Session changed')
 const commands:Change[]=[]
 for(const cmd of batch.commands){
  if(cmd.kind==='service'&&cmd.data.photo?.startsWith('data:image/webp;base64,')){
   const path=[batch.actor,cmd.data.id,batch.operation+'.webp'].join('/')
   const blob=await (await fetch(cmd.data.photo)).blob()
   const {error}=await client.storage.from('service-photos').upload(path,blob,{contentType:'image/webp',upsert:false})
   // A retry can reach the same immutable object after a lost receipt.
   if(error&&String((error as {statusCode?:string}).statusCode)!=='409'&&(error as {status?:number}).status!==409&&
      (error as {code?:string}).code!=='Duplicate')throw error
   commands.push({kind:'service',data:{...cmd.data,photo:path}})
   continue
  }
  if(cmd.kind==='call'&&cmd.data.completionPhoto?.startsWith('data:image/webp;base64,')){
   const path=[batch.actor,cmd.data.id,batch.operation+'.webp'].join('/')
   const blob=await (await fetch(cmd.data.completionPhoto)).blob()
   const {error}=await client.storage.from('service-photos').upload(path,blob,{contentType:'image/webp',upsert:false})
   if(error&&String((error as {statusCode?:string}).statusCode)!=='409'&&(error as {status?:number}).status!==409&&
      (error as {code?:string}).code!=='Duplicate')throw error
   commands.push({kind:'call',data:{...cmd.data,completionPhoto:path}})
   continue
  }
  commands.push(cmd)
 }
 const {data,error}=await client.rpc('apply_workspace_change',{
  actor:batch.actor,operation:batch.operation,commands,offline:batch.offline
 })
 if(error)throw error
 if(data!==batch.operation)throw new Error('Missing receipt')
}
