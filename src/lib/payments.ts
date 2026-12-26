import {serviceTypes,type Farmer,type Log,type PaymentBatchRecord,type ServiceType,type User} from '../data/records.ts'

export interface TechnicianPayoutRow {
 user:User
 logs:Log[]
 countsByType:Record<ServiceType,number>
 amountsByType:Record<ServiceType,number>
 totalCount:number
 totalNpr:number
}

export interface PayoutSummary {
 startDate:string
 endDate:string
 rows:TechnicianPayoutRow[]
 grandCount:number
 grandTotalNpr:number
}

export function monthDateRange(month:string):{startDate:string;endDate:string}{
 const match=/^(\d{4})-(\d{2})$/.exec(month.trim())
 if(!match){
  const fallback=new Date()
  const y=fallback.getFullYear(),m=fallback.getMonth()+1
  const last=new Date(Date.UTC(y,m,0)).getUTCDate()
  return {
   startDate:`${y}-${String(m).padStart(2,'0')}-01`,
   endDate:`${y}-${String(m).padStart(2,'0')}-${String(last).padStart(2,'0')}`
  }
 }
 const year=Number(match[1]),mon=Number(match[2])
 const lastDay=new Date(Date.UTC(year,mon,0)).getUTCDate()
 return {
  startDate:`${match[1]}-${match[2]}-01`,
  endDate:`${match[1]}-${match[2]}-${String(lastDay).padStart(2,'0')}`
 }
}

function emptyByType():Record<ServiceType,number>{
 return {ai:0,pd:0,vaccination:0,treatment:0,other:0}
}

export function calculateTechnicianPayouts(
 users:User[],
 logs:Log[],
 startDate:string,
 endDate:string
):PayoutSummary{
 // Only approved, non-historical logs within [startDate, endDate] earn payout,
 // using each log's snapshotted applied rate rather than edited future rates.
 const eligible=logs.filter(
  l=>l.status==='approved'&&!l.historical&&l.date>=startDate&&l.date<=endDate
 )
 const technicians=users.filter(u=>u.role==='technician')
 const rows:TechnicianPayoutRow[]=technicians.map(user=>{
  const own=eligible.filter(l=>l.userId===user.id)
  const countsByType=emptyByType()
  const amountsByType=emptyByType()
  let totalNpr=0
  for(const log of own){
   if(serviceTypes.includes(log.type)){
    countsByType[log.type]+=1
    const rate=Number.isFinite(log.rate)&&log.rate>=0?log.rate:0
    amountsByType[log.type]=Math.round((amountsByType[log.type]+rate)*100)/100
    totalNpr=Math.round((totalNpr+rate)*100)/100
   }
  }
  return {user,logs:own,countsByType,amountsByType,totalCount:own.length,totalNpr}
 })
 const grandCount=rows.reduce((sum,r)=>sum+r.totalCount,0)
 const grandTotalNpr=Math.round(rows.reduce((sum,r)=>sum+r.totalNpr,0)*100)/100
 return {startDate,endDate,rows,grandCount,grandTotalNpr}
}

export type CreateBatchResult=
 |{ok:true;batch:PaymentBatchRecord}
 |{ok:false;reason:'invalid_range'|'no_approved_services'|'overlapping_batch'}

