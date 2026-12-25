// Neutralizes spreadsheet formula injection (CWE-1236) when exporting user-entered text to CSV/XLSX.
const PLAIN_NUMBER=/^-?\d+(?:\.\d+)?$/
const DANGEROUS_START=/^[\t\r]*[=+\-@]|^[\t\r]/

export function neutralizeSpreadsheetFormula(value:string):string{
 if(!value||PLAIN_NUMBER.test(value))return value
 return DANGEROUS_START.test(value)?`'${value}`:value
}

export function sanitizeSheetRows<T extends Record<string,string|number>>(rows:T[]):T[]{
 return rows.map(row=>{
  const safe:Record<string,string|number>={}
  for(const [key,val] of Object.entries(row)){
   safe[key]=typeof val==='string'?neutralizeSpreadsheetFormula(val):val
  }
  return safe as T
 })
}
