import type {Farmer,Log,ServiceType,User} from '../data/records.ts'
import {adToBs,bsMonthRange,bsToAd,shiftBsMonth,toNepaliDigits,type BsMonthRange} from './nepaliDates.ts'
import {isApprovedRequest,isFlaggedCompletion,type TechnicianRequest} from './technicianRequests.ts'

// Technicians keep their logs (pending, approved, rejected) through the current BS month
// plus a 5-day grace period in the next BS month (~35 days total) so they can export the
// previous BS month's completed approved sheet within the first 5 days of every new BS month.
export const BS_LOG_GRACE_DAYS=5
export const FALLBACK_LOG_RETENTION_DAYS=35

const ISO_DATE_RE=/^\d{4}-\d{2}-\d{2}$/
const pad2=(n:number)=>String(n).padStart(2,'0')

export function formatLocalDate(date:Date=new Date()):string{
 return [date.getFullYear(),pad2(date.getMonth()+1),pad2(date.getDate())].join('-')
}

export function localDateFromIso(iso:string|undefined|null):string|null{
 if(!iso)return null
 const parsed=new Date(iso)
 if(Number.isNaN(parsed.getTime()))return null
 return formatLocalDate(parsed)
}

export function msUntilNextLocalMidnight(now:Date=new Date()):number{
 const nextMidnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,0,0,0,500)
 return Math.max(1000,nextMidnight.getTime()-now.getTime())
}

export function requestCalendarDate(req:Pick<TechnicianRequest,'requestedDate'|'requestedAt'>):string{
 if(req.requestedDate&&ISO_DATE_RE.test(req.requestedDate))return req.requestedDate
 return localDateFromIso(req.requestedAt)||''
}

export function requestCompletionDate(req:Pick<TechnicianRequest,'completedAt'|'requestedDate'|'requestedAt'>):string{
 return localDateFromIso(req.completedAt)||requestCalendarDate(req)
}

// Open & accepted ward requests stay visible on the technician panel for 30 days
// instead of resetting daily at 12:00 AM. Admin retains full history.
export const WARD_REQUEST_RETENTION_DAYS=30

export function isActiveTodayWardRequest(
 req:Pick<TechnicianRequest,'requestedDate'|'requestedAt'>,
 todayAd:string=formatLocalDate()
):boolean{
 const reqDate=requestCalendarDate(req)
 if(!reqDate||!ISO_DATE_RE.test(todayAd))return false
 return reqDate>=subtractAdDays(todayAd,WARD_REQUEST_RETENTION_DAYS)
}

function subtractAdDays(adDate:string,days:number):string{
 const [y,m,d]=adDate.split('-').map(Number)
 const dt=new Date(y,m-1,d-days)
 return formatLocalDate(dt)
}

export interface TechnicianLogRetentionWindow {
 todayAd:string
 todayBs:string|null
 bsYear:number
 bsMonth:number
 bsDay:number
 inGraceWindow:boolean
 graceDaysRemaining:number
 retentionStartAd:string
 retentionStartBs:string
 nextFlushBs:string
 nextFlushAd:string
 currentMonth:BsMonthRange
 previousMonth:BsMonthRange
 exportableMonths:BsMonthRange[]
}

export function getTechnicianLogRetentionWindow(todayAd:string=formatLocalDate()):TechnicianLogRetentionWindow{
 const todayBs=adToBs(todayAd)
 if(!todayBs){
  const fallbackStart=subtractAdDays(todayAd,FALLBACK_LOG_RETENTION_DAYS)
  const fallbackRange:BsMonthRange={
   bsYear:0,bsMonth:0,startBs:fallbackStart,endBs:todayAd,
   startAd:fallbackStart,endAd:todayAd,daysInMonth:30,
   labelEn:todayAd.slice(0,7),labelNe:todayAd.slice(0,7),slug:`ad-${todayAd.slice(0,7)}`
  }
  return {
   todayAd,todayBs:null,bsYear:0,bsMonth:0,bsDay:1,
   inGraceWindow:false,graceDaysRemaining:0,
   retentionStartAd:fallbackStart,retentionStartBs:fallbackStart,
   nextFlushBs:'',nextFlushAd:'',
   currentMonth:fallbackRange,previousMonth:fallbackRange,exportableMonths:[fallbackRange]
  }
 }

 const [bsYear,bsMonth,bsDay]=todayBs.split('-').map(Number)
 const currentMonth=bsMonthRange(bsYear,bsMonth)
 const prevYm=shiftBsMonth(bsYear,bsMonth,-1)
 const previousMonth=bsMonthRange(prevYm.bsYear,prevYm.bsMonth)
 const nextYm=shiftBsMonth(bsYear,bsMonth,1)

 const inGraceWindow=bsDay<=BS_LOG_GRACE_DAYS
 const graceDaysRemaining=inGraceWindow?(BS_LOG_GRACE_DAYS-bsDay+1):0
 const retentionStartAd=inGraceWindow?previousMonth.startAd:currentMonth.startAd
 const retentionStartBs=inGraceWindow?previousMonth.startBs:currentMonth.startBs

 const flushDay=pad2(BS_LOG_GRACE_DAYS+1)
 const nextFlushBs=inGraceWindow
  ?`${bsYear}-${pad2(bsMonth)}-${flushDay}`
  :`${nextYm.bsYear}-${pad2(nextYm.bsMonth)}-${flushDay}`
 const nextFlushAd=bsToAd(nextFlushBs)||''

 return {
  todayAd,
  todayBs,
  bsYear,
  bsMonth,
  bsDay,
  inGraceWindow,
  graceDaysRemaining,
  retentionStartAd,
  retentionStartBs,
  nextFlushBs,
  nextFlushAd,
  currentMonth,
  previousMonth,
  exportableMonths:inGraceWindow?[previousMonth,currentMonth]:[currentMonth]
 }
}

