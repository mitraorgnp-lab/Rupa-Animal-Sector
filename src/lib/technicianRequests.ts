import type {AnimalSpecies,ServiceType} from '../data/records'
import {distanceMeters,formatCoordinates,formatDistance,isValidCoordinates,type GeoPoint} from './geoMath.ts'
import {
 enrichIntegrityWithHistory,
 isNativeAndroidSource,
 isSpoofedIntegrity,
 isSuspiciousIntegrity,
 type LocationIntegrity,
 type PriorCompletionSample
} from './locationIntegrity.ts'

export {distanceMeters,formatCoordinates,formatDistance,isValidCoordinates,type GeoPoint}

export const DEFAULT_HOUSE_AREA_RADIUS_METERS=100
export const MIN_HOUSE_AREA_RADIUS_METERS=100
export const MAX_HOUSE_AREA_RADIUS_METERS=100

export type TechnicianRequestStatus='pending'|'accepted'|'completed'|'cancelled'
export type CompletionLocationStatus='verified'|'out_of_range_override'|'gps_unavailable_override'
export type RequestApprovalStatus='approved'|'pending'|'rejected'

export interface TechnicianRequest {
 id:string
 farmerId:string
 requestedByUserId:string
 serviceType:ServiceType
 animalSpecies?:AnimalSpecies
 animalTag?:string
 notes:string
 followUpEventId?:string
 requestedDate:string
 requestedAt:string
 applicantLocation:GeoPoint
 permittedRadiusMeters:number
 status:TechnicianRequestStatus
 acceptedByUserId?:string
 acceptedByName?:string
 acceptedByPhone?:string
 acceptedAt?:string
 completedByUserId?:string
 completedByName?:string
 completedByPhone?:string
 completedAt?:string
 completionLocation?:GeoPoint
 completionDistanceMeters?:number
 completionLocationStatus?:CompletionLocationStatus
 completionProblemNote?:string
 completionIntegrity?:LocationIntegrity
 approvalStatus?:RequestApprovalStatus
 autoApproved?:boolean
 adminReviewedByUserId?:string
 adminReviewedAt?:string
 adminReviewNote?:string
 previousRejectionReason?:string
 previousCompletionNote?:string
 resubmittedAt?:string
 earnedAmountNpr?:number|null
 completionPhoto?:string|null
 linkedLogId?:string
}

export type LocationCheckReason=
 |'within_range'
 |'missing_applicant_location'
 |'missing_technician_location'
 |'out_of_range'

export interface LocationCheckResult {
 allowed:boolean
 reason:LocationCheckReason
 distanceMeters:number|null
 permittedRadiusMeters:number
}

export interface CreateRequestInput {
 farmerId:string
 requestedByUserId:string
 serviceType:ServiceType
 animalSpecies?:AnimalSpecies
 animalTag?:string
 allowTemporaryAnimal?:boolean
 notes?:string
 followUpEventId?:string
 requestedDate:string
 requestedAt:string
 applicantLocation:GeoPoint|null|undefined
 permittedRadiusMeters?:number|null
}

export type CreateRequestResult=
 |{ok:true;request:TechnicianRequest}
 |{ok:false;reason:'missing_farmer'|'missing_location'}

export type AcceptRequestResult=
 |{ok:true;request:TechnicianRequest}
 |{ok:false;reason:'already_assigned'|'not_pending'}

export type CompleteRequestFailureReason=
 |'not_pending'
 |'not_rejected'
 |'assigned_to_other'
 |'missing_problem_note'
 |'missing_completion_photo'
 |'mock_location_detected'
 |'android_app_required'
 |LocationCheckReason

export type CompleteRequestResult=
 |{ok:true;request:TechnicianRequest;check:LocationCheckResult;integrity?:LocationIntegrity}
 |{ok:false;reason:CompleteRequestFailureReason;check?:LocationCheckResult;integrity?:LocationIntegrity}

export type ReviewRequestResult=
 |{ok:true;request:TechnicianRequest}
 |{ok:false;reason:'not_completed'|'missing_reason'}

export type UpdateEarningResult=
 |{ok:true;request:TechnicianRequest}
 |{ok:false;reason:'not_approved'|'invalid_amount'}

export function clampHouseRadius(_radius?:number|null):number{
 return DEFAULT_HOUSE_AREA_RADIUS_METERS
}

