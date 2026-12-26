import type {AnimalRecord,AnimalSpecies,Farmer,LivestockCounts,Log,ServiceType,User} from '../data/records.ts'
import {isApprovedRequest,type TechnicianRequest} from './technicianRequests.ts'

export const MAX_LIVESTOCK_PER_SPECIES=9999

function clampCount(raw:unknown):number{
 const n=typeof raw==='number'?raw:Number(raw)
 if(!Number.isFinite(n)||n<=0)return 0
 return Math.min(MAX_LIVESTOCK_PER_SPECIES,Math.floor(n))
}

export function emptyLivestockCounts():LivestockCounts{
 return {cow:0,buffalo:0,goat:0,other:0,otherNote:''}
}

export function normalizeLivestockCounts(input?:Partial<LivestockCounts>|null):LivestockCounts{
 const cow=clampCount(input?.cow)
 const buffalo=clampCount(input?.buffalo)
 const goat=clampCount(input?.goat)
 const other=clampCount(input?.other)
 const otherNote=other>0&&typeof input?.otherNote==='string'
  ?input.otherNote.trim().slice(0,120)
  :''
 return {cow,buffalo,goat,other,...(otherNote?{otherNote}:{})}
}

export function hasExplicitLivestockCounts(farmer?:Farmer|null):boolean{
 if(!farmer?.livestockCounts)return false
 const c=farmer.livestockCounts
 return typeof c.cow==='number'||typeof c.buffalo==='number'||typeof c.goat==='number'||typeof c.other==='number'
}

export function registeredSpeciesCounts(farmer?:Farmer|null):{cow:number;buffalo:number;goat:number;other:number}{
 const counts={cow:0,buffalo:0,goat:0,other:0}
 if(farmer?.animalDetails?.length){
  for(const item of farmer.animalDetails){
   if(item.species==='cow')counts.cow++
   else if(item.species==='buffalo')counts.buffalo++
   else if(item.species==='goat')counts.goat++
   else counts.other++
  }
  return counts
 }
 if(farmer?.animals?.length){
  counts.other=farmer.animals.length
 }
 return counts
}

export function initialLivestockCountsForFarmer(farmer?:Farmer|null):LivestockCounts{
 if(!farmer)return emptyLivestockCounts()
 const explicit=hasExplicitLivestockCounts(farmer)
  ?normalizeLivestockCounts(farmer.livestockCounts)
  :emptyLivestockCounts()
 const registered=registeredSpeciesCounts(farmer)
 return normalizeLivestockCounts({
  cow:Math.max(explicit.cow,registered.cow),
  buffalo:Math.max(explicit.buffalo,registered.buffalo),
  goat:Math.max(explicit.goat,registered.goat),
  other:Math.max(explicit.other,registered.other),
  otherNote:explicit.otherNote
 })
}

export function incrementLivestockCountForRegistration(
 farmer:Farmer|null|undefined,
 species:AnimalSpecies,
 customName?:string|null
):LivestockCounts{
 const base=initialLivestockCountsForFarmer(farmer)
 const nextVal=Math.min(MAX_LIVESTOCK_PER_SPECIES,(base[species]||0)+1)
 let otherNote=base.otherNote||''
 if(species==='other'){
  const cleanName=normalizeCustomAnimalName(customName)
  if(cleanName){
   const tokens=otherNote
    ?otherNote.split(/[,/&;\n]+/).map(part=>part.trim()).filter(Boolean)
    :[]
   const exists=tokens.some(part=>{
    const stripped=part.replace(/^[\d०-९\s.:-]+|[\d०-९\s.:-]+$/g,'').trim()
    return stripped.toLowerCase()===cleanName.toLowerCase()
   })
   if(!exists){
    const nextTokens=[...tokens,cleanName]
    const joined=nextTokens.join(', ')
    if(joined.length<=120)otherNote=joined
    else{
     const kept:string[]=[]
     for(let i=nextTokens.length-1;i>=0;i--){
      const candidate=[nextTokens[i],...kept].join(', ')
      if(candidate.length>120)break
      kept.unshift(nextTokens[i])
     }
     otherNote=kept.length?kept.join(', '):cleanName.slice(0,120)
    }
   }
  }
 }
 return normalizeLivestockCounts({...base,[species]:nextVal,otherNote})
}