export function createPaymentBatch(
 input:{
  technicianId:string
  periodLabel:string
  startDate:string
  endDate:string
  generatedBy:string
  generatedAt:string
 },
 logs:Log[],
 existingBatches:PaymentBatchRecord[],
 newId:()=>string
):CreateBatchResult{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)||!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)||input.endDate<input.startDate){
  return {ok:false,reason:'invalid_range'}
 }
 const overlaps=existingBatches.some(
  b=>b.technicianId===input.technicianId&&!(b.endDate<input.startDate||b.startDate>input.endDate)
 )
 if(overlaps)return {ok:false,reason:'overlapping_batch'}
 const eligible=logs.filter(
  l=>l.userId===input.technicianId&&l.status==='approved'&&!l.historical&&l.date>=input.startDate&&l.date<=input.endDate
 )
 if(!eligible.length)return {ok:false,reason:'no_approved_services'}
 const totalAmountNpr=Math.round(eligible.reduce((sum,l)=>sum+(Number.isFinite(l.rate)&&l.rate>=0?l.rate:0),0)*100)/100
 return {
  ok:true,
  batch:{
   id:newId(),
   technicianId:input.technicianId,
   periodLabel:input.periodLabel.trim()||`${input.startDate} – ${input.endDate}`,
   startDate:input.startDate,
   endDate:input.endDate,
   totalApprovedCount:eligible.length,
   totalAmountNpr,
   status:'draft',
   generatedBy:input.generatedBy,
   generatedAt:input.generatedAt
  }
 }
}

export function markBatchPaid(
 batch:PaymentBatchRecord,
 paidDate?:string,
 paymentNote?:string,
 updatedAmountNpr?:number
):PaymentBatchRecord{
 const cleanDate=paidDate&&/^\d{4}-\d{2}-\d{2}$/.test(paidDate.trim())?paidDate.trim():batch.paidDate||undefined
 const cleanNote=paymentNote?.trim()||batch.paymentNote||undefined
 const hasAmount=typeof updatedAmountNpr==='number'&&Number.isFinite(updatedAmountNpr)&&updatedAmountNpr>0
 return batch.status==='paid'
  ?batch
  :{
    ...batch,
    status:'paid',
    ...(hasAmount?{totalAmountNpr:round2(updatedAmountNpr)}:{}),
    ...(cleanDate?{paidDate:cleanDate}:{}),
    ...(cleanNote?{paymentNote:cleanNote}:{})
   }
}

export interface TechnicianPaymentBalance {
 user:User
 approvedCount:number
 totalEarnedNpr:number
 totalPaidNpr:number
 pendingPayableNpr:number
 remainingNpr:number
 lastPaidDate:string|null
 earliestApprovedDate:string|null
 latestApprovedDate:string|null
 paidBatches:PaymentBatchRecord[]
 draftBatches:PaymentBatchRecord[]
}

export interface PaymentBalanceSummary {
 rows:TechnicianPaymentBalance[]
 grandEarnedNpr:number
 grandPaidNpr:number
 grandPendingPayableNpr:number
 grandRemainingNpr:number
}

const round2=(n:number)=>Math.round(n*100)/100

export function calculateSingleTechnicianBalance(
 user:User,
 logs:Log[],
 batches:PaymentBatchRecord[]=[]
):TechnicianPaymentBalance{
 const ownApproved=logs.filter(l=>l.userId===user.id&&l.status==='approved'&&!l.historical)
 const totalEarnedNpr=round2(ownApproved.reduce((sum,l)=>sum+(Number.isFinite(l.rate)&&l.rate>=0?l.rate:0),0))
 const ownBatches=batches.filter(b=>b.technicianId===user.id)
 const paidBatches=ownBatches
  .filter(b=>b.status==='paid')
  .slice()
  .sort((a,b)=>(b.paidDate||b.generatedAt).localeCompare(a.paidDate||a.generatedAt))
 const draftBatches=ownBatches
  .filter(b=>b.status==='draft')
  .slice()
  .sort((a,b)=>b.generatedAt.localeCompare(a.generatedAt))
 const totalPaidNpr=round2(paidBatches.reduce((sum,b)=>sum+(Number.isFinite(Number(b.totalAmountNpr))?Number(b.totalAmountNpr):0),0))
 const pendingPayableNpr=round2(draftBatches.reduce((sum,b)=>sum+(Number.isFinite(Number(b.totalAmountNpr))?Number(b.totalAmountNpr):0),0))
 const remainingNpr=Math.max(0,round2(totalEarnedNpr-totalPaidNpr))
 const lastPaidDate=paidBatches[0]?.paidDate||(paidBatches[0]?.generatedAt?paidBatches[0].generatedAt.slice(0,10):null)
 const dates=ownApproved.map(l=>l.date).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
 return {
  user,
  approvedCount:ownApproved.length,
  totalEarnedNpr,
  totalPaidNpr,
  pendingPayableNpr,
  remainingNpr,
  lastPaidDate,
  earliestApprovedDate:dates[0]||null,
  latestApprovedDate:dates[dates.length-1]||null,
  paidBatches,
  draftBatches
 }
}

