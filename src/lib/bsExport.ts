import type {Farmer,Log,User} from '../data/records.ts'
import type {LocationSecurityAlert} from './locationIntegrity.ts'
import {adToBs,bsMonthRange,toNepaliDigits,type BsMonthRange} from './nepaliDates.ts'
import {calculateTechnicianPayouts} from './payments.ts'
import {buildMunicipalReport} from './reports.ts'
import {isApprovedRequest,isPendingAdminApproval,type TechnicianRequest} from './technicianRequests.ts'
import {neutralizeSpreadsheetFormula} from './spreadsheetSafe.ts'

export interface ProjectExportSource {
 farmers:Farmer[]
 users:User[]
 logs:Log[]
 technicianRequests:TechnicianRequest[]
 locationAlerts:LocationSecurityAlert[]
}

export interface BsMonthlyExportDataset {
 range:BsMonthRange
 summaryRows:Record<string,string|number>[]
 requestRows:Record<string,string|number>[]
 serviceRows:Record<string,string|number>[]
 wardRows:Record<string,string|number>[]
 payoutRows:Record<string,string|number>[]
 farmerRows:Record<string,string|number>[]
 counts:{
  requests:number
  autoApprovedRequests:number
  pendingReviewRequests:number
  services:number
  approvedServices:number
  approvedNpr:number
 }
}

const nameOf=(item:{name:string;nameNe:string}|undefined,lang:'ne'|'en')=>
 item?(lang==='ne'?item.nameNe||item.name:item.name):'—'

const formatBsOrDash=(adDate:string,lang:'ne'|'en')=>{
 const bs=adToBs(adDate)
 if(!bs)return adDate||'—'
 return lang==='ne'?toNepaliDigits(bs):bs
}

const requestStatusLabel=(req:TechnicianRequest,lang:'ne'|'en')=>{
 if(req.status==='cancelled')return lang==='ne'?'रद्द':'Cancelled'
 if(req.status==='pending')return lang==='ne'?'स्वीकार बाँकी':'Waiting'
 if(req.status==='accepted')return lang==='ne'?'जिम्मा लिइएको':'Assigned'
 if(isApprovedRequest(req))return req.autoApproved
  ?(lang==='ne'?'स्वतः स्वीकृत (≤१०० मि.)':'Auto-approved (<=100m)')
  :(lang==='ne'?'प्रशासन स्वीकृत':'Approved by Admin')
 if(req.approvalStatus==='rejected')return lang==='ne'?'अस्वीकृत':'Rejected'
 return lang==='ne'?'प्रशासन स्वीकृति बाँकी':'Pending Admin approval'
}