const KNOWN_SERVICE_NOTE_PREFIXES=[
 'Artificial insemination','Pregnancy diagnosis','Vaccination',
 'Treatment / deworming','Other livestock service',
 'कृत्रिम गर्भधान','गर्भ परीक्षण','खोप सेवा',
 'उपचार / जुकाको औषधी','अन्य पशु सेवा'
]

// Removes redundant service-name prefixes (e.g. "Artificial insemination:") so cards never repeat the title.
export function cleanRequestDisplayNote(rawNote:string|undefined|null,extraLabels:string[]=[]):string{
 let text=(rawNote||'').trim()
 if(!text)return ''
 const labels=Array.from(new Set([...extraLabels,...KNOWN_SERVICE_NOTE_PREFIXES].map(s=>s.trim()).filter(Boolean)))
  .sort((a,b)=>b.length-a.length)
 for(const label of labels){
  const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const exact=new RegExp(`^${escaped}\\s*[:\\-—–]*\\s*$`,'i')
  if(exact.test(text))return ''
  const prefixed=new RegExp(`^${escaped}\\s*[:\\-—–]\\s*`,'i')
  if(prefixed.test(text)){
   text=text.replace(prefixed,'').trim()
   break
  }
 }
 return text
}

export function buildTelHref(phone:string|undefined|null):string{
 const digits=String(phone||'').replace(/[^\d+]/g,'')
 return digits?`tel:${digits}`:''
}

export type FarmerCallFormValidationResult=
 |{ok:true;cleanedNotes:string;cleanedTag:string}
 |{ok:false;reason:'missing_animal_name'|'missing_call_description'}

export function validateFarmerCallForm(input:{
 serviceType:ServiceType
 animalSpecies?:AnimalSpecies
 animalTag?:string
 allowTemporaryAnimal?:boolean
 notes?:string
 extraServiceLabels?:string[]
}):FarmerCallFormValidationResult{
 const cleanedNotes=cleanRequestDisplayNote(input.notes,input.extraServiceLabels||[])
 const cleanedTag=(input.animalTag||'').trim()
 if(input.serviceType==='other'){
  if(!cleanedNotes){
   return {ok:false,reason:'missing_call_description'}
  }
  return {ok:true,cleanedNotes,cleanedTag:''}
 }
 if(input.animalSpecies==='other'&&!cleanedTag&&!input.allowTemporaryAnimal){
  return {ok:false,reason:'missing_animal_name'}
 }
 return {ok:true,cleanedNotes,cleanedTag}
}

export function verifyCompletionLocation(
 applicantLocation:{lat:number;lng:number}|null|undefined,
 technicianLocation:{lat:number;lng:number}|null|undefined,
 permittedRadiusMeters?:number|null
):LocationCheckResult{
 const radius=clampHouseRadius(permittedRadiusMeters)
 if(!isValidCoordinates(applicantLocation)){
  return {allowed:false,reason:'missing_applicant_location',distanceMeters:null,permittedRadiusMeters:radius}
 }
 if(!isValidCoordinates(technicianLocation)){
  return {allowed:false,reason:'missing_technician_location',distanceMeters:null,permittedRadiusMeters:radius}
 }
 const rawDistance=distanceMeters(applicantLocation,technicianLocation)
 const roundedDistance=Math.round(rawDistance*10)/10
 if(rawDistance<=radius){
  return {allowed:true,reason:'within_range',distanceMeters:roundedDistance,permittedRadiusMeters:radius}
 }
 return {allowed:false,reason:'out_of_range',distanceMeters:roundedDistance,permittedRadiusMeters:radius}
}

