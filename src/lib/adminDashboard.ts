import {serviceTypes,type Farmer,type Log,type PaymentBatchRecord,type ServiceType,type User} from '../data/records.ts'
import type {LocationSecurityAlert} from './locationIntegrity.ts'
import {adToBs,normalizeDigits,recentBsMonths,toNepaliDigits} from './nepaliDates.ts'
import {isApprovedRequest,isPendingAdminApproval,type TechnicianRequest} from './technicianRequests.ts'

export type DashboardPeriod='today'|'bs_this_month'|'bs_last_month'|'all'

export interface DashboardPeriodInfo {
 period:DashboardPeriod
 startAd:string|null
 endAd:string|null
 labelEn:string
 labelNe:string
 rangeEn:string
 rangeNe:string
}

export interface WardDashboardRow {
 ward:number
 services:number
 approved:number
 pending:number
 rejected:number
 farmers:number
 activeTechnicians:number
 openRequests:number
 sharePercent:number
}

export interface ServiceBreakdownRow {
 type:ServiceType
 count:number
 approved:number
 pending:number
 rejected:number
 sharePercent:number
 payoutNpr:number
 topWard:number|null
}

export interface DailyTrendPoint {
 date:string
 shortLabel:string
 bsDate:string|null
 total:number
 approved:number
 pending:number
 rejected:number
 requests:number
 payoutNpr:number
}

export interface TechnicianDashboardRow {
 user:User
 services:number
 approved:number
 pending:number
 callsCompleted:number
 payoutNpr:number
}

export interface AdminDashboardStats {
 periodInfo:DashboardPeriodInfo
 totals:{
  farmersCount:number
  totalAnimalsCount:number
  servicesTotal:number
  servicesApproved:number
  servicesPending:number
  servicesRejected:number
  servicesHistorical:number
  gpsRecordedCount:number
  gpsRatePercent:number
  approvalRatePercent:number
  approvedPayoutNpr:number
  approvedBillableCount:number
  activeTechnicians:number
  totalTechnicians:number
  pendingTechnicianAccounts:number
  pendingTechnicianTotal:number
  coveredWardsCount:number
  uncoveredWards:number[]
 }
 requests:{
  totalInPeriod:number
  waitingNow:number
  assignedNow:number
  completedInPeriod:number
  autoApprovedInPeriod:number
  pendingManualApprovalNow:number
  flaggedPendingLogsNow:number
  securityAlertsInPeriod:number
  recentRequests:TechnicianRequest[]
 }
 dailyTrend:DailyTrendPoint[]
 byWard:WardDashboardRow[]
 byService:ServiceBreakdownRow[]
 technicianRows:TechnicianDashboardRow[]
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
 const s=Date.UTC(sy,sm-1,sd)
 const e=Date.UTC(ey,em-1,ed)
 return Math.round((e-s)/86400000)
}

export function resolveDashboardPeriod(period:DashboardPeriod,todayAd:string):DashboardPeriodInfo{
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
 if(period==='bs_this_month'||period==='bs_last_month'){
  const months=recentBsMonths(todayAd,2)
  const target=period==='bs_this_month'?months[0]:months[1]
  return {
   period,
   startAd:target.startAd,
   endAd:target.endAd,
   labelEn:period==='bs_this_month'?'This BS month':'Last BS month',
   labelNe:period==='bs_this_month'?'यो महिना':'गत महिना',
   rangeEn:target.labelEn,
   rangeNe:target.labelNe
  }
 }
 return {
  period:'all',
  startAd:null,
  endAd:null,
  labelEn:'All time',
  labelNe:'सबै अवधि',
  rangeEn:'All recorded dates',
  rangeNe:'सबै दर्ता मितिहरू'
 }
}

const inRange=(date:string,startAd:string|null,endAd:string|null)=>
 (!startAd||date>=startAd)&&(!endAd||date<=endAd)

