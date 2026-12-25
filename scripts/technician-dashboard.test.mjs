import test from 'node:test'
import assert from 'node:assert/strict'
import {bsMonthRange} from '../src/lib/nepaliDates.ts'
import {buildTechnicianDashboardStats,resolveTechDashboardPeriod} from '../src/lib/technicianDashboard.ts'

test('resolveTechDashboardPeriod returns exact today, 7-day, BS month, and retention ranges',()=>{
 const today='2026-12-25'
 const pToday=resolveTechDashboardPeriod('today',today)
 assert.equal(pToday.startAd,today)
 assert.equal(pToday.endAd,today)

 const p7=resolveTechDashboardPeriod('last_7_days',today)
 assert.equal(p7.startAd,'2026-12-19')
 assert.equal(p7.endAd,today)

 const pMonth=resolveTechDashboardPeriod('bs_this_month',today)
 const poush=bsMonthRange(2083,9)
 assert.equal(pMonth.startAd,poush.startAd)
 assert.equal(pMonth.endAd,poush.endAd)

 const pRet=resolveTechDashboardPeriod('retention',today)
 assert.equal(pRet.endAd,today)
 assert.ok(pRet.startAd<=poush.startAd)
})

test('buildTechnicianDashboardStats scopes strictly to the technician and assigned wards',()=>{
 const today='2026-12-25'
 const tech={
  id:'t1',name:'Bikash',nameNe:'विकास',phone:'9800000001',email:'t1@x.com',
  role:'technician',wards:[1,2],active:true,licenseNumber:'L-1'
 }
 const farmers=[
  {id:'f1',name:'Sita',nameNe:'सीता',phone:'9800000011',ward:1,tole:'Simpani',animals:['C-1']},
  {id:'f2',name:'Hari',nameNe:'हरि',phone:'9800000012',ward:2,tole:'Thumki',animals:['B-1']},
  {id:'f3',name:'OutWard',nameNe:'बाहिर',phone:'9800000013',ward:5,tole:'Other',animals:['C-5']}
 ]
 const rates={ai:250,pd:150,vaccination:100,treatment:200,other:120}
 const logs=[
  {id:'l1',farmerId:'f1',userId:'t1',type:'ai',date:today,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:28.1,lng:84.1,accuracy:5,photo:null,status:'approved',reason:'',rate:250,feedback:'completed',animalTag:'C-1'},
  {id:'l2',farmerId:'f2',userId:'t1',type:'treatment',date:'2026-12-23',species:'buffalo',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'pending',reason:'',rate:200,feedback:'completed',animalTag:'B-1'},
  // Historical AI -> approved but excluded from allowance payout
  {id:'l3',farmerId:'f1',userId:'t1',type:'ai',date:'2026-12-22',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250,feedback:'completed',historical:{reference:'H-1',outcome:'unknown'}},
  // Another technician's log -> must be excluded
  {id:'l4',farmerId:'f1',userId:'t2',type:'ai',date:today,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:28.1,lng:84.1,accuracy:5,photo:null,status:'approved',reason:'',rate:250,feedback:'completed'}
 ]
 const requests=[
  {id:'r1',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',notes:'',requestedDate:today,requestedAt:today+'T08:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'pending'},
  {id:'r2',farmerId:'f2',requestedByUserId:'u1',serviceType:'pd',notes:'',requestedDate:today,requestedAt:today+'T09:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'accepted',acceptedByUserId:'t1'},
  // Outside assigned ward -> excluded
  {id:'r3',farmerId:'f3',requestedByUserId:'u3',serviceType:'treatment',notes:'',requestedDate:today,requestedAt:today+'T09:30:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'pending'},
  // Completed & auto-approved today by t1 (unlinked -> included in collectTechnicianLogs!)
  {id:'r4',farmerId:'f1',requestedByUserId:'u1',serviceType:'vaccination',notes:'',requestedDate:today,requestedAt:today+'T07:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:today+'T07:30:00Z',completionLocation:{lat:28.1,lng:84.1,accuracy:5},completionDistanceMeters:20,completionLocationStatus:'verified',completionProblemNote:'Done',approvalStatus:'approved',autoApproved:true}
 ]

 const stats=buildTechnicianDashboardStats({
  user:tech,farmers,logs,technicianRequests:requests,rates,todayAd:today,period:'bs_this_month'
 })

 // Own logs within retention: l1 + l2 + l3 + r4(projected) = 4
 assert.equal(stats.totals.servicesTotal,4)
 assert.equal(stats.totals.servicesApproved,3)
 assert.equal(stats.totals.servicesPending,1)
 assert.equal(stats.totals.servicesHistorical,1)
 assert.equal(stats.totals.approvedBillableCount,2) // l1 (250) + r4 (100)
 assert.equal(stats.totals.approvedPayoutNpr,350)
 assert.equal(stats.totals.todayServicesCount,2) // l1 + r4
 assert.equal(stats.totals.assignedFarmersCount,2) // f1 + f2 (f3 excluded)

 // Ward 1 & 2 calls only (r3 in Ward 5 excluded)
 assert.equal(stats.calls.waitingInMyWardsToday,1)
 assert.equal(stats.calls.assignedToMeToday,1)
 assert.equal(stats.calls.completedByMeInPeriod,1)
 assert.equal(stats.calls.autoApprovedByMeInPeriod,1)

 // Assigned wards strictly [1, 2]
 assert.deepEqual(stats.byAssignedWard.map(w=>w.ward),[1,2])
 assert.equal(stats.byAssignedWard[0].services,3) // l1, l3, r4
 assert.equal(stats.byAssignedWard[0].openCallsToday,1) // r1
 assert.equal(stats.byAssignedWard[1].services,1) // l2
 assert.equal(stats.byAssignedWard[1].openCallsToday,1) // r2

 // Daily trend window for last_7_days has 7 entries ending today
 const weekStats=buildTechnicianDashboardStats({
  user:tech,farmers,logs,technicianRequests:requests,rates,todayAd:today,period:'last_7_days'
 })
 assert.equal(weekStats.dailyTrend.length,7)
 assert.equal(weekStats.dailyTrend[6].date,today)
 assert.equal(weekStats.dailyTrend[6].total,2)
 assert.equal(weekStats.dailyTrend[6].requests,3) // r1 + r2 + r4 (all Ward 1/2 today)
})
