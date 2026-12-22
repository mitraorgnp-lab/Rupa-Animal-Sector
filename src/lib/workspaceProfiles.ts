import type {Farmer,User} from '../data/records'
import {isValidPhone,normalizePhone} from './authValidation.ts'

export type WorkspaceRole=User['role']
export interface ProfileDraft {role:WorkspaceRole;name:string;phone:string;ward:number;tole:string;license:string;wards:number[];tags:string;farmerId?:string}

// Creates linked records together for the local workspace demonstration.
export function createWorkspaceProfile(draft:ProfileDraft,users:User[],farmers:Farmer[],newId:()=>string):
 {ok:true;user:User;farmer?:Farmer}|{ok:false;reason:'name'|'phone'|'duplicate'|'ward'|'license'|'license_duplicate'} {
 const name=draft.name.trim(),phone=normalizePhone(draft.phone)
 if(!name)return {ok:false,reason:'name'}
 if(!isValidPhone(draft.phone))return {ok:false,reason:'phone'}
 const linked=draft.role==='farmer'?farmers.find(f=>f.id===draft.farmerId):undefined
 if(users.some(u=>(linked&&u.farmerId===linked.id)||normalizePhone(u.phone)===phone)||farmers.some(f=>f.id!==linked?.id&&normalizePhone(f.phone)===phone))return {ok:false,reason:'duplicate'}
 if(draft.role==='farmer'&&(!Number.isInteger(draft.ward)||draft.ward<1||draft.ward>7))return {ok:false,reason:'ward'}
 const wards=[...new Set(draft.wards)].filter(n=>Number.isInteger(n)&&n>=1&&n<=7).sort((a,b)=>a-b)
 if(draft.role==='technician'&&!wards.length)return {ok:false,reason:'ward'}
 const license=draft.license.trim()
 if(draft.role==='technician'&&!license)return {ok:false,reason:'license'}
 if(draft.role==='technician'&&users.some(u=>u.licenseNumber?.toLowerCase()===license.toLowerCase()))return {ok:false,reason:'license_duplicate'}
 const farmer:Farmer|undefined=draft.role==='farmer'?{id:linked?.id||newId(),name,nameNe:linked?.nameNe||name,phone,ward:draft.ward,tole:draft.tole.trim(),animals:[...new Set(draft.tags.split(',').map(t=>t.trim()).filter(Boolean))]}:undefined
 const user:User={id:newId(),name,nameNe:name,phone,email:'',role:draft.role,wards:farmer?[farmer.ward]:draft.role==='technician'?wards:[1,2,3,4,5,6,7],active:true,...(farmer?{farmerId:farmer.id}:{}),...(draft.role==='technician'?{licenseNumber:license}:{})}
 return {ok:true,user,farmer}
}