export function buildAdminDashboardStats(input:{
 farmers:Farmer[]
 users:User[]
 logs:Log[]
 technicianRequests:TechnicianRequest[]
 locationAlerts:LocationSecurityAlert[]
 todayAd:string
 period:DashboardPeriod
 pendingTechAppsCount?:number
 totalFarmersCount?:number
}):AdminDashboardStats{
 const {
  farmers,
  users,
  logs,
  technicianRequests,
  locationAlerts,
  todayAd,
  period,
  pendingTechAppsCount=0,
  totalFarmersCount
 }=input

 const periodInfo=resolveDashboardPeriod(period,todayAd)
 const farmerWard=new Map(farmers.map(f=>[f.id,f.ward]))

 const periodLogs=logs.filter(l=>inRange(l.date,periodInfo.startAd,periodInfo.endAd))
 const activeRequests=technicianRequests.filter(r=>r.status!=='cancelled')
 const periodRequests=activeRequests.filter(r=>inRange(r.requestedDate,periodInfo.startAd,periodInfo.endAd))
 const periodAlerts=locationAlerts.filter(a=>inRange(a.detectedAt.slice(0,10),periodInfo.startAd,periodInfo.endAd))

 const approvedLogs=periodLogs.filter(l=>l.status==='approved')
 const billableApproved=approvedLogs.filter(l=>!l.historical)
 const servicesPending=periodLogs.filter(l=>l.status==='pending').length
 const servicesRejected=periodLogs.filter(l=>l.status==='rejected').length
 const servicesHistorical=periodLogs.filter(l=>Boolean(l.historical)).length
 const gpsRecordedCount=periodLogs.filter(l=>l.lat!==null&&l.lng!==null).length
 const approvedPayoutNpr=round2(billableApproved.reduce((sum,l)=>sum+(Number(l.rate)||0),0))

 const allTechnicians=users.filter(u=>u.role==='technician')
 const activeTechUsers=allTechnicians.filter(u=>u.active)
 const pendingTechnicianAccounts=allTechnicians.filter(u=>!u.active).length

 const byWard:WardDashboardRow[]=Array.from({length:7},(_,i)=>{
  const ward=i+1
  const wardLogs=periodLogs.filter(l=>farmerWard.get(l.farmerId)===ward)
  const wardFarmers=farmers.filter(f=>f.ward===ward).length
  const wardActiveTechs=activeTechUsers.filter(u=>u.wards.includes(ward)).length
  const wardOpenRequests=activeRequests.filter(r=>
   farmerWard.get(r.farmerId)===ward&&(r.status==='pending'||r.status==='accepted'||isPendingAdminApproval(r))
  ).length
  return {
   ward,
   services:wardLogs.length,
   approved:wardLogs.filter(l=>l.status==='approved').length,
   pending:wardLogs.filter(l=>l.status==='pending').length,
   rejected:wardLogs.filter(l=>l.status==='rejected').length,
   farmers:wardFarmers,
   activeTechnicians:wardActiveTechs,
   openRequests:wardOpenRequests,
   sharePercent:pct(wardLogs.length,periodLogs.length)
  }
 })

 const uncoveredWards=byWard.filter(w=>w.activeTechnicians===0).map(w=>w.ward)
 const coveredWardsCount=7-uncoveredWards.length

 const byService:ServiceBreakdownRow[]=serviceTypes.map(type=>{
  const rows=periodLogs.filter(l=>l.type===type)
  const approved=rows.filter(l=>l.status==='approved')
  const rejected=rows.filter(l=>l.status==='rejected').length
  const payoutNpr=round2(approved.filter(l=>!l.historical).reduce((sum,l)=>sum+(Number(l.rate)||0),0))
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
   rejected,
   sharePercent:pct(rows.length,periodLogs.length),
   payoutNpr,
   topWard
  }
 })

 // Daily trend window: 7 days for 'today', up to 14 days for BS months and 'all'
 let trendEnd=todayAd
 if(period==='bs_last_month'&&periodInfo.endAd){
  trendEnd=periodInfo.endAd
 }else if(period==='all'){
  const allDates=[
   ...logs.map(l=>l.date),
   ...activeRequests.map(r=>r.requestedDate)
  ].filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  if(allDates.length)trendEnd=allDates[allDates.length-1]
 }
 let spanDays=period==='today'?7:14
 if((period==='bs_this_month'||period==='bs_last_month')&&periodInfo.startAd){
  const elapsed=diffAdDays(periodInfo.startAd,trendEnd)+1
  if(elapsed>=7&&elapsed<14)spanDays=elapsed
  else if(elapsed>0&&elapsed<7)spanDays=7
 }
 const trendStart=shiftAdDays(trendEnd,-(spanDays-1))
 const dailyTrend:DailyTrendPoint[]=[]
 for(let i=0;i<spanDays;i++){
  const date=shiftAdDays(trendStart,i)
  const dayLogs=logs.filter(l=>l.date===date)
  const dayApproved=dayLogs.filter(l=>l.status==='approved')
  const dayRequests=activeRequests.filter(r=>r.requestedDate===date)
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

 const technicianRows:TechnicianDashboardRow[]=allTechnicians
  .map(user=>{
   const techLogs=periodLogs.filter(l=>l.userId===user.id)
   const techApproved=techLogs.filter(l=>l.status==='approved')
   const callsCompleted=periodRequests.filter(r=>
    r.status==='completed'&&(r.completedByUserId||r.acceptedByUserId)===user.id
   ).length
   const payoutNpr=round2(techApproved.filter(l=>!l.historical).reduce((sum,l)=>sum+(Number(l.rate)||0),0))
   return {
    user,
    services:techLogs.length,
    approved:techApproved.length,
    pending:techLogs.filter(l=>l.status==='pending').length,
    callsCompleted,
    payoutNpr
   }
  })
  .sort((a,b)=>{
   if(a.user.active!==b.user.active)return a.user.active?-1:1
   if(b.services!==a.services)return b.services-a.services
   if(b.callsCompleted!==a.callsCompleted)return b.callsCompleted-a.callsCompleted
   return a.user.name.localeCompare(b.user.name)
  })

 const completedInPeriod=periodRequests.filter(r=>r.status==='completed')
 const autoApprovedInPeriod=completedInPeriod.filter(r=>isApprovedRequest(r)&&r.autoApproved).length
 const flaggedPendingLogsNow=logs.filter(l=>
  l.status==='pending'&&Boolean(l.locationVerification&&!l.locationVerification.verified)
 ).length
 const recentRequests=activeRequests
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))
  .slice(0,6)

 return {
  periodInfo,
  totals:{
   farmersCount:totalFarmersCount??farmers.length,
   totalAnimalsCount:farmers.reduce((sum,f)=>sum+f.animals.length,0),
   servicesTotal:periodLogs.length,
   servicesApproved:approvedLogs.length,
   servicesPending,
   servicesRejected,
   servicesHistorical,
   gpsRecordedCount,
   gpsRatePercent:pct(gpsRecordedCount,periodLogs.length),
   approvalRatePercent:pct(approvedLogs.length,periodLogs.length),
   approvedPayoutNpr,
   approvedBillableCount:billableApproved.length,
   activeTechnicians:activeTechUsers.length,
   totalTechnicians:allTechnicians.length,
   pendingTechnicianAccounts,
   pendingTechnicianTotal:pendingTechnicianAccounts+pendingTechAppsCount,
   coveredWardsCount,
   uncoveredWards
  },
  requests:{
   totalInPeriod:periodRequests.length,
   waitingNow:activeRequests.filter(r=>r.status==='pending').length,
   assignedNow:activeRequests.filter(r=>r.status==='accepted').length,
   completedInPeriod:completedInPeriod.length,
   autoApprovedInPeriod,
   pendingManualApprovalNow:activeRequests.filter(r=>isPendingAdminApproval(r)).length,
   flaggedPendingLogsNow,
   securityAlertsInPeriod:periodAlerts.length,
   recentRequests
  },
  dailyTrend,
  byWard,
  byService,
  technicianRows
 }
}