export function createTechnicianRequest(input:CreateRequestInput,newId:()=>string):CreateRequestResult{
 if(!input.farmerId.trim())return {ok:false,reason:'missing_farmer'}
 if(!isValidCoordinates(input.applicantLocation))return {ok:false,reason:'missing_location'}
 const accuracy=input.applicantLocation.accuracy
 const cleanAccuracy=accuracy!=null&&Number.isFinite(accuracy)&&accuracy>=0?Math.round(accuracy*10)/10:null
 const request:TechnicianRequest={
  id:newId(),
  farmerId:input.farmerId,
  requestedByUserId:input.requestedByUserId,
  serviceType:input.serviceType,
  ...(input.animalSpecies?{animalSpecies:input.animalSpecies}:{}),
  ...(input.animalTag?.trim()?{animalTag:input.animalTag.trim()}:{}),
  notes:(input.notes||'').trim(),
  ...(input.followUpEventId?{followUpEventId:input.followUpEventId}:{}),
  requestedDate:input.requestedDate,
  requestedAt:input.requestedAt,
  applicantLocation:{lat:input.applicantLocation.lat,lng:input.applicantLocation.lng,accuracy:cleanAccuracy},
  permittedRadiusMeters:clampHouseRadius(input.permittedRadiusMeters),
  status:'pending'
 }
 return {ok:true,request}
}

export function acceptTechnicianRequest(
 request:TechnicianRequest,
 technicianUserId:string,
 acceptedAt:string
):AcceptRequestResult{
 if(request.status==='accepted'||request.acceptedByUserId)return {ok:false,reason:'already_assigned'}
 if(request.status!=='pending')return {ok:false,reason:'not_pending'}
 return {
  ok:true,
  request:{
   ...request,
   status:'accepted',
   acceptedByUserId:technicianUserId,
   acceptedAt
  }
 }
}

// FIFO ordering: oldest pending request first so farmers who called first are served first.
export function sortRequestsFifo(requests:TechnicianRequest[]):TechnicianRequest[]{
 return requests.slice().sort((a,b)=>{
  const cmp=a.requestedAt.localeCompare(b.requestedAt)
  return cmp!==0?cmp:a.id.localeCompare(b.id)
 })
}

export type AtomicAcceptResult=
 |{ok:true;requests:TechnicianRequest[];accepted:TechnicianRequest}
 |{ok:false;reason:'not_found'|'already_assigned'|'not_pending';assignedToUserId?:string}

// Atomic single-winner acceptance over a request list to prevent multiple acceptance.
export function tryAcceptRequestAtomic(
 requests:TechnicianRequest[],
 requestId:string,
 technicianUserId:string,
 acceptedAt:string
):AtomicAcceptResult{
 const target=requests.find(r=>r.id===requestId)
 if(!target)return {ok:false,reason:'not_found'}
 if(target.status==='accepted'||target.acceptedByUserId){
  return {ok:false,reason:'already_assigned',assignedToUserId:target.acceptedByUserId}
 }
 if(target.status!=='pending')return {ok:false,reason:'not_pending'}
 const res=acceptTechnicianRequest(target,technicianUserId,acceptedAt)
 if(!res.ok)return {ok:false,reason:res.reason,assignedToUserId:target.acceptedByUserId}
 return {
  ok:true,
  accepted:res.request,
  requests:requests.map(r=>r.id===requestId?res.request:r)
 }
}