export function isWithinTechnicianLogRetention(
 recordDateAd:string,
 todayAd:string=formatLocalDate()
):boolean{
 if(!ISO_DATE_RE.test(recordDateAd)||!ISO_DATE_RE.test(todayAd))return false
 const window=getTechnicianLogRetentionWindow(todayAd)
 return recordDateAd>=window.retentionStartAd
}

// Unifies direct service_logs with completed technician_requests (deduplicated) for a technician
// so shared/Supabase completions appear reliably in My logs, Home KPIs, and approved exports.
export function collectTechnicianLogs(
 logs:Log[],
 technicianRequests:TechnicianRequest[]|undefined,
 technicianUserId:string,
 rates:Record<ServiceType,number|null>
):Log[]{
 const requestById=new Map((technicianRequests||[]).map(r=>[r.id,r]))
 const ownLogs=logs
  .filter(l=>l.userId===technicianUserId)
  .map(l=>{
   if(l.photo||!l.requestId)return l
   const reqPhoto=requestById.get(l.requestId)?.completionPhoto
   return reqPhoto?{...l,photo:reqPhoto}:l
  })
 const logIds=new Set(logs.map(l=>l.id))
 const linkedRequestIds=new Set(logs.map(l=>l.requestId).filter(Boolean))

 const requestLogs:Log[]=(technicianRequests||[])
  .filter(r=>
   r.status==='completed'
   &&(r.completedByUserId||r.acceptedByUserId)===technicianUserId
   &&!linkedRequestIds.has(r.id)
   &&(!r.linkedLogId||!logIds.has(r.linkedLogId))
  )
  .map(r=>{
   const approvedReq=isApprovedRequest(r)
   const reqStatus:Log['status']=approvedReq?'approved':r.approvalStatus==='rejected'?'rejected':'pending'
   const completionDate=requestCompletionDate(r)||formatLocalDate()
   return {
    id:'req-log-'+r.id,
    farmerId:r.farmerId,
    userId:technicianUserId,
    type:r.serviceType,
    date:completionDate,
    species:r.animalSpecies||'',
    breed:'',
    bull:'',
    symptoms:'',
    medicine:'',
    vaccine:'',
    dose:'',
    notes:[r.notes,r.completionProblemNote].filter(Boolean).join(' · '),
    animalTag:r.animalTag,
    feedback:'completed',
    lat:r.completionLocation?.lat??null,
    lng:r.completionLocation?.lng??null,
    accuracy:r.completionLocation?.accuracy??null,
    checkedOutAt:r.completedAt,
    photo:r.completionPhoto||null,
    status:reqStatus,
    reason:r.adminReviewNote||'',
    rate:typeof r.earnedAmountNpr==='number'&&Number.isFinite(r.earnedAmountNpr)&&r.earnedAmountNpr>=0?r.earnedAmountNpr:(rates[r.serviceType]??0),
    requestId:r.id,
    locationVerification:{
     applicantLat:r.applicantLocation.lat,
     applicantLng:r.applicantLocation.lng,
     distanceMeters:r.completionDistanceMeters??null,
     permittedRadiusMeters:r.permittedRadiusMeters,
     verified:!isFlaggedCompletion(r),
     status:r.completionLocationStatus,
     ...(r.completionProblemNote?{problemNote:r.completionProblemNote}:{}),
     ...(r.completionIntegrity?{integrity:r.completionIntegrity}:{})
    }
   }
  })

 return [...ownLogs,...requestLogs].sort((a,b)=>{
  const dateDiff=b.date.localeCompare(a.date)
  if(dateDiff!==0)return dateDiff
  return (b.checkedOutAt||'').localeCompare(a.checkedOutAt||'')
 })
}

const SERVICE_LABELS:Record<ServiceType,[string,string]>={
 ai:['कृत्रिम गर्भधान','Artificial insemination'],
 pd:['गर्भ परीक्षण','Pregnancy diagnosis'],
 vaccination:['खोप सेवा','Vaccination'],
 treatment:['उपचार / जुकाको औषधी','Treatment / deworming'],
 other:['अन्य पशु सेवा','Other livestock service']
}

