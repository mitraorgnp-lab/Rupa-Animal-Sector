import React,{useState} from 'react'
import {Plus,Trash2} from 'lucide-react'
import {Modal} from './common'
import {PasswordField} from './PasswordField'
import {useApp,id} from './store'
import {wardLabel,type AnimalRecord,type AnimalSpecies,type Farmer,type User} from '../data/records'
import {checkPasswordStrength,getPhoneError,isValidEmail,normalizePhone} from '../lib/authValidation'
import {incrementLivestockCountForRegistration,normalizeLivestockCounts} from '../lib/farmerLivestock'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'

function initialAnimals(existing?:Farmer):AnimalRecord[]{
 if(!existing)return []
 if(existing.animalDetails?.length)return existing.animalDetails.map(a=>({...a}))
 return existing.animals.map(tag=>({tag,species:'other',breed:'',ageMonths:null}))
}

export function FarmerModal({existing,linkedUser,onClose,onAdded}:{existing?:Farmer;linkedUser?:User;onClose:()=>void;onAdded?:(id:string)=>void}){
 const {setState,t,notify,lang,shared,client,state,activeUserId}=useApp()
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const user=state.users.find(u=>u.id===activeUserId)
 const isAdmin=user?.role==='admin'
 const isEditMode=Boolean(existing||linkedUser)
 const wardLockedByTech=Boolean(existing&&user?.role==='technician')
 const wards=shared&&user?.role==='technician'?user.wards:[1,2,3,4,5,6,7]

 const [name,setName]=useState(existing?.name||linkedUser?.name||'')
 const [nameNe,setNameNe]=useState(existing?.nameNe||linkedUser?.nameNe||'')
 const [phone,setPhone]=useState(existing?.phone||linkedUser?.phone||'')
 const [phoneError,setPhoneError]=useState<string|undefined>(undefined)
 const [tole,setTole]=useState(existing?.tole||'')
 const [ward,setWard]=useState<number>(existing?.ward??linkedUser?.wards?.[0]??wards[0])
 const [email,setEmail]=useState(linkedUser?.email||'')
 const [active,setActive]=useState<boolean>(linkedUser?.active??true)
 const [password,setPassword]=useState('')
 const [confirmPassword,setConfirmPassword]=useState('')
 const [animals,setAnimals]=useState<AnimalRecord[]>(()=>initialAnimals(existing))
 const [newTag,setNewTag]=useState('')
 const [newSpecies,setNewSpecies]=useState<AnimalSpecies>('cow')
 const [newBreed,setNewBreed]=useState('')
 const [newAge,setNewAge]=useState('')
 const [busy,setBusy]=useState(false)
 const [farmerConsent,setFarmerConsent]=useState(false)
 const [registerBusy,setRegisterBusy]=useState(false)
 const [error,setError]=useState('')

 const strength=checkPasswordStrength(password)
 const existingTags=new Set((existing?.animals||[]).map(tag=>tag.trim().toLowerCase()))

 async function registerWithFarmerConsent(){
  if(!existing||!client||!shared||!farmerConsent||registerBusy)return
  const targetCounts=incrementLivestockCountForRegistration(existing,newSpecies,newSpecies==='other'?newBreed:undefined)
  setRegisterBusy(true)
  try{
   const {error}=await client.rpc('register_farmer_animal',{
    p_farmer_id:existing.id,
    p_species:newSpecies,
    p_farmer_consent:true,
    ...(newSpecies==='other'&&newBreed.trim()?{p_custom_name:newBreed.trim()}:{})
   })
   if(error)throw error
   await shared.refresh()
   setState(prev=>({
    ...prev,
    farmers:prev.farmers.map(item=>{
     if(item.id!==existing.id)return item
     const current=normalizeLivestockCounts(item.livestockCounts)
     const merged=normalizeLivestockCounts({
      cow:Math.max(current.cow,targetCounts.cow),
      buffalo:Math.max(current.buffalo,targetCounts.buffalo),
      goat:Math.max(current.goat,targetCounts.goat),
      other:Math.max(current.other,targetCounts.other),
      otherNote:current.otherNote||targetCounts.otherNote
     })
     return JSON.stringify(current)===JSON.stringify(merged)?item:{...item,livestockCounts:merged}
    })
   }))
   setFarmerConsent(false)
   notify(tr('किसानको सहमतिमा पशु स्थायी रूपमा दर्ता भयो।','Animal permanently registered with farmer consent.'))
  }catch{
   setError(tr('पशु दर्ता हुन सकेन। अनुमति र इन्टरनेट जाँच्नुहोस्।','Animal registration failed. Check permissions and connection.'))
  }finally{setRegisterBusy(false)}
 }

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

 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(busy)return
  setError('')

  const cleanName=name.trim()
  const cleanNameNe=nameNe.trim()
  const cleanPhone=normalizePhone(phone)
  const cleanTole=tole.trim()
  const cleanWard=wardLockedByTech&&existing?existing.ward:ward
  if(!cleanName||cleanName.length<2||!Number.isInteger(cleanWard)||!wards.includes(cleanWard)){
   setError(t('invalid'))
   return
  }
  const pErr=getPhoneError(phone,lang,false)
  if(pErr){
   setPhoneError(pErr)
   setError(pErr)
   return
  }
  if(state.farmers.some(item=>item.id!==existing?.id&&normalizePhone(item.phone)===cleanPhone)){
   const dup=tr('यो मोबाइल नम्बर अर्को किसानको नाममा दर्ता छ।','This phone number is already registered to another farmer.')
   setPhoneError(dup)
   setError(dup)
   return
  }
  if(state.users.some(item=>item.id!==linkedUser?.id&&item.farmerId!==existing?.id&&normalizePhone(item.phone)===cleanPhone)){
   const dup=tr('यो मोबाइल नम्बर अर्को खातामा पहिले नै दर्ता छ।','This phone number is already registered to another account.')
   setPhoneError(dup)
   setError(dup)
   return
  }

  const cleanEmail=email.trim().toLowerCase()
  if(isAdmin&&linkedUser&&cleanEmail&&!isValidEmail(cleanEmail)){
   setError(tr('मान्य इमेल ठेगाना लेख्नुहोस् वा पुरानै राख्न खाली छोड्नुहोस्।','Enter a valid email address, or leave blank to keep the current email.'))
   return
  }

  if(isAdmin&&linkedUser&&(password.length>0||confirmPassword.length>0)){
   if(!strength.valid){
    setError(tr('नयाँ पासवर्ड अक्षर र अङ्कसहित कम्तीमा ८ अक्षरको हुनुपर्छ।','New password must be at least 8 characters with both letters and numbers.'))
    return
   }
   if(password!==confirmPassword){
    setError(tr('नयाँ पासवर्ड र पुष्टि पासवर्ड मिलेन।','Confirm password does not match new password.'))
    return
   }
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

  // In live Supabase mode, Admin editing a farmer with a linked user account (or updating password/email/status)
  // uses the secure server endpoint admin_update_farmer so Auth password + profile + farm + animals update together.
  if(shared&&isAdmin&&isEditMode&&(linkedUser||password||cleanEmail)){
   setBusy(true)
   try{
    const sessionToken=client?(await client.auth.getSession()).data.session?.access_token:''
    const headers:Record<string,string>={'Content-Type':'application/json','X-Rupa-Login':'1'}
    if(sessionToken)headers.Authorization='Bearer '+sessionToken
    const response=await fetch('/api/admin',{
     method:'POST',
     headers,
     body:JSON.stringify({
      action:'admin_update_farmer',
      userId:linkedUser?.id||undefined,
      farmerId:existing?.id||undefined,
      name:cleanName,
      nameNe:cleanNameNe,
      phone:cleanPhone,
      ward:cleanWard,
      tole:cleanTole,
      animalDetails:finalAnimals,
      active,
      ...(cleanEmail?{email:cleanEmail}:{}),
      ...(password?{password,confirmPassword}:{})
     })
    })
    const result=await response.json()
    if(result.error){
     const errMap:Record<string,string>={
      duplicate_phone:tr('यो मोबाइल नम्बर अर्को खातामा पहिले नै दर्ता छ।','This phone number is already registered to another account.'),
      invalid_phone:tr('फोन नम्बर ठीक १० अङ्कको हुनुपर्छ।','Phone number must be exactly 10 digits.'),
      duplicate_email:tr('यो इमेल ठेगाना पहिले नै अर्को खातामा दर्ता छ।','This email address is already registered to another account.'),
      duplicate_tag:tr('यो पशु ट्याग पहिले नै अर्को किसानको नाममा दर्ता छ।','This animal tag is already registered to another farmer.'),
      weak_password:tr('नयाँ पासवर्ड अक्षर र अङ्कसहित कम्तीमा ८ अक्षरको हुनुपर्छ।','New password must be at least 8 characters with letters and numbers.'),
      no_account:tr('यो किसानको लगइन खाता जोडिएको छैन।','This farm record has no linked login account yet.'),
      denied:tr('प्रशासक सत्र प्रमाणित भएन। कृपया पुनः लगइन गर्नुहोस्।','Admin session could not be verified. Please sign in again.'),
      expired:tr('किसान सम्पादन र पासवर्ड परिवर्तनका लागि Supabase को rupa-login Edge Function पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable farmer editing and password updates.'),
      credentials:tr('किसान सम्पादन र पासवर्ड परिवर्तनका लागि Supabase को rupa-login Edge Function पुनः डिप्लोइ गर्नुपर्छ।','Deploy the updated rupa-login Supabase Edge Function to enable farmer editing and password updates.')
     }
     const msg=errMap[result.error]||tr('किसान विवरण अद्यावधिक हुन सकेन। विवरण र सर्भर सेटअप जाँच्नुहोस्।','Could not update farmer details. Check inputs and backend setup.')
     if(result.error==='duplicate_phone'||result.error==='invalid_phone')setPhoneError(msg)
     setError(msg)
     return
    }
    await shared.refresh()
    notify(result.passwordChanged
     ?tr('किसानको विवरण र पासवर्ड सफलतापूर्वक अद्यावधिक भयो।','Farmer details and password updated successfully.')
     :tr('किसानको विवरण सफलतापूर्वक अद्यावधिक भयो।','Farmer details updated successfully.'))
    onClose()
    return
   }catch{
    setError(tr('सर्भरसँग जोडिन सकिएन।','Could not reach the server to save changes.'))
    return
   }finally{
    setBusy(false)
   }
  }

  const tagList=Array.from(new Set(finalAnimals.map(a=>a.tag.trim()).filter(Boolean)))
  const farmer:Farmer={
   ...(existing||{}),
   id:existing?.id||id(),
   name:cleanName,
   nameNe:cleanNameNe,
   phone:cleanPhone,
   ward:cleanWard,
   tole:cleanTole,
   animals:tagList,
   animalDetails:finalAnimals
  }
  setState(s=>({
   ...s,
   farmers:existing?s.farmers.map(item=>item.id===existing.id?farmer:item):[farmer,...s.farmers],
   users:!shared&&linkedUser
    ?s.users.map(item=>item.id===linkedUser.id?{
      ...item,
      name:cleanName,
      nameNe:cleanNameNe||cleanName,
      phone:cleanPhone,
      email:cleanEmail||item.email,
      wards:[cleanWard],
      farmerId:farmer.id,
      active
     }:item)
    :s.users
  }))
  if(!shared)broadcastWorkspaceUpdate('state')
  onAdded?.(farmer.id)
  if(!shared)notify(password?tr('किसानको विवरण र पासवर्ड सुरक्षित भयो।','Farmer details and password saved.'):t('saved'))
  onClose()
 }

 return <Modal title={isEditMode?(isAdmin&&linkedUser?tr('किसान विवरण र पासवर्ड सम्पादन','Edit farmer & password'):tr('किसान र पशु सम्पादन','Edit farmer & animals')):t('addFarmer')} onClose={onClose}>
  <form className="form-grid" noValidate onSubmit={e=>void save(e)}>
   <label>
    {t('name')}
    <input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/>
   </label>
   <label>
    {t('nameNe')}
    <input maxLength={100} value={nameNe} onChange={e=>setNameNe(e.target.value)}/>
   </label>
   <label>
    {tr('मोबाइल नम्बर (ठीक १० अङ्क)','Phone number (exact 10 digits)')}
    <input
     type="tel"
     inputMode="numeric"
     maxLength={25}
     required
     value={phone}
     onChange={e=>{setPhone(e.target.value);setPhoneError(getPhoneError(e.target.value,lang,true))}}
     onBlur={()=>setPhoneError(getPhoneError(phone,lang,false))}
     placeholder={tr('१० अङ्क (जस्तै ९८XXXXXXXX)','10 digits (e.g. 98XXXXXXXX)')}
    />
    {phoneError&&<small className="field-error" role="alert">{phoneError}</small>}
   </label>
   <label>
    {t('tole')}
    <input maxLength={120} value={tole} onChange={e=>setTole(e.target.value)}/>
   </label>
   <label>
    {t('ward')}
    <select required disabled={wardLockedByTech} value={ward} onChange={e=>setWard(Number(e.target.value))}>
     {wards.map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}
    </select>
    {wardLockedByTech&&<small>{tr('किसानको वडा दर्ताकै समयमा तय भएको छ (प्राविधिकले बदल्न मिल्दैन)।','Farmer ward is fixed from registration and cannot be changed by technicians.')}</small>}
   </label>
   {isAdmin&&linkedUser&&<>
    <label>
     {t('status')}
     <select value={active?'active':'inactive'} onChange={e=>setActive(e.target.value==='active')}>
      <option value="active">{t('active')}</option>
      <option value="inactive">{t('inactive')}</option>
     </select>
    </label>
    <label className="full">
     {shared?tr('इमेल (परिवर्तन नगर्ने भए खाली छोड्नुहोस्)','Email (leave blank to keep current)'):t('email')}
     <input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder={shared?tr('पुरानै इमेल कायम रहन्छ','Keep current email'):'farmer@example.com'}/>
    </label>
   </>}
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
   {isAdmin&&linkedUser&&<fieldset className="full">
    <legend>{tr('पासवर्ड परिवर्तन गर्नुहोस् (ऐच्छिक)','Change password (optional)')}</legend>
    <p className="chart-caption" style={{margin:'0 0 .65rem'}}>
     {tr('पासवर्ड नबदल्ने भए खाली छोड्नुहोस्। नयाँ पासवर्ड राखेमा तुरुन्त लागू हुनेछ।','Leave blank to keep the existing password. Entering a new password updates it immediately.')}
    </p>
    <div className="form-grid">
     <PasswordField
      id="edit-farmer-password"
      name="newPassword"
      label={tr('नयाँ पासवर्ड','New password')}
      value={password}
      placeholder={tr('अक्षर र अङ्कसहित कम्तीमा ८ अक्षर','At least 8 characters with letters & numbers')}
      autoComplete="new-password"
      showLabel={tr('पासवर्ड देखाउनुहोस्','Show password')}
      hideLabel={tr('पासवर्ड लुकाउनुहोस्','Hide password')}
      hint={password?<span className="password-rules">
       <em className={strength.minLength?'met':''}>{tr('८+ अक्षर','8+ chars')}</em>
       <em className={strength.hasLetter&&strength.hasNumber?'met':''}>{tr('अक्षर र अङ्क','Letters & numbers')}</em>
      </span>:undefined}
      onChange={setPassword}
     />
     <PasswordField
      id="edit-farmer-confirm"
      name="confirmNewPassword"
      label={tr('नयाँ पासवर्ड पुष्टि','Confirm new password')}
      value={confirmPassword}
      placeholder={tr('नयाँ पासवर्ड पुनः लेख्नुहोस्','Re-enter new password')}
      autoComplete="new-password"
      showLabel={tr('पुष्टि पासवर्ड देखाउनुहोस्','Show confirm password')}
      hideLabel={tr('पुष्टि पासवर्ड लुकाउनुहोस्','Hide confirm password')}
      onChange={setConfirmPassword}
     />
    </div>
   </fieldset>}
   {user?.role==='technician'&&existing&&shared&&<div className="animal-assisted-register">
    <label className="consent-check"><input type="checkbox" checked={farmerConsent} onChange={e=>setFarmerConsent(e.target.checked)}/><span>{tr('किसानबाट स्थायी पशु दर्ताको स्पष्ट सहमति लिएको छु।','I have obtained the farmer’s explicit consent for permanent animal registration.')}</span></label>
    <button type="button" className="secondary full" disabled={!farmerConsent||registerBusy} onClick={()=>void registerWithFarmerConsent()}>
     <Plus size={16}/>{registerBusy?tr('दर्ता हुँदैछ…','Registering…'):tr('छानिएको पशु किसानको नाममा दर्ता गर्नुहोस्','Register selected animal for farmer')}
    </button>
   </div>}
   {error&&<p className="reason full" role="alert">{error}</p>}
   <button className="primary full" type="submit" disabled={busy}>
    {busy?tr('सुरक्षित हुँदैछ…','Saving…'):t('save')}
   </button>
  </form>
 </Modal>
}