export function calculateTechnicianPaymentBalances(
 users:User[],
 logs:Log[],
 batches:PaymentBatchRecord[]=[]
):PaymentBalanceSummary{
 const technicians=users.filter(u=>u.role==='technician')
 const rows=technicians
  .map(u=>calculateSingleTechnicianBalance(u,logs,batches))
  .sort((a,b)=>b.pendingPayableNpr-a.pendingPayableNpr||b.remainingNpr-a.remainingNpr||a.user.name.localeCompare(b.user.name))
 const grandEarnedNpr=round2(rows.reduce((sum,r)=>sum+r.totalEarnedNpr,0))
 const grandPaidNpr=round2(rows.reduce((sum,r)=>sum+r.totalPaidNpr,0))
 const grandPendingPayableNpr=round2(rows.reduce((sum,r)=>sum+r.pendingPayableNpr,0))
 const grandRemainingNpr=round2(rows.reduce((sum,r)=>sum+r.remainingNpr,0))
 return {rows,grandEarnedNpr,grandPaidNpr,grandPendingPayableNpr,grandRemainingNpr}
}

export type CreatePayableResult=
 |{ok:true;batch:PaymentBatchRecord}
 |{ok:false;reason:'invalid_amount'}

export function createPayableEntry(
 input:{
  technicianId:string
  amountNpr:number
  date?:string
  paymentNote?:string
  approvedCount:number
  startDate?:string
  endDate?:string
  periodLabel?:string
  generatedBy:string
  generatedAt:string
 },
 newId:()=>string
):CreatePayableResult{
 const amount=round2(Number(input.amountNpr))
 if(!Number.isFinite(amount)||amount<=0)return {ok:false,reason:'invalid_amount'}
 const fallbackDate=input.generatedAt.slice(0,10)
 const cleanDate=input.date&&/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())?input.date.trim():fallbackDate
 const start=input.startDate&&/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)?input.startDate:cleanDate
 const end=input.endDate&&/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)&&input.endDate>=start?input.endDate:start
 const note=input.paymentNote?.trim()||''
 return {
  ok:true,
  batch:{
   id:newId(),
   technicianId:input.technicianId,
   periodLabel:input.periodLabel?.trim()||`To be paid · ${start}`,
   startDate:start,
   endDate:end,
   totalApprovedCount:Math.max(0,Math.trunc(input.approvedCount||0)),
   totalAmountNpr:amount,
   status:'draft',
   ...(note?{paymentNote:note}:{}),
   generatedBy:input.generatedBy,
   generatedAt:input.generatedAt
  }
 }
}

export type RecordDirectPaymentResult=
 |{ok:true;batch:PaymentBatchRecord}
 |{ok:false;reason:'invalid_paid_date'|'invalid_amount'}