export function completeTechnicianRequest(
 request:TechnicianRequest,
 technicianUserId:string,
 technicianLocation:GeoPoint|null|undefined,
 completedAt:string,
 options?:{
  permittedRadiusMeters?:number|null
  linkedLogId?:string
  allowProblemOverride?:boolean
  submitPendingWhenOutOfRange?:boolean
  problemNote?:string
  completionPhoto?:string|null
  requireCompletionPhoto?:boolean
  integrity?:LocationIntegrity
  priorCompletions?:PriorCompletionSample[]
  requireAndroidApp?:boolean
 }
):CompleteRequestResult{
 if(request.status==='accepted'){
  if(request.acceptedByUserId&&request.acceptedByUserId!==technicianUserId){
   return {ok:false,reason:'assigned_to_other'}
  }
 }else if(request.status!=='pending'){
  return {ok:false,reason:'not_pending'}
 }

 const radius=clampHouseRadius(options?.permittedRadiusMeters??request.permittedRadiusMeters)
 const check=verifyCompletionLocation(request.applicantLocation,technicianLocation,radius)
 const hasValidTechLocation=isValidCoordinates(technicianLocation)
 const cleanPoint=hasValidTechLocation?{
  lat:technicianLocation.lat,
  lng:technicianLocation.lng,
  accuracy:technicianLocation.accuracy!=null&&Number.isFinite(technicianLocation.accuracy)&&technicianLocation.accuracy>=0
   ?Math.round(technicianLocation.accuracy*10)/10
   :null
 }:undefined

 const enrichedIntegrity=enrichIntegrityWithHistory(
  options?.integrity,
  technicianUserId,
  cleanPoint,
  completedAt,
  options?.priorCompletions||[]
 )

 // Enforce native Android wrapper policy when enabled by administration.
 if(options?.requireAndroidApp&&!isNativeAndroidSource(enrichedIntegrity?.source)){
  return {ok:false,reason:'android_app_required',check,integrity:enrichedIntegrity}
 }

 // OS-detected mock locations or failed Play Integrity are always blocked — never overridden.
 if(isSpoofedIntegrity(enrichedIntegrity)){
  return {ok:false,reason:'mock_location_detected',check,integrity:enrichedIntegrity}
 }

 const acceptedBy=request.acceptedByUserId??technicianUserId
 const acceptedAt=request.acceptedAt??completedAt

 // A technician note is compulsory on EVERY completion, whether inside or outside +-100 m.
 const note=(options?.problemNote||'').trim()
 if(!note){
  return {ok:false,reason:'missing_problem_note',check,integrity:enrichedIntegrity}
 }

 const completionPhoto=(options?.completionPhoto||'').trim()
 if(options?.requireCompletionPhoto&&!completionPhoto){
  return {ok:false,reason:'missing_completion_photo',check,integrity:enrichedIntegrity}
 }

 // Within permitted range (+-100 m) -> mark location verified, keep pending for Admin earning entry & review.
 if(check.allowed&&cleanPoint&&check.distanceMeters!==null){
  const updated:TechnicianRequest={
   ...request,
   status:'completed',
   acceptedByUserId:acceptedBy,
   acceptedAt,
   permittedRadiusMeters:radius,
   completedByUserId:technicianUserId,
   completedAt,
   completionLocation:cleanPoint,
   completionDistanceMeters:check.distanceMeters,
   completionLocationStatus:'verified',
   completionProblemNote:note,
   approvalStatus:'pending',
   autoApproved:false,
   ...(completionPhoto?{completionPhoto}:{}),
   ...(enrichedIntegrity?{completionIntegrity:enrichedIntegrity}:{}),
   ...(options?.linkedLogId?{linkedLogId:options.linkedLogId}:{})
  }
  return {ok:true,request:updated,check,integrity:enrichedIntegrity}
 }

 // Outside +-100 m or GPS unavailable -> submit as pending for manual Admin verification & approval.
 if(!options?.allowProblemOverride&&!options?.submitPendingWhenOutOfRange){
  return {ok:false,reason:check.reason,check,integrity:enrichedIntegrity}
 }

 const locationStatus:CompletionLocationStatus=cleanPoint?'out_of_range_override':'gps_unavailable_override'
 const updated:TechnicianRequest={
  ...request,
  status:'completed',
  acceptedByUserId:acceptedBy,
  acceptedAt,
  permittedRadiusMeters:radius,
  completedByUserId:technicianUserId,
  completedAt,
  ...(cleanPoint?{completionLocation:cleanPoint}:{}),
  ...(check.distanceMeters!==null?{completionDistanceMeters:check.distanceMeters}:{}),
  completionLocationStatus:locationStatus,
  completionProblemNote:note,
  approvalStatus:'pending',
  autoApproved:false,
  ...(completionPhoto?{completionPhoto}:{}),
  ...(enrichedIntegrity?{completionIntegrity:enrichedIntegrity}:{}),
  ...(options?.linkedLogId?{linkedLogId:options.linkedLogId}:{})
 }
 return {ok:true,request:updated,check,integrity:enrichedIntegrity}
}

export function reviewCompletedRequest(
 request:TechnicianRequest,
 adminUserId:string,
 decision:'approved'|'rejected',
 note:string,
 reviewedAt:string,
 earnedAmountNpr?:number|null
):ReviewRequestResult{
 if(request.status!=='completed')return {ok:false,reason:'not_completed'}
 const trimmed=note.trim()
 if(decision==='rejected'&&!trimmed)return {ok:false,reason:'missing_reason'}
 const hasAmount=typeof earnedAmountNpr==='number'&&Number.isFinite(earnedAmountNpr)&&earnedAmountNpr>=0
 return {
  ok:true,
  request:{
   ...request,
   approvalStatus:decision,
   autoApproved:false,
   adminReviewedByUserId:adminUserId,
   adminReviewedAt:reviewedAt,
   adminReviewNote:trimmed,
   ...(hasAmount?{earnedAmountNpr:Math.round(earnedAmountNpr*100)/100}:{})
  }
 }
}