const nameOf=(item:{name:string;nameNe:string}|undefined,lang:'ne'|'en')=>
 item?(lang==='ne'?item.nameNe||item.name:item.name):'—'

const formatBsCell=(adDate:string,lang:'ne'|'en')=>{
 const bs=adToBs(adDate)
 if(!bs)return adDate||'—'
 return lang==='ne'?toNepaliDigits(bs):bs
}

export interface TechnicianApprovedExportDataset {
 range:BsMonthRange
 summaryRows:Record<string,string|number>[]
 approvedRows:Record<string,string|number>[]
 totalCount:number
 totalNpr:number
}

export function buildTechnicianApprovedExport(input:{
 logs:Log[]
 farmers:Farmer[]
 technician:User|undefined
 bsYear:number
 bsMonth:number
 lang:'ne'|'en'
}):TechnicianApprovedExportDataset{
 const {logs,farmers,technician,bsYear,bsMonth,lang}=input
 const range=bsMonthRange(bsYear,bsMonth)
 const ne=lang==='ne'
 const farmerMap=new Map(farmers.map(f=>[f.id,f]))

 const approvedLogs=logs
  .filter(l=>
   l.status==='approved'
   &&!l.historical
   &&(!technician||l.userId===technician.id)
   &&l.date>=range.startAd
   &&l.date<=range.endAd
  )
  .slice()
  .sort((a,b)=>{
   const d=a.date.localeCompare(b.date)
   return d!==0?d:(a.checkedOutAt||'').localeCompare(b.checkedOutAt||'')
  })

 const totalNpr=approvedLogs.reduce((sum,l)=>sum+(Number(l.rate)||0),0)

 const summaryRows:Record<string,string|number>[]=ne?[
  {'विवरण':'प्राविधिकको नाम','मान':nameOf(technician,'ne')},
  {'विवरण':'फोन नम्बर','मान':technician?.phone||'—'},
  {'विवरण':'लाइसेन्स नं.','मान':technician?.licenseNumber||'—'},
  {'विवरण':'तोकिएको वडा','मान':technician?.wards?.length?technician.wards.map(w=>toNepaliDigits(String(w))).join(', '):'—'},
  {'विवरण':'महिना (वि.सं.)','मान':`${range.labelNe} (${toNepaliDigits(range.startBs)} – ${toNepaliDigits(range.endBs)})`},
  {'विवरण':'अंग्रेजी अवधि (ई.सं.)','मान':`${toNepaliDigits(range.startAd)} – ${toNepaliDigits(range.endAd)}`},
  {'विवरण':'जम्मा सम्पन्न स्वीकृत सेवा','मान':approvedLogs.length},
  {'विवरण':'जम्मा स्वीकृत भत्ता (रु.)','मान':Number(totalNpr.toFixed(2))}
 ]:[
  {Field:'Technician Name',Value:nameOf(technician,'en')},
  {Field:'Phone',Value:technician?.phone||'—'},
  {Field:'License No.',Value:technician?.licenseNumber||'—'},
  {Field:'Assigned Wards',Value:technician?.wards?.length?technician.wards.join(', '):'—'},
  {Field:'BS Month',Value:`${range.labelEn} (${range.startBs} to ${range.endBs})`},
  {Field:'AD Date Range',Value:`${range.startAd} to ${range.endAd}`},
  {Field:'Total Completed Approved Services',Value:approvedLogs.length},
  {Field:'Total Approved Allowance (NPR)',Value:Number(totalNpr.toFixed(2))}
 ]

 const approvedRows:Record<string,string|number>[]=approvedLogs.map((log,idx):Record<string,string|number>=>{
  const f=farmerMap.get(log.farmerId)
  const svc=SERVICE_LABELS[log.type]?.[ne?0:1]||log.type
  const rate=Number(log.rate)||0
  return ne?{
   'क्र.सं.':idx+1,
   'मिति (वि.सं.)':formatBsCell(log.date,'ne'),
   'मिति (ई.सं.)':log.date,
   'किसान':nameOf(f,'ne'),
   'वडा':f?.ward??'—',
   'टोल':f?.tole||'—',
   'फोन':f?.phone||'—',
   'सेवा':svc,
   'पशु प्रजाति':log.species||'—',
   'ट्याग':log.animalTag||'—',
   'दर (रु.)':rate>0?rate:'भुक्तानी बाँकी',
   'विवरण':log.notes||'—'
  }:{
   SN:idx+1,
   BS_Date:formatBsCell(log.date,'en'),
   AD_Date:log.date,
   Farmer:nameOf(f,'en'),
   Ward:f?.ward??'—',
   Tole:f?.tole||'—',
   Phone:f?.phone||'—',
   Service:svc,
   Species:log.species||'—',
   Animal_Tag:log.animalTag||'—',
   Rate_NPR:rate>0?rate:'Unpaid',
   Notes:log.notes||'—'
  }
 })

 return {
  range,
  summaryRows,
  approvedRows,
  totalCount:approvedLogs.length,
  totalNpr:Number(totalNpr.toFixed(2))
 }
}
