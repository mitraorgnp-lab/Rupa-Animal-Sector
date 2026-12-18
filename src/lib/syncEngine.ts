import {db} from './db'
import {supabase} from './supabase'
let running=false
export async function syncNow(){
 // The prototype uses sample identities. Live synchronization is not enabled.
 if (import.meta.env.VITE_DEMO_MODE !== 'false') return
 if(running||!navigator.onLine||!supabase)return
 running=true
 try{
  const queue=await db.sync_queue.orderBy('created').toArray()
  for(const item of queue){
   const payload={...item.payload} as Record<string,unknown>
   if(item.table==='ai_records') delete payload.pd_check_due_date
   const {error}=await supabase.from(item.table).upsert(payload,{onConflict:'id'})
   if(error){await db.sync_queue.update(item.id,{error:error.message});break}
   await db.sync_queue.delete(item.id)
  }
 }finally{running=false}
}
export function startSync(){const online=()=>{void syncNow()};window.addEventListener('online',online);online();return()=>window.removeEventListener('online',online)}

