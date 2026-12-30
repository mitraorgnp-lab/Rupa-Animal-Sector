import test from 'node:test'
import assert from 'node:assert/strict'
import {bsMonthRange,bsToAd} from '../src/lib/nepaliDates.ts'
import {rowsToCsvLines} from '../src/lib/bsExport.ts'
import {
 WARD_REQUEST_RETENTION_DAYS,
 buildTechnicianApprovedExport,
 collectTechnicianLogs,
 getTechnicianLogRetentionWindow,
 isActiveTodayWardRequest,
 isWithinTechnicianLogRetention,
 msUntilNextLocalMidnight
} from '../src/lib/technicianRetention.ts'

test('ward requests stay active for 30 days instead of resetting at local midnight',()=>{
 assert.equal(WARD_REQUEST_RETENTION_DAYS,30)
 const yesterdayReq={requestedDate:'2026-12-22',requestedAt:'2026-12-22T18:10:00.000Z'}
 const todayReq={requestedDate:'2026-12-23',requestedAt:'2026-12-22T18:20:00.000Z'}
 const day30Req={requestedDate:'2026-11-23',requestedAt:'2026-11-23T05:00:00.000Z'}
 const expiredReq={requestedDate:'2026-11-22',requestedAt:'2026-11-22T05:00:00.000Z'}

 // Same day, yesterday, and 30 days ago stay visible
 assert.equal(isActiveTodayWardRequest(todayReq,'2026-12-23'),true)
 assert.equal(isActiveTodayWardRequest(yesterdayReq,'2026-12-23'),true)
 assert.equal(isActiveTodayWardRequest(day30Req,'2026-12-23'),true)

 // Older than 30 days expires from the technician ward queue
 assert.equal(isActiveTodayWardRequest(expiredReq,'2026-12-23'),false)

 // Midnight timer still schedules just past local 00:00:00
 const oneMinBeforeMidnight=new Date(2026,11,22,23,59,0,0)
 const delayMs=msUntilNextLocalMidnight(oneMinBeforeMidnight)
 assert.equal(delayMs,60_500)
})

test('BS technician log retention keeps previous BS month through day 5 of the new BS month and flushes on day 6',()=>{
 const poush=bsMonthRange(2083,9)
 const mangsir=bsMonthRange(2083,8)
 const maghDay1Ad=bsToAd('2083-10-01')
 const maghDay5Ad=bsToAd('2083-10-05')
 const maghDay6Ad=bsToAd('2083-10-06')
 assert.ok(maghDay1Ad&&maghDay5Ad&&maghDay6Ad)

 // Magh 1 (day 1 of new BS month): full 5-day export grace window active
 const winDay1=getTechnicianLogRetentionWindow(maghDay1Ad)
 assert.equal(winDay1.inGraceWindow,true)
 assert.equal(winDay1.graceDaysRemaining,5)
 assert.equal(winDay1.nextFlushBs,'2083-10-06')
 assert.deepEqual(winDay1.exportableMonths.map(m=>[m.bsYear,m.bsMonth]),[[2083,9],[2083,10]])
 assert.equal(isWithinTechnicianLogRetention(poush.startAd,maghDay1Ad),true)
 assert.equal(isWithinTechnicianLogRetention(poush.endAd,maghDay1Ad),true)
 assert.equal(isWithinTechnicianLogRetention(maghDay1Ad,maghDay1Ad),true)
 assert.equal(isWithinTechnicianLogRetention(mangsir.endAd,maghDay1Ad),false)

 // Magh 5 (day 5 of new BS month, ~35 days from Poush 1): still kept for exporting Poush
 const winDay5=getTechnicianLogRetentionWindow(maghDay5Ad)
 assert.equal(winDay5.inGraceWindow,true)
 assert.equal(winDay5.graceDaysRemaining,1)
 assert.equal(isWithinTechnicianLogRetention(poush.startAd,maghDay5Ad),true)
 assert.equal(isWithinTechnicianLogRetention(poush.endAd,maghDay5Ad),true)
 assert.equal(isWithinTechnicianLogRetention(maghDay5Ad,maghDay5Ad),true)

 // Magh 6 (day 6 of new BS month): Poush flushes, Magh stays through Falgun 5
 const winDay6=getTechnicianLogRetentionWindow(maghDay6Ad)
 assert.equal(winDay6.inGraceWindow,false)
 assert.equal(winDay6.graceDaysRemaining,0)
 assert.equal(winDay6.nextFlushBs,'2083-11-06')
 assert.deepEqual(winDay6.exportableMonths.map(m=>[m.bsYear,m.bsMonth]),[[2083,10]])
 assert.equal(isWithinTechnicianLogRetention(poush.startAd,maghDay6Ad),false)
 assert.equal(isWithinTechnicianLogRetention(poush.endAd,maghDay6Ad),false)
 assert.equal(isWithinTechnicianLogRetention(maghDay1Ad,maghDay6Ad),true)
 assert.equal(isWithinTechnicianLogRetention(maghDay6Ad,maghDay6Ad),true)
})

