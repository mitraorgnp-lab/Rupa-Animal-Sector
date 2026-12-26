import test from 'node:test'
import assert from 'node:assert/strict'
import {upcomingFollowUps} from '../src/lib/followUps.ts'
import {
 buildPaidPaymentSheetRows,
 buildServicePayoutSheetRows,
 calculateSingleTechnicianBalance,
 calculateTechnicianPaymentBalances,
 calculateTechnicianPayouts,
 createPayableEntry,
 createPaymentBatch,
 getPaidPaymentExportRows,
 getServicePayoutExportRows,
 markBatchPaid,
 monthDateRange,
 recordDirectPayment
} from '../src/lib/payments.ts'
import {buildMunicipalReport,buildTechnicianReportCsv,buildWardReportCsv} from '../src/lib/reports.ts'
import {changes,withVisit} from '../src/lib/workspaceChanges.ts'

const users=[
 {id:'a1',name:'Admin',nameNe:'प्रशासक',phone:'9800000001',email:'',role:'admin',wards:[1,2,3,4,5,6,7],active:true},
 {id:'t1',name:'Tech One',nameNe:'प्राविधिक १',phone:'9800000002',email:'',role:'technician',wards:[1,3],active:true,licenseNumber:'L-1'},
 {id:'t2',name:'Tech Two',nameNe:'प्राविधिक २',phone:'9800000003',email:'',role:'technician',wards:[2],active:true,licenseNumber:'L-2'}
]
const farmers=[
 {id:'f1',name:'Ram',nameNe:'राम',phone:'9811111111',ward:3,tole:'Thumki',animals:['C-01'],animalDetails:[{tag:'C-01',species:'cow',breed:'Jersey',ageMonths:36}]},
 {id:'f2',name:'Sita',nameNe:'सीता',phone:'9822222222',ward:2,tole:'Ramkot',animals:['B-01']}
]
const logs=[
 {id:'l1',farmerId:'f1',userId:'t1',type:'ai',date:'2026-12-01',species:'cow',breed:'Jersey',bull:'B1',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:28.145,lng:84.112,accuracy:8,photo:null,status:'approved',reason:'',rate:150,feedback:'completed',animalTag:'C-01'},
 {id:'l2',farmerId:'f1',userId:'t1',type:'treatment',date:'2026-12-05',species:'cow',breed:'',bull:'',symptoms:'Fever',medicine:'Med',vaccine:'',dose:'',notes:'',lat:28.145,lng:84.112,accuracy:10,photo:null,status:'approved',reason:'',rate:100,feedback:'completed',animalTag:'C-01'},
 {id:'l3',farmerId:'f1',userId:'t1',type:'ai',date:'2026-12-03',species:'cow',breed:'Local',bull:'B2',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:0,feedback:'completed',animalTag:'C-02',historical:{reference:'REG-1',outcome:'unknown'}},
 {id:'l4',farmerId:'f2',userId:'t2',type:'vaccination',date:'2026-12-04',species:'buffalo',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'FMD',dose:'2ml',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'pending',reason:'',rate:50,feedback:'completed',animalTag:'B-01'}
]

