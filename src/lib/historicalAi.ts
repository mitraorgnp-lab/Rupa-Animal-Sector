import type {Farmer,User,Log,HistoricalOutcome} from '../data/records'
import {estimateAiDates} from './aiDates.ts'
import {bsToAd,normalizeDigits} from './nepaliDates.ts'
import {neutralizeSpreadsheetFormula} from './spreadsheetSafe.ts'

export const FY_2083_START='2026-07-17'
export const historyColumns=['reference','farmer_id','animal_tag','species','service_date','technician_id','breed','bull_reference','source_date_bs','outcome','outcome_date','notes'] as const
export type HistoryRow=Record<typeof historyColumns[number],string>
const outcomes:HistoricalOutcome[]=['unknown','pregnant','not_pregnant','calved']

export function parseHistoryCsv(input:string):string[][] {
 const s=input.replace(/^\uFEFF/,'');const rows:string[][]=[];let row:string[]=[],field='',quoted=false
 for(let i=0;i<s.length;i++){const c=s[i]
  if(quoted){if(c==='"'){if(s[i+1]==='"'){field+='"';i++}else quoted=false}else field+=c}
  else if(c==='"'&&field==='')quoted=true
  else if(c===','){row.push(field);field=''}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(field);if(row.some(v=>v.trim()))rows.push(row);row=[];field=''}
  else field+=c
 }
 if(quoted)throw new Error('Unclosed CSV quote')
 row.push(field);if(row.some(v=>v.trim()))rows.push(row)
 return rows
}
export function csvLine(values:readonly string[]){return values.map(v=>'"'+neutralizeSpreadsheetFormula(v).replace(/"/g,'""')+'"').join(',')}
export function historyExportLines(logs:Log[]){
 return [csvLine([...historyColumns,'status','non_return_check_date','non_return_review_date','expected_calving_date']),...logs.filter(l=>l.historical).map(l=>csvLine([l.historical!.reference,l.farmerId,l.animalTag||'',l.species,l.date,l.userId,l.breed,l.bull,l.historical!.sourceDateBs||'',l.historical!.outcome,l.historical!.outcomeDate||'',l.notes,l.status,l.nonReturnCheckDate||'',l.nonReturnReviewDate||'',l.expectedCalvingDate||'']))]
}
export function readHistoryRows(csv:string):HistoryRow[]{
 const [head,...rows]=parseHistoryCsv(csv)
 if(!head||!historyColumns.every(c=>head.includes(c))||new Set(head).size!==head.length)throw new Error('Invalid CSV headers')
 if(rows.length>2000)throw new Error('Maximum 2000 rows per import')
 return rows.map(row=>Object.fromEntries(historyColumns.map(c=>[c,(row[head.indexOf(c)]||'').trim()])) as HistoryRow)
}
function validDate(s:string){const d=new Date(s+'T00:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s}
export function validateHistoryRows(rows:HistoryRow[],farmers:Farmer[],users:User[],logs:Log[],defaultTechnician:string,today:string){
 const refs=new Set(logs.flatMap(l=>l.historical?[l.historical.reference.toLowerCase()]:[]))
 const events=new Set(logs.filter(l=>l.type==='ai'&&l.animalTag).map(l=>[l.farmerId,l.animalTag!.toLowerCase(),l.date].join('|')))
 return rows.map((row,index)=>{
  const bs=normalizeDigits(row.source_date_bs).replace(/\//g,'-'),converted=bs?bsToAd(bs):null
  row={...row,source_date_bs:bs,service_date:normalizeDigits(row.service_date)||converted||'',outcome_date:normalizeDigits(row.outcome_date)}
  const technician=row.technician_id||defaultTechnician, outcome=(row.outcome||'unknown') as HistoricalOutcome
  const key=[row.farmer_id,row.animal_tag.toLowerCase(),row.service_date].join('|'), ref=row.reference.toLowerCase()
  const errors:string[]=[]
  if(!ref)errors.push('reference')
  else if(refs.has(ref))errors.push('duplicate_reference')
  if(!farmers.some(f=>f.id===row.farmer_id))errors.push('farmer_id')
  if(!row.animal_tag)errors.push('animal_tag')
  if(!['cow','buffalo'].includes(row.species))errors.push('species')
  if(!validDate(row.service_date)||row.service_date<FY_2083_START||row.service_date>today)errors.push('service_date')
  if(bs&&(!converted||converted!==row.service_date))errors.push('source_date_bs')
  if(!users.some(u=>u.id===technician&&u.role==='technician'))errors.push('technician_id')
  if(!outcomes.includes(outcome))errors.push('outcome')
  if((outcome!=='unknown'&&!row.outcome_date)||(row.outcome_date&&(!validDate(row.outcome_date)||row.outcome_date<row.service_date||row.outcome_date>today)))errors.push('outcome_date')
  if(events.has(key))errors.push('duplicate_event')
  if(!errors.length){refs.add(ref);events.add(key)}
  return {row,index:index+2,technician,outcome,errors}
 })
}
export function historicalLog(row:HistoryRow,technician:string,outcome:HistoricalOutcome,id:string):Log {
 return {...estimateAiDates('ai',row.species,row.service_date,'completed'),id,farmerId:row.farmer_id,userId:technician,type:'ai',date:row.service_date,species:row.species,animalTag:row.animal_tag,breed:row.breed,bull:row.bull_reference,symptoms:'',medicine:'',vaccine:'',dose:'',notes:row.notes,lat:null,lng:null,accuracy:null,photo:null,status:'pending',reason:'',rate:0,feedback:'completed',historical:{reference:row.reference,sourceDateBs:row.source_date_bs||undefined,outcome,outcomeDate:row.outcome_date||undefined}}
}