export function sumLivestockCounts(counts?:Partial<LivestockCounts>|null):number{
 const c=normalizeLivestockCounts(counts)
 return c.cow+c.buffalo+c.goat+c.other
}

export function totalLivestockHeadcount(farmer?:Farmer|null):number{
 if(!farmer)return 0
 const mergedSum=sumLivestockCounts(initialLivestockCountsForFarmer(farmer))
 const taggedCount=Math.max(farmer.animalDetails?.length||0,farmer.animals?.length||0)
 return Math.max(mergedSum,taggedCount)
}

export function livestockSpeciesBreakdown(farmer?:Farmer|null):{species:AnimalSpecies;count:number}[]{
 const counts=initialLivestockCountsForFarmer(farmer)
 const list:[AnimalSpecies,number][]=[
  ['cow',counts.cow],
  ['buffalo',counts.buffalo],
  ['goat',counts.goat],
  ['other',counts.other]
 ]
 return list.filter(([,count])=>count>0).map(([species,count])=>({species,count}))
}

export function normalizeCustomAnimalName(raw?:string|null):string{
 if(typeof raw!=='string')return ''
 const cleaned=raw.trim().replace(/\s+/g,' ').slice(0,60)
 if(!cleaned)return ''
 return /^[a-z]/.test(cleaned)?cleaned[0].toUpperCase()+cleaned.slice(1):cleaned
}

export function addCustomAnimalToLivestockCounts(
 farmer:Farmer|null|undefined,
 rawName:string
):{changed:boolean;name:string;livestockCounts:LivestockCounts}{
 const name=normalizeCustomAnimalName(rawName)
 const base=initialLivestockCountsForFarmer(farmer)
 if(!name)return {changed:false,name:'',livestockCounts:base}
 const existing=extractCustomAnimalTypes(farmer)
 const match=existing.find(item=>item.toLowerCase()===name.toLowerCase())
 if(match)return {changed:false,name:match,livestockCounts:base}
 const existingTokens=base.other>0&&typeof base.otherNote==='string'&&base.otherNote.trim()
  ?base.otherNote.split(/[,/&;\n]+/).map(part=>part.trim()).filter(Boolean)
  :[]
 const nextTokens=[...existingTokens,name]
 let otherNote=nextTokens.join(', ')
 if(otherNote.length>120){
  const kept:string[]=[]
  for(let i=nextTokens.length-1;i>=0;i--){
   const candidate=[nextTokens[i],...kept].join(', ')
   if(candidate.length>120)break
   kept.unshift(nextTokens[i])
  }
  otherNote=kept.length?kept.join(', '):name.slice(0,120)
 }
 const other=base.other<=existingTokens.length
  ?Math.max(base.other+1,1)
  :Math.max(base.other,1)
 return {
  changed:true,
  name,
  livestockCounts:normalizeLivestockCounts({...base,other,otherNote})
 }
}

export function extractCustomAnimalTypes(farmer?:Farmer|null):string[]{
 const seen=new Set<string>()
 const result:string[]=[]
 const add=(raw?:string|null)=>{
  const name=normalizeCustomAnimalName(raw)
  if(!name)return
  const key=name.toLowerCase()
  if(seen.has(key))return
  seen.add(key)
  result.push(name)
 }
 if(farmer?.animalDetails?.length){
  for(const item of farmer.animalDetails){
   if(item.species==='other')add(item.breed)
  }
 }
 const note=farmer?.livestockCounts?.otherNote
 if((farmer?.livestockCounts?.other||0)>0&&typeof note==='string'&&note.trim()){
  for(const part of note.split(/[,/&;\n]+/)){
   const parsed=parseCustomNoteToken(part)
   if(!parsed)continue
   if(parsed.explicitCount===0)continue
   add(parsed.name)
  }
 }
 return result
}

export function animalDisplayLabel(
 animal:{species?:AnimalSpecies;breed?:string|null},
 lang:'ne'|'en'
):string{
 if(animal.species==='other'){
  const custom=normalizeCustomAnimalName(animal.breed)
  if(custom)return custom
 }
 const sp=animal.species
 if(sp==='cow')return lang==='ne'?'गाई':'Cow'
 if(sp==='buffalo')return lang==='ne'?'भैंसी':'Buffalo'
 if(sp==='goat')return lang==='ne'?'बाख्रा':'Goat'
 return lang==='ne'?'अन्य':'Other'
}

