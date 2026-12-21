import {useState} from 'react'
import {serviceTypes} from '../data/records'
import {useApp,displayName} from './store'

export function SharedUsers(){
 const {state,t,lang,client}=useApp()
 const [email,setEmail]=useState('')
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')
 async function createAdmin(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!client)return
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('grant_admin_by_email',{target_email:email.trim()})
  setBusy(false)
  if(error)setFeedback(error.message.includes('not registered')?(lang==='ne'?'यो इमेल दर्ता भएको छैन। पहिले Supabase Auth बाट निमन्त्रणा पठाउनुहोस्।':'This email is not registered. Invite the user in Supabase Auth first.'):(lang==='ne'?'प्रशासक बनाउन अनुमति छैन वा अनुरोध असफल भयो।':'Could not create Admin. Only the Super Admin can perform this action.'))
  else{setFeedback(lang==='ne'?'दर्ता भएको प्रयोगकर्तालाई Admin बनाइयो।':'Registered user promoted to Admin.');setEmail('')}
 }
 return <section className="panel">
  <h2>{lang==='ne'?'नयाँ Admin बनाउनुहोस्':'Create an Admin'}</h2>
  <p>{lang==='ne'?'पहिले Supabase Authentication मा प्रयोगकर्तालाई Invite गर्नुहोस्। उसले OTP बाट खाता सक्रिय गरेपछि यहाँ इमेल राखेर Admin बनाउन सक्नुहुन्छ।':'First invite the person in Supabase Authentication. After they activate their account with email OTP, enter their email here to promote them to Admin.'}</p>
  <form className="workspace-form" onSubmit={createAdmin}>
   <label>{lang==='ne'?'दर्ता भएको इमेल':'Registered email'}<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
   <button className="primary" disabled={busy||!client}>{busy?(lang==='ne'?'कृपया पर्खनुहोस्…':'Please wait…'):(lang==='ne'?'Admin बनाउनुहोस्':'Make Admin')}</button>
  </form>
  {feedback&&<p role="status">{feedback}</p>}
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
