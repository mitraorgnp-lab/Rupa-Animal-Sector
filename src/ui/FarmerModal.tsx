import React,{useState} from 'react'
import {Plus,Trash2} from 'lucide-react'
import {Modal} from './common'
import {useApp,id} from './store'
import {wardLabel,type AnimalRecord,type AnimalSpecies,type Farmer} from '../data/records'
import {getPhoneError,normalizePhone} from '../lib/authValidation'

function initialAnimals(existing?:Farmer):AnimalRecord[]{
 if(!existing)return []
 if(existing.animalDetails?.length)return existing.animalDetails.map(a=>({...a}))
 return existing.animals.map(tag=>({tag,species:'other',breed:'',ageMonths:null}))
}

export function FarmerModal({existing,onClose,onAdded}:{existing?:Farmer;onClose:()=>void;onAdded?:(id:string)=>void}){
 const {setState,t,notify,lang,shared,state,activeUserId}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const user=state.users.find(u=>u.id===activeUserId)
 const wardLockedByTech=Boolean(existing&&user?.role==='technician')
 const wards=shared&&user?.role==='technician'?user.wards:[1,2,3,4,5,6,7]
 const [animals,setAnimals]=useState<AnimalRecord[]>(()=>initialAnimals(existing))
 const [newTag,setNewTag]=useState('')
 const [newSpecies,setNewSpecies]=useState<AnimalSpecies>('cow')
 const [newBreed,setNewBreed]=useState('')
 const [newAge,setNewAge]=useState('')
 const [error,setError]=useState('')

 const existingTags=new Set((existing?.animals||[]).map(tag=>tag.trim().toLowerCase()))

 function addAnimal(){
  const tag=newTag.trim()
  if(!tag){setError(tr('पशुको ट्याग नम्बर लेख्नुहोस्।','Enter an animal tag number.'));return}
  const lower=tag.toLowerCase()
  if(animals.some(a=>a.tag.trim().toLowerCase()===lower)){
   setError(tr('यो ट्याग पहिले नै सूचीमा छ।','This tag is already in the list.'))
   return
  }
  const takenByOther=state.farmers.some(
   f=>f.id!==existing?.id&&f.animals.some(a=>a.trim().toLowerCase()===lower)
  )
  if(takenByOther){
   setError(tr('यो पशु ट्याग अर्को किसानको नाममा दर्ता छ।','This animal tag is already registered to another farmer.'))
   return
  }
  const parsedAge=newAge.trim()===''?null:Number(newAge)
  if(parsedAge!==null&&(!Number.isInteger(parsedAge)||parsedAge<0)){
   setError(tr('उमेर (महिना) ० वा बढी पूर्ण संख्या हुनुपर्छ।','Age in months must be 0 or greater.'))
   return
  }
  setError('')
  setAnimals(list=>[...list,{tag,species:newSpecies,breed:newBreed.trim(),ageMonths:parsedAge}])
  setNewTag('');setNewBreed('');setNewAge('')
 }

 function updateAnimalSpecies(idx:number,species:AnimalSpecies){
  setAnimals(list=>list.map((a,i)=>i===idx?{...a,species}:a))
 }

 function removeAnimal(idx:number){
  setAnimals(list=>list.filter((_,i)=>i!==idx))
 }

 function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  setError('')
  const f=new FormData(e.currentTarget)
  const name=String(f.get('name')||'').trim()
  const nameNe=String(f.get('nameNe')||'').trim()
  const phone=String(f.get('phone')||'').trim()
  const cleanPhone=normalizePhone(phone)
  const tole=String(f.get('tole')||'').trim()
  const ward=wardLockedByTech&&existing?existing.ward:Number(f.get('ward'))
  if(!name||!Number.isInteger(ward)||!wards.includes(ward)){
   setError(t('invalid'))
   return
  }
  const phoneError=getPhoneError(phone,lang,false)
  if(phoneError){
   setError(phoneError)
   return
  }
  if(state.farmers.some(item=>item.id!==existing?.id&&normalizePhone(item.phone)===cleanPhone)){
   setError(tr('यो मोबाइल नम्बर अर्को किसानको नाममा दर्ता छ।','This phone number is already registered to another farmer.'))
   return
  }
  // Include a pending typed tag if the user forgot to press Add animal before Save.
  let finalAnimals=animals.slice()
  const extraTag=newTag.trim()
  if(extraTag&&!finalAnimals.some(a=>a.tag.trim().toLowerCase()===extraTag.toLowerCase())){
   const takenByOther=state.farmers.some(
    item=>item.id!==existing?.id&&item.animals.some(a=>a.trim().toLowerCase()===extraTag.toLowerCase())
   )
   if(takenByOther){
    setError(tr('यो पशु ट्याग अर्को किसानको नाममा दर्ता छ।','This animal tag is already registered to another farmer.'))
    return
   }
   const parsedAge=newAge.trim()===''?null:Number(newAge)
   finalAnimals=[...finalAnimals,{tag:extraTag,species:newSpecies,breed:newBreed.trim(),ageMonths:parsedAge!==null&&Number.isInteger(parsedAge)&&parsedAge>=0?parsedAge:null}]
  }
  const tagList=Array.from(new Set(finalAnimals.map(a=>a.tag.trim()).filter(Boolean)))
  const farmer:Farmer={
   ...(existing||{}),
   id:existing?.id||id(),
   name,
   nameNe,
   phone:cleanPhone,
   ward,
   tole,
   animals:tagList,
   animalDetails:finalAnimals
  }
  setState(s=>({
   ...s,
   farmers:existing?s.farmers.map(item=>item.id===existing.id?farmer:item):[farmer,...s.farmers]
  }))
  onAdded?.(farmer.id)
  if(!shared)notify(t('saved'))
  onClose()
 }

 return <Modal title={existing?tr('किसान र पशु सम्पादन','Edit farmer & animals'):t('addFarmer')} onClose={onClose}>
  <form className="form-grid" onSubmit={save}>
   {(['name','nameNe','phone','tole'] as const).map(k=><label key={k}>
    {t(k)}
    <input
     name={k}
     type={k==='phone'?'tel':'text'}
     inputMode={k==='phone'?'numeric':undefined}
     maxLength={k==='phone'?25:undefined}
     placeholder={k==='phone'?tr('१० अङ्क (जस्तै ९८XXXXXXXX)','10 digits (e.g. 98XXXXXXXX)'):undefined}
     required={k==='name'||k==='phone'}
     defaultValue={existing?.[k]||''}
    />
   </label>)}
   <label>
    {t('ward')}
    <select name="ward" required disabled={wardLockedByTech} defaultValue={existing?.ward??wards[0]}>
     {wards.map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}
    </select>
    {wardLockedByTech&&<small>{tr('किसानको वडा दर्ताकै समयमा तय भएको छ (प्राविधिकले बदल्न मिल्दैन)।','Farmer ward is fixed from registration and cannot be changed by technicians.')}</small>}
   </label>
   <fieldset className="animal-editor">
    <legend>{tr('दर्ता गरिएका पशुहरू','Registered animals')} ({animals.length})</legend>
    {animals.length>0&&<div className="animal-rows">
     {animals.map((a,idx)=>{
      const locked=shared&&existingTags.has(a.tag.trim().toLowerCase())
      return <div className="animal-row" key={a.tag}>
       <div>
        <b>{a.tag}</b>
        <small className="block">{a.breed||'—'}{a.ageMonths!=null?` · ${a.ageMonths} ${tr('महिना','mo')}`:''}</small>
       </div>
       <select aria-label={t('species')} value={a.species} onChange={e=>updateAnimalSpecies(idx,e.target.value as AnimalSpecies)}>
        <option value="cow">{tr('गाई','Cow')}</option>
        <option value="buffalo">{tr('भैंसी','Buffalo')}</option>
        <option value="goat">{tr('बाख्रा','Goat')}</option>
        <option value="other">{tr('अन्य','Other')}</option>
       </select>
       {!locked&&<button type="button" className="icon-button" aria-label={t('remove')} onClick={()=>removeAnimal(idx)}><Trash2 size={16}/></button>}
      </div>
     })}
    </div>}
    <div className="animal-add-grid">
     <input value={newTag} onChange={e=>setNewTag(e.target.value)} placeholder={tr('ट्याग नम्बर (जस्तै C-01)','Tag number (e.g. C-01)')}/>
     <select aria-label={t('species')} value={newSpecies} onChange={e=>setNewSpecies(e.target.value as AnimalSpecies)}>
      <option value="cow">{tr('गाई','Cow')}</option>
      <option value="buffalo">{tr('भैंसी','Buffalo')}</option>
      <option value="goat">{tr('बाख्रा','Goat')}</option>
      <option value="other">{tr('अन्य','Other')}</option>
     </select>
     <input value={newBreed} onChange={e=>setNewBreed(e.target.value)} placeholder={tr('नस्ल (ऐच्छिक)','Breed (optional)')}/>
     <input type="number" min="0" value={newAge} onChange={e=>setNewAge(e.target.value)} placeholder={tr('उमेर (महिना)','Age (months)')}/>
     <button type="button" className="secondary compact" onClick={addAnimal}><Plus size={16}/> {tr('पशु थप्नुहोस्','Add animal')}</button>
    </div>
   </fieldset>
   {error&&<p className="reason" role="alert">{error}</p>}
   <button className="primary" type="submit">{t('save')}</button>
  </form>
 </Modal>
}