export function updateApprovedRequestEarning(
 request:TechnicianRequest,
 adminUserId:string,
 amountNpr:number,
 updatedAt:string
):UpdateEarningResult{
 if(request.status!=='completed'||!isApprovedRequest(request)){
  return {ok:false,reason:'not_approved'}
 }
 if(typeof amountNpr!=='number'||!Number.isFinite(amountNpr)||amountNpr<0){
  return {ok:false,reason:'invalid_amount'}
 }
 return {
  ok:true,
  request:{
   ...request,
   earnedAmountNpr:Math.round(amountNpr*100)/100,
   adminReviewedByUserId:adminUserId,
   adminReviewedAt:updatedAt
  }
 }
}

export function resubmitRejectedRequest(
 request:TechnicianRequest,
 technicianUserId:string,
 completionPoint:GeoPoint|null|undefined,
 submittedAt:string,
 options:{
  problemNote:string
  completionPhoto?:string|null
  integrity?:LocationIntegrity
  priorCompletions?:PriorCompletionSample[]
 }
):CompleteRequestResult{
 if(request.status!=='completed'||request.approvalStatus!=='rejected'){
  return {ok:false,reason:'not_rejected'}
 }
 if(request.completedByUserId!==technicianUserId&&request.acceptedByUserId!==technicianUserId){
  return {ok:false,reason:'assigned_to_other'}
 }
 const hasFreshPoint=Boolean(completionPoint&&isValidCoordinates(completionPoint))
 const freshCleanPoint=hasFreshPoint&&completionPoint
  ?{
    lat:completionPoint.lat,
    lng:completionPoint.lng,
    accuracy:completionPoint.accuracy!=null&&Number.isFinite(completionPoint.accuracy)&&completionPoint.accuracy>=0
     ?Math.round(completionPoint.accuracy*10)/10
     :null
   }
  :undefined
 const enrichedIntegrity=options.integrity
  ?enrichIntegrityWithHistory(
    options.integrity,
    technicianUserId,
    freshCleanPoint,
    submittedAt,
    options.priorCompletions||[]
   )
  :request.completionIntegrity
 if(isSpoofedIntegrity(enrichedIntegrity)){
  return {ok:false,reason:'mock_location_detected',integrity:enrichedIntegrity}
 }
 const note=(options.problemNote||'').trim()
 if(!note){
  return {ok:false,reason:'missing_problem_note',integrity:enrichedIntegrity}
 }
 const nextPoint=freshCleanPoint??request.completionLocation
 const check=verifyCompletionLocation(request.applicantLocation,nextPoint)
 const nextLocationStatus:CompletionLocationStatus=hasFreshPoint
  ?(check.allowed?'verified':'out_of_range_override')
  :(request.completionLocationStatus||(nextPoint?'out_of_range_override':'gps_unavailable_override'))
 const {adminReviewedByUserId:_by,adminReviewedAt:_at,...rest}=request
 const previousRejectionReason=(request.adminReviewNote||'').trim()||request.previousRejectionReason
 const previousCompletionNote=(request.completionProblemNote||'').trim()||request.previousCompletionNote
 const nextPhoto=(options.completionPhoto||'').trim()||request.completionPhoto||''
 return {
  ok:true,
  check,
  integrity:enrichedIntegrity,
  request:{
   ...rest,
   status:'completed',
   completedByUserId:technicianUserId,
   completedAt:submittedAt,
   ...(nextPoint?{completionLocation:nextPoint}:{}),
   ...(hasFreshPoint&&check.distanceMeters!==null?{completionDistanceMeters:check.distanceMeters}:{}),
   completionLocationStatus:nextLocationStatus,
   completionProblemNote:note,
   approvalStatus:'pending',
   autoApproved:false,
   adminReviewNote:'',
   ...(nextPhoto?{completionPhoto:nextPhoto}:{}),
   ...(previousRejectionReason?{previousRejectionReason}:{}),
   ...(previousCompletionNote?{previousCompletionNote}:{}),
   resubmittedAt:submittedAt,
   ...(enrichedIntegrity?{completionIntegrity:enrichedIntegrity}:{})
  }
 }
}

