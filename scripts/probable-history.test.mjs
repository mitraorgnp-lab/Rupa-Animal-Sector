import test from 'node:test'
import assert from 'node:assert/strict'
import {
 DEFAULT_AI_PROBABLE_RANGE,
 buildProbableHistoryEntries,
 normalizeAiProbableRange,
 validateAiProbableRange
} from '../src/lib/probableHistory.ts'

test('validateAiProbableRange and normalizeAiProbableRange enforce valid Cow and Buffalo X-Y day ranges',()=>{
 assert.deepEqual(normalizeAiProbableRange(undefined),DEFAULT_AI_PROBABLE_RANGE)
 assert.equal(validateAiProbableRange({cowMinDays:18,cowMaxDays:24,buffaloMinDays:19,buffaloMaxDays:25}).ok,true)
 assert.deepEqual(validateAiProbableRange({cowMinDays:25,cowMaxDays:20,buffaloMinDays:19,buffaloMaxDays:25}),{ok:false,reason:'invalid_cow_range'})
 assert.deepEqual(validateAiProbableRange({cowMinDays:18,cowMaxDays:24,buffaloMinDays:0,buffaloMaxDays:25}),{ok:false,reason:'invalid_buffalo_range'})
 assert.deepEqual(validateAiProbableRange({cowMinDays:18,cowMaxDays:24,buffaloMinDays:20,buffaloMaxDays:400}),{ok:false,reason:'invalid_buffalo_range'})
})