const PURE_WARD_QUERY=/^(?:(?:ward|w|वडा)\s*[-:]?\s*)?([1-7])(?:\s*[,/&+\s]\s*(?:(?:ward|w|वडा)\s*[-:]?\s*)?([1-7]))*$/i

export function matchesTechnicianFilter(
 user:Pick<User,'name'|'nameNe'|'email'|'phone'|'licenseNumber'|'wards'>,
 query:string,
 wardFilter='all'
):boolean{
 if(wardFilter&&wardFilter!=='all'){
  const targetWard=Number(wardFilter)
  if(!user.wards.includes(targetWard))return false
 }
 const normalized=normalizeDigits(query||'').trim().toLowerCase()
 if(!normalized)return true
 if(PURE_WARD_QUERY.test(normalized)){
  const wardNums=Array.from(normalized.matchAll(/[1-7]/g),m=>Number(m[0]))
  return wardNums.some(w=>user.wards.includes(w))
 }
 const haystack=normalizeDigits([
  user.name,
  user.nameNe,
  user.email,
  user.phone,
  user.licenseNumber,
  user.wards.length===7?'all सबै 1-7':'',
  ...user.wards.map(w=>`ward ${w} वडा ${w}`)
 ].filter(Boolean).join(' ')).toLowerCase()
 return haystack.includes(normalized)
}

