import test from 'node:test'
import assert from 'node:assert/strict'
import {
 addCustomAnimalToLivestockCounts,
 addRegisteredAnimalToFarmer,
 animalCardPhoto,
 animalDisplayLabel,
 buildFarmerAnimalHistory,
 extractCustomAnimalCounts,
 extractCustomAnimalTypes,
 getRegisteredAnimalsForRemoval,
 getWardFarmersForTechnician,
 getWardTechniciansForFarmer,
 incrementLivestockCountForRegistration,
 initialLivestockCountsForFarmer,
 livestockDisplayEntries,
 livestockSpeciesBreakdown,
 normalizeAnimalTagInput,
 normalizeCustomAnimalName,
 normalizeLivestockCounts,
 registeredSpeciesCounts,
 removeRegisteredAnimalFromFarmer,
 setCustomAnimalCountInLivestockCounts,
 setUnnamedOtherCountInLivestockCounts,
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

test('custom animal helpers normalize names, deduplicate, and display Dog like Cow and Buffalo',()=>{
 assert.equal(normalizeCustomAnimalName('  dog  '),'Dog')
 assert.equal(normalizeCustomAnimalName('  golden   dog '),'Golden dog')
 assert.equal(normalizeCustomAnimalName('कुकुर'),'कुकुर')
 assert.equal(normalizeCustomAnimalName('   '),'')
 assert.equal(normalizeCustomAnimalName(null),'')

 const farmer={
  id:'f-dog',name:'Ram',nameNe:'राम',phone:'9846011099',ward:1,tole:'Simpani',
  animals:['C-1','D-1','D-2'],
  animalDetails:[
   {tag:'C-1',species:'cow',breed:'Jersey'},
   {tag:'D-1',species:'other',breed:'dog'},
   {tag:'D-2',species:'other',breed:'Dog'}
  ],
  livestockCounts:{cow:1,buffalo:2,goat:0,other:3,otherNote:'Dog 2, Pig 1'}
 }

 assert.deepEqual(extractCustomAnimalTypes(farmer),['Dog','Pig'])
 assert.equal(animalDisplayLabel({species:'cow',breed:'Jersey'},'en'),'Cow')
 assert.equal(animalDisplayLabel({species:'buffalo'},'ne'),'भैंसी')
 assert.equal(animalDisplayLabel({species:'other',breed:'dog'},'en'),'Dog')
 assert.equal(animalDisplayLabel({species:'other',breed:''},'en'),'Other')
 assert.equal(animalDisplayLabel({species:'other',breed:''},'ne'),'अन्य')

 assert.equal(animalCardPhoto('cow'),'/animals/cow-photo.jpg')
 assert.equal(animalCardPhoto('buffalo'),'/animals/buffalo-photo.jpg')
 assert.equal(animalCardPhoto('goat'),'/animals/goat-photo.jpg')
 assert.equal(animalCardPhoto('other','Pig'),'/animals/pig-photo.jpg')
 assert.equal(animalCardPhoto('other','बङ्गुर'),'/animals/pig-photo.jpg')
 assert.equal(animalCardPhoto('other','Hen'),'/animals/hen-photo.jpg')
 assert.equal(animalCardPhoto('other','कुखुरा'),'/animals/hen-photo.jpg')
 assert.equal(animalCardPhoto('other','Duck'),'/animals/duck-photo.jpg')
 assert.equal(animalCardPhoto('other','Dog'),'/animals/dog-photo.jpg')
 assert.equal(animalCardPhoto('other','कुकुर'),'/animals/dog-photo.jpg')
 assert.equal(animalCardPhoto('other',''),'/animals/other-photo.jpg')

 assert.deepEqual(livestockDisplayEntries(farmer),[
  {key:'cow',species:'cow',count:1},
  {key:'buffalo',species:'buffalo',count:2},
  {key:'custom:dog',species:'other',count:2,customName:'Dog'},
  {key:'custom:pig',species:'other',count:1,customName:'Pig'}
 ])

 // Custom animal from otherNote only when other > 0; ignored when other === 0
 const noteOnlyFarmer={
  id:'f-note',name:'Sita',nameNe:'सीता',phone:'9846011098',ward:2,tole:'Thumki',
  animals:[],
  animalDetails:[],
  livestockCounts:{cow:0,buffalo:1,goat:0,other:2,otherNote:'Dog'}
 }
 assert.deepEqual(extractCustomAnimalTypes(noteOnlyFarmer),['Dog'])
 assert.deepEqual(livestockDisplayEntries(noteOnlyFarmer),[
  {key:'buffalo',species:'buffalo',count:1},
  {key:'custom:dog',species:'other',count:1,customName:'Dog'},
  {key:'other',species:'other',count:1}
 ])

 const zeroOtherFarmer={...noteOnlyFarmer,livestockCounts:{cow:0,buffalo:1,goat:0,other:0,otherNote:'Dog'}}
 assert.deepEqual(extractCustomAnimalTypes(zeroOtherFarmer),[])
})

test('addCustomAnimalToLivestockCounts persists custom animal types and avoids duplicates',()=>{
 const baseFarmer={
  id:'f-add',name:'Gita',nameNe:'गीता',phone:'9846011055',ward:2,tole:'Thumki',
  animals:[],animalDetails:[],
  livestockCounts:{cow:1,buffalo:1,goat:0,other:0}
 }
 const addedDog=addCustomAnimalToLivestockCounts(baseFarmer,'  dog ')
 assert.equal(addedDog.changed,true)
 assert.equal(addedDog.name,'Dog')
 assert.deepEqual(addedDog.livestockCounts,{cow:1,buffalo:1,goat:0,other:1,otherNote:'Dog'})

 const withDog={...baseFarmer,livestockCounts:addedDog.livestockCounts}
 assert.deepEqual(extractCustomAnimalTypes(withDog),['Dog'])

 const baseState={users:[],farmers:[baseFarmer],logs:[],rates:{ai:null,pd:null,vaccination:null,treatment:null,other:null}}
 const nextState={...baseState,farmers:[withDog]}
 assert.deepEqual(changes(baseState,nextState),[{
  kind:'farmer_livestock',
  data:{id:'f-add',livestockCounts:{cow:1,buffalo:1,goat:0,other:1,otherNote:'Dog'}}
 }])

 const dupDog=addCustomAnimalToLivestockCounts(withDog,'Dog')
 assert.equal(dupDog.changed,false)
 assert.equal(dupDog.name,'Dog')
 assert.deepEqual(dupDog.livestockCounts,withDog.livestockCounts)

 const addedPig=addCustomAnimalToLivestockCounts(withDog,'pig')
 assert.equal(addedPig.changed,true)
 assert.equal(addedPig.name,'Pig')
 assert.deepEqual(addedPig.livestockCounts,{cow:1,buffalo:1,goat:0,other:2,otherNote:'Dog, Pig'})
 assert.deepEqual(extractCustomAnimalTypes({...withDog,livestockCounts:addedPig.livestockCounts}),['Dog','Pig'])
})

test('registered animals count toward My livestock counts even when DB livestockCounts starts at 0 and increment on new registration',()=>{
 const farmerFromDb={
  id:'f-reg',name:'Ramesh',nameNe:'रमेश',phone:'9846011077',ward:2,tole:'Thumki',
  animals:['RPA-6545BD841C','RPA-6FE2BC29EE'],
  animalDetails:[
   {tag:'RPA-6545BD841C',species:'cow'},
   {tag:'RPA-6FE2BC29EE',species:'other',breed:'Dog'}
  ],
  livestockCounts:{cow:0,buffalo:0,goat:0,other:0}
 }
 assert.deepEqual(registeredSpeciesCounts(farmerFromDb),{cow:1,buffalo:0,goat:0,other:1})
 assert.deepEqual(initialLivestockCountsForFarmer(farmerFromDb),{cow:1,buffalo:0,goat:0,other:1})
 assert.equal(totalLivestockHeadcount(farmerFromDb),2)

 const afterSecondCow=incrementLivestockCountForRegistration(farmerFromDb,'cow')
 assert.deepEqual(afterSecondCow,{cow:2,buffalo:0,goat:0,other:1})

 const afterSecondDog=incrementLivestockCountForRegistration(farmerFromDb,'other','Dog')
 assert.deepEqual(afterSecondDog,{cow:1,buffalo:0,goat:0,other:2,otherNote:'Dog'})

 const withManualHigher={...farmerFromDb,livestockCounts:{cow:3,buffalo:0,goat:0,other:1,otherNote:'Dog'}}
 assert.deepEqual(incrementLivestockCountForRegistration(withManualHigher,'cow'),{cow:4,buffalo:0,goat:0,other:1,otherNote:'Dog'})
 assert.deepEqual(incrementLivestockCountForRegistration(withManualHigher,'other','dog'),{cow:3,buffalo:0,goat:0,other:2,otherNote:'Dog'})
})

test('custom animal stepper helpers increase, decrease, zero out, parse Nepali digits, and preserve unnamed other',()=>{
 const farmer={
  id:'f-step',name:'Hari',nameNe:'हरि',phone:'9846011077',ward:1,tole:'Simpani',
  animals:['D-1'],
  animalDetails:[{tag:'D-1',species:'other',breed:'Dog'}],
  livestockCounts:{cow:3,buffalo:0,goat:0,other:1,otherNote:'Dog: 1'}
 }

 // Increase Dog from 1 to 3
 const dog3=setCustomAnimalCountInLivestockCounts(farmer,farmer.livestockCounts,'Dog',3)
 assert.deepEqual(dog3,{cow:3,buffalo:0,goat:0,other:3,otherNote:'Dog: 3'})

 // Add Pig with count 2
 const dog3Pig2=setCustomAnimalCountInLivestockCounts(farmer,dog3,'pig',2)
 assert.deepEqual(dog3Pig2,{cow:3,buffalo:0,goat:0,other:5,otherNote:'Dog: 3, Pig: 2'})
 assert.deepEqual(livestockDisplayEntries({...farmer,livestockCounts:dog3Pig2}),[
  {key:'cow',species:'cow',count:3},
  {key:'custom:dog',species:'other',count:3,customName:'Dog'},
  {key:'custom:pig',species:'other',count:2,customName:'Pig'}
 ])

 // Decrease unregistered Pig to 0 while Dog stays 3 -> Pig is removed from otherNote, counts, display, and Home picker
 const dog3Pig0=setCustomAnimalCountInLivestockCounts(farmer,dog3Pig2,'Pig',0)
 assert.equal(dog3Pig0.other,3)
 assert.equal(dog3Pig0.otherNote,'Dog: 3')
 const unregisteredFarmer={...farmer,animalDetails:[],animals:[]}
 assert.deepEqual(extractCustomAnimalCounts(unregisteredFarmer,dog3Pig0),{
  entries:[{name:'Dog',count:3}],
  unnamedOther:0
 })
 assert.deepEqual(extractCustomAnimalTypes({...unregisteredFarmer,livestockCounts:dog3Pig0}),['Dog'])
 assert.deepEqual(livestockDisplayEntries({...unregisteredFarmer,livestockCounts:dog3Pig0}),[
  {key:'cow',species:'cow',count:3},
  {key:'custom:dog',species:'other',count:3,customName:'Dog'}
 ])

 // Legacy note with explicit ": 0" hides zero-count unregistered animal from both counts and Home picker
 const legacyZero={...unregisteredFarmer,livestockCounts:{cow:0,buffalo:0,goat:0,other:2,otherNote:'Pig: 2, Dog: 0'}}
 assert.deepEqual(extractCustomAnimalCounts(legacyZero),{entries:[{name:'Pig',count:2}],unnamedOther:0})
 assert.deepEqual(extractCustomAnimalTypes(legacyZero),['Pig'])

 // Decrease all custom animals to 0 -> other: 0 and otherNote cleared
 const allZero=setCustomAnimalCountInLivestockCounts(unregisteredFarmer,dog3Pig0,'Dog',0)
 assert.deepEqual(allZero,{cow:3,buffalo:0,goat:0,other:0})

 // Nepali digits in otherNote parse cleanly
 const nepaliFarmer={...farmer,animalDetails:[],livestockCounts:{cow:0,buffalo:0,goat:0,other:3,otherNote:'बङ्गुर: ३'}}
 assert.deepEqual(extractCustomAnimalCounts(nepaliFarmer),{
  entries:[{name:'बङ्गुर',count:3}],
  unnamedOther:0
 })

 // Adjusting unnamedOther preserves named custom animal counts
 const withUnnamed=setUnnamedOtherCountInLivestockCounts(farmer,dog3Pig2,2)
 assert.deepEqual(withUnnamed,{cow:3,buffalo:0,goat:0,other:7,otherNote:'Dog: 3, Pig: 2'})
 assert.deepEqual(extractCustomAnimalCounts(farmer,withUnnamed),{
  entries:[{name:'Dog',count:3},{name:'Pig',count:2}],
  unnamedOther:2
 })
})

test('getRegisteredAnimalsForRemoval and removeRegisteredAnimalFromFarmer allow decreasing registered counts to zero',()=>{
 const farmer={
  id:'f-rem',name:'Johan',nameNe:'जोहन',phone:'9846011088',ward:1,tole:'Khume',
  animals:['C-1','C-2','D-1','OC-1','U-1'],
  animalDetails:[
   {tag:'C-1',species:'cow'},
   {tag:'C-2',species:'cow'},
   {tag:'D-1',species:'other',breed:'Dog'},
   {tag:'OC-1',species:'other',breed:'Cow'},
   {tag:'U-1',species:'other',breed:''}
  ],
  livestockCounts:{cow:2,buffalo:0,goat:0,other:3,otherNote:'Dog: 1, Cow: 1'}
 }

 assert.deepEqual(getRegisteredAnimalsForRemoval(farmer,'cow').map(a=>a.tag),['C-1','C-2'])
 assert.deepEqual(getRegisteredAnimalsForRemoval(farmer,'buffalo'),[])
 assert.deepEqual(getRegisteredAnimalsForRemoval(farmer,'other','dog').map(a=>a.tag),['D-1'])
 assert.deepEqual(getRegisteredAnimalsForRemoval(farmer,'other','Cow').map(a=>a.tag),['OC-1'])
 assert.deepEqual(getRegisteredAnimalsForRemoval(farmer,'other').map(a=>a.tag),['U-1'])

 const afterC1=removeRegisteredAnimalFromFarmer(farmer,'C-1',{cow:1,buffalo:0,goat:0,other:3,otherNote:'Dog: 1, Cow: 1'})
 assert.deepEqual(afterC1.animals,['C-2','D-1','OC-1','U-1'])
 assert.equal(registeredSpeciesCounts(afterC1).cow,1)
 assert.equal(initialLivestockCountsForFarmer(afterC1).cow,1)

 const afterC2=removeRegisteredAnimalFromFarmer(afterC1,'C-2',{cow:0,buffalo:0,goat:0,other:3,otherNote:'Dog: 1, Cow: 1'})
 assert.equal(registeredSpeciesCounts(afterC2).cow,0)
 assert.equal(initialLivestockCountsForFarmer(afterC2).cow,0)
})

test('addRegisteredAnimalToFarmer supports optional custom ID, blocks duplicates, and generates Auto ID when blank',()=>{
 assert.equal(normalizeAnimalTagInput('  C-101  '),'C-101')
 assert.equal(normalizeAnimalTagInput('   '),'')
 assert.equal(normalizeAnimalTagInput('TAG   99'),'TAG 99')

 const baseFarmer={
  id:'f-add-id',name:'Sita',nameNe:'सीता',phone:'9846011066',ward:2,tole:'Thumki',
  animals:[],animalDetails:[],
  livestockCounts:{cow:0,buffalo:0,goat:0,other:0}
 }

 // Custom ID
 const withCustom=addRegisteredAnimalToFarmer(baseFarmer,{
  species:'cow',
  tag:'  C-101  ',
  nextLivestockCounts:{cow:1,buffalo:0,goat:0,other:0}
 })
 assert.equal(withCustom.ok,true)
 if(!withCustom.ok)return
 assert.equal(withCustom.tag,'C-101')
 assert.deepEqual(withCustom.farmer.animals,['C-101'])
 assert.deepEqual(withCustom.farmer.animalDetails,[{tag:'C-101',species:'cow'}])
 assert.equal(withCustom.farmer.livestockCounts?.cow,1)

 // Duplicate tag (case-insensitive) blocked
 const dup=addRegisteredAnimalToFarmer(withCustom.farmer,{species:'cow',tag:'c-101'})
 assert.deepEqual(dup,{ok:false,reason:'duplicate_tag'})

 // Blank tag auto-generates RPA-XXXXXXXXXX ID
 const withAuto=addRegisteredAnimalToFarmer(withCustom.farmer,{
  species:'other',
  customName:'dog',
  tag:'',
  nextLivestockCounts:{cow:1,buffalo:0,goat:0,other:1,otherNote:'Dog: 1'}
 })
 assert.equal(withAuto.ok,true)
 if(!withAuto.ok)return
 assert.match(withAuto.tag,/^RPA-[A-F0-9]{10}$/)
 assert.equal(withAuto.farmer.animals.length,2)
 assert.deepEqual(withAuto.farmer.animalDetails?.[1],{tag:withAuto.tag,species:'other',breed:'Dog'})
})

test('buildFarmerAnimalHistory deduplicates logs & completed requests, matches tags case-insensitively, and orders newest-first',()=>{
 const farmer={
  id:'f-hist',
  name:'Sita',
  nameNe:'सीता',
  phone:'9846000001',
  ward:1,
  tole:'Simpani',
  animals:['C-101','B-202'],
  animalDetails:[{tag:'C-101',species:'cow',breed:'Jersey',ageMonths:36}]
 }
 const users=[{id:'t-1',name:'Bikash',nameNe:'विकास',phone:'9800000001',email:'',role:'technician',wards:[1],active:true}]
 const logs=[
  {id:'l-1',farmerId:'f-hist',userId:'t-1',type:'ai',date:'2026-12-20',species:'cow',breed:'Jersey',bull:'J-7',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'AI done',animalTag:'c-101',feedback:'completed',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:300,requestId:'r-linked'},
  {id:'l-2',farmerId:'f-hist',userId:'t-1',type:'treatment',date:'2026-12-10',species:'cow',breed:'',bull:'',symptoms:'Fever',medicine:'Meloxicam',vaccine:'',dose:'5ml',notes:'Recovered',animalTag:'C-101',feedback:'completed',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:200},
  {id:'l-pending',farmerId:'f-hist',userId:'t-1',type:'treatment',date:'2026-12-21',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Pending visit',animalTag:'C-101',feedback:'completed',lat:null,lng:null,accuracy:null,photo:null,status:'pending',reason:'',rate:150},
  {id:'l-rejected',farmerId:'f-hist',userId:'t-1',type:'vaccination',date:'2026-12-22',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Rejected visit',animalTag:'C-101',feedback:'completed',lat:null,lng:null,accuracy:null,photo:null,status:'rejected',reason:'Bad note',rate:100},
  {id:'l-untagged',farmerId:'f-hist',userId:'t-1',type:'vaccination',date:'2026-12-05',species:'',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'FMD',dose:'2ml',notes:'Herd camp',feedback:'completed',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:100},
  {id:'l-other',farmerId:'someone-else',userId:'t-1',type:'ai',date:'2026-12-25',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',animalTag:'X-9',feedback:'completed',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250}
 ]
 const requests=[
  {id:'r-linked',farmerId:'f-hist',requestedByUserId:'u-1',serviceType:'ai',animalTag:'C-101',notes:'Dup',requestedDate:'2026-12-20',requestedAt:'2026-12-20T08:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'completed',completedByUserId:'t-1',completedAt:'2026-12-20T09:00:00Z',approvalStatus:'approved',linkedLogId:'l-1'},
  {id:'r-standalone',farmerId:'f-hist',requestedByUserId:'u-1',serviceType:'pd',animalSpecies:'buffalo',animalTag:'B-202',notes:'Check pregnancy',completionProblemNote:'Positive',requestedDate:'2026-12-24',requestedAt:'2026-12-24T08:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'completed',completedByUserId:'t-1',completedAt:'2026-12-24T09:00:00Z',approvalStatus:'approved',earnedAmountNpr:400},
  {id:'r-completed-pending',farmerId:'f-hist',requestedByUserId:'u-1',serviceType:'treatment',animalTag:'C-101',notes:'Awaiting review',completionProblemNote:'Pending',requestedDate:'2026-12-23',requestedAt:'2026-12-23T08:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'completed',completedByUserId:'t-1',completedAt:'2026-12-23T09:00:00Z',approvalStatus:'pending'},
  {id:'r-completed-rejected',farmerId:'f-hist',requestedByUserId:'u-1',serviceType:'treatment',animalTag:'B-202',notes:'Rejected call',completionProblemNote:'Rejected',requestedDate:'2026-12-23',requestedAt:'2026-12-23T07:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'completed',completedByUserId:'t-1',completedAt:'2026-12-23T07:30:00Z',approvalStatus:'rejected'},
  {id:'r-pending',farmerId:'f-hist',requestedByUserId:'u-1',serviceType:'treatment',animalTag:'C-101',notes:'Open call',requestedDate:'2026-12-25',requestedAt:'2026-12-25T08:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'pending'}
 ]

 const history=buildFarmerAnimalHistory(farmer,logs,requests,users)
 // 4 approved total (pending/rejected logs and requests excluded): r-standalone (2026-12-24), l-1 (2026-12-20), l-2 (2026-12-10), l-untagged (2026-12-05)
 assert.deepEqual(history.allEntries.map(e=>e.id),['req-r-standalone','l-1','l-2','l-untagged'])
 assert.ok(history.allEntries.every(e=>e.status==='approved'))
 assert.equal(history.untaggedEntries.length,1)
 assert.equal(history.untaggedEntries[0].id,'l-untagged')

 const cow=history.animals.find(a=>a.tag==='C-101')
 assert.ok(cow)
 assert.equal(cow.serviceCount,2)
 assert.equal(cow.breed,'Jersey')
 assert.equal(cow.ageMonths,36)
 assert.equal(cow.lastServiceDate,'2026-12-20')
 assert.equal(cow.lastServiceType,'ai')

 const buff=history.animals.find(a=>a.tag==='B-202')
 assert.ok(buff)
 assert.equal(buff.serviceCount,1)
 assert.equal(buff.species,'buffalo')
 assert.equal(buff.entries[0].earnedAmountNpr,400)
})
