import type {ServiceType} from '../data/records'

export interface WizardValidationInput {hasFarmer:boolean;tag:string;type:ServiceType;date:string;today:string;details:Record<string,string>}
export type WizardIssue='farmer'|'tag'|'date'|'details'|null
export function validateServiceStep(step:number,input:WizardValidationInput):WizardIssue {
 if(step===0&&!input.hasFarmer)return 'farmer'
 if(step===1&&input.type==='ai'&&!input.tag.trim())return 'tag'
 if(step===2){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||input.date>input.today)return 'date'
  const required=input.type==='ai'?['breed','bull']:input.type==='vaccination'?['vaccine','dose']:input.type==='treatment'?['symptoms','medicine']:[]
  if(required.some(k=>!input.details[k]?.trim()))return 'details'
 }
 return null
}