export interface PendingRequestFilterOptions {
 search?:string
 techId?:string
 ward?:string
 serviceType?:string
 status?:'all'|'waiting'|'assigned'
 from?:string
 to?:string
}

export function matchesPendingRequestFilter(
 req:Pick<TechnicianRequest,'status'|'serviceType'|'requestedDate'|'animalTag'|'acceptedByUserId'|'acceptedByName'|'notes'>,
 farmer:Pick<Farmer,'name'|'nameNe'|'phone'|'tole'|'ward'>|undefined,
 filters:PendingRequestFilterOptions
):boolean{
 if(filters.status==='waiting'&&req.status!=='pending')return false
 if(filters.status==='assigned'&&req.status!=='accepted')return false
 if(filters.ward&&filters.ward!=='all'&&farmer?.ward!==Number(filters.ward))return false
 if(filters.techId&&filters.techId!=='all'){
  if(filters.techId==='unassigned'){
   if(req.acceptedByUserId||req.acceptedByName)return false
  }else if(req.acceptedByUserId!==filters.techId){
   return false
  }
 }
 if(filters.serviceType&&filters.serviceType!=='all'&&req.serviceType!==filters.serviceType)return false
 if(filters.from&&req.requestedDate<filters.from)return false
 if(filters.to&&req.requestedDate>filters.to)return false
 const normalized=normalizeDigits(filters.search||'').trim().toLowerCase()
 if(!normalized)return true
 if(PURE_WARD_QUERY.test(normalized)){
  const wardNums=Array.from(normalized.matchAll(/[1-7]/g),m=>Number(m[0]))
  return wardNums.some(w=>farmer?.ward===w)
 }
 const haystack=normalizeDigits([
  farmer?.name,
  farmer?.nameNe,
  farmer?.phone,
  farmer?.tole,
  farmer?.ward?`ward ${farmer.ward} वडा ${farmer.ward}`:'',
  req.animalTag,
  req.acceptedByName,
  req.notes
 ].filter(Boolean).join(' ')).toLowerCase()
 return haystack.includes(normalized)
}

export function matchesPaymentBatchTechnicianFilter(
 batch:Pick<PaymentBatchRecord,'technicianId'>,
 techUser:Pick<User,'name'|'nameNe'|'phone'|'email'|'licenseNumber'>|undefined,
 search='',
 techId='all'
):boolean{
 if(techId&&techId!=='all'&&batch.technicianId!==techId)return false
 const normalized=normalizeDigits(search||'').trim().toLowerCase()
 if(!normalized)return true
 const haystack=normalizeDigits([
  techUser?.name,
  techUser?.nameNe,
  techUser?.phone,
  techUser?.email,
  techUser?.licenseNumber
 ].filter(Boolean).join(' ')).toLowerCase()
 return haystack.includes(normalized)
}
