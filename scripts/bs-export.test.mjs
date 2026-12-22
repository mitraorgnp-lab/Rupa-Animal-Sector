import test from 'node:test'
import assert from 'node:assert/strict'
import {bsMonthRange,currentBsYearMonth,recentBsMonths,shiftBsMonth} from '../src/lib/nepaliDates.ts'
import {buildBsMonthlyExport,rowsToCsvLines} from '../src/lib/bsExport.ts'

test('BS calendar helpers compute accurate month ranges and year rollovers',()=>{
 // 2026-12-22 AD is BS 2083-09-07 (Poush 2083)
 assert.deepEqual(currentBsYearMonth('2026-12-22'),{bsYear:2083,bsMonth:9})

 const poush=bsMonthRange(2083,9)
 assert.equal(poush.bsYear,2083)
 assert.equal(poush.bsMonth,9)
 assert.equal(poush.startBs,'2083-09-01')
 assert.ok(poush.daysInMonth>=29&&poush.daysInMonth<=32)
 assert.ok('2026-12-22'>=poush.startAd&&'2026-12-22'<=poush.endAd)
 assert.equal(poush.labelEn,'Poush 2083')
 assert.equal(poush.slug,'bs-2083-09-poush')

 // Year rollover: Baisakh 2083 minus 1 month -> Chaitra 2082; Chaitra 2082 plus 1 -> Baisakh 2083
 assert.deepEqual(shiftBsMonth(2083,1,-1),{bsYear:2082,bsMonth:12})
 assert.deepEqual(shiftBsMonth(2082,12,1),{bsYear:2083,bsMonth:1})

 const recent=recentBsMonths('2026-12-22',3)
 assert.equal(recent.length,3)
 assert.deepEqual(recent.map(r=>[r.bsYear,r.bsMonth]),[[2083,9],[2083,8],[2083,7]])
})

test('buildBsMonthlyExport scopes requests, services, wards, and payouts to the selected BS month',()=>{
 const poush=bsMonthRange(2083,9)
 const mangsir=bsMonthRange(2083,8)
 const farmers=[
  {id:'f1',name:'Apple Farmer',nameNe:'एप्पल किसान',phone:'9800000001',ward:1,tole:'Simpani',animals:['C-01']},
  {id:'f2',name:'Ward Two Farmer',nameNe:'वडा २ किसान',phone:'9800000005',ward:2,tole:'Thumki',animals:['B-01']}
 ]
 const users=[
  {id:'a1',name:'Cat Admin',nameNe:'क्याट प्रशासक',phone:'9800000003',email:'cat',role:'admin',wards:[1,2,3,4,5,6,7],active:true},
  {id:'t1',name:'Ball Tech',nameNe:'बल प्राविधिक',phone:'9800000002',email:'ball',role:'technician',wards:[1],active:true,licenseNumber:'L-1'}
 ]
 const requests=[
  {id:'r1',farmerId:'f1',requestedByUserId:'u1',serviceType:'treatment',animalSpecies:'cow',animalTag:'C-01',notes:'Fever',requestedDate:poush.startAd,requestedAt:poush.startAd+'T09:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:10,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:poush.startAd+'T09:20:00Z',completionLocation:{lat:28.14504,lng:84.112,accuracy:5},completionDistanceMeters:4.4,completionLocationStatus:'verified',approvalStatus:'approved',autoApproved:true},
  {id:'r2',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',animalTag:'C-01',notes:'Last month call',requestedDate:mangsir.startAd,requestedAt:mangsir.startAd+'T09:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:10,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:mangsir.startAd+'T10:00:00Z',completionLocation:{lat:28.148,lng:84.112,accuracy:8},completionDistanceMeters:333,completionLocationStatus:'out_of_range_override',approvalStatus:'pending',autoApproved:false}
 ]
 const logs=[
  {id:'l1',farmerId:'f1',userId:'t1',type:'treatment',date:poush.startAd,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Fever',lat:28.14504,lng:84.112,accuracy:5,photo:null,status:'approved',reason:'',rate:250,feedback:'completed',animalTag:'C-01',requestId:'r1'},
  {id:'l2',farmerId:'f1',userId:'t1',type:'ai',date:mangsir.startAd,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Last month',lat:28.148,lng:84.112,accuracy:8,photo:null,status:'pending',reason:'',rate:200,feedback:'completed',animalTag:'C-01',requestId:'r2'}
 ]

 // Poush 2083 export includes only r1 and l1
 const poushExport=buildBsMonthlyExport({farmers,users,logs,technicianRequests:requests,locationAlerts:[]},2083,9,'en')
 assert.equal(poushExport.counts.requests,1)
 assert.equal(poushExport.counts.autoApprovedRequests,1)
 assert.equal(poushExport.counts.pendingReviewRequests,0)
 assert.equal(poushExport.counts.services,1)
 assert.equal(poushExport.counts.approvedNpr,250)
 assert.equal(poushExport.requestRows.length,1)
 assert.equal(poushExport.serviceRows.length,1)
 assert.equal(poushExport.wardRows.length,7)

 // Mangsir 2083 export (last BS month) includes only r2 and l2
 const mangsirExport=buildBsMonthlyExport({farmers,users,logs,technicianRequests:requests,locationAlerts:[]},2083,8,'ne')
 assert.equal(mangsirExport.counts.requests,1)
 assert.equal(mangsirExport.counts.pendingReviewRequests,1)
 assert.equal(mangsirExport.counts.approvedNpr,0)

 const csv=rowsToCsvLines(poushExport.requestRows)
 assert.equal(csv.length,2)
 assert.match(csv[0],/BS_Date/)
})