export function animalCardPhoto(species:AnimalSpecies,customName?:string|null):string{
 if(species==='cow')return '/animals/cow-photo.jpg'
 if(species==='buffalo')return '/animals/buffalo-photo.jpg'
 if(species==='goat')return '/animals/goat-photo.jpg'
 const lower=normalizeCustomAnimalName(customName).toLowerCase()
 if(lower){
  if(/pig|swine|boar|hog|बङ्गुर|बंगुर|सुँगुर|सुंगुर/.test(lower))return '/animals/pig-photo.jpg'
  if(/hen|chicken|poultry|rooster|cock|chick|कुखुरा|चल्ला|भाले|पोथी/.test(lower))return '/animals/hen-photo.jpg'
  if(/duck|हाँस|हास/.test(lower))return '/animals/duck-photo.jpg'
  if(/dog|puppy|canine|कुकुर|छाउरो/.test(lower))return '/animals/dog-photo.jpg'
 }
 return '/animals/other-photo.jpg'
}

export interface CustomAnimalCountEntry {
 name:string
 count:number
}

function normalizeNepaliDigitsLocal(raw:string):string{
 return raw.replace(/[०-९]/g,ch=>String('०१२३४५६७८९'.indexOf(ch)))
}

function parseCustomNoteToken(part:string):{name:string;explicitCount:number|null}|null{
 const trimmed=normalizeNepaliDigitsLocal(part).trim()
 if(!trimmed)return null
 let rawName=trimmed
 let explicitCount:number|null=null
 const trailing=/^(.+?)\s*[:=-]?\s*(\d+)$/.exec(trimmed)
 if(trailing){
  rawName=trailing[1]
  explicitCount=clampCount(trailing[2])
 }else{
  const leading=/^(\d+)\s*[:=-]?\s*(.+)$/.exec(trimmed)
  if(leading){
   rawName=leading[2]
   explicitCount=clampCount(leading[1])
  }
 }
 const stripped=rawName.replace(/^[\s.:-]+|[\s.:-]+$/g,'').trim()
 const name=normalizeCustomAnimalName(stripped)
 if(!name)return null
 return {name,explicitCount}
}

export function extractCustomAnimalCounts(
 farmer?:Farmer|null,
 draftCounts?:Partial<LivestockCounts>|null
):{entries:CustomAnimalCountEntry[];unnamedOther:number}{
 const counts=draftCounts
  ?normalizeLivestockCounts(draftCounts)
  :initialLivestockCountsForFarmer(farmer)
 const registeredMap=new Map<string,{name:string;count:number}>()
 if(farmer?.animalDetails?.length){
  for(const item of farmer.animalDetails){
   if(item.species!=='other')continue
   const name=normalizeCustomAnimalName(item.breed)
   if(!name)continue
   const key=name.toLowerCase()
   const prev=registeredMap.get(key)
   if(prev)prev.count++
   else registeredMap.set(key,{name,count:1})
  }
 }
 const noteMap=new Map<string,{name:string;explicitCount:number|null}>()
 if(counts.other>0&&typeof counts.otherNote==='string'&&counts.otherNote.trim()){
  for(const part of counts.otherNote.split(/[,/&;\n]+/)){
   const parsed=parseCustomNoteToken(part)
   if(!parsed)continue
   const key=parsed.name.toLowerCase()
   const prev=noteMap.get(key)
   if(!prev)noteMap.set(key,parsed)
   else if(parsed.explicitCount!==null)noteMap.set(key,{name:prev.name,explicitCount:parsed.explicitCount})
  }
 }
 const entries:CustomAnimalCountEntry[]=[]
 const seen=new Set<string>()
 for(const [key,info] of registeredMap.entries()){
  const noteEntry=noteMap.get(key)
  const count=noteEntry&&noteEntry.explicitCount!==null?noteEntry.explicitCount:info.count
  entries.push({name:info.name,count:clampCount(count)})
  seen.add(key)
 }
 for(const [key,info] of noteMap.entries()){
  if(seen.has(key))continue
  if(info.explicitCount===0)continue
  entries.push({name:info.name,count:clampCount(info.explicitCount??1)})
  seen.add(key)
 }
 const namedTotal=entries.reduce((sum,e)=>sum+e.count,0)
 const unnamedOther=Math.max(0,counts.other-namedTotal)
 return {entries,unnamedOther}
}

