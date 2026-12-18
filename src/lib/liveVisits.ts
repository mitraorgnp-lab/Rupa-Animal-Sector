import type {ServiceType} from '../data/mockData'
export interface LiveVisit {id:string;farmerId:string;userId:string;type:ServiceType;feedback?:string;lat:number|null;lng:number|null;accuracy:number|null;updated:number}
const prefix='rupa-live-visit:'
export function publishVisit(visit:LiveVisit){localStorage.setItem(prefix+visit.id,JSON.stringify(visit));window.dispatchEvent(new Event('rupa-live-update'))}
export function removeVisit(id:string){localStorage.removeItem(prefix+id);window.dispatchEvent(new Event('rupa-live-update'))}
export function readVisits():LiveVisit[]{
 const visits:LiveVisit[]=[]
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i)
  if(!key?.startsWith(prefix))continue
  try{const item=JSON.parse(localStorage.getItem(key)||'null') as LiveVisit|null
   if(item&&Date.now()-item.updated<120000)visits.push(item)
  }catch{/* Ignore malformed local entries. */}
 }
 return visits
}
