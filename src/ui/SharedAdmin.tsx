import {useState} from 'react'
import {serviceTypes} from '../data/records'
import {WardSelector} from './WardSelector'
import {useApp} from './store'

export function SharedAuthorizeTechnicianForm(){
 const {t,lang,client,shared}=useApp()
 const [license,setLicense]=useState('')
 const [wards,setWards]=useState<number[]>([])
 const [busy,setBusy]=useState(false)
 const [feedback,setFeedback]=useState('')
 async function authorize(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!client||!wards.length)return
  setBusy(true);setFeedback('')
  const address=new FormData(event.currentTarget).get('address')
  const {error}=await client.rpc('authorize_technician',{target_email:address,license,wards})
  setBusy(false)
  if(error)setFeedback(lang==='ne'?'पुष्टि भएको खाता र अद्वितीय लाइसेन्स जाँच्नुहोस्।':'Check the confirmed account email and unique license.')
  else{
   setLicense('');setWards([])
   setFeedback(lang==='ne'?'प्राविधिक स्वीकृत भयो। प्राविधिकले फेरि लगइन गर्नुपर्छ।':'Technician authorized. They must sign in again.')
   void shared?.refresh()
  }
 }
 return <form className="workspace-form" onSubmit={authorize}>
  <p className="chart-caption">{lang==='ne'?'पहिले नै इमेल दर्ता गरिसकेको प्रयोगकर्ताको लाइसेन्स र वडा तोकी प्राविधिक अनुमति दिनुहोस्।':'Promote an already-registered confirmed email to Technician by assigning their license and wards.'}</p>
  <label>{lang==='ne'?'दर्ता भएको इमेल':'Registered email'}<input type="email" name="address" required maxLength={254}/></label>
  <label>{lang==='ne'?'लाइसेन्स नं.':'License number'}<input required maxLength={80} value={license} onChange={e=>setLicense(e.target.value)}/></label>
  <WardSelector lang={lang} wards={wards} onChange={setWards} legend={t('wards')}/>
  <button className="primary" disabled={busy||!client||!wards.length}>{lang==='ne'?'प्राविधिक अनुमति दिनुहोस्':'Authorize technician'}</button>
  {feedback&&<p role="status">{feedback}</p>}
 </form>
}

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
  else{setFeedback(lang==='ne'?'दर्ता भएको प्रयोगकर्तालाई Admin बनाइयो।':'Registered user promoted to Admin.');setEmail('')}
 }
 return <details className="easy-secondary">
  <summary>{lang==='ne'?'सुपर एडमिन उपकरण · नयाँ Admin बनाउनुहोस्':'Super Admin tool · Promote an Admin'}</summary>
  <section className="panel">
   <p>{lang==='ne'?'सुपर एडमिनले मात्र पुष्टि भएको खातालाई प्रशासक बनाउन सक्नुहुन्छ।':'Only the Super Admin can promote a confirmed account to Admin.'}</p>
   <form className="workspace-form" onSubmit={createAdmin}>
    <label>{lang==='ne'?'दर्ता भएको इमेल':'Registered email'}<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <button className="primary" disabled={busy||!client}>{busy?(lang==='ne'?'कृपया पर्खनुहोस्…':'Please wait…'):(lang==='ne'?'Admin बनाउनुहोस्':'Make Admin')}</button>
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