test('BS retention handles BS new-year rollover cleanly (Chaitra -> Baisakh day 5 -> day 6)',()=>{
 const chaitra2083=bsMonthRange(2083,12)
 const baisakh3Ad=bsToAd('2084-01-03')
 const baisakh6Ad=bsToAd('2084-01-06')
 assert.ok(baisakh3Ad&&baisakh6Ad)

 const win3=getTechnicianLogRetentionWindow(baisakh3Ad)
 assert.equal(win3.inGraceWindow,true)
 assert.equal(win3.previousMonth.bsYear,2083)
 assert.equal(win3.previousMonth.bsMonth,12)
 assert.equal(isWithinTechnicianLogRetention(chaitra2083.startAd,baisakh3Ad),true)

 const win6=getTechnicianLogRetentionWindow(baisakh6Ad)
 assert.equal(win6.inGraceWindow,false)
 assert.equal(isWithinTechnicianLogRetention(chaitra2083.endAd,baisakh6Ad),false)
 assert.equal(isWithinTechnicianLogRetention(baisakh3Ad,baisakh6Ad),true)
})

test('collectTechnicianLogs unifies completed requests with service logs without duplicates and exports approved sheet',()=>{
 const poush=bsMonthRange(2083,9)
 const mangsir=bsMonthRange(2083,8)
 const farmers=[
  {id:'f1',name:'Sita Gurung',nameNe:'सीता गुरुङ',phone:'9846000001',ward:1,tole:'Khume',animals:['C-01']}
 ]
 const technician={
  id:'t1',name:'Ashish Paudel',nameNe:'आशिष पौडेल',phone:'9846000002',email:'tech@rupa.np',
  role:'technician',wards:[1,2],active:true,licenseNumber:'LIV-2452'
 }
 const rates={ai:250,pd:150,vaccination:100,treatment:200,other:100}

 const logs=[
  {id:'l1',farmerId:'f1',userId:'t1',type:'ai',date:poush.startAd,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Direct approved',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250,requestId:'req-linked'},
  {id:'l-hist',farmerId:'f1',userId:'t1',type:'ai',date:poush.startAd,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Historical entry',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250,historical:{reference:'OLD-1',outcome:'unknown'}}
 ]
 const requests=[
  // Already linked to l1 -> must not duplicate, and should hydrate missing photo on l1
  {id:'req-linked',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',notes:'Linked',requestedDate:poush.startAd,requestedAt:poush.startAd+'T04:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:poush.startAd+'T05:00:00Z',approvalStatus:'approved',autoApproved:true,linkedLogId:'l1',completionPhoto:'t1/req-linked/op0.webp'},
  // Shared-mode completed approved request with custom admin earnedAmountNpr (overrides default 200 rate)
  {id:'req-approved',farmerId:'f1',requestedByUserId:'u1',serviceType:'treatment',animalSpecies:'cow',animalTag:'C-01',notes:'Deworming',requestedDate:poush.startAd,requestedAt:poush.startAd+'T06:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:poush.startAd+'T07:00:00Z',approvalStatus:'approved',autoApproved:false,earnedAmountNpr:500,completionPhoto:'t1/req-approved/op1.webp'},
  // Pending approval -> appears in My logs, excluded from Approved export
  {id:'req-pending',farmerId:'f1',requestedByUserId:'u1',serviceType:'vaccination',notes:'Out of range',requestedDate:poush.startAd,requestedAt:poush.startAd+'T08:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:poush.startAd+'T08:30:00Z',completionProblemNote:'Network down at shed',approvalStatus:'pending',autoApproved:false},
  // Rejected -> appears in My logs with admin reason, excluded from Approved export
  {id:'req-rejected',farmerId:'f1',requestedByUserId:'u1',serviceType:'pd',notes:'Check',requestedDate:poush.startAd,requestedAt:poush.startAd+'T09:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:poush.startAd+'T09:30:00Z',approvalStatus:'rejected',adminReviewNote:'Duplicate visit'},
  // Previous month approved -> excluded when exporting Poush
  {id:'req-prev',farmerId:'f1',requestedByUserId:'u1',serviceType:'treatment',notes:'Mangsir visit',requestedDate:mangsir.startAd,requestedAt:mangsir.startAd+'T06:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:mangsir.startAd+'T07:00:00Z',approvalStatus:'approved',autoApproved:true},
  // Another technician's completion -> excluded
  {id:'req-other-tech',farmerId:'f1',requestedByUserId:'u1',serviceType:'treatment',notes:'Other tech',requestedDate:poush.startAd,requestedAt:poush.startAd+'T06:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t2',completedByUserId:'t2',completedAt:poush.startAd+'T07:00:00Z',approvalStatus:'approved',autoApproved:true}
 ]

 const unified=collectTechnicianLogs(logs,requests,'t1',rates)
 // l1 + l-hist + req-approved + req-pending + req-rejected + req-prev = 6 (no duplicate req-linked, no t2)
 assert.equal(unified.length,6)
 assert.equal(unified.filter(l=>l.status==='pending').length,1)
 assert.equal(unified.filter(l=>l.status==='rejected').length,1)
 assert.equal(unified.find(l=>l.status==='rejected')?.reason,'Duplicate visit')
 assert.equal(unified.find(l=>l.id==='l1')?.photo,'t1/req-linked/op0.webp')
 assert.equal(unified.find(l=>l.requestId==='req-approved')?.photo,'t1/req-approved/op1.webp')

 const exportedEn=buildTechnicianApprovedExport({logs:unified,farmers,technician,bsYear:2083,bsMonth:9,lang:'en'})
 // Only non-historical approved logs in Poush 2083: l1 (250) + req-approved (custom 500) = 2 items, NPR 750
 assert.equal(exportedEn.totalCount,2)
 assert.equal(exportedEn.totalNpr,750)
 assert.equal(exportedEn.approvedRows.length,2)
 const csvLines=rowsToCsvLines(exportedEn.approvedRows)
 assert.equal(csvLines.length,3)
 assert.match(csvLines[0],/BS_Date/)

 const exportedNe=buildTechnicianApprovedExport({logs:unified,farmers,technician,bsYear:2083,bsMonth:9,lang:'ne'})
 assert.equal(exportedNe.totalCount,2)
 assert.equal(exportedNe.totalNpr,750)
 assert.ok('क्र.सं.' in exportedNe.approvedRows[0])
 assert.equal(exportedEn.approvedRows[0].Rate_NPR,250)
 assert.equal(exportedEn.approvedRows[1].Rate_NPR,500)
 assert.equal(exportedNe.approvedRows[0]['दर (रु.)'],250)
 assert.equal(exportedNe.approvedRows[1]['दर (रु.)'],500)

 // Zero-rate approved services display 'Unpaid' (EN) / 'भुक्तानी बाँकी' (NE) instead of 0
 const withZeroRate=[
  ...unified,
  {id:'l-zero',farmerId:'f1',userId:'t1',type:'ai',date:poush.startAd,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'Manual review',lat:null,lng:null,accuracy:null,checkedOutAt:poush.startAd+'T09:00:00Z',photo:null,status:'approved',reason:'',rate:0}
 ]
 const zeroEn=buildTechnicianApprovedExport({logs:withZeroRate,farmers,technician,bsYear:2083,bsMonth:9,lang:'en'})
 assert.equal(zeroEn.totalCount,3)
 assert.equal(zeroEn.totalNpr,750)
 assert.equal(zeroEn.approvedRows[2].Rate_NPR,'Unpaid')
 const zeroNe=buildTechnicianApprovedExport({logs:withZeroRate,farmers,technician,bsYear:2083,bsMonth:9,lang:'ne'})
 assert.equal(zeroNe.totalNpr,750)
 assert.equal(zeroNe.approvedRows[2]['दर (रु.)'],'भुक्तानी बाँकी')
})
