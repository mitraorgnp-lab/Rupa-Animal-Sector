export type Species = 'cow'|'buffalo'|'goat'
export type Status = 'pending'|'approved'|'rejected'
export interface Farmer { id:string; farmer_code:string; full_name:string; full_name_ne:string; ward_no:number; tole:string; phone:string; gps_lat:number|null; gps_lng:number|null }
export interface Animal { id:string; farmer_id:string; tag_no:string; species:Species; breed:string; age_months:number|null }
export interface Rate { id:string; species:Species; rate_npr:number; effective_from:string; is_active:boolean }
export interface Service { id:string; farmer_id:string; animal_id:string; technician_id:string; semen_bull_id:string; species:Species; breed:string; service_date:string; pd_check_due_date:string; gps_lat:number|null; gps_lng:number|null; photo_url:string|null; status:Status; admin_remarks:string; applied_rate:number; synced_from_offline:boolean; created_at:string }
export const today=()=>new Date().toLocaleDateString('en-CA')
export function dueDate(date:string){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+90);return d.toISOString().slice(0,10)}

