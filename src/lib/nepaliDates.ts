import NepaliDate from 'nepali-date-converter'

export const normalizeDigits=(s:string)=>s.replace(/[०-९]/g,d=>String('०१२३४५६७८९'.indexOf(d)))
export function bsToAd(value:string):string|null {
 const s=normalizeDigits(value.trim()).replace(/\//g,'-')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null
 try{const date=new NepaliDate(s);if(date.format('YYYY-MM-DD')!==s)return null
  const d=date.toJsDate();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
 }catch{return null}
}
