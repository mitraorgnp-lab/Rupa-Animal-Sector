import test from 'node:test'
import assert from 'node:assert/strict'
import {
 getWardFarmersForTechnician,
 getWardTechniciansForFarmer,
 initialLivestockCountsForFarmer,
 livestockSpeciesBreakdown,
 normalizeLivestockCounts,
 totalLivestockHeadcount
} from '../src/lib/farmerLivestock.ts'
import {changes} from '../src/lib/workspaceChanges.ts'

test('livestock counts normalize safely, calculate headcount, and emit farmer_livestock change',()=>{
 const normalized=normalizeLivestockCounts({cow:2.9,buffalo:-3,goat:4,other:1,otherNote:'  Pig & Poultry  '})
 assert.deepEqual(normalized,{cow:2,buffalo:0,goat:4,other:1,otherNote:'Pig & Poultry'})

 const clearedNote=normalizeLivestockCounts({cow:2,buffalo:1,goat:0,other:0,otherNote:'Should clear'})
 assert.deepEqual(clearedNote,{cow:2,buffalo:1,goat:0,other:0})

 const farmerWithTagsOnly={
  id:'f1',name:'Sita',nameNe:'सीता',phone:'9846011001',ward:1,tole:'Simpani',
  animals:['C-1','B-1'],
  animalDetails:[{tag:'C-1',species:'cow'},{tag:'B-1',species:'buffalo'}]
 }
 assert.deepEqual(initialLivestockCountsForFarmer(farmerWithTagsOnly),{cow:1,buffalo:1,goat:0,other:0})
 assert.equal(totalLivestockHeadcount(farmerWithTagsOnly),2)

 const farmerWithCounts={
  ...farmerWithTagsOnly,
  livestockCounts:{cow:3,buffalo:2,goat:5,other:2,otherNote:'Sheep'}
 }
 assert.equal(totalLivestockHeadcount(farmerWithCounts),12)
 assert.deepEqual(livestockSpeciesBreakdown(farmerWithCounts),[
  {species:'cow',count:3},
  {species:'buffalo',count:2},
  {species:'goat',count:5},
  {species:'other',count:2}
 ])

 const baseState={
  users:[],
  farmers:[farmerWithTagsOnly],
  logs:[],
  rates:{ai:null,pd:null,vaccination:null,treatment:null,other:null}
 }
 const nextState={
  ...baseState,
  farmers:[farmerWithCounts]
 }
 const cmds=changes(baseState,nextState)
 assert.deepEqual(cmds,[{
  kind:'farmer_livestock',
  data:{id:'f1',livestockCounts:{cow:3,buffalo:2,goat:5,other:2,otherNote:'Sheep'}}
 }])
})

test('ward farmer list repeats shared-ward farmers across multiple technicians and farmer sees ward technicians',()=>{
 const farmers=[
  {id:'f1',name:'Sita',nameNe:'सीता',phone:'9846011001',ward:1,tole:'Phalyangkot',animals:[]},
  {id:'f2',name:'Kamala',nameNe:'कमला',phone:'9846011002',ward:2,tole:'Thumki',animals:[]},
  {id:'f3',name:'Narayan',nameNe:'नारायण',phone:'9846011003',ward:3,tole:'Deurali',animals:[]},
  {id:'f4',name:'Inactive Farmer',nameNe:'निष्क्रिय',phone:'9846011004',ward:2,tole:'Khume',animals:[]}
 ]
 const users=[
  {id:'t1',name:'Bikash',nameNe:'विकास',phone:'9856022001',email:'',role:'technician',wards:[1,2],active:true,licenseNumber:'L-1'},
  {id:'t2',name:'Asha',nameNe:'आशा',phone:'9856022002',email:'',role:'technician',wards:[2,3],active:true,licenseNumber:'L-2'},
  {id:'t3',name:'Inactive Tech',nameNe:'निष्क्रिय',phone:'9856022003',email:'',role:'technician',wards:[2],active:false,licenseNumber:'L-3'},
  {id:'u-f4',name:'Inactive Farmer',nameNe:'निष्क्रिय',phone:'9846011004',email:'',role:'farmer',wards:[2],active:false,farmerId:'f4'}
 ]

 // Tech 1 (Wards 1, 2) sees f1 and f2; Tech 2 (Wards 2, 3) sees f2 and f3 (f2 repeats on both!)
 const t1Farmers=getWardFarmersForTechnician(users[0],farmers,users)
 const t2Farmers=getWardFarmersForTechnician(users[1],farmers,users)
 assert.deepEqual(t1Farmers.map(f=>f.id),['f1','f2'])
 assert.deepEqual(t2Farmers.map(f=>f.id),['f2','f3'])

 // Farmer f2 in Ward 2 sees BOTH active technicians assigned to Ward 2 (Bikash & Asha), NOT inactive tech
 const ward2Techs=getWardTechniciansForFarmer(farmers[1],users)
 assert.deepEqual(ward2Techs.map(t=>t.id),['t2','t1'])

 // Farmer f1 in Ward 1 sees ONLY Bikash
 const ward1Techs=getWardTechniciansForFarmer(farmers[0],users)
 assert.deepEqual(ward1Techs.map(t=>t.id),['t1'])
})