export function recordDirectPayment(
 input:{
  technicianId:string
  amountNpr:number
  paidDate:string
  paymentNote?:string
  approvedCount:number
  startDate:string
  endDate:string
  periodLabel?:string
  generatedBy:string
  generatedAt:string
 },
 newId:()=>string
):RecordDirectPaymentResult{
 const cleanDate=input.paidDate.trim()
 if(!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate))return {ok:false,reason:'invalid_paid_date'}
 const amount=round2(Number(input.amountNpr))
 if(!Number.isFinite(amount)||amount<=0)return {ok:false,reason:'invalid_amount'}
 const start=/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)?input.startDate:cleanDate
 const end=/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)&&input.endDate>=start?input.endDate:start
 const note=input.paymentNote?.trim()||''
 return {
  ok:true,
  batch:{
   id:newId(),
   technicianId:input.technicianId,
   periodLabel:input.periodLabel?.trim()||`Paid ${cleanDate}`,
   startDate:start,
   endDate:end,
   totalApprovedCount:Math.max(0,Math.trunc(input.approvedCount||0)),
   totalAmountNpr:amount,
   status:'paid',
   paidDate:cleanDate,
   ...(note?{paymentNote:note}:{}),
   generatedBy:input.generatedBy,
   generatedAt:input.generatedAt
  }
 }
}

export interface PaidPaymentExportItem {
 id:string
 technicianId:string
 technicianName:string
 phone:string
 paidDate:string
 periodLabel:string
 amountNpr:number
 remarks:string
}

function effectivePaidDate(batch:PaymentBatchRecord):string{
 return batch.paidDate&&/^\d{4}-\d{2}-\d{2}$/.test(batch.paidDate.trim())
  ?batch.paidDate.trim()
  :(batch.generatedAt||'').slice(0,10)
}

export function getPaidPaymentExportRows(input:{
 users:User[]
 batches:PaymentBatchRecord[]
 technicianId?:string
 startDate?:string
 endDate?:string
 nameOf?:(user:User)=>string
}):{items:PaidPaymentExportItem[];totalNpr:number}{
 const userMap=new Map(input.users.map(u=>[u.id,u]))
 const items:PaidPaymentExportItem[]=input.batches
  .filter(b=>b.status==='paid')
  .filter(b=>!input.technicianId||b.technicianId===input.technicianId)
  .map(b=>{
   const tech=userMap.get(b.technicianId)
   const paidDate=effectivePaidDate(b)
   const amountNpr=round2(Number.isFinite(Number(b.totalAmountNpr))?Number(b.totalAmountNpr):0)
   const technicianName=tech?(input.nameOf?input.nameOf(tech):tech.name):b.technicianId
   return {
    id:b.id,
    technicianId:b.technicianId,
    technicianName,
    phone:tech?.phone||'',
    paidDate,
    periodLabel:b.periodLabel||'',
    amountNpr,
    remarks:b.paymentNote||''
   }
  })
  .filter(item=>(!input.startDate||item.paidDate>=input.startDate)&&(!input.endDate||item.paidDate<=input.endDate))
  .sort((a,b)=>a.technicianName.localeCompare(b.technicianName)||a.paidDate.localeCompare(b.paidDate)||a.id.localeCompare(b.id))
 const totalNpr=round2(items.reduce((sum,item)=>sum+item.amountNpr,0))
 return {items,totalNpr}
}

export function buildPaidPaymentSheetRows(
 items:PaidPaymentExportItem[],
 totalNpr:number,
 lang:'ne'|'en',
 formatDate:(iso:string)=>string,
 totalLabel?:string
):Record<string,string|number>[]{
 if(!items.length)return []
 const resolvedTotal=totalLabel||(lang==='ne'?'कुल जम्मा':'Grand Total')
 if(lang==='ne'){
  const rows:Record<string,string|number>[]=items.map((item,i)=>({
   'क्र.सं.':i+1,
   'प्राविधिक':item.technicianName,
   'फोन':item.phone||'—',
   'भुक्तानी मिति':item.paidDate?formatDate(item.paidDate):'—',
   'अवधि / विवरण':item.periodLabel||'—',
   'भुक्तानी रकम (रु.)':item.amountNpr,
   'कैफियत':item.remarks||'—',
   'अवस्था':'भुक्तानी भयो'
  }))
  rows.push({
   'क्र.सं.':'',
   'प्राविधिक':resolvedTotal,
   'फोन':'',
   'भुक्तानी मिति':'',
   'अवधि / विवरण':'',
   'भुक्तानी रकम (रु.)':round2(totalNpr),
   'कैफियत':'',
   'अवस्था':''
  })
  return rows
 }
 const rows:Record<string,string|number>[]=items.map((item,i)=>({
  SN:i+1,
  Technician:item.technicianName,
  Phone:item.phone||'—',
  'Payment Date':item.paidDate?formatDate(item.paidDate):'—',
  'Period / Details':item.periodLabel||'—',
  'Paid Amount (NPR)':item.amountNpr,
  Remarks:item.remarks||'—',
  Status:'Paid'
 }))
 rows.push({
  SN:'',
  Technician:resolvedTotal,
  Phone:'',
  'Payment Date':'',
  'Period / Details':'',
  'Paid Amount (NPR)':round2(totalNpr),
  Remarks:'',
  Status:''
 })
 return rows
}

