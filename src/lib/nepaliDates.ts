import NepaliDate from 'nepali-date-converter'

export interface BsMonthOption {
 month:number
 en:string
 ne:string
}

export const BS_MONTHS:BsMonthOption[]=[
 {month:1,en:'Baisakh',ne:'बैशाख'},
 {month:2,en:'Jestha',ne:'जेठ'},
 {month:3,en:'Ashadh',ne:'असार'},
 {month:4,en:'Shrawan',ne:'साउन'},
 {month:5,en:'Bhadra',ne:'भदौ'},
 {month:6,en:'Ashwin',ne:'असोज'},
 {month:7,en:'Kartik',ne:'कार्तिक'},
 {month:8,en:'Mangsir',ne:'मंसिर'},
 {month:9,en:'Poush',ne:'पुष'},
 {month:10,en:'Magh',ne:'माघ'},
 {month:11,en:'Falgun',ne:'फागुन'},
 {month:12,en:'Chaitra',ne:'चैत'}
]

export interface BsMonthRange {
 bsYear:number
 bsMonth:number
 startBs:string
 endBs:string
 startAd:string
 endAd:string
 daysInMonth:number
 labelEn:string
 labelNe:string
 slug:string
}

const pad2=(n:number)=>String(n).padStart(2,'0')
const formatAd=(d:Date)=>[d.getFullYear(),pad2(d.getMonth()+1),pad2(d.getDate())].join('-')

export const normalizeDigits=(s:string)=>s.replace(/[०-९]/g,d=>String('०१२३४५६७८९'.indexOf(d)))

export function bsToAd(value:string):string|null {
 const s=normalizeDigits(value.trim()).replace(/\//g,'-')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null
 try{const date=new NepaliDate(s);if(date.format('YYYY-MM-DD')!==s)return null
  return formatAd(date.toJsDate())
 }catch{return null}
}

export function adToBs(adDate:string):string|null {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(adDate))return null
 const [y,m,d]=adDate.split('-').map(Number)
 try{
  const bs=new NepaliDate(new Date(y,m-1,d))
  return bs.format('YYYY-MM-DD')
 }catch{return null}
}

export function toNepaliDigits(value:string):string {
 return value.replace(/[0-9]/g,d=>'०१२३४५६७८९'[Number(d)])
}

export function formatBilingualDate(adDate:string,lang:'ne'|'en'):string {
 const bs=adToBs(adDate)
 if(!bs)return lang==='ne'?toNepaliDigits(adDate):adDate
 return lang==='ne'?`${toNepaliDigits(bs)} वि.सं. (${toNepaliDigits(adDate)})`:`${adDate} (BS ${bs})`
}

export function currentBsYearMonth(adDate:string):{bsYear:number;bsMonth:number}{
 const bs=adToBs(adDate)
 if(bs){
  const [y,m]=bs.split('-').map(Number)
  return {bsYear:y,bsMonth:m}
 }
 const now=new NepaliDate(new Date())
 return {bsYear:now.getYear(),bsMonth:now.getMonth()+1}
}

export function shiftBsMonth(bsYear:number,bsMonth:number,delta:number):{bsYear:number;bsMonth:number}{
 const zeroBased=bsYear*12+(bsMonth-1)+delta
 const nextYear=Math.floor(zeroBased/12)
 const nextMonth=(zeroBased%12+12)%12+1
 return {bsYear:nextYear,bsMonth:nextMonth}
}

export function bsMonthRange(bsYear:number,bsMonth:number):BsMonthRange {
 const safeMonth=Math.min(12,Math.max(1,Math.trunc(bsMonth)))
 const startObj=new NepaliDate(bsYear,safeMonth-1,1)
 const startDate=startObj.toJsDate()
 const nextYear=safeMonth===12?bsYear+1:bsYear
 const nextMonthIdx=safeMonth===12?0:safeMonth
 const nextStartDate=new NepaliDate(nextYear,nextMonthIdx,1).toJsDate()
 const endDate=new Date(nextStartDate.getFullYear(),nextStartDate.getMonth(),nextStartDate.getDate()-1)
 const endBsObj=new NepaliDate(endDate)
 const daysInMonth=endBsObj.getDate()
 const meta=BS_MONTHS[safeMonth-1]
 return {
  bsYear,
  bsMonth:safeMonth,
  startBs:`${bsYear}-${pad2(safeMonth)}-01`,
  endBs:`${bsYear}-${pad2(safeMonth)}-${pad2(daysInMonth)}`,
  startAd:formatAd(startDate),
  endAd:formatAd(endDate),
  daysInMonth,
  labelEn:`${meta.en} ${bsYear}`,
  labelNe:`${meta.ne} ${toNepaliDigits(String(bsYear))}`,
  slug:`bs-${bsYear}-${pad2(safeMonth)}-${meta.en.toLowerCase()}`
 }
}

export function recentBsMonths(adDate:string,count=6):BsMonthRange[]{
 const cur=currentBsYearMonth(adDate)
 return Array.from({length:count},(_,idx)=>{
  const shifted=shiftBsMonth(cur.bsYear,cur.bsMonth,-idx)
  return bsMonthRange(shifted.bsYear,shifted.bsMonth)
 })
}
