import {Beef,ClipboardList,UserRound} from 'lucide-react'
import {Heading,Status,Empty} from './common'
import {useApp,displayName} from './store'
import {AiDateSummary} from './AiDateSummary'
import {FollowUpInbox} from './FollowUpInbox'
import {FarmerCallPanel} from './TechnicianCallPanel'

export function FarmerScreen(){
 const {state,activeUserId,workspaceUsers,t,lang,shared}=useApp()
 const user=workspaceUsers.find(u=>u.id===activeUserId)
 const farmerId=user?.farmerId
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const logs=state.logs.filter(l=>l.farmerId===farmerId).slice().sort((a,b)=>b.date.localeCompare(a.date))
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 return <><Heading title="farmer"/>
 {farmer&&<p className="farmer-greeting">{tr('नमस्ते','Hello')} · {displayName(farmer,lang)}</p>}
 {farmerId&&<FarmerCallPanel farmerId={farmerId}/>}
 {farmerId?<FollowUpInbox farmerId={farmerId}/>:<Empty/>}
 <section className="panel"><h2><Beef size={21}/> {tr('मेरा पशु','My animals')}</h2>
 {farmer?.animals.length?<div className="easy-choices">{farmer.animals.map(tag=><article className="easy-choice animal-card" key={tag}><Beef size={24}/><b>{tag}</b><small>{tr('पछिल्लो सेवा','Latest service')} · {logs.find(l=>l.animalTag===tag)?.date||'—'}</small></article>)}</div>:<p>{tr('पशु विवरण दर्ता भएको छैन।','No animals recorded yet.')}</p>}</section>
 <details className="easy-secondary" id="farmer-history"><summary><ClipboardList size={19}/> {tr('सेवा इतिहास','Service history')}</summary><div className="log-list">{logs.map(l=><article className="log-card" key={l.id}><div className="row-between"><b>{t(l.type)}</b><Status status={l.status}/></div><p>{l.date} · {l.animalTag||'—'}</p><AiDateSummary log={l} lang={lang}/>{l.reason&&<p>{l.reason}</p>}</article>)}{!logs.length&&<Empty/>}</div></details>
 <details className="easy-secondary"><summary><UserRound size={19}/> {tr('मेरो विवरण','My details')}</summary><p>{displayName(farmer,lang)}</p><p>{t('phone')} · {farmer?.phone||'—'}</p><p>{t('ward')} · {farmer?.ward||'—'} · {farmer?.tole}</p></details>
 {!shared&&<p className="chart-caption">{tr('यो स्थानीय कार्यक्षेत्र हो।','This view uses local records only.')}</p>}</>
}
