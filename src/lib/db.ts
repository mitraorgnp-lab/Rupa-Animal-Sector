import Dexie, {type Table} from 'dexie'
import type {Farmer,Animal,Rate,Service} from '../types'
export interface QueueItem {id:string; table:'farmers'|'animals'|'ai_records'; payload:Farmer|Animal|Service; created:number; error?:string}
class LocalDatabase extends Dexie {
 farmers!:Table<Farmer,string>; animals!:Table<Animal,string>; rates!:Table<Rate,string>; records!:Table<Service,string>; sync_queue!:Table<QueueItem,string>;
 constructor(){super('rupa-livestock');this.version(1).stores({farmers:'id,farmer_code,ward_no',animals:'id,farmer_id',rates:'id,species',records:'id,technician_id,status,service_date',sync_queue:'id,created'})}
}
export const db=new LocalDatabase()
export async function saveLocal(table:'farmers'|'animals'|'ai_records',payload:Farmer|Animal|Service){
 await db.transaction('rw',db.farmers,db.animals,db.records,db.sync_queue,async()=>{
  if(table==='farmers')await db.farmers.put(payload as Farmer)
  if(table==='animals')await db.animals.put(payload as Animal)
  if(table==='ai_records')await db.records.put(payload as Service)
  await db.sync_queue.put({id:table+':'+payload.id,table,payload,created:Date.now()})
 })
}

