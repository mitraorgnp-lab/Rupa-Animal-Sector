import {Download} from 'lucide-react'
import {historyExportLines} from '../lib/historicalAi'
import {useApp} from './store'

export function HistoricalAiSummary(){
 const {state,lang}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const logs=state.logs.filter(l=>l.historical)
 const approved=logs.filter(l=>l.status==='approved')
 const wards=Array.from({length:7},(_,i)=>{const rows=approved.filter(l=>state.farmers.find(f=>f.id===l.farmerId)?.ward===i+1);return {ward:i+1,cow:rows.filter(l=>l.species==='cow').length,buffalo:rows.filter(l=>l.species==='buffalo').length}})
 const outcomes=['unknown','pregnant','not_pregnant','calved'] as const
 const labels={unknown:tr('थाहा छैन','Unknown'),pregnant:tr('गर्भ पुष्टि','Pregnancy confirmed'),not_pregnant:tr('गर्भ छैन भनी पुष्टि','Not pregnant confirmed'),calved:tr('ब्यायो','Calved')}
 function exportCsv(){const url=URL.createObjectURL(new Blob(['\uFEFF'+historyExportLines(logs).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='rupa-ai-history-all.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 return <section className="panel"><h2>{tr('ऐतिहासिक एआई तथ्याङ्क','Historical AI records')}</h2><p>{tr('जम्मा','Total')} · {logs.length} | {tr('स्वीकृत','Approved')} · {approved.length}</p>
 {outcomes.map(o=><div className="summary-row" key={o}><span>{labels[o]}</span><b>{approved.filter(l=>l.historical?.outcome===o).length}</b></div>)}
 <div className="table-scroll"><table><thead><tr><th>{tr('वडा','Ward')}</th><th>{tr('गाई','Cow')}</th><th>{tr('भैंसी','Buffalo')}</th></tr></thead><tbody>{wards.map(w=><tr key={w.ward}><td>{w.ward}</td><td>{w.cow}</td><td>{w.buffalo}</td></tr>)}</tbody></table></div>
 <p className="chart-caption">{tr('नतिजा संख्या स्वीकृत ऐतिहासिक अभिलेखको हो।','Outcome counts use approved historical records.')}</p>
 <button className="secondary" onClick={exportCsv}><Download size={18}/>{tr('ऐतिहासिक सीएसभी निर्यात','Export historical CSV')}</button></section>
}
