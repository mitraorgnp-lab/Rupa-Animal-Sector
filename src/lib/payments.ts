import {serviceTypes,type Log,type PaymentBatchRecord,type ServiceType,type User} from '../data/records.ts'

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

export function markBatchPaid(batch:PaymentBatchRecord):PaymentBatchRecord{
 return batch.status==='paid'?batch:{...batch,status:'paid'}
}
