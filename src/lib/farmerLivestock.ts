import type {AnimalSpecies,Farmer,LivestockCounts,User} from '../data/records.ts'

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

export function initialLivestockCountsForFarmer(farmer?:Farmer|null):LivestockCounts{
 if(!farmer)return emptyLivestockCounts()
 if(hasExplicitLivestockCounts(farmer)){
  return normalizeLivestockCounts(farmer.livestockCounts)
 }
 const counts=emptyLivestockCounts()
 if(farmer.animalDetails?.length){
  for(const item of farmer.animalDetails){
   if(item.species==='cow')counts.cow++
   else if(item.species==='buffalo')counts.buffalo++
   else if(item.species==='goat')counts.goat++
   else counts.other++
  }
 }
 return normalizeLivestockCounts(counts)
}

export function sumLivestockCounts(counts?:Partial<LivestockCounts>|null):number{
 const c=normalizeLivestockCounts(counts)
 return c.cow+c.buffalo+c.goat+c.other
}

export function totalLivestockHeadcount(farmer?:Farmer|null):number{
 if(!farmer)return 0
 const explicitSum=hasExplicitLivestockCounts(farmer)?sumLivestockCounts(farmer.livestockCounts):0
 const taggedCount=Math.max(farmer.animalDetails?.length||0,farmer.animals?.length||0)
 return explicitSum>0?explicitSum:taggedCount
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
   const stripped=part.replace(/^[\d०-९\s.:-]+|[\d०-९\s.:-]+$/g,'').trim()
   add(stripped)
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

export function livestockDisplayEntries(
 farmer?:Farmer|null
):{key:string;species:AnimalSpecies;count:number;customName?:string}[]{
 const counts=initialLivestockCountsForFarmer(farmer)
 const entries:{key:string;species:AnimalSpecies;count:number;customName?:string}[]=[]
 for(const sp of ['cow','buffalo','goat'] as const){
  if(counts[sp]>0)entries.push({key:sp,species:sp,count:counts[sp]})
 }
 const customCounts=new Map<string,{name:string;count:number}>()
 let registeredCustomTotal=0
 if(farmer?.animalDetails?.length){
  for(const item of farmer.animalDetails){
   if(item.species!=='other')continue
   const name=normalizeCustomAnimalName(item.breed)
   if(!name)continue
   const key=name.toLowerCase()
   const prev=customCounts.get(key)
   if(prev)prev.count++
   else customCounts.set(key,{name,count:1})
   registeredCustomTotal++
  }
 }
 const note=farmer?.livestockCounts?.otherNote
 let extraCountBudget=Math.max(0,counts.other-registeredCustomTotal)
 if(counts.other>0&&typeof note==='string'&&note.trim()){
  for(const part of note.split(/[,/&;\n]+/)){
   const stripped=part.replace(/^[\d०-९\s.:-]+|[\d०-९\s.:-]+$/g,'').trim()
   const name=normalizeCustomAnimalName(stripped)
   if(!name)continue
   const key=name.toLowerCase()
   if(customCounts.has(key))continue
   const count=extraCountBudget>0?1:1
   customCounts.set(key,{name,count})
   if(extraCountBudget>0)extraCountBudget--
  }
 }
 let emittedCustomTotal=0
 for(const [key,info] of customCounts.entries()){
  entries.push({key:'custom:'+key,species:'other',count:info.count,customName:info.name})
  emittedCustomTotal+=info.count
 }
 const remainingOther=counts.other-emittedCustomTotal
 if(remainingOther>0){
  entries.push({key:'other',species:'other',count:remainingOther})
 }
 return entries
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
