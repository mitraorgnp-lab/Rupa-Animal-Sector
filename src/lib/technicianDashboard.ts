import {serviceTypes,type Farmer,type Log,type ServiceType,type User} from '../data/records.ts'
import type {DailyTrendPoint,ServiceBreakdownRow} from './adminDashboard.ts'
import {adToBs,recentBsMonths,toNepaliDigits} from './nepaliDates.ts'
import {buildProbableHistoryEntries,type AiProbableRange} from './probableHistory.ts'
import {isApprovedRequest,type TechnicianRequest} from './technicianRequests.ts'
import {
 collectTechnicianLogs,
 getTechnicianLogRetentionWindow,
 isActiveTodayWardRequest,
 isWithinTechnicianLogRetention,
 requestCalendarDate,
 type TechnicianLogRetentionWindow
} from './technicianRetention.ts'

export type TechDashboardPeriod='today'|'last_7_days'|'bs_this_month'|'retention'

export interface TechPeriodInfo {
 period:TechDashboardPeriod
 startAd:string
 endAd:string
 labelEn:string
 labelNe:string
 rangeEn:string
 rangeNe:string
}

export interface TechWardRow {
 ward:number
 services:number
 approved:number
 pending:number
 rejected:number
 farmers:number
 openCallsToday:number
 payoutNpr:number
 sharePercent:number
}

export interface TechnicianDashboardStats {
 periodInfo:TechPeriodInfo
 retention:TechnicianLogRetentionWindow
 totals:{
  servicesTotal:number
  servicesApproved:number
  servicesPending:number
  servicesRejected:number
  servicesHistorical:number
  approvalRatePercent:number
  gpsRatePercent:number
  approvedPayoutNpr:number
  approvedBillableCount:number
  todayServicesCount:number
  assignedFarmersCount:number
 }
 calls:{
  waitingInMyWardsToday:number
  assignedToMeToday:number
  completedByMeInPeriod:number
  autoApprovedByMeInPeriod:number
 }
 probable:{
  inWindowCount:number
  upcomingCount:number
 }
 dailyTrend:DailyTrendPoint[]
 byService:ServiceBreakdownRow[]
 byAssignedWard:TechWardRow[]
}

const pct=(part:number,total:number)=>total>0?Math.round((part/total)*100):0
const round2=(n:number)=>Math.round(n*100)/100
const pad2=(n:number)=>String(n).padStart(2,'0')

function shiftAdDays(adDate:string,deltaDays:number):string{
 const [y,m,d]=adDate.split('-').map(Number)
 const dt=new Date(y,m-1,d+deltaDays)
 return `${dt.getFullYear()}-${pad2(dt.getMonth()+1)}-${pad2(dt.getDate())}`
}

function diffAdDays(startAd:string,endAd:string):number{
 const [sy,sm,sd]=startAd.split('-').map(Number)
 const [ey,em,ed]=endAd.split('-').map(Number)
 return Math.round((Date.UTC(ey,em-1,ed)-Date.UTC(sy,sm-1,sd))/86400000)
}

export function resolveTechDashboardPeriod(period:TechDashboardPeriod,todayAd:string):TechPeriodInfo{
 if(period==='today'){
  const bs=adToBs(todayAd)
  return {
   period,
   startAd:todayAd,
   endAd:todayAd,
   labelEn:'Today',
   labelNe:'आज',
   rangeEn:bs?`${todayAd} (BS ${bs})`:todayAd,
   rangeNe:bs?`वि.सं. ${toNepaliDigits(bs)} (${toNepaliDigits(todayAd)})`:toNepaliDigits(todayAd)
  }
 }
 if(period==='last_7_days'){
  const startAd=shiftAdDays(todayAd,-6)
  return {
   period,
   startAd,
   endAd:todayAd,
   labelEn:'Last 7 days',
   labelNe:'पछिल्ला ७ दिन',
   rangeEn:`${startAd} – ${todayAd}`,
   rangeNe:`${toNepaliDigits(startAd)} – ${toNepaliDigits(todayAd)}`
  }
 }
 if(period==='bs_this_month'){
  const current=recentBsMonths(todayAd,1)[0]
  return {
   period,
   startAd:current.startAd,
   endAd:current.endAd,
   labelEn:'This BS month',
   labelNe:'यो महिना',
   rangeEn:current.labelEn,
   rangeNe:current.labelNe
  }
 }
 const retention=getTechnicianLogRetentionWindow(todayAd)
 return {
  period:'retention',
  startAd:retention.retentionStartAd,
  endAd:todayAd,
  labelEn:'Retention (~35d)',
  labelNe:'अभिलेख अवधि (~३५ दिन)',
  rangeEn:`BS ${retention.retentionStartBs} – ${retention.todayBs||todayAd}`,
  rangeNe:`वि.सं. ${toNepaliDigits(retention.retentionStartBs)} – ${retention.todayBs?toNepaliDigits(retention.todayBs):toNepaliDigits(todayAd)}`
 }
}

