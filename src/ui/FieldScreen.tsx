import {useMemo,useState} from 'react'
import {Award,CalendarDays,CheckCircle,Clock,Download,FileSpreadsheet,LogOut,MapPin,Wallet} from 'lucide-react'
import {useApp,displayName} from './store'
import {Heading,Status,Empty} from './common'
import {wardLabel} from '../data/records'
import {rowsToCsvLines} from '../lib/bsExport'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {calculateSingleTechnicianBalance} from '../lib/payments'
import {sanitizeSheetRows} from '../lib/spreadsheetSafe'
import {
 buildTechnicianApprovedExport,
 collectTechnicianLogs,
 getTechnicianLogRetentionWindow,
 isWithinTechnicianLogRetention
} from '../lib/technicianRetention'
import {AnimatedNumber} from './AnimatedNumber'
import {ProfileAvatar} from './ProfileAvatar'
import {AiDateSummary} from './AiDateSummary'
import {ProbableHistoryPanel} from './ProbableHistoryPanel'
import {TechnicianCallsQueue} from './TechnicianCallPanel'
import {RegisterAccountForm} from './RegisterAccountForm'
import {useLocalToday} from './useLocalToday'

type Page='home'|'logs'|'register'|'profile'

function downloadCsv(filename:string,lines:string[]){
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export function FieldScreen({page,onLogout,install}:{page:Page;onLogout:()=>void;install:()=>Promise<void>}){
 const {state,t,lang,activeUserId,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=useLocalToday()
 const [filter,setFilter]=useState<'all'|'pending'|'approved'|'rejected'>('all')
 const [selectedMonthSlug,setSelectedMonthSlug]=useState<string>('')
 const [exporting,setExporting]=useState(false)

 const user=state.users.find(u=>u.id===activeUserId)
 const retention=useMemo(()=>getTechnicianLogRetentionWindow(today),[today])
 const allOwnLogs=useMemo(
  ()=>collectTechnicianLogs(state.logs,state.technicianRequests,activeUserId,state.rates),
  [state.logs,state.technicianRequests,activeUserId,state.rates]
 )
 // Pending, approved, and rejected logs stay for the BS month + 5 days of next BS month (~35 days)
 // before flushing automatically on BS day 6 at 12:00 AM.
 const own=useMemo(
  ()=>allOwnLogs.filter(l=>isWithinTechnicianLogRetention(l.date,today)),
  [allOwnLogs,today]
 )
 const selectedMonth=retention.exportableMonths.find(m=>m.slug===selectedMonthSlug)||retention.exportableMonths[0]
 const approvedExport=useMemo(()=>buildTechnicianApprovedExport({
  logs:own,
  farmers:state.farmers,
  technician:user,
  bsYear:selectedMonth.bsYear,
  bsMonth:selectedMonth.bsMonth,
  lang
 }),[own,state.farmers,user,selectedMonth.bsYear,selectedMonth.bsMonth,lang])

 const ownBatches=(state.paymentBatches||[]).filter(b=>b.technicianId===activeUserId).slice().sort((a,b)=>(b.paidDate||b.generatedAt).localeCompare(a.paidDate||a.generatedAt))
 const paymentBalance=useMemo(
  ()=>user?calculateSingleTechnicianBalance(user,allOwnLogs,state.paymentBatches||[]):null,
  [user,allOwnLogs,state.paymentBatches]
 )
 const farmerName=(key:string)=>displayName(state.farmers.find(f=>f.id===key),lang)

 async function exportApprovedExcel(){
  if(exporting)return
  setExporting(true)
  try{
   const XLSX=await import('xlsx')
   const book=XLSX.utils.book_new()
   const ne=lang==='ne'
   const emptyRow=(msgNe:string,msgEn:string)=>[{[ne?'जानकारी':'Info']:ne?msgNe:msgEn}]
   const approvedSheet=XLSX.utils.json_to_sheet(
    sanitizeSheetRows(approvedExport.approvedRows.length
     ?approvedExport.approvedRows
     :emptyRow('यस महिनामा स्वीकृत सेवा छैन','No completed approved services in this BS month'))
   )
   const summarySheet=XLSX.utils.json_to_sheet(sanitizeSheetRows(approvedExport.summaryRows))
   XLSX.utils.book_append_sheet(book,approvedSheet,ne?'स्वीकृत सेवा सूची':'Approved Services')
   XLSX.utils.book_append_sheet(book,summarySheet,ne?'सारांश':'Summary')
   XLSX.writeFile(book,`rupa-approved-${approvedExport.range.slug}-${lang}.xlsx`)
   notify(tr(
    `${approvedExport.range.labelNe} को सम्पन्न स्वीकृत सूची एक्सेल निर्यात भयो।`,
    `Exported completed approved sheet for ${approvedExport.range.labelEn}.`
   ))
  }catch{
   notify(t('error'))
  }finally{
   setExporting(false)
  }
 }

 function exportApprovedCsv(){
  const lines=rowsToCsvLines(approvedExport.approvedRows.length?approvedExport.approvedRows:approvedExport.summaryRows)
  downloadCsv(`rupa-approved-${approvedExport.range.slug}-${lang}.csv`,lines)
  notify(tr(
   `${approvedExport.range.labelNe} को सम्पन्न स्वीकृत CSV निर्यात भयो।`,
   `Exported completed approved CSV for ${approvedExport.range.labelEn}.`
  ))
 }

 if(page==='logs'){
  const pendingCount=own.filter(l=>l.status==='pending').length
  const approvedCount=own.filter(l=>l.status==='approved').length
  const rejectedCount=own.filter(l=>l.status==='rejected').length
  const counts:Record<'all'|'pending'|'approved'|'rejected',number>={
   all:own.length,
   pending:pendingCount,
   approved:approvedCount,
   rejected:rejectedCount
  }
  const filtered=own.filter(l=>filter==='all'||l.status===filter)
  const flushDateText=lang==='ne'?toNepaliDigits(retention.nextFlushBs):retention.nextFlushBs

  return <>
   <Heading title="logs"/>
   <section className="panel tech-export-card">
    <div className="row-between">
     <div>
      <small className="eyebrow"><CalendarDays size={13}/> {tr('वि.सं. स्वीकृत सूची निर्यात','BS Approved List Export')}</small>
      <h2>{tr('सम्पन्न स्वीकृत सूची डाउनलोड गर्नुहोस्','Export completed approved sheet')}</h2>
     </div>
     {retention.inGraceWindow&&<span className="tech-grace-pill">
      <Clock size={14}/> {tr(
       `निर्यात अवधि · ${toNepaliDigits(String(retention.graceDaysRemaining))} दिन बाँकी`,
       `Export window · ${retention.graceDaysRemaining} day${retention.graceDaysRemaining>1?'s':''} left`
      )}
     </span>}
    </div>
    <p className="chart-caption">
     {retention.inGraceWindow
      ?tr(
       `गत महिना (${retention.previousMonth.labelNe}) का अभिलेख वि.सं. ${flushDateText} (नयाँ महिनाको ५ गतेसम्म) सम्म सुरक्षित रहन्छन् — त्यसअघि सम्पन्न स्वीकृत सूची निर्यात गर्नुहोस्।`,
       `${retention.previousMonth.labelEn} records remain until BS ${flushDateText} (first 5 days of the new BS month) so you can export your completed approved list.`
      )
      :tr(
       `विचाराधीन, स्वीकृत र अस्वीकृत अभिलेख ${retention.currentMonth.labelNe} भरि र अर्को वि.सं. महिनाको ५ गतेसम्म (वि.सं. ${flushDateText} मा खाली हुनुअघि, करिब ३५ दिन) सुरक्षित रहन्छन्।`,
       `Pending, approved, and rejected logs for ${retention.currentMonth.labelEn} remain through day 5 of the next BS month (~35 days, flushing on BS ${flushDateText}).`
      )}
    </p>

    {retention.exportableMonths.length>1&&<div className="chips" role="group" aria-label={tr('निर्यात महिना छान्नुहोस्','Choose BS month to export')}>
     {retention.exportableMonths.map((m,idx)=>{
      const chosen=m.slug===selectedMonth.slug
      const prefix=idx===0?tr('गत महिना','Last month'):tr('यो महिना','This month')
      return <button
       type="button"
       key={m.slug}
       className={chosen?'chip chosen':'chip'}
       onClick={()=>setSelectedMonthSlug(m.slug)}
      >{prefix} · {lang==='ne'?m.labelNe:m.labelEn}</button>
     })}
    </div>}

    <div className="tech-export-meta">
     <span>
      <strong>{lang==='ne'?approvedExport.range.labelNe:approvedExport.range.labelEn}</strong>
      {' · '}
      {tr(
       `${toNepaliDigits(String(approvedExport.totalCount))} स्वीकृत · रु. ${approvedExport.totalNpr.toFixed(2)}`,
       `${approvedExport.totalCount} approved · NPR ${approvedExport.totalNpr.toFixed(2)}`
      )}
     </span>
     <div className="inline-actions">
      <button type="button" className="primary compact" disabled={exporting||!approvedExport.totalCount} onClick={()=>void exportApprovedExcel()}>
       <Download size={16}/> {exporting?tr('निर्यात हुँदैछ…','Exporting…'):tr('स्वीकृत एक्सेल (.xlsx)','Export Excel (.xlsx)')}
      </button>
      <button type="button" className="secondary compact" disabled={!approvedExport.totalCount} onClick={exportApprovedCsv}>
       <FileSpreadsheet size={16}/> CSV
      </button>
     </div>
    </div>
   </section>

   <div className="chips">
    {(['all','pending','approved','rejected'] as const).map(k=><button key={k} className={filter===k?'chip chosen':'chip'} onClick={()=>setFilter(k)}>{t(k)} ({counts[k]})</button>)}
   </div>
   <div className="log-list">
    {filtered.map(l=><article className="log-card" key={l.id}>
     <div className="row-between">
      <span className="eyebrow">{t(l.type)}</span>
      <Status status={l.status}/>
     </div>
     <h3>{farmerName(l.farmerId)}</h3>
     <p><CalendarDays size={16}/> {formatBilingualDate(l.date,lang)}{l.animalTag?` · ${l.animalTag}`:''}</p>
     {l.notes&&<p>{l.notes}</p>}
     <AiDateSummary log={l} lang={lang}/>
     {l.reason&&<p className="reason">{l.reason}</p>}
    </article>)}
    {!filtered.length&&<Empty/>}
   </div>
  </>
 }

 if(page==='register'){
  return <>
   <Heading title="register"/>
   <section className="panel">
    <h2>{tr('नयाँ किसान खाता दर्ता गर्नुहोस् (वडा १–७)','Register a farmer account (any ward 1–7)')}</h2>
    <p className="chart-caption">
     {tr(
      'जुनसुकै वडाको किसानको पूरा विवरण, १० अङ्कको फोन नम्बर, ठेगाना, वडा र पासवर्डसहित खाता दर्ता गर्नुहोस्। किसानले तुरुन्त लगइन गर्न सक्नेछन्।',
      'Any technician can register a farmer account for any ward (1–7) with phone number, address, ward, and login password.'
     )}
    </p>
    <RegisterAccountForm role="farmer"/>
   </section>
  </>
 }

 if(page==='profile'){
  return <>
   <Heading title="profile"/>
   <section className="panel profile-panel">
    <ProfileAvatar role={user?.role||'technician'} size={84}/>
    <h2>{displayName(user,lang)}</h2>
    <p>{t('wards')} · {user?.wards.map(w=>wardLabel(w,lang)).join(', ')||'—'}</p>
    {user?.phone&&<p>{t('phone')} · {user.phone}</p>}
    {user?.email&&<p>{user.email}</p>}
    <p><b>{t('license')}</b> · {user?.licenseNumber||t('licenseMissing')}</p>
    <div className="inline-actions">
     <button className="secondary" onClick={()=>void install()}><Download size={18}/>{t('install')}</button>
     <button className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button>
    </div>
   </section>
   {paymentBalance&&<section className="panel">
    <h2><Wallet size={20}/> {tr('मेरो भुक्तानी विवरण र बाँकी रकम','My payment balance & history')}</h2>
    <div className="payment-balance-bar">
     <div className="balance-chip balance-remaining">
      <small>{tr('भुक्तानी बाँकी','Payment remaining')}</small>
      <strong>रु. {paymentBalance.remainingNpr.toFixed(2)}</strong>
     </div>
     <div className="balance-chip">
      <small>{tr('जम्मा स्वीकृत कमाई','Total earned')}</small>
      <strong>रु. {paymentBalance.totalEarnedNpr.toFixed(2)}</strong>
     </div>
     <div className="balance-chip balance-paid">
      <small>{tr('भुक्तानी प्राप्त','Total paid')}</small>
      <strong>रु. {paymentBalance.totalPaidNpr.toFixed(2)}</strong>
     </div>
    </div>
    {paymentBalance.lastPaidDate&&<p className="chart-caption">
     {tr('पछिल्लो भुक्तानी मिति','Last payment date')}: <b>{formatBilingualDate(paymentBalance.lastPaidDate,lang)}</b>
    </p>}
    {ownBatches.length>0?<div className="table-scroll">
     <table>
      <thead><tr><th>{tr('अवधि / विवरण','Period / details')}</th><th>{tr('भुक्तानी मिति','Payment date')}</th><th>{t('total')} NPR</th><th>{tr('कैफियत','Remarks')}</th><th>{t('status')}</th></tr></thead>
      <tbody>{ownBatches.map(b=><tr key={b.id}>
       <td>{b.periodLabel}</td>
       <td>{b.paidDate?formatBilingualDate(b.paidDate,lang):'—'}</td>
       <td>रु. {Number(b.totalAmountNpr).toFixed(2)}</td>
       <td>{b.paymentNote||'—'}</td>
       <td><span className={'status '+(b.status==='paid'?'approved':'pending')}>{b.status==='paid'?tr('भुक्तानी भयो','Paid'):tr('मस्यौदा','Draft')}</span></td>
      </tr>)}</tbody>
     </table>
    </div>:<p className="chart-caption">{tr('अहिलेसम्म कुनै भुक्तानी अभिलेख छैन।','No payment records recorded yet.')}</p>}
   </section>}
  </>
 }

 const kpis=[
  {label:t('visits'),value:own.filter(l=>l.date===today).length,Icon:CalendarDays,tone:'kpi-sky'},
  {label:t('pending'),value:own.filter(l=>l.status==='pending').length,Icon:Clock,tone:'kpi-amber'},
  {label:t('approved'),value:own.filter(l=>l.status==='approved').length,Icon:CheckCircle,tone:'kpi-meadow'},
  {label:tr('भुक्तानी बाँकी','Payment remaining'),value:'रु. '+(paymentBalance?paymentBalance.remainingNpr.toFixed(2):'0.00'),Icon:Wallet,tone:'kpi-gold'}
 ] as const

 return <>
  <section className="role-banner tech-banner admin-strap">
   <div className="strap-row">
    <div>
     <h1>{t('welcome')} · {displayName(user,lang)}</h1>
     <p className="strap-sub">{tr('मैदानी प्राविधिक कार्यक्षेत्र · स्वीकार र सम्पन्न','Field Technician Workspace · Accept & Completed')}</p>
    </div>
    <div className="role-meta-pills">
     <span><CalendarDays size={14}/> {formatBilingualDate(today,lang)}</span>
     {user?.wards?.length?<span><MapPin size={14}/> {user.wards.map(w=>wardLabel(w,lang)).join(' · ')}</span>:null}
     {user?.licenseNumber&&<span><Award size={14}/> {user.licenseNumber}</span>}
    </div>
   </div>
  </section>

  <TechnicianCallsQueue mode="technician"/>
  <ProbableHistoryPanel mode="technician"/>
  <div className="kpi-grid">{kpis.map(({label,value,Icon,tone})=><article className={'kpi '+tone} key={label}><Icon size={22}/><small>{label}</small><strong>{typeof value==='number'?<AnimatedNumber value={value}/>:value}</strong></article>)}</div>
  {paymentBalance&&<section className="panel">
   <div className="row-between">
    <h2><Wallet size={19}/> {tr('भुक्तानी बाँकी सारांश','Payment remaining summary')}</h2>
    {paymentBalance.lastPaidDate&&<small>{tr('पछिल्लो भुक्तानी','Last paid')}: <b>{formatBilingualDate(paymentBalance.lastPaidDate,lang)}</b></small>}
   </div>
   <div className="payment-balance-bar">
    <div className="balance-chip balance-remaining">
     <small>{tr('भुक्तानी बाँकी','Payment remaining')}</small>
     <strong>रु. {paymentBalance.remainingNpr.toFixed(2)}</strong>
    </div>
    <div className="balance-chip">
     <small>{tr('जम्मा स्वीकृत कमाई','Total earned')}</small>
     <strong>रु. {paymentBalance.totalEarnedNpr.toFixed(2)}</strong>
    </div>
    <div className="balance-chip balance-paid">
     <small>{tr('भुक्तानी प्राप्त','Total paid')}</small>
     <strong>रु. {paymentBalance.totalPaidNpr.toFixed(2)}</strong>
    </div>
   </div>
  </section>}
 </>
}