export function serializeCustomAnimalCounts(entries:CustomAnimalCountEntry[],maxLen=120):string{
 if(!entries.length)return ''
 const positive=entries.filter(e=>clampCount(e.count)>0)
 const parts:string[]=[]
 for(const entry of positive){
  const token=`${entry.name}: ${clampCount(entry.count)}`
  const candidate=parts.length?`${parts.join(', ')}, ${token}`:token
  if(candidate.length>maxLen)break
  parts.push(token)
 }
 return parts.join(', ')
}

export function setCustomAnimalCountInLivestockCounts(
 farmer:Farmer|null|undefined,
 draftCounts:Partial<LivestockCounts>|null|undefined,
 rawName:string,
 nextCount:number
):LivestockCounts{
 const name=normalizeCustomAnimalName(rawName)
 const base=normalizeLivestockCounts(draftCounts)
 if(!name)return base
 const {entries,unnamedOther}=extractCustomAnimalCounts(farmer,base)
 const clamped=clampCount(nextCount)
 const key=name.toLowerCase()
 const idx=entries.findIndex(e=>e.name.toLowerCase()===key)
 const nextEntries=idx>=0
  ?entries.map((e,i)=>i===idx?{...e,count:clamped}:e)
  :[...entries,{name,count:clamped}]
 const namedTotal=nextEntries.reduce((sum,e)=>sum+e.count,0)
 const nextOther=Math.min(MAX_LIVESTOCK_PER_SPECIES,namedTotal+unnamedOther)
 const otherNote=nextOther>0?serializeCustomAnimalCounts(nextEntries):''
 return normalizeLivestockCounts({...base,other:nextOther,otherNote})
}

export function setUnnamedOtherCountInLivestockCounts(
 farmer:Farmer|null|undefined,
 draftCounts:Partial<LivestockCounts>|null|undefined,
 nextUnnamed:number
):LivestockCounts{
 const base=normalizeLivestockCounts(draftCounts)
 const {entries}=extractCustomAnimalCounts(farmer,base)
 const namedTotal=entries.reduce((sum,e)=>sum+e.count,0)
 const clampedUnnamed=clampCount(nextUnnamed)
 const nextOther=Math.min(MAX_LIVESTOCK_PER_SPECIES,namedTotal+clampedUnnamed)
 const otherNote=nextOther>0
  ?(entries.length?serializeCustomAnimalCounts(entries):(base.otherNote||''))
  :''
 return normalizeLivestockCounts({...base,other:nextOther,otherNote})
}

export function livestockDisplayEntries(
 farmer?:Farmer|null
):{key:string;species:AnimalSpecies;count:number;customName?:string}[]{
 const counts=initialLivestockCountsForFarmer(farmer)
 const entries:{key:string;species:AnimalSpecies;count:number;customName?:string}[]=[]
 for(const sp of ['cow','buffalo','goat'] as const){
  if(counts[sp]>0)entries.push({key:sp,species:sp,count:counts[sp]})
 }
 const {entries:customEntries,unnamedOther}=extractCustomAnimalCounts(farmer,counts)
 for(const item of customEntries){
  if(item.count>0){
   entries.push({key:'custom:'+item.name.toLowerCase(),species:'other',count:item.count,customName:item.name})
  }
 }
 if(unnamedOther>0){
  entries.push({key:'other',species:'other',count:unnamedOther})
 }
 return entries
}

export function normalizeAnimalTagInput(raw?:string|null):string{
 if(typeof raw!=='string')return ''
 return raw.trim().replace(/\s+/g,' ').slice(0,40)
}

export function generateAutoAnimalTag():string{
 return 'RPA-'+crypto.randomUUID().replace(/-/g,'').slice(0,10).toUpperCase()
}

