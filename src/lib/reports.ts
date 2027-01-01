import {serviceTypes,type Farmer,type Log,type ServiceType,type User} from '../data/records.ts'
import {isNativeAndroidSource,type LocationSecurityAlert} from './locationIntegrity.ts'
import {isFlaggedCompletion,type TechnicianRequest} from './technicianRequests.ts'
import {neutralizeSpreadsheetFormula} from './spreadsheetSafe.ts'

export interface WardReportRow {
 ward:number
 services:number
 distinctFarmers:number
 approved:number
 pending:number
 rejected:number
 gpsRecorded:number
 approvedNpr:number
}

export interface TechnicianReportRow {
 user:User
 total:number
 approved:number
 pending:number
 rejected:number
 gpsRecorded:number
 approvedNpr:number
 callsCompleted:number
 callsFlagged:number
}

export interface CallVerificationSummary {
 totalCalls:number
 pendingCalls:number
 completedCalls:number
 verifiedWithinHouse:number
 flaggedCompletions:number
 androidOsVerified:number
 blockedSpoofAlerts:number
}

export interface MunicipalReport {
 from:string
 to:string
 totalServices:number
 distinctFarmers:number
 approvedServices:number
 pendingServices:number
 rejectedServices:number
 gpsRecorded:number
 approvedNpr:number
 byType:Record<ServiceType,number>
 byWard:WardReportRow[]
 byTechnician:TechnicianReportRow[]
 calls:CallVerificationSummary
}

export function buildMunicipalReport(
 farmers:Farmer[],
 users:User[],
 logs:Log[],
 requests:TechnicianRequest[],
 alerts:LocationSecurityAlert[],
 filter:{from:string;to:string;ward:'all'|number}
):MunicipalReport{
 const farmerWard=new Map(farmers.map(f=>[f.id,f.ward]))
 const inScopeWard=(farmerId:string)=>filter.ward==='all'||farmerWard.get(farmerId)===filter.ward

 const scopedLogs=logs.filter(
  l=>l.date>=filter.from&&l.date<=filter.to&&inScopeWard(l.farmerId)
 )
 const scopedCalls=requests.filter(
  r=>r.status!=='cancelled'&&r.requestedDate>=filter.from&&r.requestedDate<=filter.to&&inScopeWard(r.farmerId)
 )
 const scopedAlerts=alerts.filter(a=>{
  const day=a.detectedAt.slice(0,10)
  return day>=filter.from&&day<=filter.to&&inScopeWard(a.farmerId)
 })

 const byType:Record<ServiceType,number>={ai:0,pd:0,vaccination:0,treatment:0,other:0}
 for(const l of scopedLogs)if(serviceTypes.includes(l.type))byType[l.type]+=1

 const byWard:WardReportRow[]=Array.from({length:7},(_,i)=>{
  const ward=i+1
  const rows=scopedLogs.filter(l=>farmerWard.get(l.farmerId)===ward)
  const approvedRows=rows.filter(l=>l.status==='approved')
  return {
   ward,
   services:rows.length,
   distinctFarmers:new Set(rows.map(l=>l.farmerId)).size,
   approved:approvedRows.length,
   pending:rows.filter(l=>l.status==='pending').length,
   rejected:rows.filter(l=>l.status==='rejected').length,
   gpsRecorded:rows.filter(l=>l.lat!==null&&l.lng!==null).length,
   approvedNpr:Math.round(approvedRows.filter(l=>!l.historical).reduce((s,l)=>s+(l.rate||0),0)*100)/100
  }
 })

 const byTechnician:TechnicianReportRow[]=users
  .filter(u=>u.role==='technician')
  .map(user=>{
   const rows=scopedLogs.filter(l=>l.userId===user.id)
   const approvedRows=rows.filter(l=>l.status==='approved')
   const completedCalls=scopedCalls.filter(c=>c.status==='completed'&&c.completedByUserId===user.id)
   return {
    user,
    total:rows.length,
    approved:approvedRows.length,
    pending:rows.filter(l=>l.status==='pending').length,
    rejected:rows.filter(l=>l.status==='rejected').length,
    gpsRecorded:rows.filter(l=>l.lat!==null&&l.lng!==null).length,
    approvedNpr:Math.round(approvedRows.filter(l=>!l.historical).reduce((s,l)=>s+(l.rate||0),0)*100)/100,
    callsCompleted:completedCalls.length,
    callsFlagged:completedCalls.filter(c=>isFlaggedCompletion(c)).length
   }
  })

 const completedCalls=scopedCalls.filter(c=>c.status==='completed')
 const flaggedCompletions=completedCalls.filter(c=>isFlaggedCompletion(c)).length
 const verifiedWithinHouse=completedCalls.length-flaggedCompletions
 const androidOsVerified=completedCalls.filter(c=>isNativeAndroidSource(c.completionIntegrity?.source)).length

 const approvedLogs=scopedLogs.filter(l=>l.status==='approved')
 return {
  from:filter.from,
  to:filter.to,
  totalServices:scopedLogs.length,
  distinctFarmers:new Set(scopedLogs.map(l=>l.farmerId)).size,
  approvedServices:approvedLogs.length,
  pendingServices:scopedLogs.filter(l=>l.status==='pending').length,
  rejectedServices:scopedLogs.filter(l=>l.status==='rejected').length,
  gpsRecorded:scopedLogs.filter(l=>l.lat!==null&&l.lng!==null).length,
  approvedNpr:Math.round(approvedLogs.filter(l=>!l.historical).reduce((s,l)=>s+(l.rate||0),0)*100)/100,
  byType,
  byWard:filter.ward==='all'?byWard:byWard.filter(w=>w.ward===filter.ward),
  byTechnician,
  calls:{
   totalCalls:scopedCalls.length,
   pendingCalls:scopedCalls.filter(c=>c.status==='pending').length,
   completedCalls:completedCalls.length,
   verifiedWithinHouse,
   flaggedCompletions,
   androidOsVerified,
   blockedSpoofAlerts:scopedAlerts.length
  }
 }
}

