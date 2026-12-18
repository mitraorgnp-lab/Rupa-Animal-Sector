import {Heading,Status,Empty} from './common'
import {useApp,displayName} from './store'
import {ProfileAvatar} from './ProfileAvatar'
import {AiDateSummary} from './AiDateSummary'
import {FollowUpInbox} from './FollowUpInbox'
export function FarmerScreen(){
 const {state,activeUserId,workspaceUsers,t,lang}=useApp()
 const user=workspaceUsers.find(u=>u.id===activeUserId)
 const farmerId=user&&'farmerId' in user?user.farmerId:undefined
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const logs=state.logs.filter(l=>l.farmerId===farmerId)
 return <><Heading title="farmer"/><div className="inline-actions"><button className="primary" onClick={()=>document.getElementById('farmer-notifications')?.scrollIntoView()}>{lang==='ne'?'सूचना हेर्नुहोस्':'View notifications'}</button><button className="secondary" onClick={()=>document.getElementById('farmer-history')?.scrollIntoView()}>{lang==='ne'?'सेवा इतिहास':'Service history'}</button></div><section className="panel profile-panel"><ProfileAvatar role="farmer" size={88}/><h2>{displayName(farmer,lang)}</h2><p>ID · {farmer?.id||'—'}</p><p>{t('phone')} · {farmer?.phone||'—'}</p><p>{t('ward')} · {farmer?.ward||'—'} · {farmer?.tole}</p><p>{t('animals')} · {farmer?.animals.join(', ')||'—'}</p></section>{farmerId&&<FollowUpInbox farmerId={farmerId}/>}<h2 id="farmer-history">{t('logs')}</h2><div className="log-list">{logs.map(l=><article className="log-card" key={l.id}><div className="row-between"><b>{t(l.type)}</b><Status status={l.status}/></div><p>{l.date}</p><AiDateSummary log={l} lang={lang}/>{l.reason&&<p>{l.reason}</p>}</article>)}{!logs.length&&<Empty/>}</div><p className="chart-caption">{lang==='ne'?'यो स्थानीय कार्यक्षेत्र हो।':'This view uses local records only.'}</p></>
}
