import {useMemo,useState} from 'react'
import {CalendarDays,Camera,Clock,Download,FileSpreadsheet,History,LogOut,MapPin,PhoneCall,RotateCcw,Search,UserPlus,Users,Wallet,X} from 'lucide-react'
import {useApp,displayName} from './store'
import {Heading,Status,Empty} from './common'
import {shortWardLabel,wardLabel,type Farmer,type ServiceType} from '../data/records'
import {rowsToCsvLines} from '../lib/bsExport'
import {animalDisplayLabel,buildFarmerAnimalHistory,getWardFarmersForTechnician,livestockDisplayEntries,totalLivestockHeadcount} from '../lib/farmerLivestock'
import {FarmerAnimalHistoryModal} from './FarmerAnimalHistoryModal'
import {VoiceDictationControl} from './VoiceDictationControl'
import {ServicePhoto} from './ServicePhoto'
import {compressImage,estimateDataUrlBytes,formatPhotoSizeKb} from '../lib/imageCompress'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {calculateSingleTechnicianBalance} from '../lib/payments'
import {sanitizeSheetRows} from '../lib/spreadsheetSafe'
import {buildTelHref,resubmitRejectedRequest} from '../lib/technicianRequests'
import {captureCurrentLocation,geolocationErrorMessage} from '../lib/geolocation'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import type {VerifiedGeoPoint} from '../lib/locationIntegrity'
import {
 buildTechnicianApprovedExport,
 collectTechnicianLogs,
 getTechnicianLogRetentionWindow,
 isWithinTechnicianLogRetention
} from '../lib/technicianRetention'
import {ProfileAvatar} from './ProfileAvatar'
import {AiDateSummary} from './AiDateSummary'
import {FarmerApplications} from './FarmerApplications'
import {RegisterAccountForm} from './RegisterAccountForm'
import {TechnicianOverview} from './TechnicianOverview'
import {useLocalToday} from './useLocalToday'

type Page='home'|'logs'|'register'|'profile'