function escapeCsv(value:string|number):string{
 const s=typeof value==='string'?neutralizeSpreadsheetFormula(value):String(value)
 return /[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s
}

export function buildWardReportCsv(report:MunicipalReport,lang:'ne'|'en'):string[]{
 const header=lang==='ne'
  ?['वडा','जम्मा सेवा','फरक किसान','स्वीकृत','बाँकी','अस्वीकृत','जीपीएस उपलब्ध','स्वीकृत भत्ता (रु.)']
  :['Ward','Total services','Distinct farmers','Approved','Pending','Rejected','GPS recorded','Approved allowance (NPR)']
 return [
  header.map(escapeCsv).join(','),
  ...report.byWard.map(g=>[
   g.ward,g.services,g.distinctFarmers,g.approved,g.pending,g.rejected,g.gpsRecorded,g.approvedNpr.toFixed(2)
  ].map(escapeCsv).join(','))
 ]
}

export function buildTechnicianReportCsv(
 report:MunicipalReport,
 lang:'ne'|'en',
 nameOf:(u:User)=>string
):string[]{
 const header=lang==='ne'
  ?['प्राविधिक','जम्मा सेवा','स्वीकृत','बाँकी','अस्वीकृत','जीपीएस उपलब्ध','सम्पन्न अनुरोध','स्थान फरक','स्वीकृत भत्ता (रु.)']
  :['Technician','Total services','Approved','Pending','Rejected','GPS recorded','Calls completed','Flagged calls','Approved allowance (NPR)']
 return [
  header.map(escapeCsv).join(','),
  ...report.byTechnician.map(r=>[
   nameOf(r.user),r.total,r.approved,r.pending,r.rejected,r.gpsRecorded,r.callsCompleted,r.callsFlagged,r.approvedNpr.toFixed(2)
  ].map(escapeCsv).join(','))
 ]
}
