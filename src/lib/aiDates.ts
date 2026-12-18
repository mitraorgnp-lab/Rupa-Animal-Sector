// Calendar estimates for completed insemination records.
export interface AiDates {
 nonReturnCheckDate:string
 nonReturnReviewDate:string
 expectedCalvingDate:string
}

export function estimateAiDates(type:string,species:string,date:string,feedback?:string):AiDates|null {
 if(type!=='ai'||(species!=='cow'&&species!=='buffalo')||(feedback&&feedback!=='completed'))return null
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null
 const start=new Date(date+'T00:00:00.000Z')
 if(!Number.isFinite(start.getTime())||start.toISOString().slice(0,10)!==date)return null
 const after=(days:number)=>new Date(start.getTime()+days*86400000).toISOString().slice(0,10)
 return {nonReturnCheckDate:after(21),nonReturnReviewDate:after(56),expectedCalvingDate:after(species==='cow'?283:310)}
}