test('payment calculations break down by service type, exclude historical and pending logs, and enforce batch rules',()=>{
 assert.deepEqual(monthDateRange('2026-02'),{startDate:'2026-02-01',endDate:'2026-02-28'})
 assert.deepEqual(monthDateRange('2024-02'),{startDate:'2024-02-01',endDate:'2024-02-29'})

 const summary=calculateTechnicianPayouts(users,logs,'2026-12-01','2026-12-31')
 assert.equal(summary.grandCount,2)
 assert.equal(summary.grandTotalNpr,250)
 const t1=summary.rows.find(r=>r.user.id==='t1')
 assert.equal(t1.countsByType.ai,1)
 assert.equal(t1.countsByType.treatment,1)
 assert.equal(t1.totalNpr,250)
 const t2=summary.rows.find(r=>r.user.id==='t2')
 assert.equal(t2.totalCount,0)

 const emptyBatch=createPaymentBatch({technicianId:'t2',periodLabel:'Dec',startDate:'2026-12-01',endDate:'2026-12-31',generatedBy:'a1',generatedAt:'2026-12-21T10:00:00Z'},logs,[],()=>'b-empty')
 assert.deepEqual(emptyBatch,{ok:false,reason:'no_approved_services'})

 const created=createPaymentBatch({technicianId:'t1',periodLabel:'2026-12',startDate:'2026-12-01',endDate:'2026-12-31',generatedBy:'a1',generatedAt:'2026-12-21T10:00:00Z'},logs,[],()=>'b1')
 assert.equal(created.ok,true)
 if(created.ok){
  assert.equal(created.batch.status,'draft')
  assert.equal(created.batch.totalApprovedCount,2)
  assert.equal(created.batch.totalAmountNpr,250)
  const overlap=createPaymentBatch({technicianId:'t1',periodLabel:'Overlap',startDate:'2026-12-15',endDate:'2027-01-10',generatedBy:'a1',generatedAt:'2026-12-21T10:05:00Z'},logs,[created.batch],()=>'b2')
  assert.deepEqual(overlap,{ok:false,reason:'overlapping_batch'})
  const paid=markBatchPaid(created.batch,'2026-12-25','Voucher #12')
  assert.equal(paid.status,'paid')
  assert.equal(paid.paidDate,'2026-12-25')
  assert.equal(paid.paymentNote,'Voucher #12')
 }

 // Payment remaining balance per technician + direct paid-date settlement
 const unpaidBalances=calculateTechnicianPaymentBalances(users,logs,[])
 assert.equal(unpaidBalances.grandEarnedNpr,250)
 assert.equal(unpaidBalances.grandPaidNpr,0)
 assert.equal(unpaidBalances.grandRemainingNpr,250)
 assert.equal(unpaidBalances.rows[0].user.id,'t1')
 assert.equal(unpaidBalances.rows[0].remainingNpr,250)

 // Direct payment requires valid payment date & positive amount
 const badDate=recordDirectPayment({technicianId:'t1',amountNpr:150,paidDate:'',approvedCount:2,startDate:'2026-12-01',endDate:'2026-12-05',generatedBy:'a1',generatedAt:'2026-12-25T05:00:00Z'},()=>'pay-bad')
 assert.deepEqual(badDate,{ok:false,reason:'invalid_paid_date'})

 const partialPaid=recordDirectPayment({technicianId:'t1',amountNpr:150,paidDate:'2026-12-25',paymentNote:'Cheque #104',approvedCount:2,startDate:'2026-12-01',endDate:'2026-12-05',generatedBy:'a1',generatedAt:'2026-12-25T05:00:00Z'},()=>'pay-1')
 assert.equal(partialPaid.ok,true)
 if(partialPaid.ok){
  assert.equal(partialPaid.batch.status,'paid')
  assert.equal(partialPaid.batch.paidDate,'2026-12-25')
  assert.equal(partialPaid.batch.paymentNote,'Cheque #104')
  const afterPartial=calculateSingleTechnicianBalance(users[1],logs,[partialPaid.batch])
  assert.equal(afterPartial.totalEarnedNpr,250)
  assert.equal(afterPartial.totalPaidNpr,150)
  assert.equal(afterPartial.remainingNpr,100)
  assert.equal(afterPartial.lastPaidDate,'2026-12-25')
 }

 // Manual payable ("To be paid") entry and editable amount when marking paid
 const badPayable=createPayableEntry({technicianId:'t1',amountNpr:0,approvedCount:2,generatedBy:'a1',generatedAt:'2026-12-25T05:00:00Z'},()=>'p-bad')
 assert.deepEqual(badPayable,{ok:false,reason:'invalid_amount'})
 const payable=createPayableEntry({technicianId:'t1',amountNpr:300,date:'2026-12-25',paymentNote:'Manual payable',approvedCount:2,generatedBy:'a1',generatedAt:'2026-12-25T05:00:00Z'},()=>'p-1')
 assert.equal(payable.ok,true)
 if(payable.ok){
  const withPayable=calculateTechnicianPaymentBalances(users,logs,[payable.batch])
  assert.equal(withPayable.grandPendingPayableNpr,300)
  assert.equal(withPayable.rows[0].pendingPayableNpr,300)
  const paidEdited=markBatchPaid(payable.batch,'2026-12-26','Adjusted voucher',350.5)
  assert.equal(paidEdited.status,'paid')
  assert.equal(paidEdited.totalAmountNpr,350.5)
  assert.equal(paidEdited.paidDate,'2026-12-26')
  assert.equal(paidEdited.paymentNote,'Adjusted voucher')
 }
})