export interface ServicePayoutExportItem {
 id:string
 technicianId:string
 technicianName:string
 phone:string
 serviceDate:string
 farmerName:string
 ward:number|null
 animalTag:string
 serviceType:ServiceType
 earningNpr:number
 paidNpr:number
 unpaidNpr:number
 paymentStatus:'paid'|'unpaid'
}

export function getServicePayoutExportRows(input:{
 users:User[]
 farmers:Farmer[]
 logs:Log[]
 batches:PaymentBatchRecord[]
 technicianId?:string
 startDate?:string
 endDate?:string
 nameOfUser?:(user:User)=>string
 nameOfFarmer?:(farmer:Farmer)=>string
}):{items:ServicePayoutExportItem[];totalEarnedNpr:number;totalPaidNpr:number;totalUnpaidNpr:number}{
 const targetTechs=input.technicianId
  ?input.users.filter(u=>u.id===input.technicianId)
  :input.users.filter(u=>u.role==='technician')
 const farmerMap=new Map(input.farmers.map(f=>[f.id,f]))
 const items:ServicePayoutExportItem[]=[]

 for(const tech of targetTechs){
  let paidRemaining=round2(
   input.batches
    .filter(b=>b.technicianId===tech.id&&b.status==='paid')
    .reduce((sum,b)=>sum+(Number.isFinite(Number(b.totalAmountNpr))?Number(b.totalAmountNpr):0),0)
  )
  const ownApproved=input.logs
   .filter(l=>l.userId===tech.id&&l.status==='approved'&&!l.historical)
   .slice()
   .sort((a,b)=>a.date.localeCompare(b.date)||(a.checkedOutAt||'').localeCompare(b.checkedOutAt||'')||a.id.localeCompare(b.id))
  const technicianName=input.nameOfUser?input.nameOfUser(tech):tech.name

  for(const log of ownApproved){
   const earningNpr=round2(Number.isFinite(log.rate)&&log.rate>=0?log.rate:0)
   const rawPaid=earningNpr<=0?0:round2(Math.min(earningNpr,Math.max(0,paidRemaining)))
   const rawUnpaid=round2(Math.max(0,earningNpr-rawPaid))
   const isPaid=rawUnpaid<=0.005
   const paidNpr=isPaid?earningNpr:rawPaid
   const unpaidNpr=isPaid?0:rawUnpaid
   paidRemaining=round2(Math.max(0,paidRemaining-paidNpr))

   if((input.startDate&&log.date<input.startDate)||(input.endDate&&log.date>input.endDate))continue
   const farmer=farmerMap.get(log.farmerId)
   const farmerName=farmer?(input.nameOfFarmer?input.nameOfFarmer(farmer):farmer.name):log.farmerId
   items.push({
    id:log.id,
    technicianId:tech.id,
    technicianName,
    phone:tech.phone||'',
    serviceDate:log.date,
    farmerName,
    ward:farmer?.ward??null,
    animalTag:log.animalTag||'',
    serviceType:log.type,
    earningNpr,
    paidNpr,
    unpaidNpr,
    paymentStatus:isPaid?'paid':'unpaid'
   })
  }
 }

 items.sort((a,b)=>a.technicianName.localeCompare(b.technicianName)||a.serviceDate.localeCompare(b.serviceDate)||a.id.localeCompare(b.id))
 const totalEarnedNpr=round2(items.reduce((sum,item)=>sum+item.earningNpr,0))
 const totalPaidNpr=round2(items.reduce((sum,item)=>sum+item.paidNpr,0))
 const totalUnpaidNpr=round2(items.reduce((sum,item)=>sum+item.unpaidNpr,0))
 return {items,totalEarnedNpr,totalPaidNpr,totalUnpaidNpr}
}

