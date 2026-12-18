export const serviceTypes=['ai','pd','vaccination','treatment','other'] as const
export type ServiceType=typeof serviceTypes[number]
export type LogStatus='pending'|'approved'|'rejected'
export function wardLabel(n:number,lang:'ne'|'en'){
 const names:Record<number,string>={1:'फल्याङ्कोट',2:'थुम्की',7:'रामकोट'}
 return lang==='ne'?'वडा '+String(n).replace(/[0-9]/g,d=>'०१२३४५६७८९'[Number(d)])+(names[n]?' · '+names[n]:''):'Ward '+n
}
export function feedbackLabel(value:string,lang:'ne'|'en'){
 const labels:Record<string,[string,string]>={completed:['सम्पन्न','Completed'],follow_up:['पुनः भ्रमण आवश्यक','Follow-up needed'],not_completed:['सम्पन्न भएन','Not completed']}
 return labels[value]?.[lang==='ne'?0:1]||'—'
}
export interface User {id:string;name:string;nameNe:string;phone:string;email:string;role:'admin'|'technician'|'farmer';wards:number[];active:boolean;farmerId?:string;licenseNumber?:string}
export interface Farmer {id:string;name:string;nameNe:string;phone:string;ward:number;tole:string;animals:string[]}
export interface Log {id:string;farmerId:string;userId:string;type:ServiceType;date:string;species:string;breed:string;bull:string;symptoms:string;medicine:string;vaccine:string;dose:string;notes:string;lat:number|null;lng:number|null;accuracy:number|null;photo:string|null;status:LogStatus;reason:string;rate:number;feedback?:string;animalTag?:string;nonReturnCheckDate?:string;nonReturnReviewDate?:string;expectedCalvingDate?:string}
export const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
export const mockUsers:User[]=[{id:'admin',name:'Municipal Admin',nameNe:'पालिका प्रशासक',phone:'',email:'admin@example.test',role:'admin',wards:[],active:true},...Array.from({length:10},(_,i)=>({id:'tech-'+(i+1),name:'Technician '+(i+1),nameNe:'प्राविधिक '+(i+1),phone:'',email:'tech'+(i+1)+'@example.test',role:'technician' as const,licenseNumber:'DEMO-AI-'+String(i+1).padStart(3,'0'),wards:[i%7+1],active:true}))]
export const mockFarmers:Farmer[]=Array.from({length:15},(_,i)=>({id:'farmer-'+(i+1),name:'Sample Farmer '+(i+1),nameNe:'नमुना किसान '+(i+1),phone:'',ward:i%7+1,tole:'Sample tole',animals:['Animal '+(i+1)]}))
export const mockLogs:Log[]=Array.from({length:10},(_,i)=>({id:'log-'+i,farmerId:'farmer-'+(i+1),userId:'tech-'+(i%10+1),type:serviceTypes[i%5],date:localDate(),species:'cow',breed:'Local',bull:i%5===0?'Sample batch':'',symptoms:'',medicine:'',vaccine:'',dose:'',notes:'',lat:null,lng:null,accuracy:null,photo:null,status:i<3?'pending':i<9?'approved':'rejected',reason:i===9?'Please complete the details.':'',rate:500}))
export const mockRates:Record<ServiceType,number>={ai:500,pd:300,vaccination:200,treatment:350,other:250}