test('upcomingFollowUps surfaces overdue and next-14-day AI reminders and stops when heat or calving is reported',()=>{
 // AI on 2026-12-01 -> heat_watch 2026-12-19, heat_check 2026-12-22, non_return 2027-01-26.
 const events=upcomingFollowUps([logs[0],logs[2]],'2026-12-21',14,[])
 assert.deepEqual(events.map(e=>e.kind),['heat_watch','heat_check'])
 assert.equal(events[0].daysUntil,-2)
 assert.equal(events[1].daysUntil,1)
 // Historical AI (logs[2]) never produces upcoming reminders.
 assert.ok(events.every(e=>e.logId==='l1'))
 // Reporting heat_seen stops further reminders for that AI service.
 assert.equal(upcomingFollowUps([logs[0]],'2026-12-21',14,[{eventId:'l1:heat_check',logId:'l1',farmerId:'f1',technicianId:'t1',choice:'heat_seen',respondedAt:'2026-12-21T09:00:00Z',respondedOn:'2026-12-21'}]).length,0)
})

test('municipal reports aggregate ward, technician, and call verification metrics in Nepali and English CSV',()=>{
 const requests=[
  {id:'r1',farmerId:'f1',requestedByUserId:'u-f1',serviceType:'ai',notes:'',requestedDate:'2026-12-01',requestedAt:'2026-12-01T08:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:8},permittedRadiusMeters:50,status:'completed',completedByUserId:'t1',completedAt:'2026-12-01T09:00:00Z',completionLocation:{lat:28.1451,lng:84.112,accuracy:9},completionDistanceMeters:11,completionLocationStatus:'verified',completionIntegrity:{source:'android_capacitor',riskLevel:'trusted',flags:[],isMockOs:false,mockAppEnabled:false,playIntegrityPassed:true,deviceRooted:false}},
  {id:'r2',farmerId:'f1',requestedByUserId:'u-f1',serviceType:'treatment',notes:'',requestedDate:'2026-12-05',requestedAt:'2026-12-05T08:00:00Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:8},permittedRadiusMeters:50,status:'completed',completedByUserId:'t1',completedAt:'2026-12-05T09:00:00Z',completionLocation:{lat:28.148,lng:84.112,accuracy:12},completionDistanceMeters:333,completionLocationStatus:'out_of_range_override',completionProblemNote:'Indoors'}
 ]
 const alerts=[
  {id:'al1',requestId:'r2',farmerId:'f1',technicianUserId:'t1',detectedAt:'2026-12-05T08:55:00Z',source:'android_capacitor',riskLevel:'spoofed',flags:['mock_location_os']}
 ]
 const report=buildMunicipalReport(farmers,users,logs,requests,alerts,{from:'2026-12-01',to:'2026-12-31',ward:'all'})
 assert.equal(report.totalServices,4)
 assert.equal(report.approvedServices,3)
 assert.equal(report.approvedNpr,250)
 assert.equal(report.calls.totalCalls,2)
 assert.equal(report.calls.verifiedWithinHouse,1)
 assert.equal(report.calls.flaggedCompletions,1)
 assert.equal(report.calls.androidOsVerified,1)
 assert.equal(report.calls.blockedSpoofAlerts,1)

 const neWardCsv=buildWardReportCsv(report,'ne')
 assert.ok(neWardCsv[0].includes('वडा'))
 assert.equal(neWardCsv.length,8) // header + 7 wards
 const enTechCsv=buildTechnicianReportCsv(report,'en',u=>u.name)
 assert.ok(enTechCsv[0].includes('Technician'))
 assert.ok(enTechCsv[1].includes('Tech One'))
})

test('workspaceChanges detects farmer_update and payment_batch without interfering with visit sync',()=>{
 const base={users,farmers,logs:[],rates:{ai:150,pd:null,vaccination:null,treatment:null,other:null},technicianRequests:[],paymentBatches:[]}
 const editedFarmers={...base,farmers:farmers.map(f=>f.id==='f1'?{...f,tole:'New Tole',animalDetails:[...f.animalDetails,{tag:'G-02',species:'goat',breed:'Local',ageMonths:8}],animals:['C-01','G-02']}:f)}
 const farmDiff=changes(base,editedFarmers)
 assert.deepEqual(farmDiff.map(c=>c.kind),['farmer_update'])

 const batch={id:'b1',technicianId:'t1',periodLabel:'2026-12',startDate:'2026-12-01',endDate:'2026-12-31',totalApprovedCount:2,totalAmountNpr:250,status:'draft',generatedAt:'2026-12-21T10:00:00Z'}
 const withBatch={...base,paymentBatches:[batch]}
 assert.deepEqual(changes(base,withBatch).map(c=>c.kind),['payment_batch'])

 // Saving a service visit that appends an animal tag must still emit only ['service'] (no spurious farmer_update).
 const visitState=withVisit(base,{...logs[0],status:'pending',animalTag:'C-99'})
 assert.deepEqual(changes(base,visitState).map(c=>c.kind),['service'])

 // Updating the earning rate on an approved log emits a decision change with the new rate.
 const withApproved={...base,logs:[{...logs[0],revision:'rev-1'}]}
 const updatedRate={...base,logs:[{...logs[0],revision:'rev-1',rate:425}]}
 const rateDiff=changes(withApproved,updatedRate)
 assert.equal(rateDiff.length,1)
 assert.equal(rateDiff[0].kind,'decision')
 assert.equal(rateDiff[0].data.rate,425)
})

test('paid payment Excel export emits each paid record as a separate row per technician and for all technicians',()=>{
 const batches=[
  {id:'p1',technicianId:'t1',periodLabel:'Payment · 2026-12-26',startDate:'2026-12-01',endDate:'2026-12-31',totalApprovedCount:1,totalAmountNpr:1000,status:'paid',paidDate:'2026-12-26',paymentNote:'nice work',generatedBy:'a1',generatedAt:'2026-12-26T04:00:00Z'},
  {id:'p2',technicianId:'t1',periodLabel:'Payment · 2026-12-26',startDate:'2026-12-01',endDate:'2026-12-31',totalApprovedCount:1,totalAmountNpr:888,status:'paid',paidDate:'2026-12-26',generatedBy:'a1',generatedAt:'2026-12-26T04:05:00Z'},
  {id:'p3',technicianId:'t1',periodLabel:'Payment · 2026-12-20',startDate:'2026-12-01',endDate:'2026-12-31',totalApprovedCount:1,totalAmountNpr:500,status:'paid',paidDate:'2026-12-20',generatedBy:'a1',generatedAt:'2026-12-20T04:00:00Z'},
  {id:'p4',technicianId:'t1',periodLabel:'Draft payable',startDate:'2026-12-01',endDate:'2026-12-31',totalApprovedCount:1,totalAmountNpr:250,status:'draft',generatedBy:'a1',generatedAt:'2026-12-26T05:00:00Z'},
  {id:'p5',technicianId:'t2',periodLabel:'Payment · 2026-12-26',startDate:'2026-12-01',endDate:'2026-12-31',totalApprovedCount:1,totalAmountNpr:666,status:'paid',paidDate:'2026-12-26',generatedBy:'a1',generatedAt:'2026-12-26T04:10:00Z'},
  {id:'p6',technicianId:'t1',periodLabel:'November payment',startDate:'2026-11-01',endDate:'2026-11-30',totalApprovedCount:1,totalAmountNpr:300,status:'paid',paidDate:'2026-11-15',generatedBy:'a1',generatedAt:'2026-11-15T04:00:00Z'}
 ]

 // Single technician in December: 3 separate rows (500, 1000, 888) + 1 Total row (2388); draft & November excluded
 const t1Dec=getPaidPaymentExportRows({users,batches,technicianId:'t1',startDate:'2026-12-01',endDate:'2026-12-31'})
 assert.equal(t1Dec.items.length,3)
 assert.deepEqual(t1Dec.items.map(x=>x.amountNpr),[500,1000,888])
 assert.equal(t1Dec.totalNpr,2388)

 const enRows=buildPaidPaymentSheetRows(t1Dec.items,t1Dec.totalNpr,'en',d=>`EN:${d}`,'Total')
 assert.equal(enRows.length,4) // 3 payment rows + 1 Total row
 assert.equal(enRows[0]['Paid Amount (NPR)'],500)
 assert.equal(enRows[1]['Paid Amount (NPR)'],1000)
 assert.equal(enRows[1].Remarks,'nice work')
 assert.equal(enRows[2]['Paid Amount (NPR)'],888)
 assert.equal(enRows[3].Technician,'Total')
 assert.equal(enRows[3]['Paid Amount (NPR)'],2388)

 // Nepali headers check
 const neRows=buildPaidPaymentSheetRows(t1Dec.items,t1Dec.totalNpr,'ne',d=>`NE:${d}`,'जम्मा')
 assert.equal(neRows.length,4)
 assert.equal(neRows[0]['प्राविधिक'],'Tech One')
 assert.equal(neRows[0]['भुक्तानी रकम (रु.)'],500)
 assert.equal(neRows[0]['अवस्था'],'भुक्तानी भयो')
 assert.equal(neRows[3]['प्राविधिक'],'जम्मा')
 assert.equal(neRows[3]['भुक्तानी रकम (रु.)'],2388)

 // All technicians in December: 4 separate paid rows + 1 Grand Total row (3054)
 const allDec=getPaidPaymentExportRows({users,batches,startDate:'2026-12-01',endDate:'2026-12-31'})
 assert.equal(allDec.items.length,4)
 assert.equal(allDec.totalNpr,3054)
 const allEnRows=buildPaidPaymentSheetRows(allDec.items,allDec.totalNpr,'en',d=>d)
 assert.equal(allEnRows.length,5)
 assert.equal(allEnRows[4].Technician,'Grand Total')
 assert.equal(allEnRows[4]['Paid Amount (NPR)'],3054)
 assert.deepEqual(buildPaidPaymentSheetRows([],0,'en',d=>d),[])
})

test('by-service Excel export allocates paid amount FIFO and marks each approved service Paid or Unpaid',()=>{
 const svcLogs=[
  // Prior-month service (200) consumes paid balance before December services
  {id:'s0',farmerId:'f1',userId:'t1',type:'ai',date:'2026-11-20',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:200,feedback:'completed',animalTag:'C-00'},
  // December services for t1: 300 (fully paid), 400 (partial: 150 paid, 250 unpaid -> unpaid), 250 (0 paid -> unpaid)
  {id:'s1',farmerId:'f1',userId:'t1',type:'ai',date:'2026-12-02',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:300,feedback:'completed',animalTag:'C-01'},
  {id:'s2',farmerId:'f1',userId:'t1',type:'treatment',date:'2026-12-05',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:400,feedback:'completed',animalTag:'C-02'},
  {id:'s3',farmerId:'f1',userId:'t1',type:'pd',date:'2026-12-10',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:250,feedback:'completed',animalTag:'C-03'},
  // Pending & historical logs must be excluded
  {id:'s4',farmerId:'f1',userId:'t1',type:'vaccination',date:'2026-12-11',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'pending',reason:'',rate:100,feedback:'completed',animalTag:'C-04'},
  {id:'s5',farmerId:'f1',userId:'t1',type:'ai',date:'2026-12-12',species:'cow',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:0,feedback:'completed',animalTag:'C-05',historical:{reference:'REG-2',outcome:'unknown'}},
  // December service for t2 (500, unpaid since t2 has only draft batch)
  {id:'s6',farmerId:'f2',userId:'t2',type:'vaccination',date:'2026-12-06',species:'buffalo',breed:'',bull:'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:'approved',reason:'',rate:500,feedback:'completed',animalTag:'B-01'}
 ]
 const svcBatches=[
  // Total paid for t1 = 650 (covers 200 Nov + 300 s1 + 150 of s2)
  {id:'b1',technicianId:'t1',periodLabel:'Paid 1',startDate:'2026-11-01',endDate:'2026-12-31',totalApprovedCount:1,totalAmountNpr:650,status:'paid',paidDate:'2026-12-15',generatedBy:'a1',generatedAt:'2026-12-15T04:00:00Z'},
  // Draft batch must NOT count as paid
  {id:'b2',technicianId:'t2',periodLabel:'Draft 1',startDate:'2026-12-01',endDate:'2026-12-31',totalApprovedCount:1,totalAmountNpr:500,status:'draft',generatedBy:'a1',generatedAt:'2026-12-15T05:00:00Z'}
 ]

 // Single technician (t1) in December
 const t1Svc=getServicePayoutExportRows({users,farmers,logs:svcLogs,batches:svcBatches,technicianId:'t1',startDate:'2026-12-01',endDate:'2026-12-31'})
 assert.equal(t1Svc.items.length,3)
 assert.deepEqual(t1Svc.items.map(x=>x.id),['s1','s2','s3'])
 assert.deepEqual(t1Svc.items.map(x=>x.paymentStatus),['paid','unpaid','unpaid'])
 assert.deepEqual(t1Svc.items.map(x=>x.paidNpr),[300,150,0])
 assert.deepEqual(t1Svc.items.map(x=>x.unpaidNpr),[0,250,250])
 assert.equal(t1Svc.totalEarnedNpr,950)
 assert.equal(t1Svc.totalPaidNpr,450)
 assert.equal(t1Svc.totalUnpaidNpr,500)

 const enRows=buildServicePayoutSheetRows(t1Svc.items,t1Svc,'en',d=>`EN:${d}`,st=>st.toUpperCase(),'Total')
 assert.equal(enRows.length,4)
 assert.equal(enRows[0]['Payment Status'],'Paid')
 assert.equal(enRows[0].Ward,3)
 assert.equal(enRows[1]['Payment Status'],'Unpaid')
 assert.equal(enRows[1]['Paid (NPR)'],150)
 assert.equal(enRows[1]['Unpaid (NPR)'],250)
 assert.equal(enRows[3].Technician,'Total')
 assert.equal(enRows[3]['Earning (NPR)'],950)
 assert.equal(enRows[3]['Paid (NPR)'],450)
 assert.equal(enRows[3]['Unpaid (NPR)'],500)

 // Nepali headers check
 const neRows=buildServicePayoutSheetRows(t1Svc.items,t1Svc,'ne',d=>d,st=>st,'जम्मा')
 assert.equal(neRows[0]['भुक्तानी अवस्था'],'भुक्तानी भयो')
 assert.equal(neRows[1]['भुक्तानी अवस्था'],'भुक्तानी बाँकी')
 assert.equal(neRows[3]['प्राविधिक'],'जम्मा')
 assert.equal(neRows[3]['बाँकी (रु.)'],500)

 // All technicians in December
 const allSvc=getServicePayoutExportRows({users,farmers,logs:svcLogs,batches:svcBatches,startDate:'2026-12-01',endDate:'2026-12-31'})
 assert.equal(allSvc.items.length,4)
 assert.equal(allSvc.totalEarnedNpr,1450)
 assert.equal(allSvc.totalPaidNpr,450)
 assert.equal(allSvc.totalUnpaidNpr,1000)
 assert.deepEqual(buildServicePayoutSheetRows([],{totalEarnedNpr:0,totalPaidNpr:0,totalUnpaidNpr:0},'en',d=>d,st=>st),[])
})
