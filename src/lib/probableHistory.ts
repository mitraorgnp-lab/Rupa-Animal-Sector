import type {Farmer,Log,User} from '../data/records.ts'
import {addCalendarDays} from './followUps.ts'
import type {TechnicianRequest} from './technicianRequests.ts'
import {requestCompletionDate} from './technicianRetention.ts'

export interface AiProbableRange {
 cowMinDays:number
 cowMaxDays:number
 buffaloMinDays:number
 buffaloMaxDays:number
}

export const DEFAULT_AI_PROBABLE_RANGE:AiProbableRange={
 cowMinDays:18,
 cowMaxDays:24,
 buffaloMinDays:19,
 buffaloMaxDays:25
}

export const MIN_PROBABLE_DAY=1
export const MAX_PROBABLE_DAY=365

const clampDay=(val:unknown,fallback:number)=>{
 const n=typeof val==='number'?val:Number(val)
 if(!Number.isFinite(n))return fallback
 return Math.max(MIN_PROBABLE_DAY,Math.min(MAX_PROBABLE_DAY,Math.round(n)))
}

export function normalizeAiProbableRange(raw?:Partial<AiProbableRange>|null):AiProbableRange{
 const cowMin=clampDay(raw?.cowMinDays,DEFAULT_AI_PROBABLE_RANGE.cowMinDays)
 const cowMax=Math.max(cowMin,clampDay(raw?.cowMaxDays,DEFAULT_AI_PROBABLE_RANGE.cowMaxDays))
 const buffaloMin=clampDay(raw?.buffaloMinDays,DEFAULT_AI_PROBABLE_RANGE.buffaloMinDays)
 const buffaloMax=Math.max(buffaloMin,clampDay(raw?.buffaloMaxDays,DEFAULT_AI_PROBABLE_RANGE.buffaloMaxDays))
 return {
  cowMinDays:cowMin,
  cowMaxDays:cowMax,
  buffaloMinDays:buffaloMin,
  buffaloMaxDays:buffaloMax
 }
}

export function validateAiProbableRange(input:AiProbableRange):
 |{ok:true;range:AiProbableRange}
 |{ok:false;reason:'invalid_cow_range'|'invalid_buffalo_range'}{
 const validPair=(min:number,max:number)=>
  Number.isInteger(min)&&Number.isInteger(max)&&min>=MIN_PROBABLE_DAY&&max<=MAX_PROBABLE_DAY&&min<=max
 if(!validPair(input.cowMinDays,input.cowMaxDays)){
  return {ok:false,reason:'invalid_cow_range'}
 }
 if(!validPair(input.buffaloMinDays,input.buffaloMaxDays)){
  return {ok:false,reason:'invalid_buffalo_range'}
 }
 return {ok:true,range:{...input}}
}

export type ProbableWindowStatus='in_window'|'upcoming'|'passed'

export interface ProbableHistoryItem {
 id:string
 farmerId:string
 farmerName:string
 farmerNameNe:string
 farmerPhone:string
 ward:number
 tole:string
 technicianId:string
 technicianName:string
 technicianNameNe:string
 technicianPhone:string
 species:'cow'|'buffalo'
 animalTag:string
 aiDate:string
 daysSinceAi:number
 minDays:number
 maxDays:number
 windowStartDate:string
 windowEndDate:string
 status:ProbableWindowStatus
 daysUntilStart:number
 daysRemainingInWindow:number
 note:string
}

const ISO_DATE_RE=/^\d{4}-\d{2}-\d{2}$/

function diffDays(fromDate:string,toDate:string):number{
 const a=Date.parse(fromDate+'T00:00:00Z')
 const b=Date.parse(toDate+'T00:00:00Z')
 return Math.round((b-a)/86400000)
}

function resolveSpecies(rawSpecies:string|undefined,farmer:Farmer|undefined,animalTag:string|undefined):'cow'|'buffalo'|null{
 if(rawSpecies==='cow'||rawSpecies==='buffalo')return rawSpecies
 if(animalTag&&farmer?.animalDetails?.length){
  const found=farmer.animalDetails.find(a=>a.tag.trim().toLowerCase()===animalTag.trim().toLowerCase())
  if(found&&(found.species==='cow'||found.species==='buffalo'))return found.species
 }
 return null
}

