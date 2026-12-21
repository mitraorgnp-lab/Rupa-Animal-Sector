import {useState} from 'react'
import {serviceTypes} from '../data/records'
import {useApp,displayName} from './store'

export function SharedUsers(){
 const {state,t,lang}=useApp()
 return <section className="panel">
  <p>{lang==='ne'?'खाता निमन्त्रणा र भूमिका व्यवस्थापनका लागि Supabase परियोजना प्रशासकलाई सम्पर्क गर्नुहोस्।':'The Supabase project owner manages invitations, account status and role assignments.'}</p>
  <div className="table-scroll"><table><thead><tr><th>{t('name')}</th><th>{t('role')}</th><th>{t('wards')}</th><th>{t('status')}</th></tr></thead>
   <tbody>{state.users.map(u=><tr key={u.id}><td>{displayName(u,lang)}</td><td>{t(u.role)}</td><td>{u.wards.join(', ')}</td><td>{t(u.active?'active':'inactive')}</td></tr>)}</tbody>
  </table></div>
 </section>
}

export function SharedRates(){
 const {state,setState,t,lang}=useApp()
 const [draft,setDraft]=useState<Partial<Record<string,string>>>({})
 return <form onSubmit={e=>{
  e.preventDefault()
  setState(s=>{
   const rates={...s.rates}
   for(const type of serviceTypes){
    const amount=draft[type]
    if(amount!==undefined)rates[type]=amount===''?null:Number(amount)
   }
   return {...s,rates}
  })
  setDraft({})
 }}>
  <p>{lang==='ne'?'नयाँ दर आजबाट लागू हुन्छ। खाली राख्दा दर निष्क्रिय हुन्छ।':'New rates apply from today in Nepal. Clearing a field disables that rate.'}</p>
  <div className="rate-grid">{serviceTypes.map(k=><label key={k}>{t(k)}
   <input type="number" min="0" max="99999999.99" step=".01" value={draft[k]??state.rates[k]??''}
    onChange={event=>setDraft({...draft,[k]:event.target.value})}/>
  </label>)}</div>
  <button className="primary" disabled={!Object.keys(draft).length}>{t('save')}</button>
 </form>
}
