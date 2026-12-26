import test from 'node:test'
import assert from 'node:assert/strict'
import {bsMonthRange} from '../src/lib/nepaliDates.ts'
import {buildAdminDashboardStats,matchesPaymentBatchTechnicianFilter,matchesPendingRequestFilter,matchesTechnicianFilter,resolveDashboardPeriod} from '../src/lib/adminDashboard.ts'
import {buildDemoSeedState} from '../src/lib/demoSeed.ts'

test('resolveDashboardPeriod computes today, current/last BS month, and all-time ranges',()=>{
 const today='2026-12-25'
 const pToday=resolveDashboardPeriod('today',today)
 assert.equal(pToday.startAd,today)
 assert.equal(pToday.endAd,today)
 assert.equal(pToday.labelEn,'Today')

 const pThis=resolveDashboardPeriod('bs_this_month',today)
 const poush=bsMonthRange(2083,9)
 assert.equal(pThis.startAd,poush.startAd)
 assert.equal(pThis.endAd,poush.endAd)
 assert.equal(pThis.rangeEn,'Poush 2083')

 const pLast=resolveDashboardPeriod('bs_last_month',today)
 const mangsir=bsMonthRange(2083,8)
 assert.equal(pLast.startAd,mangsir.startAd)
 assert.equal(pLast.endAd,mangsir.endAd)
 assert.equal(pLast.rangeEn,'Mangsir 2083')

 const pAll=resolveDashboardPeriod('all',today)
 assert.equal(pAll.startAd,null)
 assert.equal(pAll.endAd,null)
})

