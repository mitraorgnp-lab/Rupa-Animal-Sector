import {useState} from 'react'
import {FileSpreadsheet} from 'lucide-react'
import {useApp} from './store'
import {localDate,serviceTypes,type Log} from '../data/mockData'
export function ServiceAnalytics(){
 const {state,t,lang}=useApp()
 const today=localDate()
 const [from,setFrom]=useState(today.slice(0,7)+'-01'),[to,setTo]=useState(today),[ward,setWard]=useState('all')
 const farmerWard=new Map(state.farmers.map(f=>[f.id,f.ward]))
 const logs=state.logs.filter(l=>l.date>=from&&l.date<=to&&(ward==='all'||farmerWard.get(l.farmerId)===Number(ward)))
 const approved=logs.filter(l=>l.status==='approved').length
 const located=logs.filter(l=>l.lat!==null&&l.lng!==null).length
 const farmers=new Set(logs.map(l=>l.farmerId)).size
 const groups=Array.from({length:7},(_,i)=>{const rows=logs.filter(l=>farmerWard.get(l.farmerId)===i+1);return {ward:i+1,services:rows.length,farmerCount:new Set(rows.map(l=>l.farmerId)).size,approved:rows.filter(l=>l.status==='approved').length,located:rows.filter(l=>l.lat!==null&&l.lng!==null).length}})
 const percent=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'—'
 const title=(ne:string,en:string)=>lang==='ne'?ne:en
 function exportCsv(){
  const csv=['ward,services,distinct_farmers,approved,gps_recorded',...groups.map(g=>[g.ward,g.services,g.farmerCount,g.approved,g.located].join(','))].join('\n')
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='rupa-ward-summary.csv';a.click();URL.revokeObjectURL(url)
 }
 return <section className="panel"><h2>{title('सेवा तथ्याङ्क विश्लेषण','Service analytics')}</h2>
 <div className="filter-grid"><label>{t('from')}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t('to')}<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label><label>{t('ward')}<select value={ward} onChange={e=>setWard(e.target.value)}><option value="all">{t('all')}</option>{groups.map(g=><option key={g.ward} value={g.ward}>{t('ward')} {g.ward}</option>)}</select></label></div>
 <div className="kpi-grid">{[[title('सेवा संख्या','Service records'),logs.length],[title('फरक किसान','Distinct farmers'),farmers],[title('स्वीकृत अंश','Approved share'),percent(approved,logs.length)],[title('GPS उपलब्ध','GPS coverage'),percent(located,logs.length)]].map(([label,n])=><article className="kpi" key={label}><small>{label}</small><strong>{n}</strong></article>)}</div>
 <p className="chart-caption">{title('स्वीकृत र GPS प्रतिशतको आधार छानिएका सबै सेवा अभिलेख हुन्।','Approval and GPS percentages use all selected service records as the denominator.')}</p>
 <h3>{t('breakdown')}</h3>{serviceTypes.map(k=><div className="summary-row" key={k}><span>{t(k)}</span><b>{logs.filter(l=>l.type===k).length}</b></div>)}
 <div className="table-scroll"><table><thead><tr><th>{t('ward')}</th><th>{title('सेवा','Services')}</th><th>{title('फरक किसान','Farmers')}</th><th>{t('approved')}</th><th>GPS</th></tr></thead><tbody>{groups.filter(g=>ward==='all'||g.ward===Number(ward)).map(g=><tr key={g.ward}><td>{g.ward}</td><td>{g.services}</td><td>{g.farmerCount}</td><td>{g.approved}</td><td>{g.located}</td></tr>)}</tbody></table></div>
 <button className="secondary" onClick={exportCsv}><FileSpreadsheet size={18}/>{title('सारांश CSV निर्यात','Export summary CSV')}</button>
 <p className="chart-caption">{title('यी अभिलेखका वर्णनात्मक तथ्याङ्क हुन्। जनसंख्या वा पशु संख्याको आधार बिना सेवा पहुँच दर निकाल्न मिल्दैन।','These are descriptive record counts. Coverage rates require independent farmer or animal population denominators.')}</p>
 </section>
}
