import type {ServiceType} from '../data/records'

export const DEFAULT_HOUSE_AREA_RADIUS_METERS=50
export const MIN_HOUSE_AREA_RADIUS_METERS=10
export const MAX_HOUSE_AREA_RADIUS_METERS=100

export interface GeoPoint {
 lat:number
 lng:number
 accuracy:number|null
}

export type TechnicianRequestStatus='pending'|'completed'|'cancelled'
export type CompletionLocationStatus='verified'|'out_of_range_override'|'gps_unavailable_override'

export interface TechnicianRequest {
 id:string
 farmerId:string
 requestedByUserId:string
 serviceType:ServiceType
 animalTag?:string
 notes:string
 followUpEventId?:string
 requestedDate:string
 requestedAt:string
 applicantLocation:GeoPoint
 permittedRadiusMeters:number
 status:TechnicianRequestStatus
 completedByUserId?:string
 completedAt?:string
 completionLocation?:GeoPoint
 completionDistanceMeters?:number
 completionLocationStatus?:CompletionLocationStatus
 completionProblemNote?:string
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
 animalTag?:string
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

export type CompleteRequestResult=
 |{ok:true;request:TechnicianRequest;check:LocationCheckResult}
 |{ok:false;reason:'not_pending'|'missing_problem_note'|LocationCheckReason;check?:LocationCheckResult}

const EARTH_RADIUS_METERS=6371000

export function isValidCoordinates(point:{lat:number;lng:number}|null|undefined):point is {lat:number;lng:number}{
 if(!point)return false
 return Number.isFinite(point.lat)&&Number.isFinite(point.lng)&&point.lat>=-90&&point.lat<=90&&point.lng>=-180&&point.lng<=180
}

export function clampHouseRadius(radius:number|null|undefined):number{
 if(radius==null||!Number.isFinite(radius))return DEFAULT_HOUSE_AREA_RADIUS_METERS
 return Math.round(Math.min(MAX_HOUSE_AREA_RADIUS_METERS,Math.max(MIN_HOUSE_AREA_RADIUS_METERS,radius)))
}

export function distanceMeters(a:{lat:number;lng:number},b:{lat:number;lng:number}):number{
 const toRad=(deg:number)=>(deg*Math.PI)/180
 const dLat=toRad(b.lat-a.lat)
 const dLng=toRad(b.lng-a.lng)
 const lat1=toRad(a.lat)
 const lat2=toRad(b.lat)
 const sinLat=Math.sin(dLat/2)
 const sinLng=Math.sin(dLng/2)
 const h=sinLat*sinLat+Math.cos(lat1)*Math.cos(lat2)*sinLng*sinLng
 return 2*EARTH_RADIUS_METERS*Math.asin(Math.min(1,Math.sqrt(h)))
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

export function completeTechnicianRequest(
 request:TechnicianRequest,
 technicianUserId:string,
 technicianLocation:GeoPoint|null|undefined,
 completedAt:string,
 options?:{permittedRadiusMeters?:number|null;linkedLogId?:string;allowProblemOverride?:boolean;problemNote?:string}
):CompleteRequestResult{
 if(request.status!=='pending')return {ok:false,reason:'not_pending'}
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

 if(check.allowed&&cleanPoint&&check.distanceMeters!==null){
  const updated:TechnicianRequest={
   ...request,
   status:'completed',
   permittedRadiusMeters:radius,
   completedByUserId:technicianUserId,
   completedAt,
   completionLocation:cleanPoint,
   completionDistanceMeters:check.distanceMeters,
   completionLocationStatus:'verified',
   ...(options?.linkedLogId?{linkedLogId:options.linkedLogId}:{})
  }
  return {ok:true,request:updated,check}
 }

 if(!options?.allowProblemOverride){
  return {ok:false,reason:check.reason,check}
 }

 const note=(options.problemNote||'').trim()
 if(!note){
  return {ok:false,reason:'missing_problem_note',check}
 }

 const locationStatus:CompletionLocationStatus=cleanPoint?'out_of_range_override':'gps_unavailable_override'
 const updated:TechnicianRequest={
  ...request,
  status:'completed',
  permittedRadiusMeters:radius,
  completedByUserId:technicianUserId,
  completedAt,
  ...(cleanPoint?{completionLocation:cleanPoint}:{}),
  ...(check.distanceMeters!==null?{completionDistanceMeters:check.distanceMeters}:{}),
  completionLocationStatus:locationStatus,
  completionProblemNote:note,
  ...(options.linkedLogId?{linkedLogId:options.linkedLogId}:{})
 }
 return {ok:true,request:updated,check}
}

export function isFlaggedCompletion(request:Pick<TechnicianRequest,'status'|'completionLocationStatus'>):boolean{
 return request.status==='completed'&&(request.completionLocationStatus==='out_of_range_override'||request.completionLocationStatus==='gps_unavailable_override')
}

export function formatCoordinates(point:{lat:number;lng:number}):string{
 return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`
}

export function formatDistance(meters:number,lang:'ne'|'en'):string{
 if(meters>=1000){
  const km=(meters/1000).toFixed(2)
  return lang==='ne'?`${km} कि.मि.`:`${km} km`
 }
 const rounded=meters<10?meters.toFixed(1):String(Math.round(meters))
 return lang==='ne'?`${rounded} मि.`:`${rounded} m`
}