export function buildTechnicianDashboardStats(input:{
 user:User|undefined
 farmers:Farmer[]
 logs:Log[]
 technicianRequests:TechnicianRequest[]
 rates:Record<ServiceType,number|null>
 todayAd:string
 period:TechDashboardPeriod
 aiProbableRange?:AiProbableRange
}):TechnicianDashboardStats{
 const {user,farmers,logs,technicianRequests,rates,todayAd,period,aiProbableRange}=input
 const periodInfo=resolveTechDashboardPeriod(period,todayAd)
 const retention=getTechnicianLogRetentionWindow(todayAd)
 const assignedWards=[...(user?.wards||[])].filter(w=>w>=1&&w<=7).sort((a,b)=>a-b)
 const wardSet=new Set(assignedWards)
 const farmerWard=new Map(farmers.map(f=>[f.id,f.ward]))

 const ownWithinRetention=collectTechnicianLogs(logs,technicianRequests,user?.id||'',rates)
  .filter(l=>isWithinTechnicianLogRetention(l.date,todayAd))
 const periodLogs=ownWithinRetention.filter(l=>l.date>=periodInfo.startAd&&l.date<=periodInfo.endAd)

 const approvedLogs=periodLogs.filter(l=>l.status==='approved')
 const billableApproved=approvedLogs.filter(l=>!l.historical)
 const gpsRecordedCount=periodLogs.filter(l=>l.lat!==null&&l.lng!==null).length
 const approvedPayoutNpr=round2(billableApproved.reduce((sum,l)=>sum+(Number(l.rate)||0),0))

 const wardRequests=technicianRequests.filter(r=>{
  if(r.status==='cancelled')return false
  const w=farmerWard.get(r.farmerId)
  return Boolean(w&&wardSet.has(w))
 })
 const todayWardRequests=wardRequests.filter(r=>isActiveTodayWardRequest(r,todayAd))
 const waitingInMyWardsToday=todayWardRequests.filter(r=>r.status==='pending').length
 const assignedToMeToday=todayWardRequests.filter(r=>r.status==='accepted'&&Boolean(user?.id)&&r.acceptedByUserId===user?.id).length

 const completedByMeInPeriod=technicianRequests.filter(r=>{
  if(r.status!=='completed'||!user?.id)return false
  if((r.completedByUserId||r.acceptedByUserId)!==user.id)return false
  const reqDate=requestCalendarDate(r)
  const compDate=r.completedAt?r.completedAt.slice(0,10):reqDate
  return compDate>=periodInfo.startAd&&compDate<=periodInfo.endAd
 })
 const autoApprovedByMeInPeriod=completedByMeInPeriod.filter(r=>isApprovedRequest(r)&&r.autoApproved).length

 const probableEntries=buildProbableHistoryEntries({
  logs,
  technicianRequests,
  farmers,
  users:user?[user]:[],
  range:aiProbableRange,
  todayAd,
  scopeRole:'technician',
  actorUserId:user?.id,
  actorWards:assignedWards
 })

 const byService:ServiceBreakdownRow[]=serviceTypes.map(type=>{
  const rows=periodLogs.filter(l=>l.type===type)
  const approved=rows.filter(l=>l.status==='approved')
  const wardCounts=new Map<number,number>()
  for(const row of rows){
   const w=farmerWard.get(row.farmerId)
   if(w&&w>=1&&w<=7)wardCounts.set(w,(wardCounts.get(w)||0)+1)
  }
  let topWard:number|null=null
  let topCount=0
  for(const [w,c] of wardCounts.entries()){
   if(c>topCount||(c===topCount&&(topWard===null||w<topWard))){
    topWard=w
    topCount=c
   }
  }
  return {
   type,
   count:rows.length,
   approved:approved.length,
   pending:rows.filter(l=>l.status==='pending').length,
   rejected:rows.filter(l=>l.status==='rejected').length,
   sharePercent:pct(rows.length,periodLogs.length),
   payoutNpr:round2(approved.filter(l=>!l.historical).reduce((sum,l)=>sum+(Number(l.rate)||0),0)),
   topWard
  }
 })

 const byAssignedWard:TechWardRow[]=assignedWards.map(ward=>{
  const wardLogs=periodLogs.filter(l=>farmerWard.get(l.farmerId)===ward)
  const wardApproved=wardLogs.filter(l=>l.status==='approved')
  return {
   ward,
   services:wardLogs.length,
   approved:wardApproved.length,
   pending:wardLogs.filter(l=>l.status==='pending').length,
   rejected:wardLogs.filter(l=>l.status==='rejected').length,
   farmers:farmers.filter(f=>f.ward===ward).length,
   openCallsToday:todayWardRequests.filter(r=>farmerWard.get(r.farmerId)===ward&&(r.status==='pending'||r.status==='accepted')).length,
   payoutNpr:round2(wardApproved.filter(l=>!l.historical).reduce((sum,l)=>sum+(Number(l.rate)||0),0)),
   sharePercent:pct(wardLogs.length,periodLogs.length)
  }
 })

 let spanDays=period==='today'||period==='last_7_days'?7:14
 if(period==='bs_this_month'){
  const elapsed=diffAdDays(periodInfo.startAd,todayAd)+1
  if(elapsed>=7&&elapsed<14)spanDays=elapsed
  else if(elapsed>0&&elapsed<7)spanDays=7
 }
 const trendStart=shiftAdDays(todayAd,-(spanDays-1))
 const dailyTrend:DailyTrendPoint[]=[]
 for(let i=0;i<spanDays;i++){
  const date=shiftAdDays(trendStart,i)
  const dayLogs=ownWithinRetention.filter(l=>l.date===date)
  const dayApproved=dayLogs.filter(l=>l.status==='approved')
  const dayRequests=wardRequests.filter(r=>requestCalendarDate(r)===date)
  dailyTrend.push({
   date,
   shortLabel:date.slice(5),
   bsDate:adToBs(date),
   total:dayLogs.length,
   approved:dayApproved.length,
   pending:dayLogs.filter(l=>l.status==='pending').length,
   rejected:dayLogs.filter(l=>l.status==='rejected').length,
   requests:dayRequests.length,
   payoutNpr:round2(dayApproved.filter(l=>!l.historical).reduce((sum,l)=>sum+(Number(l.rate)||0),0))
  })
 }

 return {
  periodInfo,
  retention,
  totals:{
   servicesTotal:periodLogs.length,
   servicesApproved:approvedLogs.length,
   servicesPending:periodLogs.filter(l=>l.status==='pending').length,
   servicesRejected:periodLogs.filter(l=>l.status==='rejected').length,
   servicesHistorical:periodLogs.filter(l=>Boolean(l.historical)).length,
   approvalRatePercent:pct(approvedLogs.length,periodLogs.length),
   gpsRatePercent:pct(gpsRecordedCount,periodLogs.length),
   approvedPayoutNpr,
   approvedBillableCount:billableApproved.length,
   todayServicesCount:ownWithinRetention.filter(l=>l.date===todayAd).length,
   assignedFarmersCount:farmers.filter(f=>wardSet.has(f.ward)).length
  },
  calls:{
   waitingInMyWardsToday,
   assignedToMeToday,
   completedByMeInPeriod:completedByMeInPeriod.length,
   autoApprovedByMeInPeriod
  },
  probable:{
   inWindowCount:probableEntries.filter(e=>e.status==='in_window').length,
   upcomingCount:probableEntries.filter(e=>e.status==='upcoming').length
  },
  dailyTrend,
  byService,
  byAssignedWard
 }
}