test('buildProbableHistoryEntries computes Cow/Buffalo X-Y windows, sorts due-now first, deduplicates, and scopes by role',()=>{
 const today='2026-12-25'
 const farmers=[
  {id:'f1',name:'Sita Gurung',nameNe:'सीता गुरुङ',phone:'9846000001',ward:1,tole:'Khume',animals:['C-01','B-02'],animalDetails:[{tag:'C-01',species:'cow'},{tag:'B-02',species:'buffalo'}]},
  {id:'f2',name:'Hari Thapa',nameNe:'हरि थापा',phone:'9846000002',ward:4,tole:'Deurali',animals:['B-10','G-05'],animalDetails:[{tag:'B-10',species:'buffalo'},{tag:'G-05',species:'goat'}]}
 ]
 const users=[
  {id:'t1',name:'Ashish Tech',nameNe:'आशिष प्राविधिक',phone:'9811111111',email:'t1@rupa.np',role:'technician',wards:[1,2],active:true,licenseNumber:'L-1'},
  {id:'t2',name:'Bikash Tech',nameNe:'विकास प्राविधिक',phone:'9822222222',email:'t2@rupa.np',role:'technician',wards:[4],active:true,licenseNumber:'L-2'}
 ]

 // Admin configures Cow = 18-24 days, Buffalo = 20-26 days
 const customRange={cowMinDays:18,cowMaxDays:24,buffaloMinDays:20,buffaloMaxDays:26}

 const logs=[
  // Cow AI 20 days ago (2026-12-05) -> Day 20 -> IN WINDOW (18-24)!
  {id:'l-cow-due',farmerId:'f1',userId:'t1',type:'ai',date:'2026-12-05',species:'cow',breed:'Jersey',bull:'B-1',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Straw #11',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250,feedback:'completed',animalTag:'C-01',requestId:'req-cow-linked'},
  // Historical AI -> MUST be excluded
  {id:'l-hist',farmerId:'f1',userId:'t1',type:'ai',date:'2026-12-05',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250,historical:{reference:'OLD',outcome:'unknown'}},
  // Goat AI -> MUST be excluded (Cow & Buffalo only)
  {id:'l-goat',farmerId:'f2',userId:'t2',type:'ai',date:'2026-12-05',species:'goat',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:100,feedback:'completed',animalTag:'G-05'}
 ]

 const requests=[
  // Linked to l-cow-due -> MUST NOT duplicate
  {id:'req-cow-linked',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',animalSpecies:'cow',animalTag:'C-01',notes:'Heat observed',requestedDate:'2026-12-05',requestedAt:'2026-12-05T04:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:'2026-12-05T05:00:00Z',completionProblemNote:'Done',approvalStatus:'approved',autoApproved:true,linkedLogId:'l-cow-due'},
  // Buffalo AI 10 days ago (2026-12-15) -> Day 10 -> UPCOMING (starts in 10 days for 20-26 range)
  {id:'req-buf-upcoming',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',animalSpecies:'buffalo',animalTag:'B-02',notes:'Murrah AI',requestedDate:'2026-12-15',requestedAt:'2026-12-15T04:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:'2026-12-15T06:00:00Z',completionProblemNote:'Murrah straw #7',approvalStatus:'approved',autoApproved:true},
  // Buffalo AI 24 days ago (2026-12-01) in Ward 4 -> Day 24 -> IN WINDOW (20-26, 3 days left — more urgent than Cow's 5 days left!)
  {id:'req-buf-due-w4',farmerId:'f2',requestedByUserId:'u2',serviceType:'ai',animalSpecies:'buffalo',animalTag:'B-10',notes:'AI',requestedDate:'2026-12-01',requestedAt:'2026-12-01T04:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t2',completedByUserId:'t2',completedAt:'2026-12-01T05:00:00Z',completionProblemNote:'Inseminated cleanly',approvalStatus:'approved',autoApproved:true},
  // Cow AI 30 days ago (2026-11-25) -> Day 30 -> PASSED (> 24 days)
  {id:'req-cow-passed',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',animalSpecies:'cow',animalTag:'C-01',notes:'Older AI',requestedDate:'2026-11-25',requestedAt:'2026-11-25T04:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:'2026-11-25T05:00:00Z',completionProblemNote:'Done earlier',approvalStatus:'approved',autoApproved:true},
  // Rejected AI -> excluded
  {id:'req-rejected',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',animalSpecies:'cow',animalTag:'C-01',notes:'Bad',requestedDate:'2026-12-05',requestedAt:'2026-12-05T04:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:'2026-12-05T05:00:00Z',completionProblemNote:'Rejected',approvalStatus:'rejected'},
  // Non-AI service (treatment) -> excluded
  {id:'req-treat',farmerId:'f1',requestedByUserId:'u1',serviceType:'treatment',animalSpecies:'cow',animalTag:'C-01',notes:'Fever',requestedDate:'2026-12-05',requestedAt:'2026-12-05T04:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:'2026-12-05T05:00:00Z',completionProblemNote:'Medicine given',approvalStatus:'approved'}
 ]

 // Admin sees all 4 valid Cow/Buffalo AI records sorted: in_window (most urgent first) -> upcoming -> passed
 const adminList=buildProbableHistoryEntries({
  logs,technicianRequests:requests,farmers,users,range:customRange,todayAd:today,scopeRole:'admin'
 })
 assert.deepEqual(adminList.map(x=>[x.id,x.status]),[
  ['req:req-buf-due-w4','in_window'],
  ['log:l-cow-due','in_window'],
  ['req:req-buf-upcoming','upcoming'],
  ['req:req-cow-passed','passed']
 ])
 assert.equal(adminList[0].daysSinceAi,24)
 assert.equal(adminList[0].windowStartDate,'2026-12-21')
 assert.equal(adminList[0].windowEndDate,'2026-12-27')
 assert.equal(adminList[0].farmerPhone,'9846000002')
 assert.equal(adminList[1].daysSinceAi,20)
 assert.equal(adminList[2].daysUntilStart,10)

 // Technician 1 (Wards 1, 2) sees ONLY Ward 1 entries (excludes Ward 4 buffalo!)
 const tech1List=buildProbableHistoryEntries({
  logs,technicianRequests:requests,farmers,users,range:customRange,todayAd:today,
  scopeRole:'technician',actorUserId:'t1',actorWards:[1,2]
 })
 assert.deepEqual(tech1List.map(x=>x.id),['log:l-cow-due','req:req-buf-upcoming','req:req-cow-passed'])

 // Farmer 2 sees ONLY their own Ward 4 buffalo entry
 const farmer2List=buildProbableHistoryEntries({
  logs,technicianRequests:requests,farmers,users,range:customRange,todayAd:today,
  scopeRole:'farmer',actorFarmerId:'f2'
 })
 assert.deepEqual(farmer2List.map(x=>x.id),['req:req-buf-due-w4'])
 assert.equal(farmer2List[0].technicianPhone,'9822222222')
})
