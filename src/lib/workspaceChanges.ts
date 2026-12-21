import type {State} from '../ui/store'
import type {Log,Farmer,ServiceType} from '../data/records'
import type {TechnicianRequest} from './technicianRequests'
import type {FollowUpResponse} from './followUps'
import type {RecordReview} from './recordReviews'
import type {LocationSecurityAlert} from './locationIntegrity'

export type Versioned<T>=T&{revision?:string}
export type Change=
 |{kind:'farmer';data:Farmer}
 |{kind:'rate';data:{type:ServiceType;amount:number|null}}
 |{kind:'service';data:Versioned<Log>}
 |{kind:'decision';data:Pick<Versioned<Log>,'id'|'status'|'reason'|'revision'>}
 |{kind:'call';data:Versioned<TechnicianRequest>}
 |{kind:'response';data:FollowUpResponse}
 |{kind:'read';data:{eventId:string}}
 |{kind:'review';data:RecordReview}
 |{kind:'alert';data:LocationSecurityAlert}
 |{kind:'settings';data:{radius?:number;android?:boolean}}

export interface Batch {
 key?:number
 owner:string
 actor:string
 operation:string
 commands:Change[]
 offline:boolean
}

export function changes(prev:State,next:State):Change[]{
 const result:Change[]=[]
 if(prev.users!==next.users)throw new Error('Manage identities through Supabase')
 if(prev.farmers!==next.farmers){
  const known=new Set(prev.farmers.map(f=>f.id))
  for(const data of next.farmers)if(!known.has(data.id))result.push({kind:'farmer',data})
 }
 for(const type of Object.keys(next.rates) as ServiceType[]){
  if(next.rates[type]!==prev.rates[type])result.push({kind:'rate',data:{type,amount:next.rates[type]}})
 }
 if(next.houseAreaRadiusMeters!==prev.houseAreaRadiusMeters)result.push({kind:'settings',data:{radius:next.houseAreaRadiusMeters}})
 if(next.requireAndroidAppForCompletion!==prev.requireAndroidAppForCompletion)result.push({kind:'settings',data:{android:next.requireAndroidAppForCompletion}})
 const calls=new Map(prev.technicianRequests?.map(c=>[c.id,c]))
 for(const data of next.technicianRequests||[]){
  if(data!==calls.get(data.id))result.push({kind:'call',data})
 }
 const logs=new Map(prev.logs.map(l=>[l.id,l as Versioned<Log>]))
 for(const log of next.logs){
  const before=logs.get(log.id)
  if(log===before)continue
  if(before&&log.status!=='pending')result.push({kind:'decision',data:{id:log.id,status:log.status,reason:log.reason,revision:before.revision}})
  else result.push({kind:'service',data:{...log,revision:before?.revision}})
 }
 const responses=new Set(prev.followUpResponses)
 for(const data of next.followUpResponses||[])if(!responses.has(data))result.push({kind:'response',data})
 const read=new Set(prev.readFollowUps)
 for(const eventId of next.readFollowUps||[])if(!read.has(eventId))result.push({kind:'read',data:{eventId}})
 const reviews=new Set(prev.recordReviews)
 for(const data of next.recordReviews||[])if(!reviews.has(data))result.push({kind:'review',data})
 const alerts=new Set(prev.locationAlerts)
 for(const data of next.locationAlerts||[])if(!alerts.has(data))result.push({kind:'alert',data})
 return result
}

// Advance client-side versions as a batch enters the queue. Later offline edits
// must depend on that operation, never on an older server version.
export function versioned(next:State,batch:Batch):State{
 const logs=new Set<string>(),calls=new Set<string>()
 for(const cmd of batch.commands){
  if(cmd.kind==='service'||cmd.kind==='decision')logs.add(cmd.data.id)
  if(cmd.kind==='call')calls.add(cmd.data.id)
 }
 const revision=batch.operation
 return {...next,logs:next.logs.map(l=>logs.has(l.id)?{...l,revision}:l),
  technicianRequests:next.technicianRequests?.map(c=>calls.has(c.id)?{...c,revision}:c)}
}

export function withVisit(state:State,log:Log,existing?:Versioned<Log>,linked?:Versioned<TechnicianRequest>,completion?:TechnicianRequest|null):State{
 const previous=state.logs.find(l=>l.id===log.id) as Versioned<Log>|undefined
 const current=state.technicianRequests?.find(c=>c.id===linked?.id) as Versioned<TechnicianRequest>|undefined
 if(previous?.revision!==existing?.revision||linked?.revision!==current?.revision||
    (existing&&previous?.status==='approved')||state.rates[log.type]!==log.rate)throw new Error('Visit changed')
 const tag=log.animalTag
 return {...state,
  logs:existing?state.logs.map(l=>l.id===existing.id?log:l):[log,...state.logs],
  farmers:state.farmers.map(f=>f.id===log.farmerId&&tag&&!f.animals.includes(tag)?{...f,animals:[...f.animals,tag]}:f),
  technicianRequests:state.technicianRequests?.map(c=>completion&&c.id===completion.id?{...completion,revision:linked?.revision}:c)}
}
