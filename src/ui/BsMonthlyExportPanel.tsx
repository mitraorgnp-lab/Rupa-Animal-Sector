import {useMemo,useState} from 'react'
import {CalendarDays,Download,FileSpreadsheet} from 'lucide-react'
import {localDate,wardLabel} from '../data/records'
import {buildBsMonthlyExport,rowsToCsvLines} from '../lib/bsExport'
import {BS_MONTHS,currentBsYearMonth,recentBsMonths,toNepaliDigits} from '../lib/nepaliDates'
import {sanitizeSheetRows} from '../lib/spreadsheetSafe'
import {useApp} from './store'

function downloadCsv(filename:string,lines:string[]){
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export function BsMonthlyExportPanel(){
 const {state,lang,t,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=localDate()
 const current=useMemo(()=>currentBsYearMonth(today),[today])
 const presets=useMemo(()=>recentBsMonths(today,4),[today])
 const [bsYear,setBsYear]=useState(current.bsYear)
 const [bsMonth,setBsMonth]=useState(current.bsMonth)
 const [ward,setWard]=useState<'all'|number>('all')
 const [exporting,setExporting]=useState(false)

 const yearChoices=useMemo(()=>{
  const list:number[]=[]
  for(let y=current.bsYear+1;y>=current.bsYear-4;y--)list.push(y)
  return list
 },[current.bsYear])

 const dataset=useMemo(()=>buildBsMonthlyExport({
  farmers:state.farmers,
  users:state.users,
  logs:state.logs,
  technicianRequests:state.technicianRequests||[],
  locationAlerts:state.locationAlerts||[]
 },bsYear,bsMonth,lang,ward),[state.farmers,state.users,state.logs,state.technicianRequests,state.locationAlerts,bsYear,bsMonth,lang,ward])

 const presetLabels=[
  tr('यो महिना (वि.सं.)','This month'),
  tr('गत महिना','Last month'),
  tr('२ महिना अघि','2 months ago'),
  tr('३ महिना अघि','3 months ago')
 ]

 async function exportWorkbook(){
  if(exporting)return
  setExporting(true)
  try{
   const XLSX=await import('xlsx')
   const book=XLSX.utils.book_new()
   const ne=lang==='ne'
   const emptyRow=(msgNe:string,msgEn:string)=>[{[ne?'जानकारी':'Info']:ne?msgNe:msgEn}]
   const append=(name:string,rows:Record<string,string|number>[],msgNe:string,msgEn:string)=>{
    const sheet=XLSX.utils.json_to_sheet(sanitizeSheetRows(rows.length?rows:emptyRow(msgNe,msgEn)))
    XLSX.utils.book_append_sheet(book,sheet,name.slice(0,31))
   }
   append(ne?'सारांश':'Summary',dataset.summaryRows,'विवरण छैन','No summary data')
   append(ne?'प्राविधिक अनुरोध':'Tech Requests',dataset.requestRows,'यस महिनामा अनुरोध छैन','No technician requests in this BS month')
   append(ne?'सेवा अभिलेख':'Service Logs',dataset.serviceRows,'यस महिनामा सेवा अभिलेख छैन','No service logs in this BS month')
   append(ne?'वडा सारांश':'Ward Summary',dataset.wardRows,'वडा विवरण छैन','No ward summary')
   append(ne?'प्राविधिक भुक्तानी':'Tech Payouts',dataset.payoutRows,'प्राविधिक विवरण छैन','No technician records')
   append(ne?'किसान विवरण':'Farmers',dataset.farmerRows,'किसान विवरण छैन','No farmers recorded')
   const wardSuffix=ward==='all'?'':`-ward-${ward}`
   XLSX.writeFile(book,`rupa-project-${dataset.range.slug}${wardSuffix}-${lang}.xlsx`)
   notify(tr(
    `${dataset.range.labelNe} को पूर्ण परियोजना एक्सेल निर्यात भयो।`,
    `Exported full project workbook for ${dataset.range.labelEn}.`
   ))
  }catch{
   notify(t('error'))
  }finally{
   setExporting(false)
  }
 }

 function exportRequestsCsv(){
  const lines=rowsToCsvLines(dataset.requestRows.length?dataset.requestRows:dataset.summaryRows)
  downloadCsv(`rupa-requests-${dataset.range.slug}-${lang}.csv`,lines)
  notify(tr('प्राविधिक अनुरोध सीएसभी निर्यात भयो।','Requests CSV exported.'))
 }

 function exportServicesCsv(){
  const lines=rowsToCsvLines(dataset.serviceRows.length?dataset.serviceRows:dataset.summaryRows)
  downloadCsv(`rupa-services-${dataset.range.slug}-${lang}.csv`,lines)
  notify(tr('सेवा अभिलेख सीएसभी निर्यात भयो।','Services CSV exported.'))
 }

 return <section className="panel bs-export-panel">
  <div className="report-header">
   <div>
    <small className="eyebrow"><CalendarDays size={13}/> {tr('वि.सं. मासिक परियोजना डाटा निर्यात','Bikram Sambat (BS) Monthly Project Export')}</small>
    <h2>{tr('वि.सं. पात्रोअनुसार मासिक डाटा निर्यात','Export monthly project data (BS calendar)')}</h2>
    <p className="chart-caption">
     {lang==='ne'
      ?`${dataset.range.labelNe} · वि.सं. ${toNepaliDigits(dataset.range.startBs)} देखि ${toNepaliDigits(dataset.range.endBs)} सम्म (ई.सं. ${toNepaliDigits(dataset.range.startAd)} – ${toNepaliDigits(dataset.range.endAd)})`
      :`${dataset.range.labelEn} · BS ${dataset.range.startBs} to ${dataset.range.endBs} (AD ${dataset.range.startAd} – ${dataset.range.endAd})`}
    </p>
   </div>
  </div>

  <div className="chips" role="group" aria-label={tr('छिटो महिना छान्नुहोस्','Quick BS month presets')}>
   {presets.map((p,idx)=>{
    const selected=p.bsYear===bsYear&&p.bsMonth===bsMonth
    return <button
     type="button"
     key={p.slug}
     className={selected?'chip chosen':'chip'}
     onClick={()=>{setBsYear(p.bsYear);setBsMonth(p.bsMonth)}}
    >
     {presetLabels[idx]} · {lang==='ne'?p.labelNe:p.labelEn}
    </button>
   })}
  </div>

  <div className="filter-grid">
   <label>
    {tr('वि.सं. वर्ष','BS Year')}
    <select value={bsYear} onChange={e=>setBsYear(Number(e.target.value))}>
     {yearChoices.map(y=><option key={y} value={y}>{lang==='ne'?toNepaliDigits(String(y)):y}</option>)}
    </select>
   </label>
   <label>
    {tr('वि.सं. महिना','BS Month')}
    <select value={bsMonth} onChange={e=>setBsMonth(Number(e.target.value))}>
     {BS_MONTHS.map(m=><option key={m.month} value={m.month}>
      {lang==='ne'?`${toNepaliDigits(String(m.month).padStart(2,'0'))} · ${m.ne}`:`${String(m.month).padStart(2,'0')} · ${m.en}`}
     </option>)}
    </select>
   </label>
   <label>
    {t('ward')}
    <select value={ward} onChange={e=>setWard(e.target.value==='all'?'all':Number(e.target.value))}>
     <option value="all">{tr('सबै वडा (१–७)','All wards (1–7)')}</option>
     {[1,2,3,4,5,6,7].map(w=><option key={w} value={w}>{wardLabel(w,lang)}</option>)}
    </select>
   </label>
  </div>

  <div className="kpi-grid bs-export-kpis">
   <article className="kpi kpi-sky"><small>{tr('प्राविधिक अनुरोध','Tech requests')}</small><strong>{dataset.counts.requests}</strong></article>
   <article className="kpi kpi-meadow"><small>{tr('स्वतः स्वीकृत (≤१०० मि.)','Auto-approved (≤100m)')}</small><strong>{dataset.counts.autoApprovedRequests}</strong></article>
   <article className="kpi kpi-amber"><small>{tr('म्यानुअल जाँच बाँकी','Pending review')}</small><strong>{dataset.counts.pendingReviewRequests}</strong></article>
   <article className="kpi kpi-clay"><small>{tr('सेवा अभिलेख','Service logs')}</small><strong>{dataset.counts.services}</strong></article>
   <article className="kpi kpi-gold"><small>{tr('स्वीकृत भत्ता','Approved payout')}</small><strong>{tr('रु.','NPR')} {dataset.counts.approvedNpr.toFixed(2)}</strong></article>
  </div>

  <div className="inline-actions">
   <button type="button" className="primary" disabled={exporting} onClick={()=>void exportWorkbook()}>
    <Download size={18}/> {exporting?tr('निर्यात हुँदैछ…','Exporting…'):tr('पूर्ण परियोजना एक्सेल निर्यात','Export full project Excel (.xlsx)')}
   </button>
   <button type="button" className="secondary" onClick={exportRequestsCsv}>
    <FileSpreadsheet size={17}/> {tr('अनुरोध सीएसभी','Requests CSV')}
   </button>
   <button type="button" className="secondary" onClick={exportServicesCsv}>
    <FileSpreadsheet size={17}/> {tr('सेवा अभिलेख सीएसभी','Services CSV')}
   </button>
  </div>
  <p className="chart-caption">
   {tr(
    'एक्सेल फाइलमा ६ पाना समावेश हुन्छन्: सारांश, प्राविधिक अनुरोध (जीपीएस सहित), सेवा अभिलेख, वडा सारांश, प्राविधिक भुक्तानी र किसान विवरण।',
    'Excel export includes 6 sheets for the selected BS month: Summary, Technician Requests (with GPS), Service Logs, Ward Summary, Technician Payouts, and Farmers Directory.'
   )}
  </p>
 </section>
}