export function addRegisteredAnimalToFarmer(
 farmer:Farmer,
 input:{
  species:AnimalSpecies
  customName?:string|null
  tag?:string|null
  nextLivestockCounts?:LivestockCounts
 }
):{ok:true;tag:string;farmer:Farmer}|{ok:false;reason:'duplicate_tag'}{
 const cleanTag=normalizeAnimalTagInput(input.tag)
 const existingTags=new Set([
  ...(farmer.animals||[]).map(t=>normalizeAnimalTagInput(t).toLowerCase()),
  ...(farmer.animalDetails||[]).map(a=>normalizeAnimalTagInput(a.tag).toLowerCase())
 ].filter(Boolean))
 if(cleanTag&&existingTags.has(cleanTag.toLowerCase())){
  return {ok:false,reason:'duplicate_tag'}
 }
 const finalTag=cleanTag||generateAutoAnimalTag()
 const cleanCustom=input.species==='other'?normalizeCustomAnimalName(input.customName):''
 const newRecord:AnimalRecord={
  tag:finalTag,
  species:input.species,
  ...(cleanCustom?{breed:cleanCustom}:{})
 }
 return {
  ok:true,
  tag:finalTag,
  farmer:{
   ...farmer,
   animals:[...(farmer.animals||[]),finalTag],
   animalDetails:[...(farmer.animalDetails||[]),newRecord],
   ...(input.nextLivestockCounts?{livestockCounts:normalizeLivestockCounts(input.nextLivestockCounts)}:{})
  }
 }
}

export function getRegisteredAnimalsForRemoval(
 farmer:Farmer|null|undefined,
 species:AnimalSpecies,
 customName?:string|null
):AnimalRecord[]{
 if(!farmer)return []
 const records:AnimalRecord[]=farmer.animalDetails?.length
  ?farmer.animalDetails
  :(farmer.animals||[]).map(tag=>({tag,species:'other' as const,breed:'',ageMonths:null}))
 if(species!=='other'){
  return records.filter(a=>a.species===species)
 }
 const targetLower=normalizeCustomAnimalName(customName).toLowerCase()
 if(targetLower){
  return records.filter(a=>a.species==='other'&&normalizeCustomAnimalName(a.breed).toLowerCase()===targetLower)
 }
 return records.filter(a=>a.species==='other'&&!normalizeCustomAnimalName(a.breed))
}

export function removeRegisteredAnimalFromFarmer(
 farmer:Farmer,
 animalTag:string,
 nextLivestockCounts?:LivestockCounts
):Farmer{
 const nextAnimals=(farmer.animals||[]).filter(tag=>tag!==animalTag)
 const nextDetails=farmer.animalDetails?farmer.animalDetails.filter(a=>a.tag!==animalTag):undefined
 return {
  ...farmer,
  animals:nextAnimals,
  ...(nextDetails?{animalDetails:nextDetails}:{}),
  ...(nextLivestockCounts?{livestockCounts:normalizeLivestockCounts(nextLivestockCounts)}:{})
 }
}

// A farmer belongs to exactly 1 ward; a technician can cover multiple wards.
// Farmers in a shared ward appear in every technician assigned to that ward.
export function getWardFarmersForTechnician(
 technician:Pick<User,'wards'>|undefined|null,
 farmers:Farmer[],
 users?:User[]
):Farmer[]{
 const wards=new Set((technician?.wards||[]).filter(w=>Number.isInteger(w)&&w>=1&&w<=7))
 if(!wards.size)return []
 const inactiveFarmerIds=new Set(
  (users||[])
   .filter(u=>u.role==='farmer'&&!u.active&&u.farmerId)
   .map(u=>u.farmerId as string)
 )
 return farmers
  .filter(f=>wards.has(f.ward)&&!inactiveFarmerIds.has(f.id))
  .slice()
  .sort((a,b)=>a.ward-b.ward||a.name.localeCompare(b.name))
}

// Lists active technicians assigned to a farmer's single registered ward.
export function getWardTechniciansForFarmer(
 farmer:Pick<Farmer,'ward'>|undefined|null,
 users:User[]
):User[]{
 if(!farmer||!Number.isInteger(farmer.ward)||farmer.ward<1||farmer.ward>7)return []
 return users
  .filter(u=>u.role==='technician'&&u.active&&Array.isArray(u.wards)&&u.wards.includes(farmer.ward))
  .slice()
  .sort((a,b)=>a.name.localeCompare(b.name))
}