function downloadCsv(filename:string,lines:string[]){
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export function FieldScreen({page,onLogout,install,onNavigate}:{page:Page;onLogout:()=>void;install:()=>Promise<void>;onNavigate?:(p:Page)=>void}){
 const {state,setState,t,lang,activeUserId,notify}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const today=useLocalToday()
 const [filter,setFilter]=useState<'all'|'pending'|'approved'|'rejected'>('all')
 const [logDateFilter,setLogDateFilter]=useState('')
 const [logTypeFilter,setLogTypeFilter]=useState<'all'|ServiceType>('all')
 const [selectedMonthSlug,setSelectedMonthSlug]=useState<string>('')
 const [exporting,setExporting]=useState(false)
 const [farmerSearch,setFarmerSearch]=useState('')
 const [farmerWardFilter,setFarmerWardFilter]=useState<'all'|number>('all')
 const [logSearch,setLogSearch]=useState('')
 const [historyModal,setHistoryModal]=useState<{farmer:Farmer;tag?:string}|null>(null)
 const [resubmitId,setResubmitId]=useState<string|null>(null)
 const [resubmitNote,setResubmitNote]=useState('')
 const [resubmitPhoto,setResubmitPhoto]=useState('')
 const [resubmitPhotoBusy,setResubmitPhotoBusy]=useState(false)
 const [resubmitPoint,setResubmitPoint]=useState<VerifiedGeoPoint|null>(null)
 const [resubmitGpsBusy,setResubmitGpsBusy]=useState(false)
 const [resubmitError,setResubmitError]=useState('')

 function startResubmit(log:typeof allOwnLogs[number]){
  const matchedReq=log.requestId?(state.technicianRequests||[]).find(r=>r.id===log.requestId):undefined
  setResubmitId(log.id)
  setResubmitNote(matchedReq?.completionProblemNote||log.notes||'')
  setResubmitPhoto('')
  setResubmitPoint(null)
  setResubmitError('')
 }

 async function handlePickResubmitPhoto(file:File){
  setResubmitPhotoBusy(true)
  setResubmitError('')
  try{
   setResubmitPhoto(await compressImage(file))
  }catch{
   setResubmitError(tr(
    'तस्बिर कम्प्रेस गर्न सकिएन। कृपया अर्को स्पष्ट तस्बिर लिनुहोस्।',
    'Could not compress photo. Please try another clearer photo.'
   ))
  }finally{
   setResubmitPhotoBusy(false)
  }
 }

 async function captureResubmitGps(){
  if(resubmitGpsBusy)return
  setResubmitGpsBusy(true)
  setResubmitError('')
  try{
   const res=await captureCurrentLocation()
   if(!res.ok){
    setResubmitError(geolocationErrorMessage(res.reason,lang))
    return
   }
   setResubmitPoint(res.point)
  }finally{
   setResubmitGpsBusy(false)
  }
 }

 function submitResubmit(log:typeof allOwnLogs[number]){
  const trimmed=resubmitNote.trim()
  if(!trimmed){
   setResubmitError(tr('पुनः पठाउनुअघि आवश्यक विवरण वा टिपोट लेख्नुहोस्।','Please enter the updated note or required details before resubmitting.'))
   return
  }
  const nowIso=new Date().toISOString()
  const matchedReq=log.requestId?(state.technicianRequests||[]).find(r=>r.id===log.requestId):undefined
  if(matchedReq){
   const nextPhoto=resubmitPhoto.trim()||matchedReq.completionPhoto||log.photo||''
   if(!nextPhoto){
    setResubmitError(tr(
     'पुनः पठाउनुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
     'Please attach 1 combined proof photo showing the farmer, citizenship, and treated animal before resubmitting.'
    ))
    return
   }
   const result=resubmitRejectedRequest(matchedReq,activeUserId,resubmitPoint,nowIso,{
    problemNote:trimmed,
    ...(nextPhoto?{completionPhoto:nextPhoto}:{}),
    ...(resubmitPoint?{integrity:resubmitPoint.integrity}:{}),
    priorCompletions:state.technicianRequests||[]
   })
   if(!result.ok){
    setResubmitError(result.reason==='mock_location_detected'
     ?tr('नक्कली जीपीएस भेटियो। कृपया वास्तविक जीपीएस प्रयोग गर्नुहोस्।','Mock GPS detected. Please use a real GPS reading.')
     :tr('पुनः पठाउन सकिएन। विवरण जाँच गरी पुनः प्रयास गर्नुहोस्।','Could not resubmit. Check the details and try again.'))
    return
   }
   setState(s=>({
    ...s,
    technicianRequests:(s.technicianRequests||[]).map(r=>r.id===matchedReq.id?result.request:r),
    logs:s.logs.map(item=>item.id===log.id||item.requestId===matchedReq.id
     ?{
       ...item,
       status:'pending' as const,
       previousRejectionReason:(item.reason||matchedReq.adminReviewNote||'').trim()||item.previousRejectionReason,
       previousNote:(item.locationVerification?.problemNote||matchedReq.completionProblemNote||item.notes||'').trim()||item.previousNote,
       resubmittedAt:nowIso,
       reason:'',
       notes:trimmed,
       ...(nextPhoto?{photo:nextPhoto}:{}),
       ...(item.locationVerification?{locationVerification:{...item.locationVerification,problemNote:trimmed}}:{}),
       ...(resubmitPoint?{lat:resubmitPoint.lat,lng:resubmitPoint.lng,accuracy:resubmitPoint.accuracy,checkedOutAt:nowIso}:{})
      }
     :item)
   }))
  }else{
   const nextPhoto=resubmitPhoto.trim()||log.photo||''
   if(!nextPhoto){
    setResubmitError(tr(
     'पुनः पठाउनुअघि किसान, नागरिकता र पशुसँगै देखिने १ वटा तस्बिर अनिवार्य रूपमा लिनुहोस्।',
     'Please attach 1 combined proof photo showing the farmer, citizenship, and treated animal before resubmitting.'
    ))
    return
   }
   setState(s=>({
    ...s,
    logs:s.logs.map(item=>item.id===log.id
     ?{
       ...item,
       status:'pending' as const,
       previousRejectionReason:(item.reason||'').trim()||item.previousRejectionReason,
       previousNote:(item.locationVerification?.problemNote||item.notes||'').trim()||item.previousNote,
       resubmittedAt:nowIso,
       reason:'',
       notes:trimmed,
       ...(nextPhoto?{photo:nextPhoto}:{}),
       ...(item.locationVerification?{locationVerification:{...item.locationVerification,problemNote:trimmed}}:{}),
       ...(resubmitPoint?{lat:resubmitPoint.lat,lng:resubmitPoint.lng,accuracy:resubmitPoint.accuracy,checkedOutAt:nowIso}:{})
      }
     :item)
   }))
  }
  broadcastWorkspaceUpdate('state')
  setResubmitId(null)
  setResubmitNote('')
  setResubmitPhoto('')
  setResubmitPoint(null)
  setResubmitError('')
  notify(tr('अनुरोध पुनः समीक्षाको लागि प्रशासनमा पठाइयो।','Re-submitted for admin review.'))
 }

 const openLogsWith=(nextStatus?:'all'|'pending'|'approved'|'rejected',dateFilter?:string,typeFilter?:'all'|ServiceType)=>{
  setFilter(nextStatus??'all')
  setLogDateFilter(dateFilter??'')
  setLogTypeFilter(typeFilter??'all')
  onNavigate?.('logs')
 }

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
   `${approvedExport.range.labelNe} को सम्पन्न स्वीकृत सीएसभी निर्यात भयो।`,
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
  const lq=logSearch.trim().toLowerCase()
  const filtered=own.filter(l=>{
   if(filter!=='all'&&l.status!==filter)return false
   if(logDateFilter&&l.date!==logDateFilter)return false
   if(logTypeFilter!=='all'&&l.type!==logTypeFilter)return false
   if(!lq)return true
   const f=state.farmers.find(x=>x.id===l.farmerId)
   return [f?.name,f?.nameNe,l.animalTag,t(l.type),l.notes,l.symptoms,l.medicine,l.vaccine]
    .some(v=>String(v||'').toLowerCase().includes(lq))
  })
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
       <Download size={16}/> {exporting?tr('निर्यात हुँदैछ…','Exporting…'):tr('स्वीकृत एक्सेल','Export Excel (.xlsx)')}
      </button>
      <button type="button" className="secondary compact" disabled={!approvedExport.totalCount} onClick={exportApprovedCsv}>
       <FileSpreadsheet size={16}/> {tr('सीएसभी','CSV')}
      </button>
     </div>
    </div>
   </section>

   <div className="chips">
    {(['all','pending','approved','rejected'] as const).map(k=><button key={k} className={filter===k?'chip chosen':'chip'} onClick={()=>setFilter(k)}>{t(k)} ({counts[k]})</button>)}
   </div>
   <label className="ward-farmer-search" style={{marginBottom:'.65rem'}}>
    <Search size={16}/>
    <input
     type="search"
     value={logSearch}
     onChange={e=>setLogSearch(e.target.value)}
     placeholder={tr('किसान, पशु ट्याग, सेवा वा टिपोट खोज्नुहोस्','Search farmer, animal tag, service or notes')}
    />
   </label>
   {(logDateFilter||logTypeFilter!=='all')&&<div className="tech-filter-banner" role="status">
    <span>
     {tr('फिल्टर सक्रिय: ','Active filter: ')}
     {logDateFilter?<strong>{formatBilingualDate(logDateFilter,lang)}</strong>:null}
     {logDateFilter&&logTypeFilter!=='all'?' · ':''}
     {logTypeFilter!=='all'?<strong>{t(logTypeFilter)}</strong>:null}
    </span>
    <button type="button" className="secondary compact" onClick={()=>{setLogDateFilter('');setLogTypeFilter('all')}}>
     <X size={14}/> {tr('फिल्टर हटाउनुहोस्','Clear filter')}
    </button>
   </div>}
   <div className="log-list">
    {filtered.map(l=><article className="log-card" key={l.id}>
     <div className="row-between">
      <span className="eyebrow">{t(l.type)}</span>
      <Status status={l.status}/>
     </div>
     <h3>{farmerName(l.farmerId)}</h3>
     <p><CalendarDays size={16}/> {formatBilingualDate(l.date,lang)}{l.animalTag?` · ${l.animalTag}`:''}</p>
     {l.status==='approved'&&!l.historical&&typeof l.rate==='number'&&Number.isFinite(l.rate)&&<span className="log-earning-badge">{tr('कमाई','Earning')}: {tr('रु.','NPR')} {l.rate.toFixed(2)}</span>}
     {l.notes&&<p>{l.notes}</p>}
     <AiDateSummary log={l} lang={lang}/>
     {l.status==='rejected'&&<>
      <p className="reason">{l.reason||tr('प्रशासनबाट अस्वीकृत — आवश्यक विवरण सुधार गरी पुनः पठाउनुहोस्।','Rejected by admin — update the required details and resubmit.')}</p>
      {resubmitId===l.id?<div className="tick-complete-area">
       <div className="completion-note-field">
        <div className="note-field-head">
         <label htmlFor={`field-resubmit-note-${l.id}`}>{tr('सुधारिएको विवरण / टिपोट (अनिवार्य)','Updated details / technician note (required)')}</label>
         <VoiceDictationControl
          lang={lang}
          value={resubmitNote}
          onChange={nextVal=>{setResubmitNote(nextVal);if(nextVal.trim()&&resubmitError)setResubmitError('')}}
         />
        </div>
        <textarea
         id={`field-resubmit-note-${l.id}`}
         rows={2}
         value={resubmitNote}
         onChange={e=>{setResubmitNote(e.target.value);if(resubmitError)setResubmitError('')}}
         placeholder={tr('प्रशासनले मागेको आवश्यक विवरण वा सुधारिएको जानकारी लेख्नुहोस्','Enter the required correction, service details, or explanation')}
        />
       </div>
       <div className="completion-photo-box">
        <div className="completion-photo-head">
         <strong><Camera size={14}/> {tr('प्रमाण तस्बिर (किसान, नागरिकता र पशु)','Proof photo (farmer, citizenship & animal)')}</strong>
         {resubmitPhoto.startsWith('data:image/')&&<span className="photo-size-pill">{formatPhotoSizeKb(estimateDataUrlBytes(resubmitPhoto),lang)} · {tr('वेबपी','WebP')}</span>}
        </div>
        <div className="inline-actions" style={{margin:0}}>
         <label className="secondary compact file-button">
          <Camera size={14}/> {resubmitPhotoBusy?tr('कम्प्रेस हुँदैछ…','Compressing…'):(resubmitPhoto||l.photo)?tr('नयाँ तस्बिर लिनुहोस्','Retake photo'):tr('तस्बिर थप्नुहोस्','Add proof photo')}
          <input
           type="file"
           accept="image/*"
           capture="environment"
           disabled={resubmitPhotoBusy}
           onChange={e=>{const f=e.target.files?.[0];if(f)void handlePickResubmitPhoto(f);e.target.value=''}}
          />
         </label>
         {resubmitPhoto&&<button
          type="button"
          className="text-button"
          style={{marginLeft:0,display:'inline-flex',alignItems:'center',gap:'.2rem'}}
          onClick={()=>setResubmitPhoto('')}
         >
          <X size={13}/> {tr('रद्द','Clear')}
         </button>}
        </div>
        {(resubmitPhoto||l.photo)&&<div className="completion-photo-preview">
         <ServicePhoto value={resubmitPhoto||l.photo!}/>
        </div>}
       </div>
       <div className="inline-actions">
        <button type="button" className="secondary compact" disabled={resubmitGpsBusy} onClick={()=>void captureResubmitGps()}>
         <MapPin size={15}/> {resubmitGpsBusy?tr('जीपीएस लिइँदैछ…','Capturing GPS…'):resubmitPoint?tr(`नयाँ जीपीएस: ${resubmitPoint.lat.toFixed(4)}, ${resubmitPoint.lng.toFixed(4)}`,`Fresh GPS: ${resubmitPoint.lat.toFixed(4)}, ${resubmitPoint.lng.toFixed(4)}`):tr('नयाँ जीपीएस लिनुहोस् (ऐच्छिक)','Capture fresh GPS (optional)')}
        </button>
       </div>
       {resubmitError&&<p className="field-error" role="alert">{resubmitError}</p>}
       <div className="inline-actions">
        <button type="button" className="primary compact" disabled={resubmitPhotoBusy} onClick={()=>submitResubmit(l)}>
         <RotateCcw size={15}/> {tr('पुनः समीक्षाको लागि पठाउनुहोस्','Resubmit for admin review')}
        </button>
        <button type="button" className="secondary compact" onClick={()=>{setResubmitId(null);setResubmitPhoto('');setResubmitError('')}}>
         {t('cancel')}
        </button>
       </div>
      </div>:<div className="inline-actions">
       <button type="button" className="primary compact" onClick={()=>startResubmit(l)}>
        <RotateCcw size={15}/> {tr('सुधार गरी पुनः पठाउनुहोस्','Update & re-request')}
       </button>
      </div>}
     </>}
     {l.status!=='rejected'&&l.reason&&<p className="reason">{l.reason}</p>}
    </article>)}
    {!filtered.length&&<Empty/>}
   </div>
  </>
 }

 if(page==='register'){
  const assignedWards=(user?.wards||[]).filter(w=>w>=1&&w<=7).slice().sort((a,b)=>a-b)
  const wardFarmers=getWardFarmersForTechnician(user,state.farmers,state.users)
  const totalWardLivestock=wardFarmers.reduce((sum,f)=>sum+totalLivestockHeadcount(f),0)
  const q=farmerSearch.trim().toLowerCase()
  const filteredWardFarmers=wardFarmers.filter(f=>{
   if(farmerWardFilter!=='all'&&f.ward!==farmerWardFilter)return false
   if(!q)return true
   return [
    f.name,f.nameNe,f.phone,f.tole,`ward ${f.ward}`,String(f.ward),
    ...(f.animals||[]),
    ...((f.animalDetails||[]).flatMap(a=>[a.tag,a.species,a.breed||'']))
   ].some(v=>String(v||'').toLowerCase().includes(q))
  })

  return <div className="farmer-dashboard-stack">
   <Heading title="register"/>

   <FarmerApplications mode="technician"/>

   <section className="panel" id="tech-ward-farmers">
    <div className="row-between">
     <div>
      <h2><Users size={20}/> {tr('मेरा तोकिएका वडाका किसानहरू','Farmers under my assigned wards')} ({wardFarmers.length})</h2>
      <p className="chart-caption">
       {assignedWards.length
        ?tr(
          `वडा ${assignedWards.map(w=>toNepaliDigits(String(w))).join(', ')} का कुल ${toNepaliDigits(String(wardFarmers.length))} किसान (${toNepaliDigits(String(totalWardLivestock))} पशु)।`,
          `${wardFarmers.length} farmer${wardFarmers.length===1?'':'s'} across Ward ${assignedWards.join(', ')} (${totalWardLivestock} total livestock).`
        )
        :tr('अहिले कुनै वडा तोकिएको छैन।','No wards assigned yet.')}
      </p>
     </div>
     <button
      type="button"
      className="primary compact"
      onClick={()=>document.getElementById('tech-add-farmer-form')?.scrollIntoView({behavior:'smooth',block:'start'})}
     >
      <UserPlus size={15}/> {t('addFarmer')}
     </button>
    </div>

    {assignedWards.length>1&&<div className="chips" role="group" aria-label={tr('वडा फिल्टर','Filter by ward')}>
     <button
      type="button"
      className={farmerWardFilter==='all'?'chip chosen':'chip'}
      onClick={()=>setFarmerWardFilter('all')}
     >
      {t('all')} ({wardFarmers.length})
     </button>
     {assignedWards.map(w=>{
      const cnt=wardFarmers.filter(f=>f.ward===w).length
      return <button
       type="button"
       key={w}
       className={farmerWardFilter===w?'chip chosen':'chip'}
       onClick={()=>setFarmerWardFilter(w)}
      >
       {shortWardLabel(w,lang)} ({cnt})
      </button>
     })}
    </div>}

    {wardFarmers.length>0&&<label className="ward-farmer-search">
     <Search size={16}/>
     <input
      type="search"
      value={farmerSearch}
      onChange={e=>setFarmerSearch(e.target.value)}
      placeholder={tr('किसानको नाम, फोन, टोल वा पशु ट्याग खोज्नुहोस्','Search farmer, phone, tole or animal tag')}
     />
    </label>}

    {filteredWardFarmers.length>0?<div className="ward-farmer-list">
     {filteredWardFarmers.map(f=>{
      const tel=buildTelHref(f.phone)
      const displayLivestock=livestockDisplayEntries(f)
      const headcount=totalLivestockHeadcount(f)
      const history=buildFarmerAnimalHistory(f,state.logs,state.technicianRequests||[],state.users)
      return <article className="ward-farmer-card" key={f.id}>
       <div className="req-compact-head">
        <div className="req-farmer-identity">
         <b>{displayName(f,lang)}</b>
         <span className="ward-tech-badge ward-badge-soft"><MapPin size={11}/> {shortWardLabel(f.ward,lang)}{f.tole?` · ${f.tole}`:''}</span>
        </div>
        {tel&&<a className="call-action-pill" href={tel} aria-label={tr(`${displayName(f,lang)} लाई फोन गर्नुहोस्`,`Call ${displayName(f,lang)}`)}>
         <PhoneCall size={13}/> <span>{f.phone}</span>
        </a>}
       </div>
       <div className="ward-farmer-livestock">
        {displayLivestock.length>0?displayLivestock.map(item=><span className="livestock-mini-pill" key={item.key}>
         <img src={'/animals/'+item.species+'.svg'} alt="" aria-hidden="true"/>
         <span>{item.customName||animalDisplayLabel({species:item.species},lang)}: <b>{lang==='ne'?toNepaliDigits(String(item.count)):item.count}</b></span>
        </span>):<small className="chart-caption">
         {headcount>0
          ?tr(`${toNepaliDigits(String(headcount))} पशु दर्ता`,`${headcount} animal${headcount===1?'':'s'} recorded`)
          :tr('पशु संख्या थपिएको छैन','No livestock counts added yet')}
        </small>}
       </div>
       {history.animals.length>0&&<div className="ward-farmer-tag-list">
        {history.animals.map(animal=><button
         type="button"
         key={animal.tag}
         className="animal-tag-chip"
         onClick={()=>setHistoryModal({farmer:f,tag:animal.tag})}
        >
         {animal.tag}{animal.serviceCount>0?` (${lang==='ne'?toNepaliDigits(String(animal.serviceCount)):animal.serviceCount})`:''}
        </button>)}
       </div>}
       <div className="ward-farmer-footer">
        <small className="chart-caption" style={{margin:0}}>
         {history.allEntries.length>0
          ?tr(
            `${toNepaliDigits(String(history.allEntries.length))} अघिल्ला सेवा अभिलेख`,
            `${history.allEntries.length} past visit${history.allEntries.length===1?'':'s'} recorded`
           )
          :tr('अहिलेसम्म सेवा इतिहास छैन','No service history yet')}
        </small>
        <button
         type="button"
         className="secondary compact"
         onClick={()=>setHistoryModal({farmer:f})}
        >
         <History size={14}/> {tr('पशु र इतिहास','Animals & history')}
        </button>
       </div>
      </article>
     })}
    </div>:<Empty/>}
   </section>

   <section className="panel" id="tech-add-farmer-form">
    <h2><UserPlus size={20}/> {tr('नयाँ किसान खाता दर्ता गर्नुहोस् (वडा १–७)','Register a farmer account (any ward 1–7)')}</h2>
    <p className="chart-caption">
     {tr(
      'जुनसुकै वडाको किसानको पूरा विवरण, १० अङ्कको फोन नम्बर, ठेगाना, वडा र पासवर्डसहित खाता दर्ता गर्नुहोस्। किसानले तुरुन्त लगइन गर्न सक्नेछन्।',
      'Any technician can register a farmer account for any ward (1–7) with phone number, address, ward, and login password.'
     )}
    </p>
    <RegisterAccountForm role="farmer"/>
   </section>
   {historyModal&&<FarmerAnimalHistoryModal farmer={historyModal.farmer} initialTag={historyModal.tag} onClose={()=>setHistoryModal(null)}/>}
  </div>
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
     <button className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button>
    </div>
   </section>
   {paymentBalance&&<section className="panel">
    <h2><Wallet size={20}/> {tr('मेरो भुक्तानी विवरण र बाँकी रकम','My payment balance & history')}</h2>
    <div className="payment-balance-bar">
     <div className="balance-chip balance-remaining">
      <small>{tr('भुक्तानी बाँकी','Payment remaining')}</small>
      <strong>{tr('रु.','NPR')} {paymentBalance.remainingNpr.toFixed(2)}</strong>
     </div>
     {paymentBalance.pendingPayableNpr>0&&<div className="balance-chip">
      <small>{tr('तोकिएको (बाँकी)','To be paid')}</small>
      <strong>{tr('रु.','NPR')} {paymentBalance.pendingPayableNpr.toFixed(2)}</strong>
     </div>}
     <div className="balance-chip">
      <small>{tr('जम्मा स्वीकृत कमाई','Total earned')}</small>
      <strong>{tr('रु.','NPR')} {paymentBalance.totalEarnedNpr.toFixed(2)}</strong>
     </div>
     <div className="balance-chip balance-paid">
      <small>{tr('भुक्तानी प्राप्त','Total paid')}</small>
      <strong>{tr('रु.','NPR')} {paymentBalance.totalPaidNpr.toFixed(2)}</strong>
     </div>
    </div>
    {paymentBalance.lastPaidDate&&<p className="chart-caption">
     {tr('पछिल्लो भुक्तानी मिति','Last payment date')}: <b>{formatBilingualDate(paymentBalance.lastPaidDate,lang)}</b>
    </p>}
    {ownBatches.length>0?<div className="table-scroll">
     <table>
      <thead><tr><th>{tr('अवधि / विवरण','Period / details')}</th><th>{tr('भुक्तानी मिति','Payment date')}</th><th>{tr('जम्मा (रु.)','Total (NPR)')}</th><th>{tr('कैफियत','Remarks')}</th><th>{t('status')}</th></tr></thead>
      <tbody>{ownBatches.map(b=><tr key={b.id}>
       <td>{b.periodLabel}</td>
       <td>{b.paidDate?formatBilingualDate(b.paidDate,lang):'—'}</td>
       <td>{tr('रु.','NPR')} {Number(b.totalAmountNpr).toFixed(2)}</td>
       <td>{b.paymentNote||'—'}</td>
       <td><span className={'status '+(b.status==='paid'?'approved':'pending')}>{b.status==='paid'?tr('भुक्तानी भयो','Paid'):tr('भुक्तानी बाँकी','To be paid')}</span></td>
      </tr>)}</tbody>
     </table>
    </div>:<p className="chart-caption">{tr('अहिलेसम्म कुनै भुक्तानी अभिलेख छैन।','No payment records recorded yet.')}</p>}
   </section>}
  </>
 }

 return <TechnicianOverview
  user={user}
  ownLogs={own}
  paymentBalance={paymentBalance}
  onOpenLogs={openLogsWith}
  onNavigate={onNavigate}
 />
}
