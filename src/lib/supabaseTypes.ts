export type UserRole='admin'|'technician'|'farmer'
export type ServiceType='ai'|'pd_check'|'vaccination'|'treatment'|'deworming'|'other'
export type LogStatus='pending'|'approved'|'rejected'
export type AnimalSpecies='cow'|'buffalo'|'goat'|'other'
export interface Profile {id:string;full_name:string|null;full_name_ne:string|null;phone:string|null;role:UserRole;assigned_wards:number[];is_active:boolean;farmer_id:string|null;license_number:string|null;created_at:string;updated_at:string}
export interface Farmer {id:string;farmer_code:string|null;full_name:string;full_name_ne:string|null;ward_no:number|null;tole:string|null;phone:string|null;gps_lat:number|null;gps_lng:number|null;created_by:string|null;created_at:string}
export interface Animal {id:string;farmer_id:string|null;tag_no:string|null;species:AnimalSpecies;breed:string|null;age_months:number|null;created_at:string}
export interface ServiceRate {id:string;service_type:ServiceType;species:AnimalSpecies|null;rate_npr:number;effective_from:string;is_active:boolean;created_at:string}
interface CommonDetails {species?:AnimalSpecies;breed?:string;notes?:string}
export interface DetailsByType {
 ai:CommonDetails & {semen_bull_id?:string;pd_due_date?:string}
 pd_check:CommonDetails & {result?:string}
 vaccination:CommonDetails & {vaccine_name?:string;batch_no?:string;dose?:string}
 treatment:CommonDetails & {symptoms?:string;medicine?:string;dose?:string}
 deworming:CommonDetails & {medicine?:string;dose?:string}
 other:CommonDetails & {description?:string}
}
interface LogBase {id:string;farmer_id:string;animal_id:string|null;technician_id:string;service_date:string;gps_lat:number|null;gps_lng:number|null;gps_accuracy_m:number|null;photo_url:string|null;status:LogStatus;applied_rate:number;admin_remarks:string|null;verified_by:string|null;verified_at:string|null;synced_from_offline:boolean;is_historical:boolean;historical_reference:string|null;historical_source_date_bs:string|null;recorded_outcome:'unknown'|'pregnant'|'not_pregnant'|'calved'|null;outcome_date:string|null;non_return_check_date:string|null;non_return_review_date:string|null;expected_calving_date:string|null;created_at:string;updated_at:string}
export type ServiceLog = {[K in ServiceType]:LogBase & {service_type:K;details:DetailsByType[K]}}[ServiceType]
export interface TechnicianRequestRow {id:string;farmer_id:string;requested_by:string;service_type:ServiceType;animal_tag:string|null;notes:string;follow_up_response_id:string|null;applicant_lat:number;applicant_lng:number;applicant_accuracy_m:number|null;permitted_radius_m:number;status:'pending'|'completed'|'cancelled';completed_by:string|null;completed_at:string|null;completion_lat:number|null;completion_lng:number|null;completion_accuracy_m:number|null;completion_distance_m:number|null;completion_location_status:'verified'|'out_of_range_override'|'gps_unavailable_override'|null;completion_problem_note:string|null;completion_location_source:'android_capacitor'|'android_webview'|'web_browser'|null;completion_integrity:Record<string,unknown>;linked_service_log_id:string|null;created_at:string;updated_at:string}
export interface LocationSecurityAlertRow {id:string;request_id:string;farmer_id:string;technician_id:string;source:'android_capacitor'|'android_webview'|'web_browser';risk_level:'suspicious'|'spoofed';flags:string[];reported_lat:number|null;reported_lng:number|null;reported_accuracy_m:number|null;travel_speed_kmh:number|null;detected_at:string}
export interface PaymentBatch {id:string;technician_id:string;period_label:string|null;start_date:string|null;end_date:string|null;total_approved_count:number|null;total_amount_npr:number|null;status:'draft'|'paid';generated_by:string|null;generated_at:string}
