import {useState} from 'react'
import {serviceTypes} from '../data/records'
import {useApp,displayName} from './store'
import {TechnicianApplications} from './TechnicianApplications'

export function SharedUsers(){
 const {state,t,lang,client,shared}=useApp()
 const [license,setLicense]=useState('')
 const [wards,setWards]=useState<number[]>([])
 const [email,setEmail]=useState('')
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')
 async function authorize(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!client||!wards.length)return
  setBusy(true);setFeedback('')
  const address=new FormData(event.currentTarget).get('address')
  const {error}=await client.rpc('authorize_technician',{target_email:address,license,wards})
  setBusy(false)
  if(error)setFeedback(lang==='ne'?'पुष्टि भएको किसान खाता र लाइसेन्स जाँच्नुहोस्।':'Check the confirmed farmer account and unique license.')
  else{
   setLicense('');setWards([])
   setFeedback(lang==='ne'?'प्राविधिक कायम भयो। फेरि लगइन गर्नुहोस्।':'Technician authorized. They must sign in again.')
   void shared?.refresh()
  }
 }
 async function createAdmin(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!client)return
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('grant_admin_by_email',{target_email:email.trim()})
  setBusy(false)
  if(error)setFeedback(error.message.includes('not registered')?(lang==='ne'?'यो इमेल दर्ता भएको छैन। पहिले Supabase Auth बाट निमन्त्रणा पठाउनुहोस्।':'This email is not registered. Invite the user in Supabase Auth first.'):(lang==='ne'?'प्रशासक बनाउन अनुमति छैन वा अनुरोध असफल भयो।':'Could not create Admin. Only the Super Admin can perform this action.'))
  else{setFeedback(lang==='ne'?'दर्ता भएको प्रयोगकर्तालाई Admin बनाइयो।':'Registered user promoted to Admin.');setEmail('')}
 }
 return <><TechnicianApplications admin/><section className="panel">
  <h2>{lang==='ne'?'प्राविधिक अनुमति':'Authorize a technician'}</h2>
  <p>{lang==='ne'?'पहिचान र लाइसेन्स जाँचेर मात्र अनुमति दिनुहोस्।':'Verify the applicant’s identity and license before changing their farmer account to a technician account.'}</p>
  <form className="workspace-form" onSubmit={authorize}>
   <label>{lang==='ne'?'दर्ता भएको इमेल':'Registered email'}<input type="email" name="address" required maxLength={254}/></label>
   <label>{lang==='ne'?'लाइसेन्स नं.':'License number'}<input required maxLength={80} value={license} onChange={e=>setLicense(e.target.value)}/></label>
   <fieldset><legend>{t('wards')}</legend><div className="inline-actions">{[1,2,3,4,5,6,7].map(n=><label key={n}><input type="checkbox" checked={wards.includes(n)} onChange={e=>setWards(e.target.checked?[...wards,n]:wards.filter(w=>w!==n))}/>{n}</label>)}</div></fieldset>
   <button className="primary" disabled={busy||!client||!wards.length}>{lang==='ne'?'अनुमति दिनुहोस्':'Authorize technician'}</button>
  </form>
  {feedback&&<p role="status">{feedback}</p>}
  <h2>{lang==='ne'?'नयाँ Admin बनाउनुहोस्':'Create an Admin'}</h2>
  <p>{lang==='ne'?'सुपर एडमिनले मात्र पुष्टि भएको खाता परिवर्तन गर्न सक्नुहुन्छ।':'Only the Super Admin can promote a confirmed account.'}</p>
  <form className="workspace-form" onSubmit={createAdmin}>
   <label>{lang==='ne'?'दर्ता भएको इमेल':'Registered email'}<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
   <button className="primary" disabled={busy||!client}>{busy?(lang==='ne'?'कृपया पर्खनुहोस्…':'Please wait…'):(lang==='ne'?'Admin बनाउनुहोस्':'Make Admin')}</button>
  </form>
  <div className="table-scroll"><table><thead><tr><th>{t('name')}</th><th>{t('role')}</th><th>{t('wards')}</th><th>{t('status')}</th></tr></thead>
   <tbody>{state.users.map(u=><tr key={u.id}><td>{displayName(u,lang)}</td><td>{t(u.role)}</td><td>{u.wards.join(', ')}</td><td>{t(u.active?'active':'inactive')}</td></tr>)}</tbody>
  </table></div>
 </section></>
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
