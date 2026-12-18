import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {useTranslation} from 'react-i18next'
import {LayoutDashboard,ClipboardList,Users,CalendarDays,Wallet,RefreshCw,Plus,MapPin} from 'lucide-react'
import {registerSW} from 'virtual:pwa-register'
import i18n from './i18n'
import {db,saveLocal} from './lib/db'
import {seedDemo} from './lib/demo'
import {syncNow,startSync} from './lib/syncEngine'
import {supabase} from './lib/supabase'
import {compressImage} from './lib/imageCompress'
import {exportExcel} from './lib/exportExcel'
import {MapPreview} from './components/MapPreview'
import {dueDate,type Farmer,type Animal,type Service,type Rate,type Species,type Status} from './types'
import './style.css'
registerSW({immediate:true})
const dateNow=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const uid=()=>crypto.randomUUID()
type Page='field'|'admin'|'registry'|'records'|'reminders'|'payments'|'rates'|'newEntry'
function App(){
 const {t}=useTranslation()
 const [page,setPage]=useState<Page>('field'),[online,setOnline]=useState(navigator.onLine)
 const [farmers,setFarmers]=useState<Farmer[]>([]),[animals,setAnimals]=useState<Animal[]>([]),[records,setRecords]=useState<Service[]>([]),[rates,setRates]=useState<Rate[]>([])
 const [queue,setQueue]=useState(0),[notice,setNotice]=useState(''),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[review,setReview]=useState<Service|null>(null),[remark,setRemark]=useState('')
 const [modal,setModal]=useState<'farmer'|'animal'|null>(null),[farmerId,setFarmerId]=useState(''),[animalId,setAnimalId]=useState(''),[gps,setGps]=useState<{lat:number;lng:number}|null>(null),[photo,setPhoto]=useState<string|null>(null),[month,setMonth]=useState(dateNow().slice(0,7)),[tech,setTech]=useState('all')
 const [pageNo,setPageNo]=useState(0)
 async function refresh(){const [f,a,r,s,q]=await Promise.all([db.farmers.toArray(),db.animals.toArray(),db.records.toArray(),db.rates.toArray(),db.sync_queue.count()]);setFarmers(f);setAnimals(a);setRecords(r.sort((x,y)=>y.created_at.localeCompare(x.created_at)));setRates(s);setQueue(q)}
 useEffect(()=>{void seedDemo().then(refresh);const stop=startSync();const change=()=>{setOnline(navigator.onLine);void refresh()};window.addEventListener('online',change);window.addEventListener('offline',change);const timer=setInterval(()=>void refresh(),5000);return()=>{stop();clearInterval(timer);window.removeEventListener('online',change);window.removeEventListener('offline',change)}},[])
 function go(p:Page){setPage(p);setSearch('');setFilter('all');setPageNo(0);setNotice('')}
 function notify(message:string){setNotice(message);setTimeout(()=>setNotice(''),4000)}
 const name=(id:string)=>{const f=farmers.find(x=>x.id===id);return f?(i18n.language==='ne'&&f.full_name_ne?f.full_name_ne:f.full_name):id}
 const speciesName=(s:Species)=>t(s)
 const currentTech='demo-tech-1'
 const own=records.filter(r=>r.technician_id===currentTech)
 const filtered=farmers.filter(f=>[f.full_name,f.full_name_ne,f.phone,String(f.ward_no),f.farmer_code].join(' ').toLowerCase().includes(search.toLowerCase()))
 const visible=(page==='admin'?records:own).filter(r=>(filter==='all'||r.status===filter)&&[name(r.farmer_id),r.semen_bull_id].join(' ').toLowerCase().includes(search.toLowerCase()))
 const payment=records.filter(r=>r.status==='approved'&&r.service_date.startsWith(month)&&(tech==='all'||r.technician_id===tech))
 const total=payment.reduce((n,r)=>n+r.applied_rate,0)
 async function saveEntry(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();const f=new FormData(e.currentTarget);const a=animals.find(x=>x.id===animalId);if(!a||!farmerId)return
  const date=String(f.get('date'));const rate=rates.filter(r=>r.species===a.species&&r.is_active&&r.effective_from<=date).sort((x,y)=>y.effective_from.localeCompare(x.effective_from))[0]
  if(!rate){notify(t('error'));return}
  const r:Service={id:uid(),farmer_id:farmerId,animal_id:a.id,technician_id:currentTech,semen_bull_id:String(f.get('bull')),species:a.species,breed:a.breed,service_date:date,pd_check_due_date:dueDate(date),gps_lat:gps?.lat??null,gps_lng:gps?.lng??null,photo_url:photo,status:'pending',admin_remarks:'',applied_rate:rate.rate_npr,synced_from_offline:!navigator.onLine,created_at:new Date().toISOString()}
  await saveLocal('ai_records',r);setGps(null);setPhoto(null);setAnimalId('');setFarmerId('');await refresh();go('records');notify(t('saved'))
 }
 async function saveRegistry(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();const f=new FormData(e.currentTarget)
  if(modal==='farmer'){
   const item:Farmer={id:uid(),farmer_code:String(f.get('code')),full_name:String(f.get('name')),full_name_ne:String(f.get('nameNe')),ward_no:Number(f.get('ward')),tole:String(f.get('tole')),phone:String(f.get('phone')),gps_lat:null,gps_lng:null}
   if(await db.farmers.where('farmer_code').equals(item.farmer_code).count()){notify(t('code')+' already exists');return}
   await saveLocal('farmers',item);setFarmerId(item.id);setAnimalId('')
  }else{
   const item:Animal={id:uid(),farmer_id:String(f.get('farmer')),tag_no:String(f.get('tag')),species:String(f.get('species')) as Species,breed:String(f.get('breed')),age_months:null}
   await saveLocal('animals',item);setFarmerId(item.farmer_id);setAnimalId(item.id)
  }
  setModal(null);await refresh();notify(t('saved'))
 }
 async function decide(status:Status){
  if(!review)return
  const updated={...review,status,admin_remarks:remark}
  await saveLocal('ai_records',updated);setReview(null);setRemark('');await refresh();notify(t('saved'))
 }
 function capture(){navigator.geolocation.getCurrentPosition(p=>{setGps({lat:p.coords.latitude,lng:p.coords.longitude});notify(t('capture')+' ±'+Math.round(p.coords.accuracy)+' m')},()=>notify(t('error')),{enableHighAccuracy:true,timeout:15000})}
 const nav:[Page,React.ReactNode][]=[['field',<LayoutDashboard/>],['newEntry',<Plus/>],['records',<ClipboardList/>],['reminders',<CalendarDays/>],['admin',<LayoutDashboard/>],['registry',<Users/>],['rates',<Users/>],['payments',<Wallet/>]]
 const cards=(items:[string,string|number][]) => <div className="cards">{items.map(([label,value])=><article key={label}><small>{label}</small><strong>{value}</strong></article>)}</div>
 const table=(rows:Service[])=> <div className="tablewrap"><table><thead><tr><th>{t('farmer')}</th><th>{t('species')}</th><th>{t('date')}</th><th>{t('status')}</th><th></th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{name(r.farmer_id)}</td><td>{speciesName(r.species)}</td><td>{r.service_date}</td><td><span className={'pill '+r.status}>{t(r.status)}</span>{r.status==='rejected'&&<p>{r.admin_remarks}</p>}</td><td><button className="secondary" onClick={()=>{setReview(r);setRemark(r.admin_remarks)}}>{t('review')}</button></td></tr>)}</tbody></table>{!rows.length&&<p>{t('empty')}</p>}</div>
 return <><header><div className="brand"><img src="/icon.svg" alt=""/><div><small>{t('municipality')}</small><h1>{t('title')}</h1></div></div><div className="tools"><span className={'connection '+(online?'up':'')}>{t(online?'online':'offline')}</span><button className="secondary" onClick={async()=>{if(!supabase){notify(t('syncUnavailable'));return}await syncNow();await refresh()}}><RefreshCw size={16}/> {queue} · {t('sync')}</button><button onClick={()=>{const lang=i18n.language==='ne'?'en':'ne';localStorage.setItem('language',lang);void i18n.changeLanguage(lang)}}>{i18n.language==='ne'?'English':'नेपाली'}</button></div></header>
 <div className="shell"><aside><small>{t('demo')}</small>{nav.map(([p,icon])=><button key={p} className={page===p?'active':''} onClick={()=>go(p)}>{icon}{t(p)}</button>)}</aside><main>
 {notice&&<div role="status" className="notice">{notice}</div>}
 <div className="heading"><div><small>{t('municipality')}</small><h2>{t(page)}</h2></div>{page==='field'&&<button onClick={()=>go('newEntry')}><Plus size={18}/> {t('newEntry')}</button>}</div>
 {page==='field'&&<>{cards([[t('todayCount'),own.filter(r=>r.service_date===dateNow()).length],[t('pendingCount'),own.filter(r=>r.status==='pending').length],[t('approvedCount'),own.filter(r=>r.status==='approved').length],[t('earned'), 'रु. '+own.filter(r=>r.status==='approved').reduce((n,r)=>n+r.applied_rate,0)]])}<h3>{t('records')}</h3>{table(own)}</>}
 {page==='admin'&&<>{cards([[t('farmers'),farmers.length],[t('records'),records.filter(r=>r.service_date.startsWith(dateNow().slice(0,7))).length],[t('pendingCount'),records.filter(r=>r.status==='pending').length],[t('earned'),'रु. '+records.filter(r=>r.status==='approved').reduce((n,r)=>n+r.applied_rate,0)]])}<h3>{t('ward')}</h3><div className="bars">{Array.from({length:7},(_,i)=>{const n=farmers.filter(f=>f.ward_no===i+1).length;return <div key={i}><span>{i+1}</span><i style={{width:Math.max(3,n/Math.max(1,farmers.length)*100)+'%'}}/><b>{n}</b></div>})}</div><h3>{t('pendingCount')}</h3>{table(records.filter(r=>r.status==='pending'))}</>}
 {(page==='records')&&<><div className="filters"><input placeholder={t('search')} value={search} onChange={e=>setSearch(e.target.value)}/><select value={filter} onChange={e=>setFilter(e.target.value)}>{['all','pending','approved','rejected'].map(s=><option key={s} value={s}>{t(s)}</option>)}</select></div>{table(visible)}</>}
 {page==='reminders'&&<><p>{t('due')} · 90</p>{own.map(r=><article key={r.id} className="line"><b>{name(r.farmer_id)}</b><span>{r.pd_check_due_date}</span></article>)}</>}
 {page==='registry'&&<><div className="filters"><input placeholder={t('search')} value={search} onChange={e=>{setSearch(e.target.value);setPageNo(0)}}/><button onClick={()=>setModal('farmer')}>{t('addFarmer')}</button><button onClick={()=>setModal('animal')}>{t('addAnimal')}</button></div><div className="tablewrap"><table><thead><tr><th>{t('code')}</th><th>{t('name')}</th><th>{t('ward')}</th><th>{t('phone')}</th><th>{t('animal')}</th></tr></thead><tbody>{filtered.slice(pageNo*25,pageNo*25+25).map(f=><tr key={f.id}><td>{f.farmer_code}</td><td>{name(f.id)}</td><td>{f.ward_no}</td><td>{f.phone}</td><td>{animals.filter(a=>a.farmer_id===f.id).length}</td></tr>)}</tbody></table></div><div className="filters"><button disabled={!pageNo} onClick={()=>setPageNo(pageNo-1)}>←</button>{pageNo+1}<button disabled={(pageNo+1)*25>=filtered.length} onClick={()=>setPageNo(pageNo+1)}>→</button></div></>}
 {page==='newEntry'&&<form className="form" onSubmit={saveEntry}><label>{t('search')}<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>{t('farmer')}<select required value={farmerId} onChange={e=>{setFarmerId(e.target.value);setAnimalId('')}}><option value="">{t('select')}</option>{filtered.map(f=><option value={f.id} key={f.id}>{name(f.id)} · {f.ward_no}</option>)}</select></label><button type="button" className="secondary" onClick={()=>setModal('farmer')}>{t('addFarmer')}</button><label>{t('animal')}<select required value={animalId} onChange={e=>setAnimalId(e.target.value)}><option value="">{t('select')}</option>{animals.filter(a=>a.farmer_id===farmerId).map(a=><option key={a.id} value={a.id}>{a.tag_no} · {speciesName(a.species)}</option>)}</select></label><button type="button" disabled={!farmerId} className="secondary" onClick={()=>setModal('animal')}>{t('addAnimal')}</button><label>{t('bull')}<input name="bull" required/></label><label>{t('date')}<input name="date" type="date" defaultValue={dateNow()} required/></label><button type="button" className="secondary" onClick={capture}><MapPin size={16}/> {t('gps')}</button>{gps&&<small>{gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}</small>}<label>{t('photo')}<input type="file" accept="image/*" capture="environment" onChange={async e=>{const file=e.target.files?.[0];if(file)try{setPhoto(await compressImage(file))}catch{notify(t('error'))}}}/></label><button>{t('save')}</button></form>}
 {page==='rates'&&<div className="form">{rates.map(r=><form key={r.id} onSubmit={async e=>{e.preventDefault();const n=Number(new FormData(e.currentTarget).get('rate'));await db.rates.put({...r,rate_npr:n});await refresh();notify(t('saved'))}}><label>{speciesName(r.species)} · {t('rate')}<input name="rate" type="number" min="0" step=".01" defaultValue={r.rate_npr} required/></label><button>{t('save')}</button></form>)}</div>}
 {page==='payments'&&<><div className="filters"><input type="month" value={month} onChange={e=>setMonth(e.target.value)}/><select value={tech} onChange={e=>setTech(e.target.value)}><option value="all">{t('all')}</option>{Array.from(new Set(records.map(r=>r.technician_id))).map(id=><option key={id}>{id}</option>)}</select><button onClick={()=>exportExcel(payment)}>{t('export')}</button><button onClick={()=>window.print()}>{t('print')}</button></div><section className="printsheet"><h3>{t('paymentTitle')}</h3><p>{t('municipality')} · {month}</p><p>{t('approvedCount')} · {payment.length}</p><strong>{t('total')} · रु. {total.toFixed(2)}</strong>{table(payment)}</section></>}
 </main></div>
 {modal&&<div className="overlay"><form className="dialog form" onSubmit={saveRegistry}><h3>{t(modal==='farmer'?'addFarmer':'addAnimal')}</h3>{modal==='farmer'?<>{(['code','name','nameNe','ward','tole','phone'] as const).map(k=><label key={k}>{t(k)}<input name={k} required={k!=='nameNe'&&k!=='phone'} type={k==='ward'?'number':'text'} min={k==='ward'?1:undefined}/></label>)}</>:<><label>{t('farmer')}<select name="farmer" defaultValue={farmerId} required><option value="">{t('select')}</option>{farmers.map(f=><option key={f.id} value={f.id}>{name(f.id)}</option>)}</select></label><label>{t('tag')}<input name="tag" required/></label><label>{t('species')}<select name="species">{['cow','buffalo','goat'].map(s=><option key={s} value={s}>{t(s)}</option>)}</select></label><label>{t('breed')}<input name="breed" required/></label></>}<button>{t('save')}</button><button type="button" className="secondary" onClick={()=>setModal(null)}>{t('cancel')}</button></form></div>}
 {review&&<div className="overlay"><div className="dialog"><h3>{t('review')} · {name(review.farmer_id)}</h3><p>{review.service_date} · {speciesName(review.species)} · {review.semen_bull_id}</p><p>{t('technician')} · {review.technician_id}</p>{review.photo_url&&<img className="photo" src={review.photo_url} alt={t('photo')}/ >}{review.gps_lat!==null&&review.gps_lng!==null&&<MapPreview lat={review.gps_lat} lng={review.gps_lng}/>}<label>{t('remarks')}<textarea value={remark} onChange={e=>setRemark(e.target.value)}/></label><div className="filters">{page==='admin'&&review.status==='pending'&&<><button onClick={()=>void decide('approved')}>{t('approve')}</button><button disabled={!remark.trim()} onClick={()=>void decide('rejected')}>{t('reject')}</button></>}<button className="secondary" onClick={()=>setReview(null)}>{t('cancel')}</button></div></div></div>}
 </>
}
createRoot(document.getElementById('root')!).render(<App/>)