export function isPendingAdminApproval(
 request:Pick<TechnicianRequest,'status'|'approvalStatus'|'completionLocationStatus'|'completionIntegrity'>
):boolean{
 if(request.status!=='completed')return false
 if(request.approvalStatus)return request.approvalStatus==='pending'
 return isFlaggedCompletion(request)
}

export function isApprovedRequest(
 request:Pick<TechnicianRequest,'status'|'approvalStatus'|'completionLocationStatus'|'completionIntegrity'>
):boolean{
 if(request.status!=='completed')return false
 if(request.approvalStatus)return request.approvalStatus==='approved'
 return !isFlaggedCompletion(request)
}

export function isRejectedRequest(
 request:Pick<TechnicianRequest,'status'|'approvalStatus'>
):boolean{
 return request.status==='completed'&&request.approvalStatus==='rejected'
}

export interface TechnicianCompletedBuckets {
 rejected:TechnicianRequest[]
 history:TechnicianRequest[]
}

export function partitionTechnicianCompletedRequests(
 requests:TechnicianRequest[],
 technicianUserId:string,
 isWithinRetention:(request:TechnicianRequest)=>boolean
):TechnicianCompletedBuckets{
 const ownCompleted=requests.filter(
  r=>r.status==='completed'&&(r.completedByUserId||r.acceptedByUserId)===technicianUserId
 )
 const rejected=ownCompleted
  .filter(r=>isRejectedRequest(r))
  .sort((a,b)=>(b.adminReviewedAt||b.completedAt||b.requestedAt).localeCompare(a.adminReviewedAt||a.completedAt||a.requestedAt))
 const history=ownCompleted
  .filter(r=>!isRejectedRequest(r)&&isWithinRetention(r))
  .sort((a,b)=>(b.completedAt||b.requestedAt).localeCompare(a.completedAt||a.requestedAt))
 return {rejected,history}
}

export function isFlaggedCompletion(
 request:Pick<TechnicianRequest,'status'|'completionLocationStatus'|'completionIntegrity'>
):boolean{
 if(request.status!=='completed')return false
 if(request.completionLocationStatus==='out_of_range_override'||request.completionLocationStatus==='gps_unavailable_override')return true
 return isSuspiciousIntegrity(request.completionIntegrity)
}

export interface AdminRequestBuckets {
 pending:TechnicianRequest[]
 completed:TechnicianRequest[]
 counts:{
  total:number
  pendingTotal:number
  waiting:number
  assigned:number
  completedTotal:number
  pendingApproval:number
  approved:number
  rejected:number
 }
}

export function partitionAdminRequests(requests:TechnicianRequest[]):AdminRequestBuckets{
 const active=requests.filter(r=>r.status!=='cancelled')
 const pending=active
  .filter(r=>r.status==='pending'||r.status==='accepted')
  .sort((a,b)=>{
   const rank=(r:TechnicianRequest)=>r.status==='pending'?0:1
   const diff=rank(a)-rank(b)
   if(diff!==0)return diff
   if(a.status==='pending'&&b.status==='pending')return a.requestedAt.localeCompare(b.requestedAt)
   return b.requestedAt.localeCompare(a.requestedAt)
  })
 const completed=active
  .filter(r=>r.status==='completed')
  .sort((a,b)=>{
   const rank=(r:TechnicianRequest)=>isPendingAdminApproval(r)?0:1
   const diff=rank(a)-rank(b)
   if(diff!==0)return diff
   return (b.completedAt||b.requestedAt).localeCompare(a.completedAt||a.requestedAt)
  })
 const waiting=pending.filter(r=>r.status==='pending').length
 const assigned=pending.filter(r=>r.status==='accepted').length
 const pendingApproval=completed.filter(r=>isPendingAdminApproval(r)).length
 const approved=completed.filter(r=>isApprovedRequest(r)).length
 const rejected=completed.filter(r=>r.approvalStatus==='rejected').length
 return {
  pending,
  completed,
  counts:{
   total:active.length,
   pendingTotal:pending.length,
   waiting,
   assigned,
   completedTotal:completed.length,
   pendingApproval,
   approved,
   rejected
  }
 }
}
