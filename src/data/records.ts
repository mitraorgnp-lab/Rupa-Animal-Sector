import type {LocationIntegrity} from '../lib/locationIntegrity'
export const serviceTypes=['ai','pd','vaccination','treatment','other'] as const
export type ServiceType=typeof serviceTypes[number]
export type LogStatus='pending'|'approved'|'rejected'
export function wardLabel(n:number,lang:'ne'|'en'){
 const names:Record<number,string>={1:'फल्याङ्कोट',2:'थुम्की',7:'रामकोट'}
 return lang==='ne'?'वडा '+String(n).replace(/[0-9]/g,d=>'०१२३४५६७८९'[Number(d)])+(names[n]?' · '+names[n]:''):'Ward '+n
}
export function shortWardLabel(n:number,lang:'ne'|'en'){
 return lang==='ne'?'वडा '+String(n).replace(/[0-9]/g,d=>'०१२३४५६७८९'[Number(d)]):'Ward '+n
}
export function feedbackLabel(value:string,lang:'ne'|'en'){
 const labels:Record<string,[string,string]>={completed:['सम्पन्न','Completed'],follow_up:['पुनः भ्रमण आवश्यक','Follow-up needed'],not_completed:['सम्पन्न भएन','Not completed']}
 return labels[value]?.[lang==='ne'?0:1]||'—'
}
export function historicalOutcomeLabel(value:string,lang:'ne'|'en'):string{
 const labels:Record<string,[string,string]>={
  unknown:['अज्ञात','Unknown'],
  pregnant:['गर्भवती','Pregnant'],
  not_pregnant:['गर्भवती नभएको','Not pregnant'],
  calved:['ब्याएको','Calved']
 }
 return labels[value]?.[lang==='ne'?0:1]||value||'—'
}
export function roleDisplayLabel(role:'admin'|'technician'|'farmer'|string|undefined,lang:'ne'|'en'):string{
 if(role==='admin')return lang==='ne'?'प्रशासक':'Admin'
 if(role==='technician')return lang==='ne'?'प्राविधिक':'Technician'
 if(role==='farmer')return lang==='ne'?'किसान':'Farmer'
 return role||'—'
}
export interface User {id:string;name:string;nameNe:string;phone:string;email:string;username?:string;role:'admin'|'technician'|'farmer';wards:number[];active:boolean;farmerId?:string;licenseNumber?:string}
export type AnimalSpecies='cow'|'buffalo'|'goat'|'other'
export interface AnimalRecord {id?:string;tag:string;species:AnimalSpecies;breed?:string;ageMonths?:number|null}
export interface LivestockCounts {cow:number;buffalo:number;goat:number;other:number;otherNote?:string}
export interface Farmer {id:string;name:string;nameNe:string;phone:string;ward:number;tole:string;animals:string[];animalDetails?:AnimalRecord[];livestockCounts?:LivestockCounts;gpsLat?:number|null;gpsLng?:number|null}
export interface FarmerApplication {id:string;applicantId:string;fullName:string;email:string;username?:string;phone:string;ward:number;tole:string;status:'pending'|'approved'|'rejected';submittedAt:string;reviewedBy?:string;reviewedAt?:string}
export type PaymentBatchStatus='draft'|'paid'
export interface PaymentBatchRecord {id:string;technicianId:string;periodLabel:string;startDate:string;endDate:string;totalApprovedCount:number;totalAmountNpr:number;status:PaymentBatchStatus;paidDate?:string|null;paymentNote?:string|null;generatedBy?:string|null;generatedAt:string;revision?:string}
export type HistoricalOutcome='unknown'|'pregnant'|'not_pregnant'|'calved'
export interface HistoricalAi {reference:string;sourceDateBs?:string;outcome:HistoricalOutcome;outcomeDate?:string}
export interface LocationVerification {applicantLat:number;applicantLng:number;distanceMeters:number|null;permittedRadiusMeters:number;verified:boolean;status?:'verified'|'out_of_range_override'|'gps_unavailable_override';problemNote?:string;integrity?:LocationIntegrity}
export interface Log {id:string;revision?:string;farmerId:string;userId:string;type:ServiceType;date:string;species:string;breed:string;bull:string;symptoms:string;medicine:string;vaccine:string;dose:string;notes:string;lat:number|null;lng:number|null;accuracy:number|null;checkedOutAt?:string;photo:string|null;status:LogStatus;reason:string;rate:number;feedback?:string;animalTag?:string;nonReturnCheckDate?:string;nonReturnReviewDate?:string;expectedCalvingDate?:string;historical?:HistoricalAi;requestId?:string;locationVerification?:LocationVerification;previousRejectionReason?:string;previousNote?:string;resubmittedAt?:string}
export const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