export interface AnimalHistoryEntry {
 id:string
 date:string
 serviceType:ServiceType
 status:'pending'|'approved'|'rejected'
 animalTag?:string
 species?:AnimalSpecies|''
 breed?:string
 bull?:string
 symptoms?:string
 medicine?:string
 vaccine?:string
 dose?:string
 notes?:string
 technicianId?:string
 technicianName?:string
 isHistorical:boolean
 historicalOutcome?:string
 nonReturnCheckDate?:string|null
 expectedCalvingDate?:string|null
 earnedAmountNpr?:number
}

export interface AnimalProfileSummary {
 tag:string
 species?:AnimalSpecies
 breed?:string
 ageMonths?:number|null
 serviceCount:number
 lastServiceDate:string|null
 lastServiceType:ServiceType|null
 entries:AnimalHistoryEntry[]
}

export interface FarmerAnimalHistory {
 animals:AnimalProfileSummary[]
 untaggedEntries:AnimalHistoryEntry[]
 allEntries:AnimalHistoryEntry[]
}

export function buildFarmerAnimalHistory(
 farmer:Pick<Farmer,'id'|'animals'|'animalDetails'>|undefined|null,
 logs:Log[],
 technicianRequests:TechnicianRequest[]=[],
 users:User[]=[]
):FarmerAnimalHistory{
 if(!farmer)return {animals:[],untaggedEntries:[],allEntries:[]}
 const userMap=new Map(users.map(u=>[u.id,u]))
 const resolveTechName=(techId?:string,fallbackName?:string)=>{
  if(techId){
   const u=userMap.get(techId)
   if(u&&(u.name||u.nameNe))return u.name||u.nameNe
  }
  return fallbackName||''
 }

 const farmerLogs=logs.filter(l=>l.farmerId===farmer.id&&l.status==='approved')
 const logIds=new Set(farmerLogs.map(l=>l.id))
 const linkedRequestIds=new Set(farmerLogs.map(l=>l.requestId).filter(Boolean) as string[])

 type SortableEntry={entry:AnimalHistoryEntry;sortTime:string}
 const combined:SortableEntry[]=[]

 for(const l of farmerLogs){
  const cleanTag=l.animalTag?.trim()||undefined
  const cleanSpecies:AnimalSpecies|undefined=l.species==='cow'||l.species==='buffalo'||l.species==='goat'||l.species==='other'?l.species:undefined
  const noteParts=[l.notes,l.locationVerification?.problemNote].map(s=>s?.trim()).filter(Boolean)
  const dedupedNotes=Array.from(new Set(noteParts)).join(' · ')
  combined.push({
   sortTime:l.checkedOutAt||`${l.date}T00:00:00`,
   entry:{
    id:l.id,
    date:l.date,
    serviceType:l.type,
    status:l.status,
    ...(cleanTag?{animalTag:cleanTag}:{}),
    ...(cleanSpecies?{species:cleanSpecies}:{}),
    ...(l.breed?{breed:l.breed}:{}),
    ...(l.bull?{bull:l.bull}:{}),
    ...(l.symptoms?{symptoms:l.symptoms}:{}),
    ...(l.medicine?{medicine:l.medicine}:{}),
    ...(l.vaccine?{vaccine:l.vaccine}:{}),
    ...(l.dose?{dose:l.dose}:{}),
    ...(dedupedNotes?{notes:dedupedNotes}:{}),
    ...(l.userId?{technicianId:l.userId}:{}),
    technicianName:resolveTechName(l.userId),
    isHistorical:Boolean(l.historical),
    ...(l.historical?.outcome?{historicalOutcome:l.historical.outcome}:{}),
    nonReturnCheckDate:l.nonReturnCheckDate??null,
    expectedCalvingDate:l.expectedCalvingDate??null,
    ...(!l.historical&&typeof l.rate==='number'&&Number.isFinite(l.rate)&&l.rate>=0?{earnedAmountNpr:l.rate}:{})
   }
  })
 }

 for(const r of technicianRequests){
  if(r.farmerId!==farmer.id||r.status!=='completed'||!isApprovedRequest(r))continue
  if(linkedRequestIds.has(r.id))continue
  if(r.linkedLogId&&logIds.has(r.linkedLogId))continue
  const cleanTag=r.animalTag?.trim()||undefined
  const status:AnimalHistoryEntry['status']='approved'
  const date=(r.completedAt?r.completedAt.slice(0,10):r.requestedDate)||''
  const techId=r.completedByUserId||r.acceptedByUserId
  const notes=[r.notes,r.completionProblemNote].map(s=>s?.trim()).filter(Boolean).join(' · ')
  combined.push({
   sortTime:r.completedAt||r.requestedAt||`${date}T00:00:00`,
   entry:{
    id:`req-${r.id}`,
    date,
    serviceType:r.serviceType,
    status,
    ...(cleanTag?{animalTag:cleanTag}:{}),
    ...(r.animalSpecies?{species:r.animalSpecies}:{}),
    ...(notes?{notes}:{}),
    ...(techId?{technicianId:techId}:{}),
    technicianName:resolveTechName(techId,r.completedByName||r.acceptedByName),
    isHistorical:false,
    ...(typeof r.earnedAmountNpr==='number'&&Number.isFinite(r.earnedAmountNpr)&&r.earnedAmountNpr>=0?{earnedAmountNpr:r.earnedAmountNpr}:{})
   }
  })
 }

 combined.sort((a,b)=>{
  const dateDiff=b.entry.date.localeCompare(a.entry.date)
  if(dateDiff!==0)return dateDiff
  return b.sortTime.localeCompare(a.sortTime)
 })
 const allEntries=combined.map(x=>x.entry)

 const profiles=new Map<string,AnimalProfileSummary>()
 const upsertProfile=(tag:string,patch?:{species?:AnimalSpecies;breed?:string;ageMonths?:number|null})=>{
  const cleanTag=tag.trim()
  if(!cleanTag)return
  const key=cleanTag.toLowerCase()
  const existing=profiles.get(key)
  if(existing){
   if(!existing.species&&patch?.species)existing.species=patch.species
   if(!existing.breed&&patch?.breed)existing.breed=patch.breed
   if(existing.ageMonths==null&&patch?.ageMonths!=null)existing.ageMonths=patch.ageMonths
   return
  }
  profiles.set(key,{
   tag:cleanTag,
   ...(patch?.species?{species:patch.species}:{}),
   ...(patch?.breed?{breed:patch.breed}:{}),
   ...(patch?.ageMonths!==undefined?{ageMonths:patch.ageMonths}:{}),
   serviceCount:0,
   lastServiceDate:null,
   lastServiceType:null,
   entries:[]
  })
 }

 for(const detail of farmer.animalDetails||[]){
  if(detail?.tag)upsertProfile(detail.tag,{species:detail.species,breed:detail.breed||undefined,ageMonths:detail.ageMonths??null})
 }
 for(const tag of farmer.animals||[]){
  if(tag)upsertProfile(tag)
 }

 const untaggedEntries:AnimalHistoryEntry[]=[]
 for(const entry of allEntries){
  if(!entry.animalTag){
   untaggedEntries.push(entry)
   continue
  }
  const key=entry.animalTag.toLowerCase()
  if(!profiles.has(key)){
   upsertProfile(entry.animalTag,{
    species:entry.species?entry.species as AnimalSpecies:undefined,
    breed:entry.breed||undefined
   })
  }
  const profile=profiles.get(key)!
  if(!profile.species&&entry.species)profile.species=entry.species as AnimalSpecies
  if(!profile.breed&&entry.breed)profile.breed=entry.breed
  profile.entries.push(entry)
  profile.serviceCount=profile.entries.length
  if(!profile.lastServiceDate){
   profile.lastServiceDate=entry.date
   profile.lastServiceType=entry.serviceType
  }
 }

 const animals=Array.from(profiles.values()).sort((a,b)=>{
  if(b.serviceCount!==a.serviceCount)return b.serviceCount-a.serviceCount
  return a.tag.localeCompare(b.tag)
 })

 return {animals,untaggedEntries,allEntries}
}