test('buildAdminDashboardStats aggregates KPIs, ward coverage, service breakdown, requests, and technicians',()=>{
 const today='2026-12-25'
 const poush=bsMonthRange(2083,9)
 const mangsir=bsMonthRange(2083,8)

 const farmers=[
  {id:'f1',name:'Sita',nameNe:'सीता',phone:'9800000001',ward:1,tole:'Simpani',animals:['C-1','B-1']},
  {id:'f2',name:'Ram',nameNe:'राम',phone:'9800000002',ward:2,tole:'Thumki',animals:['G-1']}
 ]
 const users=[
  {id:'a1',name:'Admin',nameNe:'प्रशासक',phone:'9800000009',email:'a@x.com',role:'admin',wards:[1,2,3,4,5,6,7],active:true},
  {id:'t1',name:'Bikash',nameNe:'विकास',phone:'9800000011',email:'t1@x.com',role:'technician',wards:[1,2,3],active:true},
  {id:'t2',name:'Asha',nameNe:'आशा',phone:'9800000012',email:'t2@x.com',role:'technician',wards:[4],active:true},
  {id:'t3',name:'New Tech',nameNe:'नयाँ',phone:'9800000013',email:'t3@x.com',role:'technician',wards:[5],active:false}
 ]
 const logs=[
  {id:'l1',farmerId:'f1',userId:'t1',type:'ai',date:today,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:28.1,lng:84.1,accuracy:5,photo:null,status:'approved',reason:'',rate:250,feedback:'completed'},
  {id:'l2',farmerId:'f2',userId:'t1',type:'treatment',date:poush.startAd,species:'goat',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'pending',reason:'',rate:200,feedback:'completed',locationVerification:{applicantLat:28.1,applicantLng:84.1,distanceMeters:180,permittedRadiusMeters:100,verified:false,status:'out_of_range_override',problemNote:'No signal'}},
  {id:'l3',farmerId:'f1',userId:'t2',type:'ai',date:poush.startAd,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250,feedback:'completed',historical:{reference:'OLD-1',outcome:'unknown'}},
  {id:'l4',farmerId:'f1',userId:'t2',type:'vaccination',date:mangsir.startAd,species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:28.1,lng:84.1,accuracy:6,photo:null,status:'approved',reason:'',rate:100,feedback:'completed'}
 ]
 const technicianRequests=[
  {id:'r1',farmerId:'f1',requestedByUserId:'u1',serviceType:'ai',notes:'',requestedDate:today,requestedAt:today+'T09:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'pending'},
  {id:'r2',farmerId:'f2',requestedByUserId:'u1',serviceType:'treatment',notes:'',requestedDate:today,requestedAt:today+'T10:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'accepted',acceptedByUserId:'t1'},
  {id:'r3',farmerId:'f1',requestedByUserId:'u1',serviceType:'pd',notes:'',requestedDate:poush.startAd,requestedAt:poush.startAd+'T08:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'completed',acceptedByUserId:'t1',completedByUserId:'t1',completedAt:poush.startAd+'T08:30:00Z',approvalStatus:'approved',autoApproved:true},
  {id:'r4',farmerId:'f1',requestedByUserId:'u1',serviceType:'other',notes:'',requestedDate:today,requestedAt:today+'T11:00:00Z',applicantLocation:{lat:28.1,lng:84.1,accuracy:5},permittedRadiusMeters:100,status:'cancelled'}
 ]
 const locationAlerts=[
  {id:'al1',requestId:'r3',farmerId:'f1',technicianUserId:'t1',detectedAt:today+'T08:15:00Z',source:'web_browser',riskLevel:'suspicious',flags:['impossible_travel']}
 ]

 const monthStats=buildAdminDashboardStats({
  farmers,users,logs,technicianRequests,locationAlerts,
  todayAd:today,period:'bs_this_month',pendingTechAppsCount:2
 })

 assert.equal(monthStats.totals.farmersCount,2)
 assert.equal(monthStats.totals.totalAnimalsCount,3)
 assert.equal(monthStats.totals.servicesTotal,3)
 assert.equal(monthStats.totals.servicesApproved,2)
 assert.equal(monthStats.totals.servicesPending,1)
 assert.equal(monthStats.totals.servicesHistorical,1)
 assert.equal(monthStats.totals.approvedBillableCount,1)
 assert.equal(monthStats.totals.approvedPayoutNpr,250)
 assert.equal(monthStats.totals.gpsRecordedCount,1)
 assert.equal(monthStats.totals.gpsRatePercent,33)
 assert.equal(monthStats.totals.approvalRatePercent,67)
 assert.equal(monthStats.totals.activeTechnicians,2)
 assert.equal(monthStats.totals.pendingTechnicianAccounts,1)
 assert.equal(monthStats.totals.pendingTechnicianTotal,3)
 assert.equal(monthStats.totals.coveredWardsCount,4)
 assert.deepEqual(monthStats.totals.uncoveredWards,[5,6,7])

 assert.equal(monthStats.requests.waitingNow,1)
 assert.equal(monthStats.requests.assignedNow,1)
 assert.equal(monthStats.requests.completedInPeriod,1)
 assert.equal(monthStats.requests.autoApprovedInPeriod,1)
 assert.equal(monthStats.requests.flaggedPendingLogsNow,1)
 assert.equal(monthStats.requests.securityAlertsInPeriod,1)
 // Cancelled r4 excluded; newest-first ordering r2, r1, r3
 assert.deepEqual(monthStats.requests.recentRequests.map(r=>r.id),['r2','r1','r3'])

 // Service breakdown
 const aiRow=monthStats.byService.find(s=>s.type==='ai')
 assert.equal(aiRow?.count,2)
 assert.equal(aiRow?.rejected,0)
 assert.equal(aiRow?.topWard,1)
 assert.equal(aiRow?.sharePercent,67)
 assert.equal(aiRow?.payoutNpr,250)

 // Daily trend window for today is 7 contiguous days ending on today
 const todayStats=buildAdminDashboardStats({
  farmers,users,logs,technicianRequests,locationAlerts,todayAd:today,period:'today'
 })
 assert.equal(todayStats.dailyTrend.length,7)
 assert.equal(todayStats.dailyTrend[6].date,today)
 assert.equal(todayStats.dailyTrend[6].total,1)
 assert.equal(todayStats.dailyTrend[6].approved,1)
 assert.equal(todayStats.dailyTrend[6].requests,2) // r1 + r2 (cancelled r4 excluded)
 assert.ok(monthStats.dailyTrend.length>=7&&monthStats.dailyTrend.length<=14)

 // Ward 1 has 2 services (l1, l3), 1 farmer, 1 active tech, 1 open request (r1)
 const w1=monthStats.byWard[0]
 assert.equal(w1.ward,1)
 assert.equal(w1.services,2)
 assert.equal(w1.farmers,1)
 assert.equal(w1.activeTechnicians,1)
 assert.equal(w1.openRequests,1)
 // Ward 5 has inactive tech only -> 0 active technicians
 assert.equal(monthStats.byWard[4].activeTechnicians,0)

 // Technician sorting: active first, then by services desc (t1 has 2, t2 has 1, t3 inactive)
 assert.deepEqual(monthStats.technicianRows.map(r=>r.user.id),['t1','t2','t3'])
 assert.equal(monthStats.technicianRows[0].callsCompleted,1)
 assert.equal(monthStats.technicianRows[0].payoutNpr,250)

 // All-time includes Mangsir l4 too
 const allStats=buildAdminDashboardStats({
  farmers,users,logs,technicianRequests,locationAlerts,todayAd:today,period:'all'
 })
 assert.equal(allStats.totals.servicesTotal,4)
 assert.equal(allStats.totals.approvedPayoutNpr,350)
})

test('buildDemoSeedState creates rich valid test data across wards, statuses, maps, and variants',()=>{
 const today='2026-12-25'
 const seed0=buildDemoSeedState(today,0)
 const seed1=buildDemoSeedState(today,1)

 // All 7 wards have farmers
 assert.equal(new Set(seed0.farmers.map(f=>f.ward)).size,7)
 assert.equal(seed0.users.some(u=>u.role==='admin'&&u.active),true)
 assert.equal(seed0.users.filter(u=>u.role==='technician'&&u.active).length,4)
 assert.equal(seed0.users.filter(u=>u.role==='technician'&&!u.active).length,1)
 assert.ok(seed0.logs.some(l=>l.status==='pending'&&l.locationVerification&&!l.locationVerification.verified))
 assert.ok(seed0.logs.some(l=>Boolean(l.historical)))
 assert.ok(seed0.logs.some(l=>l.status==='rejected'))
 assert.ok((seed0.technicianRequests||[]).some(r=>r.status==='pending'))
 assert.ok((seed0.technicianRequests||[]).some(r=>r.status==='accepted'))
 assert.ok((seed0.technicianRequests||[]).some(r=>r.status==='completed'&&r.completionLocationStatus==='verified'&&r.approvalStatus==='pending'))
 assert.ok((seed0.technicianRequests||[]).some(r=>r.status==='completed'&&r.completionLocationStatus==='out_of_range_override'))
 assert.ok((seed0.locationAlerts||[]).length>=1)
 assert.ok((seed0.paymentBatches||[]).length>=1)

 // Variant produces distinct IDs and shifted distribution
 assert.notEqual(seed0.logs[0].id,seed1.logs[0].id)
 const stats=buildAdminDashboardStats({
  farmers:seed0.farmers,
  users:seed0.users,
  logs:seed0.logs,
  technicianRequests:seed0.technicianRequests||[],
  locationAlerts:seed0.locationAlerts||[],
  todayAd:today,
  period:'bs_this_month'
 })
 assert.ok(stats.totals.servicesTotal>10)
 assert.deepEqual(stats.totals.uncoveredWards,[7])
 assert.ok(stats.dailyTrend.length>=7)
})

test('matchesTechnicianFilter searches by ward numbers accurately without phone false positives',()=>{
 const t1={name:'Bikash Gurung',nameNe:'विकास गुरुङ',email:'b@rupa.np',phone:'9856022001',licenseNumber:'LIC-1',wards:[1,2]}
 const t2={name:'Asha Poudel',nameNe:'आशा पौडेल',email:'a@rupa.np',phone:'9856022005',licenseNumber:'LIC-5',wards:[5]}
 const t3={name:'Suman Thapa',nameNe:'सुमन थापा',email:'s@rupa.np',phone:'9846000003',licenseNumber:'LIC-3',wards:[3]}
 const tAll={name:'Kiran Magar',nameNe:'किरण मगर',email:'k@rupa.np',phone:'9846000099',licenseNumber:'LIC-7',wards:[1,2,3,4,5,6,7]}

 // Pure ward number (EN & NE digits) must NOT false-match t2 whose phone contains '2'
 assert.equal(matchesTechnicianFilter(t1,'2'),true)
 assert.equal(matchesTechnicianFilter(t2,'2'),false)
 assert.equal(matchesTechnicianFilter(t1,'२'),true)
 assert.equal(matchesTechnicianFilter(t2,'२'),false)

 // Prefixed and multi-ward queries
 assert.equal(matchesTechnicianFilter(t3,'Ward 3'),true)
 assert.equal(matchesTechnicianFilter(t1,'Ward 3'),false)
 assert.equal(matchesTechnicianFilter(t3,'वडा ३'),true)
 assert.equal(matchesTechnicianFilter(t3,'w3'),true)
 assert.equal(matchesTechnicianFilter(t1,'1, 3'),true)
 assert.equal(matchesTechnicianFilter(t3,'1, 3'),true)
 assert.equal(matchesTechnicianFilter(t2,'1, 3'),false)

 // All-ward keyword matches 7-ward technicians
 assert.equal(matchesTechnicianFilter(tAll,'all'),true)
 assert.equal(matchesTechnicianFilter(tAll,'सबै'),true)
 assert.equal(matchesTechnicianFilter(t2,'सबै'),false)

 // Dropdown wardFilter combined with name/phone search
 assert.equal(matchesTechnicianFilter(t1,'Bikash','2'),true)
 assert.equal(matchesTechnicianFilter(t1,'Bikash','5'),false)
 assert.equal(matchesTechnicianFilter(t2,'9856022005','5'),true)
 assert.equal(matchesTechnicianFilter(t3,'LIC-3','all'),true)
 assert.equal(matchesTechnicianFilter(t3,'LIC-3','2'),false)
})

test('matchesPendingRequestFilter filters by ward, technician, service, status, date, and search',()=>{
 const f3={name:'Subedi Anjal',nameNe:'सुबेदी अन्जल',phone:'9846000044',tole:'Talbesi',ward:3}
 const f4={name:'Amos Gurung',nameNe:'अमोस गुरुङ',phone:'9846000033',tole:'Khume',ward:4}
 const reqWaiting={
  status:'pending',
  serviceType:'treatment',
  requestedDate:'2026-12-25',
  animalTag:'C03',
  notes:'Fever since morning'
 }
 const reqAssigned={
  status:'accepted',
  serviceType:'ai',
  requestedDate:'2026-12-26',
  animalTag:'B04',
  acceptedByUserId:'tech-1',
  acceptedByName:'Bikash Gurung',
  notes:'Morning call'
 }

 // Ward dropdown filter
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{ward:'all'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{ward:'3'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{ward:'4'}),false)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{ward:'4'}),true)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{ward:'3'}),false)
 assert.equal(matchesPendingRequestFilter(reqWaiting,undefined,{ward:'3'}),false)

 // Technician filter (all, unassigned, specific tech ID)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{techId:'all'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{techId:'unassigned'}),true)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{techId:'unassigned'}),false)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{techId:'tech-1'}),true)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{techId:'tech-2'}),false)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{techId:'tech-1'}),false)

 // Service type filter
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{serviceType:'treatment'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{serviceType:'ai'}),false)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{serviceType:'ai'}),true)

 // Status filter
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{status:'all'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{status:'waiting'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{status:'assigned'}),false)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{status:'assigned'}),true)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{status:'waiting'}),false)

 // Date range filter
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{from:'2026-12-25',to:'2026-12-25'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{from:'2026-12-26'}),false)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{to:'2026-12-25'}),false)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{from:'2026-12-25',to:'2026-12-26'}),true)

 // Search queries (name, Nepali name, phone, tag, pure ward query without phone false positives)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{search:'subedi'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{search:'अन्जल'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{search:'9846000044'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{search:'c03'}),true)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{search:'bikash'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{search:'3'}),true)
 // f4 phone contains '3', pure ward query '3' must NOT match ward 4 farmer
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{search:'3'}),false)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{search:'Ward 3'}),true)
 assert.equal(matchesPendingRequestFilter(reqWaiting,f3,{search:'वडा ३'}),true)
 assert.equal(matchesPendingRequestFilter(reqAssigned,f4,{search:'वडा ३'}),false)
})