export function buildBsMonthlyExport(
 source:ProjectExportSource,
 bsYear:number,
 bsMonth:number,
 lang:'ne'|'en',
 wardFilter:'all'|number='all'
):BsMonthlyExportDataset{
 const range=bsMonthRange(bsYear,bsMonth)
 const farmerMap=new Map(source.farmers.map(f=>[f.id,f]))
 const userMap=new Map(source.users.map(u=>[u.id,u]))
 const inWard=(farmerId:string)=>wardFilter==='all'||farmerMap.get(farmerId)?.ward===wardFilter

 const scopedRequests=source.technicianRequests
  .filter(r=>r.requestedDate>=range.startAd&&r.requestedDate<=range.endAd&&inWard(r.farmerId))
  .slice()
  .sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt))

 const scopedLogs=source.logs
  .filter(l=>l.date>=range.startAd&&l.date<=range.endAd&&inWard(l.farmerId))
  .slice()
  .sort((a,b)=>b.date.localeCompare(a.date))

 const report=buildMunicipalReport(
  source.farmers,
  source.users,
  source.logs,
  source.technicianRequests,
  source.locationAlerts,
  {from:range.startAd,to:range.endAd,ward:wardFilter}
 )
 const payout=calculateTechnicianPayouts(source.users,scopedLogs,range.startAd,range.endAd)

 const autoApprovedRequests=scopedRequests.filter(r=>isApprovedRequest(r)&&r.autoApproved).length
 const pendingReviewRequests=scopedRequests.filter(r=>isPendingAdminApproval(r)).length
 const ne=lang==='ne'

 const summaryRows:Record<string,string|number>[]=ne?[
  {'विवरण':'महिना (वि.सं.)','मान':`${range.labelNe} (${toNepaliDigits(range.startBs)} – ${toNepaliDigits(range.endBs)})`},
  {'विवरण':'अंग्रेजी अवधि (ई.सं.)','मान':`${toNepaliDigits(range.startAd)} – ${toNepaliDigits(range.endAd)}`},
  {'विवरण':'वडा फिल्टर','मान':wardFilter==='all'?'सबै (वडा १–७)':`वडा ${toNepaliDigits(String(wardFilter))}`},
  {'विवरण':'जम्मा प्राविधिक अनुरोध','मान':scopedRequests.length},
  {'विवरण':'स्वतः स्वीकृत अनुरोध (≤१०० मि.)','मान':autoApprovedRequests},
  {'विवरण':'म्यानुअल स्वीकृति बाँकी अनुरोध','मान':pendingReviewRequests},
  {'विवरण':'जम्मा सेवा अभिलेख','मान':report.totalServices},
  {'विवरण':'स्वीकृत सेवा','मान':report.approvedServices},
  {'विवरण':'प्रमाणीकरण बाँकी सेवा','मान':report.pendingServices},
  {'विवरण':'अस्वीकृत सेवा','मान':report.rejectedServices},
  {'विवरण':'फरक किसान संख्या','मान':report.distinctFarmers},
  {'विवरण':'स्वीकृत भत्ता जम्मा (रु.)','मान':Number(report.approvedNpr.toFixed(2))},
  {'विवरण':'रोकिएका नक्कली जीपीएस चेतावनी','मान':report.calls.blockedSpoofAlerts}
 ]:[
  {Metric:'BS Month',Value:`${range.labelEn} (${range.startBs} to ${range.endBs})`},
  {Metric:'AD Date Range',Value:`${range.startAd} to ${range.endAd}`},
  {Metric:'Ward Scope',Value:wardFilter==='all'?'All Wards (1–7)':`Ward ${wardFilter}`},
  {Metric:'Total Technician Requests',Value:scopedRequests.length},
  {Metric:'Auto-Approved Requests (<=100m)',Value:autoApprovedRequests},
  {Metric:'Pending Admin Review Requests',Value:pendingReviewRequests},
  {Metric:'Total Service Logs',Value:report.totalServices},
  {Metric:'Approved Services',Value:report.approvedServices},
  {Metric:'Pending Services',Value:report.pendingServices},
  {Metric:'Rejected Services',Value:report.rejectedServices},
  {Metric:'Distinct Farmers Served',Value:report.distinctFarmers},
  {Metric:'Approved Allowance (NPR)',Value:Number(report.approvedNpr.toFixed(2))},
  {Metric:'Blocked Mock GPS Alerts',Value:report.calls.blockedSpoofAlerts}
 ]

 const requestRows:Record<string,string|number>[]=scopedRequests.map((req):Record<string,string|number>=>{
  const f=farmerMap.get(req.farmerId)
  const tech=userMap.get(req.completedByUserId||req.acceptedByUserId||'')
  const farmerGps=`${req.applicantLocation.lat.toFixed(5)}, ${req.applicantLocation.lng.toFixed(5)}`
  const compGps=req.completionLocation?`${req.completionLocation.lat.toFixed(5)}, ${req.completionLocation.lng.toFixed(5)}`:'—'
  return ne?{
   'अनुरोध मिति (वि.सं.)':formatBsOrDash(req.requestedDate,'ne'),
   'अनुरोध मिति (ई.सं.)':req.requestedDate,
   'किसान':nameOf(f,'ne'),
   'वडा':f?.ward??'—',
   'टोल':f?.tole||'—',
   'फोन':f?.phone||'—',
   'सेवा':req.serviceType,
   'पशु प्रजाति':req.animalSpecies||'—',
   'ट्याग':req.animalTag||'—',
   'विवरण':req.notes||'—',
   'प्राविधिक':nameOf(tech,'ne'),
   'अवस्था':requestStatusLabel(req,'ne'),
   'दूरी (मि.)':req.completionDistanceMeters??'—',
   'किसान जीपीएस':farmerGps,
   'सम्पन्न जीपीएस':compGps,
   'प्रशासन कैफियत':req.adminReviewNote||'—'
  }:{
   BS_Date:formatBsOrDash(req.requestedDate,'en'),
   AD_Date:req.requestedDate,
   Farmer:nameOf(f,'en'),
   Ward:f?.ward??'—',
   Tole:f?.tole||'—',
   Phone:f?.phone||'—',
   Service:req.serviceType,
   Species:req.animalSpecies||'—',
   Animal_Tag:req.animalTag||'—',
   Notes:req.notes||'—',
   Technician:nameOf(tech,'en'),
   Status:requestStatusLabel(req,'en'),
   Distance_m:req.completionDistanceMeters??'—',
   Farmer_GPS:farmerGps,
   Completion_GPS:compGps,
   Admin_Note:req.adminReviewNote||'—'
  }
 })

 const serviceRows:Record<string,string|number>[]=scopedLogs.map((log):Record<string,string|number>=>{
  const f=farmerMap.get(log.farmerId)
  const tech=userMap.get(log.userId)
  return ne?{
   'मिति (वि.सं.)':formatBsOrDash(log.date,'ne'),
   'मिति (ई.सं.)':log.date,
   'किसान':nameOf(f,'ne'),
   'वडा':f?.ward??'—',
   'प्राविधिक':nameOf(tech,'ne'),
   'सेवा':log.type,
   'प्रजाति':log.species||'—',
   'ट्याग':log.animalTag||'—',
   'अवस्था':log.status,
   'दर (रु.)':log.historical?0:log.rate,
   'GPS':log.lat!=null&&log.lng!=null?`${log.lat.toFixed(5)}, ${log.lng.toFixed(5)}`:'—',
   'कैफियत':log.notes||log.reason||'—'
  }:{
   BS_Date:formatBsOrDash(log.date,'en'),
   AD_Date:log.date,
   Farmer:nameOf(f,'en'),
   Ward:f?.ward??'—',
   Technician:nameOf(tech,'en'),
   Service:log.type,
   Species:log.species||'—',
   Animal_Tag:log.animalTag||'—',
   Status:log.status,
   Rate_NPR:log.historical?0:log.rate,
   GPS:log.lat!=null&&log.lng!=null?`${log.lat.toFixed(5)}, ${log.lng.toFixed(5)}`:'—',
   Notes:log.notes||log.reason||'—'
  }
 })

 const wardRows:Record<string,string|number>[]=report.byWard.map((w):Record<string,string|number>=>ne?{
  'वडा':w.ward,
  'जम्मा सेवा':w.services,
  'फरक किसान':w.distinctFarmers,
  'स्वीकृत':w.approved,
  'बाँकी':w.pending,
  'अस्वीकृत':w.rejected,
  'जीपीएस उपलब्ध':w.gpsRecorded,
  'स्वीकृत भत्ता (रु.)':Number(w.approvedNpr.toFixed(2))
 }:{
  Ward:w.ward,
  Total_Services:w.services,
  Distinct_Farmers:w.distinctFarmers,
  Approved:w.approved,
  Pending:w.pending,
  Rejected:w.rejected,
  GPS_Recorded:w.gpsRecorded,
  Approved_NPR:Number(w.approvedNpr.toFixed(2))
 })

 const payoutRows:Record<string,string|number>[]=payout.rows.map((p):Record<string,string|number>=>ne?{
  'प्राविधिक':nameOf(p.user,'ne'),
  'वडा':p.user.wards.join(', '),
  'AI':p.countsByType.ai,
  'PD':p.countsByType.pd,
  'खोप':p.countsByType.vaccination,
  'उपचार':p.countsByType.treatment,
  'अन्य':p.countsByType.other,
  'स्वीकृत जम्मा':p.totalCount,
  'जम्मा रकम (रु.)':Number(p.totalNpr.toFixed(2))
 }:{
  Technician:nameOf(p.user,'en'),
  Wards:p.user.wards.join(', '),
  AI:p.countsByType.ai,
  PD:p.countsByType.pd,
  Vaccination:p.countsByType.vaccination,
  Treatment:p.countsByType.treatment,
  Other:p.countsByType.other,
  Approved_Count:p.totalCount,
  Total_NPR:Number(p.totalNpr.toFixed(2))
 })

 const farmerRows:Record<string,string|number>[]=source.farmers
  .filter(f=>wardFilter==='all'||f.ward===wardFilter)
  .map((f):Record<string,string|number>=>ne?{
   'किसान':nameOf(f,'ne'),
   'वडा':f.ward,
   'टोल':f.tole||'—',
   'फोन':f.phone||'—',
   'पशु ट्याग':f.animals.join(', ')||'—'
  }:{
   Farmer:nameOf(f,'en'),
   Ward:f.ward,
   Tole:f.tole||'—',
   Phone:f.phone||'—',
   Animals:f.animals.join(', ')||'—'
  })

 return {
  range,
  summaryRows,
  requestRows,
  serviceRows,
  wardRows,
  payoutRows,
  farmerRows,
  counts:{
   requests:scopedRequests.length,
   autoApprovedRequests,
   pendingReviewRequests,
   services:report.totalServices,
   approvedServices:report.approvedServices,
   approvedNpr:report.approvedNpr
  }
 }
}

const escapeCsv=(value:string|number)=>{
 const s=typeof value==='string'?neutralizeSpreadsheetFormula(value):String(value)
 return /[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s
}

export function rowsToCsvLines(rows:Record<string,string|number>[]):string[]{
 if(!rows.length)return []
 const headers=Object.keys(rows[0])
 return [
  headers.map(escapeCsv).join(','),
  ...rows.map(row=>headers.map(h=>escapeCsv(row[h]??'')).join(','))
 ]
}