export function buildServicePayoutSheetRows(
 items:ServicePayoutExportItem[],
 totals:{totalEarnedNpr:number;totalPaidNpr:number;totalUnpaidNpr:number},
 lang:'ne'|'en',
 formatDate:(iso:string)=>string,
 formatServiceType:(type:ServiceType)=>string,
 totalLabel?:string
):Record<string,string|number>[]{
 if(!items.length)return []
 const resolvedTotal=totalLabel||(lang==='ne'?'कुल जम्मा':'Grand Total')
 if(lang==='ne'){
  const rows:Record<string,string|number>[]=items.map((item,i)=>({
   'क्र.सं.':i+1,
   'प्राविधिक':item.technicianName,
   'फोन':item.phone||'—',
   'सेवा मिति':item.serviceDate?formatDate(item.serviceDate):'—',
   'किसान':item.farmerName||'—',
   'वडा':item.ward??'—',
   'पशु ट्याग':item.animalTag||'—',
   'सेवा प्रकार':formatServiceType(item.serviceType),
   'कमाई (रु.)':item.earningNpr,
   'भुक्तानी भयो (रु.)':item.paidNpr,
   'बाँकी (रु.)':item.unpaidNpr,
   'भुक्तानी अवस्था':item.paymentStatus==='paid'?'भुक्तानी भयो':'भुक्तानी बाँकी'
  }))
  rows.push({
   'क्र.सं.':'',
   'प्राविधिक':resolvedTotal,
   'फोन':'',
   'सेवा मिति':'',
   'किसान':'',
   'वडा':'',
   'पशु ट्याग':'',
   'सेवा प्रकार':'',
   'कमाई (रु.)':round2(totals.totalEarnedNpr),
   'भुक्तानी भयो (रु.)':round2(totals.totalPaidNpr),
   'बाँकी (रु.)':round2(totals.totalUnpaidNpr),
   'भुक्तानी अवस्था':''
  })
  return rows
 }
 const rows:Record<string,string|number>[]=items.map((item,i)=>({
  SN:i+1,
  Technician:item.technicianName,
  Phone:item.phone||'—',
  'Service Date':item.serviceDate?formatDate(item.serviceDate):'—',
  Farmer:item.farmerName||'—',
  Ward:item.ward??'—',
  'Animal Tag':item.animalTag||'—',
  'Service Type':formatServiceType(item.serviceType),
  'Earning (NPR)':item.earningNpr,
  'Paid (NPR)':item.paidNpr,
  'Unpaid (NPR)':item.unpaidNpr,
  'Payment Status':item.paymentStatus==='paid'?'Paid':'Unpaid'
 }))
 rows.push({
  SN:'',
  Technician:resolvedTotal,
  Phone:'',
  'Service Date':'',
  Farmer:'',
  Ward:'',
  'Animal Tag':'',
  'Service Type':'',
  'Earning (NPR)':round2(totals.totalEarnedNpr),
  'Paid (NPR)':round2(totals.totalPaidNpr),
  'Unpaid (NPR)':round2(totals.totalUnpaidNpr),
  'Payment Status':''
 })
 return rows
}