test('matchesPaymentBatchTechnicianFilter filters payment batches by technician search and dropdown',()=>{
 const ashish={name:'Ashish Paudel',nameNe:'आशिष पौडेल',phone:'9846000011',email:'ashish@rupa.np',licenseNumber:'LIC-101'}
 const anjal={name:'Anjal Subedi',nameNe:'अन्जल सुबेदी',phone:'9856000022',email:'anjal@rupa.np',licenseNumber:'LIC-202'}
 const bAshish={technicianId:'tech-ashish'}
 const bAnjal={technicianId:'tech-anjal'}

 // Default: shows all records
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,ashish,'','all'),true)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAnjal,anjal,'','all'),true)

 // Technician dropdown filter
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,ashish,'','tech-ashish'),true)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAnjal,anjal,'','tech-ashish'),false)

 // Search by English name, Nepali name, phone (EN & NE digits), email, and license
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,ashish,'ashish','all'),true)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAnjal,anjal,'ashish','all'),false)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAnjal,anjal,'अन्जल','all'),true)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,ashish,'9846000011','all'),true)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,ashish,'९८४६००००११','all'),true)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAnjal,anjal,'9846000011','all'),false)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAnjal,anjal,'LIC-202','all'),true)

 // Combined dropdown + search
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,ashish,'paudel','tech-ashish'),true)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,ashish,'subedi','tech-ashish'),false)
 assert.equal(matchesPaymentBatchTechnicianFilter(bAshish,undefined,'ashish','all'),false)
})
