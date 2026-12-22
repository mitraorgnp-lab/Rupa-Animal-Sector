import {useState} from 'react'
import {FileSpreadsheet,Printer} from 'lucide-react'
import {useApp,displayName} from './store'
import {localDate,serviceTypes} from '../data/records'
import {formatBilingualDate,recentBsMonths} from '../lib/nepaliDates'
import {buildMunicipalReport,buildTechnicianReportCsv,buildWardReportCsv} from '../lib/reports'

function downloadCsv(filename:string,lines:string[]){
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export function ServiceAnalytics(){
 const {state,t,lang}=useApp()
 const today=localDate()
 const bsPresets=recentBsMonths(today,3)
 const [from,setFrom]=useState(bsPresets[0].startAd),[to,setTo]=useState(bsPresets[0].endAd),[ward,setWard]=useState('all')
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const report=buildMunicipalReport(
  state.farmers,
  state.users,
  state.logs,
  state.technicianRequests||[],
  state.locationAlerts||[],
  {from,to,ward:ward==='all'?'all':Number(ward)}
 )
 const percent=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'—'
 const exportWardCsv=()=>downloadCsv(`rupa-ward-report-${from}-${to}-${lang}.csv`,buildWardReportCsv(report,lang))
 const exportTechCsv=()=>downloadCsv(`rupa-technician-report-${from}-${to}-${lang}.csv`,buildTechnicianReportCsv(report,lang,u=>displayName(u,lang)))

 return <section className="panel print-report">
  <div className="report-header">
   <div>
    <small className="eyebrow">{tr('रूपा गाउँपालिका · पशु सेवा शाखा','Rupa Rural Municipality · Livestock Services Section')}</small>
    <h2>{tr('द्विभाषी सेवा तथा प्रमाणीकरण प्रतिवेदन','Bilingual service & verification report')}</h2>
    <p className="chart-caption">{formatBilingualDate(from,lang)} — {formatBilingualDate(to,lang)}</p>
   </div>
   <div className="inline-actions">
    <button type="button" className="secondary compact" onClick={exportWardCsv}><FileSpreadsheet size={16}/>{tr('वडा CSV','Ward CSV')}</button>
    <button type="button" className="secondary compact" onClick={exportTechCsv}><FileSpreadsheet size={16}/>{tr('प्राविधिक CSV','Technician CSV')}</button>
    <button type="button" className="secondary compact" onClick={()=>window.print()}><Printer size={16}/>{t('print')}</button>
   </div>
  </div>
  <div className="chips">
   {bsPresets.map((p,i)=><button
    type="button"
    key={p.slug}
    className={from===p.startAd&&to===p.endAd?'chip chosen':'chip'}
    onClick={()=>{setFrom(p.startAd);setTo(p.endAd)}}
   >
    {i===0?tr('यो महिना','This BS month'):i===1?tr('गत महिना','Last BS month'):tr('२ महिना अघि','2 months ago')} · {lang==='ne'?p.labelNe:p.labelEn}
   </button>)}
  </div>
  <div className="filter-grid">
   <label>{t('from')}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
   <label>{t('to')}<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label>
   <label>{t('ward')}<select value={ward} onChange={e=>setWard(e.target.value)}><option value="all">{t('all')}</option>{[1,2,3,4,5,6,7].map(w=><option key={w} value={w}>{t('ward')} {w}</option>)}</select></label>
  </div>
  <div className="kpi-grid">
   {[
    [tr('जम्मा सेवा','Total services'),report.totalServices],
    [tr('फरक किसान','Distinct farmers'),report.distinctFarmers],
    [tr('स्वीकृत अंश','Approved share'),percent(report.approvedServices,report.totalServices)],
    [tr('GPS उपलब्ध','GPS coverage'),percent(report.gpsRecorded,report.totalServices)],
    [tr('स्वीकृत भत्ता','Approved allowance'),'रु. '+report.approvedNpr.toFixed(2)]
   ].map(([label,val])=><article className="kpi" key={String(label)}><small>{label}</small><strong>{val}</strong></article>)}
  </div>
  <h3>{tr('प्राविधिक अनुरोध तथा स्थान प्रमाणीकरण सारांश','Technician calls & location verification')}</h3>
  <div className="kpi-grid">
   {[
    [tr('जम्मा अनुरोध','Total calls'),report.calls.totalCalls],
    [tr('घर क्षेत्रभित्र प्रमाणित','Verified within house area'),report.calls.verifiedWithinHouse],
    [tr('स्थान फरक / समस्या','Flagged / overrides'),report.calls.flaggedCompletions],
    [tr('Android OS प्रमाणित','Android OS verified'),report.calls.androidOsVerified],
    [tr('रोकिएका नक्कली GPS','Blocked mock GPS'),report.calls.blockedSpoofAlerts]
   ].map(([label,val])=><article className="kpi" key={String(label)}><small>{label}</small><strong>{val}</strong></article>)}
  </div>
  <h3>{t('breakdown')}</h3>
  {serviceTypes.map(k=><div className="summary-row" key={k}><span>{t(k)}</span><b>{report.byType[k]}</b></div>)}
  <h3>{tr('वडाअनुसार विवरण','Ward-wise summary')}</h3>
  <div className="table-scroll">
   <table>
    <thead><tr><th>{t('ward')}</th><th>{tr('सेवा','Services')}</th><th>{tr('किसान','Farmers')}</th><th>{t('approved')}</th><th>{t('pending')}</th><th>{t('rejected')}</th><th>GPS</th><th>{tr('भत्ता (रु.)','Allowance (NPR)')}</th></tr></thead>
    <tbody>{report.byWard.map(g=><tr key={g.ward}><td>{g.ward}</td><td>{g.services}</td><td>{g.distinctFarmers}</td><td>{g.approved}</td><td>{g.pending}</td><td>{g.rejected}</td><td>{g.gpsRecorded}</td><td>{g.approvedNpr.toFixed(2)}</td></tr>)}</tbody>
   </table>
  </div>
  {report.byTechnician.length>0&&<>
   <h3>{tr('प्राविधिकअनुसार कार्यसम्पादन','Technician performance summary')}</h3>
   <div className="table-scroll">
    <table>
     <thead><tr><th>{t('technician')}</th><th>{tr('जम्मा','Total')}</th><th>{t('approved')}</th><th>{t('pending')}</th><th>{t('rejected')}</th><th>GPS</th><th>{tr('सम्पन्न अनुरोध','Calls done')}</th><th>{tr('स्थान फरक','Flagged')}</th><th>{tr('भत्ता (रु.)','Allowance')}</th></tr></thead>
     <tbody>{report.byTechnician.map(r=><tr key={r.user.id}><td>{displayName(r.user,lang)}</td><td>{r.total}</td><td>{r.approved}</td><td>{r.pending}</td><td>{r.rejected}</td><td>{r.gpsRecorded}</td><td>{r.callsCompleted}</td><td>{r.callsFlagged}</td><td>{r.approvedNpr.toFixed(2)}</td></tr>)}</tbody>
    </table>
   </div>
  </>}
  <p className="chart-caption">{tr('यी अभिलेखका वर्णनात्मक तथ्याङ्क हुन्। स्वीकृत भत्ताले ऐतिहासिक AI अभिलेख समावेश गर्दैन।','Descriptive counts from recorded services. Approved allowance excludes historical AI records.')}</p>
 </section>
}
