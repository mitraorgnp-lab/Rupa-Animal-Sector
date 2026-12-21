import Dexie,{type Table} from 'dexie'
import type {SupabaseClient} from '@supabase/supabase-js'
import type {Batch,Change} from './workspaceChanges'
import type {State} from '../ui/store'

const db=new Dexie('rupa-pending-v1')
db.version(1).stores({outbox:'++key,owner'})
export const outbox:Table<Batch,number>=db.table('outbox')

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
  if(cmd.kind!=='service'||!cmd.data.photo?.startsWith('data:image/webp;base64,')){
   commands.push(cmd)
   continue
  }
  const path=[batch.actor,cmd.data.id,batch.operation+'.webp'].join('/')
  const blob=await (await fetch(cmd.data.photo)).blob()
  const {error}=await client.storage.from('service-photos').upload(path,blob,{contentType:'image/webp',upsert:false})
  // A retry can reach the same immutable object after a lost receipt.
  if(error&&String((error as {statusCode?:string}).statusCode)!=='409'&&(error as {status?:number}).status!==409&&
     (error as {code?:string}).code!=='Duplicate')throw error
  commands.push({kind:'service',data:{...cmd.data,photo:path}})
 }
 const {data,error}=await client.rpc('apply_workspace_change',{
  actor:batch.actor,operation:batch.operation,commands,offline:batch.offline
 })
 if(error)throw error
 if(data!==batch.operation)throw new Error('Missing receipt')
}
