import {useEffect,useMemo,useRef,useState} from 'react'
import {Award,Check,ClipboardList,Download,LogOut,MapPin,Minus,PawPrint,PhoneCall,Plus,Stethoscope,Edit3,Save,X} from 'lucide-react'
import {Status,Empty,Heading,Modal} from './common'
import {useApp,displayName} from './store'
import {shortWardLabel,wardLabel,type AnimalRecord,type AnimalSpecies,type LivestockCounts} from '../data/records'
import {
 addRegisteredAnimalToFarmer,
 animalCardPhoto,
 animalDisplayLabel,
 extractCustomAnimalCounts,
 getRegisteredAnimalsForRemoval,
 getWardTechniciansForFarmer,
 initialLivestockCountsForFarmer,
 livestockDisplayEntries,
 normalizeAnimalTagInput,
 normalizeCustomAnimalName,
 normalizeLivestockCounts,
 removeRegisteredAnimalFromFarmer,
 setCustomAnimalCountInLivestockCounts,
 setUnnamedOtherCountInLivestockCounts,
 totalLivestockHeadcount
} from '../lib/farmerLivestock'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {formatBilingualDate,toNepaliDigits} from '../lib/nepaliDates'
import {buildTelHref} from '../lib/technicianRequests'
import {AiDateSummary} from './AiDateSummary'
import {ProbableHistoryPanel} from './ProbableHistoryPanel'
import {ProfileAvatar} from './ProfileAvatar'
import {FarmerServiceExplorer} from './FarmerServiceExplorer'

export type FarmerPage='home'|'animals'|'technicians'|'profile'

const SPECIES_META:{key:AnimalSpecies;ne:string;en:string;icon:string;photo:string}[]=[
 {key:'cow',ne:'गाई',en:'Cows',icon:'/animals/cow.svg',photo:'/animals/cow-photo.jpg'},
 {key:'buffalo',ne:'भैंसी',en:'Buffaloes',icon:'/animals/buffalo.svg',photo:'/animals/buffalo-photo.jpg'},
 {key:'goat',ne:'बाख्रा',en:'Goats',icon:'/animals/goat.svg',photo:'/animals/goat-photo.jpg'},
 {key:'other',ne:'अन्य',en:'Others',icon:'/animals/other.svg',photo:'/animals/other-photo.jpg'}
]