// Builds the unified Cow & Buffalo AI Probable History notification list from both service logs
// and completed technician requests (deduplicated), scoped to the viewer's role.
export function buildProbableHistoryEntries(input:{
 logs:Log[]
 technicianRequests?:TechnicianRequest[]
 farmers:Farmer[]
 users:User[]
 range?:Partial<AiProbableRange>|null
 todayAd:string
 scopeRole:'admin'|'technician'|'farmer'
 actorUserId?:string
 actorFarmerId?:string
 actorWards?:number[]
}):ProbableHistoryItem[]{
 if(!ISO_DATE_RE.test(input.todayAd))return []
 const range=normalizeAiProbableRange(input.range)
 const farmerMap=new Map(input.farmers.map(f=>[f.id,f]))
 const userMap=new Map(input.users.map(u=>[u.id,u]))

 const logIds=new Set(input.logs.map(l=>l.id))
 const linkedReqIds=new Set(input.logs.map(l=>l.requestId).filter(Boolean))

 interface RawAiRecord {
  id:string
  farmerId:string
  technicianId:string
  technicianFallbackName?:string
  species:'cow'|'buffalo'
  animalTag:string
  aiDate:string
  note:string
 }

 const raw:RawAiRecord[]=[]

 for(const log of input.logs){
  if(log.type!=='ai'||log.historical||log.status==='rejected')continue
  if(log.feedback&&log.feedback!=='completed')continue
  if(!ISO_DATE_RE.test(log.date))continue
  const farmer=farmerMap.get(log.farmerId)
  const species=resolveSpecies(log.species,farmer,log.animalTag)
  if(!species)continue
  raw.push({
   id:'log:'+log.id,
   farmerId:log.farmerId,
   technicianId:log.userId,
   species,
   animalTag:log.animalTag||'',
   aiDate:log.date,
   note:log.locationVerification?.problemNote||log.notes||''
  })
 }

 for(const req of input.technicianRequests||[]){
  if(req.status!=='completed'||req.serviceType!=='ai'||req.approvalStatus==='rejected')continue
  if(linkedReqIds.has(req.id)||(req.linkedLogId&&logIds.has(req.linkedLogId)))continue
  const aiDate=requestCompletionDate(req)
  if(!ISO_DATE_RE.test(aiDate))continue
  const farmer=farmerMap.get(req.farmerId)
  const species=resolveSpecies(req.animalSpecies,farmer,req.animalTag)
  if(!species)continue
  raw.push({
   id:'req:'+req.id,
   farmerId:req.farmerId,
   technicianId:req.completedByUserId||req.acceptedByUserId||'',
   technicianFallbackName:req.acceptedByName,
   species,
   animalTag:req.animalTag||'',
   aiDate,
   note:[req.completionProblemNote,req.notes].filter(Boolean).join(' · ')
  })
 }

 const items:ProbableHistoryItem[]=[]
 for(const rec of raw){
  const farmer=farmerMap.get(rec.farmerId)
  const tech=userMap.get(rec.technicianId)
  const ward=farmer?.ward||0

  // Role-based visibility scope
  if(input.scopeRole==='farmer'){
   if(!input.actorFarmerId||rec.farmerId!==input.actorFarmerId)continue
  }else if(input.scopeRole==='technician'){
   const inAssignedWard=Boolean(ward&&input.actorWards?.includes(ward))
   const isPerformer=Boolean(input.actorUserId&&rec.technicianId===input.actorUserId)
   if(!inAssignedWard&&!isPerformer)continue
  }

  const minDays=rec.species==='cow'?range.cowMinDays:range.buffaloMinDays
  const maxDays=rec.species==='cow'?range.cowMaxDays:range.buffaloMaxDays
  const daysSinceAi=diffDays(rec.aiDate,input.todayAd)
  const windowStartDate=addCalendarDays(rec.aiDate,minDays)
  const windowEndDate=addCalendarDays(rec.aiDate,maxDays)

  let status:ProbableWindowStatus
  let daysUntilStart=0
  let daysRemainingInWindow=0
  if(daysSinceAi<minDays){
   status='upcoming'
   daysUntilStart=minDays-daysSinceAi
  }else if(daysSinceAi<=maxDays){
   status='in_window'
   daysRemainingInWindow=maxDays-daysSinceAi+1
  }else{
   status='passed'
  }

  items.push({
   id:rec.id,
   farmerId:rec.farmerId,
   farmerName:farmer?.name||'—',
   farmerNameNe:farmer?.nameNe||farmer?.name||'—',
   farmerPhone:farmer?.phone||'',
   ward,
   tole:farmer?.tole||'',
   technicianId:rec.technicianId,
   technicianName:tech?.name||rec.technicianFallbackName||'—',
   technicianNameNe:tech?.nameNe||tech?.name||rec.technicianFallbackName||'—',
   technicianPhone:tech?.phone||'',
   species:rec.species,
   animalTag:rec.animalTag,
   aiDate:rec.aiDate,
   daysSinceAi,
   minDays,
   maxDays,
   windowStartDate,
   windowEndDate,
   status,
   daysUntilStart,
   daysRemainingInWindow,
   note:rec.note
  })
 }

 const rank=(s:ProbableWindowStatus)=>s==='in_window'?0:s==='upcoming'?1:2
 return items.sort((a,b)=>{
  const r=rank(a.status)-rank(b.status)
  if(r!==0)return r
  if(a.status==='in_window')return a.daysRemainingInWindow-b.daysRemainingInWindow||b.aiDate.localeCompare(a.aiDate)
  if(a.status==='upcoming')return a.daysUntilStart-b.daysUntilStart||b.aiDate.localeCompare(a.aiDate)
  return b.aiDate.localeCompare(a.aiDate)
 })
}
