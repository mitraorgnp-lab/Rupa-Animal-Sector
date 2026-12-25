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