export function FarmerScreen({
 page='home',
 onNavigate,
 onLogout,
 install
}:{
 page?:FarmerPage
 onNavigate?:(p:FarmerPage)=>void
 onLogout?:()=>void
 install?:()=>Promise<void>
}){
 const {state,setState,activeUserId,workspaceUsers,t,lang,shared,client,notify}=useApp()
 const user=workspaceUsers.find(u=>u.id===activeUserId)
 const farmerId=user?.farmerId
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const logs=state.logs.filter(l=>l.farmerId===farmerId).slice().sort((a,b)=>b.date.localeCompare(a.date))
 const openCalls=(state.technicianRequests||[]).filter(r=>r.farmerId===farmerId&&(r.status==='pending'||r.status==='accepted')).length
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const speciesLabel=(sp?:string)=>sp==='cow'?tr('गाई','Cow'):sp==='buffalo'?tr('भैंसी','Buffalo'):sp==='goat'?tr('बाख्रा','Goat'):tr('अन्य','Other')

 const animalList=farmer?.animalDetails?.length
  ?farmer.animalDetails
  :(farmer?.animals||[]).map(tag=>({tag,species:'other' as const,breed:'',ageMonths:null}))

 const wardTechnicians=useMemo(
  ()=>getWardTechniciansForFarmer(farmer,state.users),
  [farmer,state.users]
 )

 const savedCounts=useMemo(()=>initialLivestockCountsForFarmer(farmer),[farmer])
 const savedCountsKey=JSON.stringify(savedCounts)
 const lastSyncedCountsKeyRef=useRef(savedCountsKey)
 const [counts,setCounts]=useState<LivestockCounts>(savedCounts)
 const [savingCounts,setSavingCounts]=useState(false)

 useEffect(()=>{
  if(lastSyncedCountsKeyRef.current===savedCountsKey)return
  lastSyncedCountsKeyRef.current=savedCountsKey
  setCounts(JSON.parse(savedCountsKey) as LivestockCounts)
 },[savedCountsKey])

 const headcount=totalLivestockHeadcount(farmer)
 const customCountState=useMemo(()=>extractCustomAnimalCounts(farmer,counts),[farmer,counts])
 const draftTotal=(counts.cow||0)+(counts.buffalo||0)+(counts.goat||0)+customCountState.entries.reduce((sum,e)=>sum+e.count,0)+customCountState.unnamedOther
 const countsDirty=JSON.stringify(normalizeLivestockCounts(counts))!==JSON.stringify(savedCounts)
 const displayBreakdown=useMemo(()=>livestockDisplayEntries(farmer),[farmer])
 const [profileEditing,setProfileEditing]=useState(false)
 const [profileSaving,setProfileSaving]=useState(false)
 const [profileDraft,setProfileDraft]=useState({phone:'',tole:'',ward:''})
 const [addingOtherCount,setAddingOtherCount]=useState(false)
 const [newOtherCountName,setNewOtherCountName]=useState('')
 const [newOtherCountTag,setNewOtherCountTag]=useState('')
 const [addPrompt,setAddPrompt]=useState<{species:AnimalSpecies;customName?:string;label:string}|null>(null)
 const [addTagInput,setAddTagInput]=useState('')
 const [addError,setAddError]=useState('')
 const [addingAnimalBusy,setAddingAnimalBusy]=useState(false)
 const [removePrompt,setRemovePrompt]=useState<{species:AnimalSpecies;customName?:string;label:string;targetCount:number}|null>(null)
 const [removingAnimalTag,setRemovingAnimalTag]=useState<string|null>(null)
 function beginProfileEdit(){
  setProfileDraft({phone:farmer?.phone||user?.phone||'',tole:farmer?.tole||'',ward:String(farmer?.ward||'')})
  setProfileEditing(true)
 }
 async function saveFarmerProfile(e:React.FormEvent){
  e.preventDefault()
  if(!farmerId||!farmer||profileSaving)return
  const ward=Number(profileDraft.ward)
  if(!Number.isInteger(ward)||ward<1||ward>7){
   notify(tr('कृपया १ देखि ७ सम्मको वडा छान्नुहोस्।','Choose a ward from 1 to 7.'))
   return
  }
  setProfileSaving(true)
  try{
   if(shared&&client){
    const {error}=await client.rpc('update_my_farmer_profile',{p_phone:profileDraft.phone.trim(),p_tole:profileDraft.tole.trim(),p_ward:ward})
    if(error)throw error
    await shared.refresh()
   }else{
    setState(prev=>({...prev,farmers:prev.farmers.map(item=>item.id===farmerId?{...item,phone:profileDraft.phone.trim(),tole:profileDraft.tole.trim(),ward}:item)}))
    broadcastWorkspaceUpdate('state')
   }
   setProfileEditing(false)
   notify(tr('प्रोफाइल सफलतापूर्वक अद्यावधिक भयो।','Profile updated successfully.'))
  }catch{
   notify(tr('प्रोफाइल सुरक्षित भएन। अनुमति र इन्टरनेट जाँचेर पुनः प्रयास गर्नुहोस्।','Could not save profile. Check permissions and connection, then try again.'))
  }finally{setProfileSaving(false)}
 }

 function adjustSpecies(key:AnimalSpecies,delta:number){
  const current=counts[key]||0
  const nextVal=Math.max(0,Math.min(9999,current+delta))
  if(delta<0){
   const registered=getRegisteredAnimalsForRemoval(farmer,key)
   if(nextVal<registered.length){
    const meta=SPECIES_META.find(m=>m.key===key)
    setRemovePrompt({species:key,label:meta?(lang==='ne'?meta.ne:meta.en):key,targetCount:nextVal})
    return
   }
  }
  setCounts(prev=>({...prev,[key]:nextVal}))
 }

 function setSpeciesDirect(key:AnimalSpecies,raw:string){
  const digits=raw.replace(/[^\d]/g,'')
  const num=digits?Math.min(9999,parseInt(digits,10)):0
  const registered=getRegisteredAnimalsForRemoval(farmer,key)
  if(num<registered.length){
   const meta=SPECIES_META.find(m=>m.key===key)
   setCounts(prev=>({...prev,[key]:registered.length}))
   setRemovePrompt({species:key,label:meta?(lang==='ne'?meta.ne:meta.en):key,targetCount:num})
   return
  }
  setCounts(prev=>({...prev,[key]:num}))
 }

 function adjustCustomAnimal(name:string,delta:number){
  const {entries}=extractCustomAnimalCounts(farmer,counts)
  const current=entries.find(e=>e.name.toLowerCase()===name.toLowerCase())?.count||0
  const nextVal=Math.max(0,Math.min(9999,current+delta))
  if(delta<0){
   const registered=getRegisteredAnimalsForRemoval(farmer,'other',name)
   if(nextVal<registered.length){
    setRemovePrompt({species:'other',customName:name,label:name,targetCount:nextVal})
    return
   }
  }
  const nextCounts=setCustomAnimalCountInLivestockCounts(farmer,counts,name,nextVal)
  if(nextVal===0){
   lastSyncedCountsKeyRef.current=JSON.stringify(nextCounts)
   setCounts(nextCounts)
   if(farmerId){
    setState(prev=>({
     ...prev,
     farmers:prev.farmers.map(f=>f.id===farmerId?{...f,livestockCounts:nextCounts}:f)
    }))
    broadcastWorkspaceUpdate('state')
   }
   notify(tr(`${name} हटाइयो।`,`${name} removed.`))
   return
  }
  setCounts(nextCounts)
 }

 function setCustomAnimalDirect(name:string,raw:string){
  const digits=raw.replace(/[^\d]/g,'')
  const num=digits?Math.min(9999,parseInt(digits,10)):0
  const registered=getRegisteredAnimalsForRemoval(farmer,'other',name)
  if(num<registered.length){
   setCounts(prev=>setCustomAnimalCountInLivestockCounts(farmer,prev,name,registered.length))
   setRemovePrompt({species:'other',customName:name,label:name,targetCount:num})
   return
  }
  const nextCounts=setCustomAnimalCountInLivestockCounts(farmer,counts,name,num)
  if(num===0){
   lastSyncedCountsKeyRef.current=JSON.stringify(nextCounts)
   setCounts(nextCounts)
   if(farmerId){
    setState(prev=>({
     ...prev,
     farmers:prev.farmers.map(f=>f.id===farmerId?{...f,livestockCounts:nextCounts}:f)
    }))
    broadcastWorkspaceUpdate('state')
   }
   notify(tr(`${name} हटाइयो।`,`${name} removed.`))
   return
  }
  setCounts(nextCounts)
 }

 async function confirmRemoveRegisteredAnimal(animal:AnimalRecord){
  if(!farmerId||!farmer||!removePrompt||removingAnimalTag)return
  const farmerWithoutAnimal=removeRegisteredAnimalFromFarmer(farmer,animal.tag)
  let nextCounts:LivestockCounts
  if(removePrompt.species!=='other'){
   nextCounts=normalizeLivestockCounts({...counts,[removePrompt.species]:Math.max(0,(counts[removePrompt.species]||0)-1)})
  }else if(removePrompt.customName){
   const current=extractCustomAnimalCounts(farmer,counts).entries.find(e=>e.name.toLowerCase()===removePrompt.customName!.toLowerCase())?.count||0
   nextCounts=setCustomAnimalCountInLivestockCounts(farmerWithoutAnimal,counts,removePrompt.customName,Math.max(0,current-1))
  }else{
   nextCounts=setUnnamedOtherCountInLivestockCounts(farmerWithoutAnimal,counts,Math.max(0,customCountState.unnamedOther-1))
  }
  setRemovingAnimalTag(animal.tag)
  try{
   if(shared&&client){
    const {error}=await client.rpc('remove_farmer_animal',{
     p_farmer_id:farmerId,
     p_animal_tag:animal.tag,
     p_livestock_counts:nextCounts
    })
    if(error){
     notify(tr(
      'पशु हटाउन सकिएन। कृपया इन्टरनेट वा Supabase अपडेट जाँच्नुहोस्।',
      'Could not remove animal. Check connection or make sure the latest Supabase SQL is applied.'
     ))
     return
    }
    lastSyncedCountsKeyRef.current=JSON.stringify(nextCounts)
    setCounts(nextCounts)
    await shared.refresh()
   }else{
    setState(prev=>({
     ...prev,
     farmers:prev.farmers.map(item=>item.id===farmerId?removeRegisteredAnimalFromFarmer(item,animal.tag,nextCounts):item)
    }))
    lastSyncedCountsKeyRef.current=JSON.stringify(nextCounts)
    setCounts(nextCounts)
    broadcastWorkspaceUpdate('state')
   }
   const remainingRegistered=getRegisteredAnimalsForRemoval(farmerWithoutAnimal,removePrompt.species,removePrompt.customName)
   if(remainingRegistered.length<=removePrompt.targetCount){
    setRemovePrompt(null)
   }
   notify(tr(
    `${animal.tag} हटाइयो र पशु संख्या अद्यावधिक भयो।`,
    `Removed ${animal.tag} and updated livestock count.`
   ))
  }catch{
   notify(tr('पशु हटाउन सकिएन। कृपया पुनः प्रयास गर्नुहोस्।','Could not remove animal. Please try again.'))
  }finally{
   setRemovingAnimalTag(null)
  }
 }

 async function submitRegisterAndIncrement(opts:{
  species:AnimalSpecies
  customName?:string
  label:string
  rawTag:string
  nextCounts:LivestockCounts
 }):Promise<{ok:true;tagLabel:string}|{ok:false;error:string}>{
  if(!farmerId||!farmer)return {ok:false,error:tr('किसान अभिलेख भेटिएन।','Farmer record not found.')}
  const cleanTag=normalizeAnimalTagInput(opts.rawTag)
  const existingTags=new Set([
   ...(farmer.animals||[]).map(tag=>normalizeAnimalTagInput(tag).toLowerCase()),
   ...(farmer.animalDetails||[]).map(a=>normalizeAnimalTagInput(a.tag).toLowerCase())
  ].filter(Boolean))
  if(cleanTag&&existingTags.has(cleanTag.toLowerCase())){
   return {ok:false,error:tr('यो पशु ID पहिले नै दर्ता भइसकेको छ। अर्को ID लेख्नुहोस् वा खाली छाड्नुहोस्।','This animal ID already exists. Enter another ID or leave blank for Auto ID.')}
  }
  const custom=opts.species==='other'?normalizeCustomAnimalName(opts.customName):''
  setAddingAnimalBusy(true)
  try{
   if(shared&&client){
    const {error}=await client.rpc('register_farmer_animal',{
     p_farmer_id:farmerId,
     p_species:opts.species,
     p_farmer_consent:true,
     ...(custom?{p_custom_name:custom}:{}),
     ...(cleanTag?{p_animal_tag:cleanTag}:{}),
     p_livestock_counts:opts.nextCounts
    })
    if(error){
     const msg=String(error.message||'')
     if(/already exists|duplicate|23505/i.test(msg+String(error.code||''))){
      return {ok:false,error:tr('यो पशु ID पहिले नै प्रयोग भइसकेको छ। अर्को ID लेख्नुहोस् वा खाली छाड्नुहोस्।','This animal ID already exists. Enter another ID or leave blank for Auto ID.')}
     }
     return {ok:false,error:tr('पशु थप्न सकिएन। कृपया इन्टरनेट वा Supabase अपडेट जाँच्नुहोस्।','Could not add animal. Check connection or make sure the latest Supabase SQL is applied.')}
    }
    lastSyncedCountsKeyRef.current=JSON.stringify(opts.nextCounts)
    setCounts(opts.nextCounts)
    await shared.refresh()
    return {ok:true,tagLabel:cleanTag||tr('स्वतः ID','Auto ID')}
   }
   const localRes=addRegisteredAnimalToFarmer(farmer,{
    species:opts.species,
    customName:custom,
    tag:cleanTag,
    nextLivestockCounts:opts.nextCounts
   })
   if(!localRes.ok){
    return {ok:false,error:tr('यो पशु ID पहिले नै दर्ता भइसकेको छ।','This animal ID already exists.')}
   }
   setState(prev=>({
    ...prev,
    farmers:prev.farmers.map(item=>item.id===farmerId?localRes.farmer:item)
   }))
   lastSyncedCountsKeyRef.current=JSON.stringify(opts.nextCounts)
   setCounts(opts.nextCounts)
   broadcastWorkspaceUpdate('state')
   return {ok:true,tagLabel:localRes.tag}
  }catch{
   return {ok:false,error:tr('पशु थप्न सकिएन। कृपया पुनः प्रयास गर्नुहोस्।','Could not add animal. Please try again.')}
  }finally{
   setAddingAnimalBusy(false)
  }
 }

 async function confirmAddAnimalModal(e:React.FormEvent){
  e.preventDefault()
  if(!addPrompt||addingAnimalBusy)return
  setAddError('')
  let nextCounts:LivestockCounts
  if(addPrompt.species!=='other'){
   nextCounts=normalizeLivestockCounts({...counts,[addPrompt.species]:Math.min(9999,(counts[addPrompt.species]||0)+1)})
  }else if(addPrompt.customName){
   const current=extractCustomAnimalCounts(farmer,counts).entries.find(item=>item.name.toLowerCase()===addPrompt.customName!.toLowerCase())?.count||0
   nextCounts=setCustomAnimalCountInLivestockCounts(farmer,counts,addPrompt.customName,Math.min(9999,current+1))
  }else{
   nextCounts=setUnnamedOtherCountInLivestockCounts(farmer,counts,Math.min(9999,customCountState.unnamedOther+1))
  }
  const res=await submitRegisterAndIncrement({
   species:addPrompt.species,
   customName:addPrompt.customName,
   label:addPrompt.label,
   rawTag:addTagInput,
   nextCounts
  })
  if(!res.ok){
   setAddError(res.error)
   return
  }
  setAddPrompt(null)
  setAddTagInput('')
  setAddError('')
  notify(tr(
   `${addPrompt.label} (${res.tagLabel}) थपियो र सुरक्षित गरियो।`,
   `Added ${addPrompt.label} (${res.tagLabel}) and saved.`
  ))
 }

 async function addOtherAnimalToCounts(){
  if(addingAnimalBusy)return
  const cleaned=normalizeCustomAnimalName(newOtherCountName)
  if(!cleaned)return
  if(/^(cows?|गाई|buffalo(?:es)?|भैंसी|भैँसी|goats?|बाख्रा)$/i.test(cleaned)){
   notify(tr(
    `${cleaned} को लागि माथिको गाई / भैंसी / बाख्रा कार्ड प्रयोग गर्नुहोस्।`,
    `Use the Cows, Buffaloes, or Goats card above for ${cleaned}.`
   ))
   return
  }
  setAddError('')
  const {entries}=extractCustomAnimalCounts(farmer,counts)
  const current=entries.find(e=>e.name.toLowerCase()===cleaned.toLowerCase())?.count||0
  const nextCounts=setCustomAnimalCountInLivestockCounts(farmer,counts,cleaned,Math.min(9999,current+1))
  const res=await submitRegisterAndIncrement({
   species:'other',
   customName:cleaned,
   label:cleaned,
   rawTag:newOtherCountTag,
   nextCounts
  })
  if(!res.ok){
   setAddError(res.error)
   return
  }
  setNewOtherCountName('')
  setNewOtherCountTag('')
  setAddingOtherCount(false)
  notify(tr(
   `${cleaned} (${res.tagLabel}) थपियो र सुरक्षित गरियो। अब संख्या घटाउन वा बढाउन सक्नुहुन्छ।`,
   `${cleaned} (${res.tagLabel}) added and saved. You can now increase or decrease its count.`
  ))
 }

 function saveLivestockCounts(e:React.FormEvent){
  e.preventDefault()
  if(!farmerId||savingCounts)return
  setSavingCounts(true)
  try{
   const normalized=normalizeLivestockCounts(counts)
   setState(prev=>({
    ...prev,
    farmers:prev.farmers.map(f=>f.id===farmerId?{...f,livestockCounts:normalized}:f)
   }))
   broadcastWorkspaceUpdate('state')
   notify(tr('पशु संख्या सफलतापूर्वक सुरक्षित गरियो।','Livestock counts saved successfully.'))
  }finally{
   setSavingCounts(false)
  }
 }

 if(page==='animals'){
  return <div className="farmer-dashboard-stack">
   <Heading title="myHerd"/>
   <section className="panel livestock-counter-panel" id="farmer-livestock-counts">
    <div className="row-between">
     <h2><PawPrint size={20}/> {tr('मेरा पशु संख्या','My livestock counts')}</h2>
     <span className="range-pill">
      {lang==='ne'?toNepaliDigits(String(draftTotal)):draftTotal} {tr('पशु','total')}
     </span>
    </div>
    <p className="chart-caption">
     {tr('आफ्नो गोठमा भएका गाई, भैंसी, बाख्रा र अन्य पशुको संख्या थप्नुहोस् वा अद्यावधिक गर्नुहोस्।','Add or update the number of cows, buffaloes, goats, and other livestock in your farm.')}
    </p>

    {farmerId?<form className="livestock-count-form" onSubmit={saveLivestockCounts}>
     <div className="livestock-counter-grid">
      {SPECIES_META.filter(item=>item.key!=='other').map(item=><div className="livestock-species-card" key={item.key}>
       <div className="livestock-species-head">
        <img className={item.photo?'livestock-species-photo':'livestock-species-icon'} src={item.photo||item.icon} alt="" aria-hidden="true"/>
        <strong>{lang==='ne'?item.ne:item.en}</strong>
       </div>
       <div className="livestock-stepper">
        <button
         type="button"
         className="secondary stepper-btn"
         aria-label={tr(`${item.ne} घटाउनुहोस्`,`Decrease ${item.en}`)}
         disabled={(counts[item.key]||0)<=0}
         onClick={()=>adjustSpecies(item.key,-1)}
        ><Minus size={16}/></button>
        <input
         type="number"
         inputMode="numeric"
         min={0}
         max={9999}
         aria-label={lang==='ne'?item.ne:item.en}
         value={String(counts[item.key]||0)}
         onChange={e=>setSpeciesDirect(item.key,e.target.value)}
        />
        <button
         type="button"
         className="secondary stepper-btn"
         aria-label={tr(`${item.ne} थप्नुहोस्`,`Increase ${item.en}`)}
         disabled={addingAnimalBusy}
         onClick={()=>{setAddError('');setAddTagInput('');setAddPrompt({species:item.key,label:lang==='ne'?item.ne:item.en})}}
        ><Plus size={16}/></button>
       </div>
      </div>)}
      {customCountState.entries.map(entry=><div className="livestock-species-card" key={'custom-'+entry.name.toLowerCase()}>
       <div className="livestock-species-head">
        <img className="livestock-species-photo" src={animalCardPhoto('other',entry.name)} alt="" aria-hidden="true"/>
        <strong>{entry.name}</strong>
       </div>
       <div className="livestock-stepper">
        <button
         type="button"
         className="secondary stepper-btn"
         aria-label={tr(`${entry.name} घटाउनुहोस्`,`Decrease ${entry.name}`)}
         disabled={entry.count<=0}
         onClick={()=>adjustCustomAnimal(entry.name,-1)}
        ><Minus size={16}/></button>
        <input
         type="number"
         inputMode="numeric"
         min={0}
         max={9999}
         aria-label={entry.name}
         value={String(entry.count)}
         onChange={e=>setCustomAnimalDirect(entry.name,e.target.value)}
        />
        <button
         type="button"
         className="secondary stepper-btn"
         aria-label={tr(`${entry.name} थप्नुहोस्`,`Increase ${entry.name}`)}
         disabled={addingAnimalBusy}
         onClick={()=>{setAddError('');setAddTagInput('');setAddPrompt({species:'other',customName:entry.name,label:entry.name})}}
        ><Plus size={16}/></button>
       </div>
      </div>)}
      <button
       type="button"
       key="other-add-trigger"
       className={'livestock-species-card livestock-others-trigger'+(addingOtherCount?' active':'')}
       aria-expanded={addingOtherCount}
       onClick={()=>setAddingOtherCount(v=>!v)}
      >
       <div className="livestock-species-head">
        <img className="livestock-species-photo" src="/animals/other-photo.jpg" alt="" aria-hidden="true"/>
        <strong>{tr('अन्य','Others')}</strong>
       </div>
       <span className="livestock-others-action">
        <Plus size={16}/> {tr('पशु थप्नुहोस्','Add animal')}
       </span>
      </button>
     </div>

     {addingOtherCount&&<div className="farmer-custom-animal-box">
      <label htmlFor="add-other-animal-count">
       {tr('अन्य पशुको नाम लेख्नुहोस्','Enter animal name')}
       <input
        id="add-other-animal-count"
        maxLength={60}
        autoFocus
        disabled={addingAnimalBusy}
        value={newOtherCountName}
        onChange={e=>{setNewOtherCountName(e.target.value);setAddError('')}}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void addOtherAnimalToCounts()}}}
        placeholder={tr('जस्तै: कुकुर, बङ्गुर, कुखुरा, हाँस','e.g. Dog, Pig, Hen, Duck')}
       />
      </label>
      <label htmlFor="add-other-animal-tag">
       {tr('पशु ID / ट्याग नं. (ऐच्छिक — खाली राखे स्वतः ID बन्छ)','Animal ID / Ear tag (optional — leave blank for Auto ID)')}
       <input
        id="add-other-animal-tag"
        maxLength={40}
        disabled={addingAnimalBusy}
        value={newOtherCountTag}
        onChange={e=>{setNewOtherCountTag(e.target.value);setAddError('')}}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void addOtherAnimalToCounts()}}}
        placeholder={tr('जस्तै: D-01 (खाली राख्दा स्वतः बन्छ)','e.g. D-01 (blank = Auto ID)')}
       />
      </label>
      {addError&&<p className="reason" role="alert">{addError}</p>}
      <div className="inline-actions" style={{margin:0}}>
       <button
        type="button"
        className="primary compact"
        disabled={addingAnimalBusy||!normalizeCustomAnimalName(newOtherCountName)}
        onClick={()=>void addOtherAnimalToCounts()}
       ><Plus size={16}/> {addingAnimalBusy?'…':(normalizeAnimalTagInput(newOtherCountTag)?tr('यो ID सहित थप्नुहोस्','Add with this ID'):tr('स्वतः ID सहित थप्नुहोस्','Add with Auto ID'))}</button>
       <button
        type="button"
        className="secondary compact"
        disabled={addingAnimalBusy}
        onClick={()=>{setAddingOtherCount(false);setNewOtherCountName('');setNewOtherCountTag('');setAddError('')}}
       ><X size={16}/> {tr('रद्द गर्नुहोस्','Cancel')}</button>
      </div>
     </div>}

     <button type="submit" className="primary full" disabled={savingCounts||!countsDirty}>
      <Check size={18}/> {savingCounts?tr('सुरक्षित हुँदैछ…','Saving…'):countsDirty?tr('पशु संख्या सुरक्षित गर्नुहोस्','Save livestock counts'):tr('सुरक्षित छ','Saved')}
     </button>
    </form>:<Empty/>}
   </section>

   <section className="panel" id="farmer-animals">
    <div className="row-between">
     <h2><ClipboardList size={20}/> {tr('दर्ता भएका पशुहरू','Registered animals')}</h2>
     <span className="range-pill">{animalList.length} {tr('पशु ID','animal IDs')}</span>
    </div>
    {animalList.length?<div className="easy-choices farmer-animal-grid">{animalList.map(animal=>{
     const latest=logs.find(l=>l.animalTag===animal.tag)
     const displayLabel=animalDisplayLabel(animal,lang)
     const hasCustomName=animal.species==='other'&&Boolean(normalizeCustomAnimalName(animal.breed))
     return <article className="easy-choice animal-card" key={animal.tag}>
      <div className="row-between full">
       <span className="animal-tag-pill"><PawPrint size={16}/> {animal.tag}</span>
       <small className={'species-chip species-'+(animal.species||'other')}>{displayLabel}</small>
      </div>
      {((!hasCustomName&&animal.breed)||animal.ageMonths!=null)&&<small>{!hasCustomName?(animal.breed||displayLabel):''}{!hasCustomName&&animal.ageMonths!=null?' · ':''}{animal.ageMonths!=null?`${animal.ageMonths} ${tr('महिना','mo')}`:''}</small>}
      <small>{tr('पछिल्लो सेवा','Latest service')}: <b>{latest?`${t(latest.type)} (${formatBilingualDate(latest.date,lang)})`:'—'}</b></small>
     </article>
    })}</div>:<p className="chart-caption">{tr('अहिलेसम्म कुनै पशु ट्याग दर्ता भएको छैन। प्राविधिकले सेवा दिँदा ट्याग थप्न सक्नुहुन्छ।','No ear-tagged animals recorded yet. Your ward technician can add tags during visits.')}</p>}
   </section>
   {addPrompt&&<Modal
    title={tr(`${addPrompt.label} थप्नुहोस्`,`Add ${addPrompt.label}`)}
    onClose={()=>{if(!addingAnimalBusy){setAddPrompt(null);setAddTagInput('');setAddError('')}}}
   >
    <form className="farmer-custom-animal-box" style={{margin:0,border:0,padding:0,background:'transparent'}} onSubmit={confirmAddAnimalModal}>
     <p className="chart-caption">
      {tr(
       'तपाईंसँग पशुको ID / ट्याग नं. छ भने लेख्नुहोस्। खाली राख्नुभयो भने प्रणालीले आफैँ अद्वितीय ID (RPA-…) बनाइदिन्छ।',
       'Enter an animal ID / ear tag if you have one. Leave it blank and the system will create an automatic ID (RPA-…) for you.'
      )}
     </p>
     <label>
      {tr('पशु ID / ट्याग नं. (ऐच्छिक)','Animal ID / Ear tag (optional)')}
      <input
       maxLength={40}
       autoFocus
       disabled={addingAnimalBusy}
       value={addTagInput}
       onChange={e=>{setAddTagInput(e.target.value);setAddError('')}}
       placeholder={tr('जस्तै: C-101 — खाली राख्दा स्वतः बन्छ','e.g. C-101 — leave blank for Auto ID')}
      />
     </label>
     {addError&&<p className="reason" role="alert">{addError}</p>}
     <div className="inline-actions" style={{justifyContent:'flex-end',marginBottom:0}}>
      <button type="button" className="secondary compact" disabled={addingAnimalBusy} onClick={()=>{setAddPrompt(null);setAddTagInput('');setAddError('')}}>
       {tr('रद्द गर्नुहोस्','Cancel')}
      </button>
      <button type="submit" className="primary compact" disabled={addingAnimalBusy}>
       <Plus size={16}/> {addingAnimalBusy?'…':(normalizeAnimalTagInput(addTagInput)?tr('यो ID सहित थप्नुहोस्','Add with this ID'):tr('स्वतः ID सहित थप्नुहोस्','Add with Auto ID'))}
      </button>
     </div>
    </form>
   </Modal>}
   {removePrompt&&(()=>{
    const matchingRegistered=getRegisteredAnimalsForRemoval(farmer,removePrompt.species,removePrompt.customName)
    return <Modal
     title={tr('कुन दर्ता भएको पशु हटाउने?','Which registered animal should be removed?')}
     onClose={()=>{if(!removingAnimalTag)setRemovePrompt(null)}}
    >
     <p className="chart-caption">
      {tr(
       `${removePrompt.label} का लागि ${toNepaliDigits(String(matchingRegistered.length))} वटा स्थायी दर्ता भएको पशु ID छन्। संख्या घटाउन पहिले कुन दर्ता भएको पशु हटाउने छान्नुहोस् (पुराना सेवा अभिलेख सुरक्षित रहनेछन्)।`,
       `You have ${matchingRegistered.length} permanently registered ${removePrompt.label} record${matchingRegistered.length===1?'':'s'}. Choose which registered animal ID to remove so the count can decrease (past service history is preserved).`
      )}
     </p>
     <div className="follow-up-list">
      {matchingRegistered.map(animal=>{
       const latest=logs.find(l=>l.animalTag===animal.tag)
       const displayLabel=animalDisplayLabel(animal,lang)
       return <article className="follow-up-card" key={animal.tag}>
        <div className="row-between">
         <div>
          <span className="animal-tag-pill"><PawPrint size={15}/> {animal.tag}</span>
          <small className="block">
           {displayLabel}
           {animal.ageMonths!=null?` · ${animal.ageMonths} ${tr('महिना','mo')}`:''}
           {' · '}
           {tr('पछिल्लो सेवा','Latest service')}: {latest?`${t(latest.type)} (${formatBilingualDate(latest.date,lang)})`:'—'}
          </small>
         </div>
         <button
          type="button"
          className="danger compact"
          disabled={Boolean(removingAnimalTag)}
          onClick={()=>void confirmRemoveRegisteredAnimal(animal)}
         >
          {removingAnimalTag===animal.tag?tr('हट्दैछ…','Removing…'):tr('हटाउनुहोस्','Remove')}
         </button>
        </div>
       </article>
      })}
     </div>
     <div className="inline-actions" style={{justifyContent:'flex-end',marginBottom:0}}>
      <button type="button" className="secondary compact" disabled={Boolean(removingAnimalTag)} onClick={()=>setRemovePrompt(null)}>
       {tr('रद्द गर्नुहोस्','Cancel')}
      </button>
     </div>
    </Modal>
   })()}
  </div>
 }

 if(page==='technicians'){
  return <div className="farmer-dashboard-stack">
   <Heading title="wardTechs"/>
   <section className="panel" id="farmer-ward-technicians">
    <div className="row-between">
     <h2><Stethoscope size={20}/> {tr('मेरो वडाका प्राविधिकहरू','My ward technicians')}</h2>
     {farmer&&<span className="ward-tech-badge ward-badge-soft"><MapPin size={12}/> {shortWardLabel(farmer.ward,lang)}</span>}
    </div>
    <p className="chart-caption">
     {farmer
      ?tr(
        `${wardLabel(farmer.ward,lang)} मा खटिएका सक्रिय पशु सेवा प्राविधिकहरूको सूची। फोन गर्न सिधै नम्बरमा थिच्नुहोस्।`,
        `Active livestock technicians assigned to ${wardLabel(farmer.ward,lang)}. Tap a phone number to call directly.`
      )
      :tr('वडा विवरण उपलब्ध छैन।','Ward details not available.')}
    </p>

    {wardTechnicians.length>0?<div className="ward-tech-list">
     {wardTechnicians.map(tech=>{
      const tel=buildTelHref(tech.phone)
      return <article className="ward-tech-card" key={tech.id}>
       <div className="ward-tech-main">
        <div className="ward-tech-avatar" aria-hidden="true">
         <ProfileAvatar role="technician" size={44}/>
        </div>
        <div className="ward-tech-info">
         <strong className="ward-tech-name">{displayName(tech,lang)}</strong>
         <div className="ward-tech-meta">
          {tech.licenseNumber&&<span className="ward-tech-badge"><Award size={12}/> {tech.licenseNumber}</span>}
          <span className="ward-tech-badge ward-badge-soft">
           <MapPin size={12}/> {tech.wards.length===7
            ?tr('सबै वडा (१–७)','All wards (1–7)')
            :`${t('ward')} ${tech.wards.map(w=>lang==='ne'?toNepaliDigits(String(w)):String(w)).join(', ')}`}
          </span>
         </div>
        </div>
       </div>
       <div className="ward-tech-actions">
        {tel?<a className="call-action-pill ward-tech-call" href={tel} aria-label={tr(`${displayName(tech,lang)} लाई फोन गर्नुहोस्`,`Call ${displayName(tech,lang)}`)}>
         <PhoneCall size={14}/> <span>{tech.phone}</span>
        </a>:<span className="chart-caption">{tr('फोन उपलब्ध छैन','No phone listed')}</span>}
       </div>
      </article>
     })}
    </div>:<div className="empty">
     <p>{tr('तपाईंको वडामा अहिले सक्रिय प्राविधिक सूचीबद्ध छैनन्। पशु सेवा शाखामा सम्पर्क गर्नुहोस्।','No active technicians are assigned to your ward yet. Contact the Livestock Section.')}</p>
    </div>}

    {onNavigate&&<div className="inline-actions" style={{marginTop:'.75rem'}}>
     <button type="button" className="primary full" onClick={()=>onNavigate('home')}>
      <PhoneCall size={17}/> {tr('सेवा अनुरोध पठाउनुहोस्','Send a service call request')}
     </button>
    </div>}
   </section>
  </div>
 }

 if(page==='profile'){
  return <div className="farmer-dashboard-stack">
   <Heading title="profile"/>
   <section className="panel profile-panel">
    <ProfileAvatar role="farmer" size={84}/>
    <h2>{displayName(farmer||user,lang)}</h2>
    <div className="farmer-identity-lock">
     <p><b>{tr('आधिकारिक नाम','Official name')}:</b> {displayName(farmer||user,lang)} <small>{tr('परिवर्तन गर्न मिल्दैन','Locked')}</small></p>
     <p><b>{tr('किसान ID','Farmer ID')}:</b> {farmerId||'—'} <small>{tr('स्थायी पहिचान नम्बर','Permanent ID')}</small></p>
    </div>
    {!profileEditing?<div className="farmer-profile-details">
     <p>{t('ward')} · {farmer?wardLabel(farmer.ward,lang):'—'}{farmer?.tole?' · '+farmer.tole:''}</p>
     <p>{t('phone')} · {farmer?.phone||user?.phone||'—'}</p>
     <button type="button" className="primary" onClick={beginProfileEdit}><Edit3 size={17}/>{tr('प्रोफाइल सम्पादन गर्नुहोस्','Edit profile')}</button>
    </div>:<form className="farmer-profile-edit-form" onSubmit={saveFarmerProfile}>
     <p className="chart-caption">{tr('आधिकारिक नाम र किसान ID परिवर्तन गर्न मिल्दैन। अन्य विवरण जुनसुकै बेला अद्यावधिक गर्न सक्नुहुन्छ।','Official name and Farmer ID cannot be changed. Other details can be updated at any time.')}</p>
     <label>{tr('आधिकारिक नाम (लक गरिएको)','Official name (locked)')}<input value={displayName(farmer||user,lang)} disabled readOnly/></label>
     <label>{tr('किसान ID (लक गरिएको)','Farmer ID (locked)')}<input value={farmerId||''} disabled readOnly/></label>
     <label>{tr('मोबाइल नम्बर','Mobile number')}<input type="tel" maxLength={20} value={profileDraft.phone} onChange={e=>setProfileDraft(v=>({...v,phone:e.target.value}))}/></label>
     <label>{tr('वडा नम्बर (१–७)','Ward number (1–7)')}<select required value={profileDraft.ward} onChange={e=>setProfileDraft(v=>({...v,ward:e.target.value}))}><option value="">{tr('वडा छान्नुहोस्','Choose ward')}</option>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label>
     <label>{tr('टोल / गाउँ','Tole / village')}<input maxLength={120} value={profileDraft.tole} onChange={e=>setProfileDraft(v=>({...v,tole:e.target.value}))} placeholder={tr('आफ्नो टोल वा गाउँ लेख्नुहोस्','Enter your tole or village')}/></label>
     <div className="inline-actions">
      <button type="submit" className="primary" disabled={profileSaving}><Save size={17}/>{profileSaving?tr('सुरक्षित हुँदैछ…','Saving…'):tr('परिवर्तन सुरक्षित गर्नुहोस्','Save changes')}</button>
      <button type="button" className="secondary" disabled={profileSaving} onClick={()=>setProfileEditing(false)}><X size={17}/>{tr('रद्द गर्नुहोस्','Cancel')}</button>
     </div>
     <p className="chart-caption">{tr('वडा परिवर्तन गर्दा तपाईंका अनुरोध नयाँ वडाका प्राविधिकतर्फ जानेछ।','Changing your ward routes future requests to the new ward technicians.')}</p>
    </form>}
    {user?.username&&<p>{tr('प्रयोगकर्ता नाम','Username')} · {user.username}</p>}
    {displayBreakdown.length>0&&<div className="livestock-summary-pills">{displayBreakdown.map(item=><span className="livestock-mini-pill" key={item.key}><img src={'/animals/'+item.species+'.svg'} alt="" aria-hidden="true"/><span>{item.customName||speciesLabel(item.species)}: <b>{lang==='ne'?toNepaliDigits(String(item.count)):item.count}</b></span></span>)}</div>}
    <div className="inline-actions">
     {install&&<button type="button" className="secondary" onClick={()=>void install()}><Download size={18}/>{t('install')}</button>}
     {onLogout&&<button type="button" className="secondary" onClick={onLogout}><LogOut size={18}/>{t('logout')}</button>}
    </div>
   </section>
   <section className="panel" id="farmer-history">
    <div className="row-between">
     <h2><ClipboardList size={20}/> {tr('सेवा इतिहास र प्रजनन मिति','Service history & breeding dates')} ({logs.length})</h2>
    </div>
    <div className="log-list">
     {logs.map(l=><article className="log-card" key={l.id}>
      <div className="row-between"><b>{t(l.type)}</b><Status status={l.status}/></div>
      <p>{formatBilingualDate(l.date,lang)} · {l.animalTag||'—'}</p>
      <AiDateSummary log={l} lang={lang}/>
      {l.reason&&<p>{l.reason}</p>}
     </article>)}
     {!logs.length&&<Empty/>}
    </div>
   </section>
  </div>
 }

 return <div className="farmer-dashboard-stack">
  <section className="role-banner farmer-banner farmer-banner-compact">
   <div className="farmer-compact-head">
    <h1>{tr('नमस्ते','Hello')}{farmer?` · ${displayName(farmer,lang)}`:''}</h1>
    {farmer&&<span className="meta-pill-ward"><MapPin size={12}/> <span>{shortWardLabel(farmer.ward,lang)}{farmer.tole?` · ${farmer.tole}`:''}</span></span>}
   </div>
   <div className="farmer-stat-strip farmer-stat-compact">
    <button type="button" className="stat-meadow stat-btn" onClick={()=>onNavigate?.('animals')}>
     <strong>{headcount}</strong><small>{tr('पशु','Animals')}</small>
    </button>
    <button type="button" className="stat-sky stat-btn" onClick={()=>onNavigate?.('technicians')}>
     <strong>{wardTechnicians.length}</strong><small>{tr('प्राविधिक','Ward techs')}</small>
    </button>
    <button type="button" className="stat-amber stat-btn" onClick={()=>document.getElementById('farmer-call-section')?.scrollIntoView({behavior:'smooth'})}>
     <strong>{openCalls}</strong><small>{tr('चालु अनुरोध','Open calls')}</small>
    </button>
   </div>
  </section>

  <div id="farmer-call-section">
   {farmerId?<FarmerServiceExplorer farmerId={farmerId}/>:<Empty/>}
  </div>
  {farmerId&&<ProbableHistoryPanel mode="farmer" farmerId={farmerId}/>}
  {!shared&&<p className="chart-caption">{tr('यो स्थानीय प्रदर्शन कार्यक्षेत्र हो।','This view uses local browser demonstration records.')}</p>}
 </div>
}
