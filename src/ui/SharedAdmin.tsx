import {useState} from 'react'
import {serviceTypes} from '../data/records'
import {useApp} from './store'

export function SharedSuperAdminPromote(){
 const {lang,client}=useApp()
 const [email,setEmail]=useState('')
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')
 async function createAdmin(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(!client)return
  setBusy(true);setFeedback('')
  const {error}=await client.rpc('grant_admin_by_email',{target_email:email.trim()})
  setBusy(false)
  if(error)setFeedback(error.message.includes('not registered')?(lang==='ne'?'यो इमेल दर्ता भएको छैन। पहिले खाता दर्ता र पुष्टि गर्नुहोस्।':'This email is not registered. Have the user register and confirm email first.'):(lang==='ne'?'प्रशासक बनाउन अनुमति छैन वा अनुरोध असफल भयो।':'Could not create Admin. Only the Super Admin can perform this action.'))
  else{setFeedback(lang==='ne'?'दर्ता भएको प्रयोगकर्तालाई प्रशासक बनाइयो।':'Registered user promoted to Admin.');setEmail('')}
 }
 return <details className="easy-secondary">
  <summary>{lang==='ne'?'सुपर प्रशासक उपकरण · नयाँ प्रशासक बनाउनुहोस्':'Super Admin tool · Promote an Admin'}</summary>
  <section className="panel">
   <p>{lang==='ne'?'सुपर प्रशासकले मात्र पुष्टि भएको खातालाई प्रशासक बनाउन सक्नुहुन्छ।':'Only the Super Admin can promote a confirmed account to Admin.'}</p>
   <form className="workspace-form" onSubmit={createAdmin}>
    <label>{lang==='ne'?'दर्ता भएको इमेल':'Registered email'}<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button className="primary" disabled={busy||!client}>{busy?(lang==='ne'?'कृपया पर्खनुहोस्…':'Please wait…'):(lang==='ne'?'प्रशासक बनाउनुहोस्':'Make Admin')}</button>
   </form>
   {feedback&&<p role="status">{feedback}</p>}
  </section>
 </details>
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
