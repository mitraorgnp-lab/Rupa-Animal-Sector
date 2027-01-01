import {useEffect,useMemo,useRef,useState} from 'react'
import {Check,PawPrint,Plus,X} from 'lucide-react'
import {serviceTypes,type AnimalSpecies,type ServiceType} from '../data/records'
import {
 addCustomAnimalToLivestockCounts,
 animalCardPhoto,
 extractCustomAnimalTypes,
 normalizeCustomAnimalName
} from '../lib/farmerLivestock'
import {broadcastWorkspaceUpdate} from '../lib/liveSync'
import {useApp} from './store'
import {FarmerCallPanel,FarmerRequestHistory} from './TechnicianCallPanel'

const coreSpecies:{key:Exclude<AnimalSpecies,'other'>;ne:string;en:string;photo:string}[]=[
 {key:'cow',ne:'गाई',en:'Cow',photo:'/animals/cow-photo.jpg'},
 {key:'buffalo',ne:'भैंसी',en:'Buffalo',photo:'/animals/buffalo-photo.jpg'},
 {key:'goat',ne:'बाख्रा',en:'Goat',photo:'/animals/goat-photo.jpg'}
]
const CORE_MATCHERS:Record<Exclude<AnimalSpecies,'other'>,string[]>={
 cow:['cow','cows','गाई'],
 buffalo:['buffalo','buffaloes','भैंसी','भैसी'],
 goat:['goat','goats','बाख्रा']
}
function scrollElementIntoView(el:HTMLElement|null){
 if(!el||typeof window==='undefined')return
 const top=Math.max(0,el.getBoundingClientRect().top+window.scrollY-72)
 window.scrollTo({top,behavior:'smooth'})
}

function afterLayout(fn:()=>void):()=>void{
 let inner=0
 const outer=requestAnimationFrame(()=>{
  inner=requestAnimationFrame(fn)
 })
 return ()=>{
  cancelAnimationFrame(outer)
  if(inner)cancelAnimationFrame(inner)
 }
}

export function FarmerServiceExplorer({farmerId}:{farmerId:string}){
 const {state,setState,t,lang,notify}=useApp()
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const customAnimals=useMemo(()=>extractCustomAnimalTypes(farmer),[farmer])
 const [animal,setAnimal]=useState<AnimalSpecies|''>('')
 const [customAnimal,setCustomAnimal]=useState('')
 const [choosingOther,setChoosingOther]=useState(false)
 const [service,setService]=useState<ServiceType|''>('')
 const [serviceScrollTick,setServiceScrollTick]=useState(0)
 const [callScrollTick,setCallScrollTick]=useState(0)
 const [topScrollTick,setTopScrollTick]=useState(0)
 const topRef=useRef<HTMLDivElement>(null)
 const servicePanelRef=useRef<HTMLElement>(null)
 const callPanelRef=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  if(!animal||serviceScrollTick<=0)return
  return afterLayout(()=>scrollElementIntoView(servicePanelRef.current))
 },[animal,serviceScrollTick])
 useEffect(()=>{
  if(!animal||!service||callScrollTick<=0)return
  return afterLayout(()=>scrollElementIntoView(callPanelRef.current))
 },[animal,service,callScrollTick])
 useEffect(()=>{
  if(topScrollTick<=0)return
  return afterLayout(()=>scrollElementIntoView(topRef.current))
 },[topScrollTick])
 const scrollToService=()=>setServiceScrollTick(n=>n+1)
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const cleanedCustom=animal==='other'?normalizeCustomAnimalName(customAnimal):''
 const chosenAnimalLabel=animal==='other'
  ?(cleanedCustom||tr('अन्य पशु','Other animal'))
  :(coreSpecies.find(x=>x.key===animal)?.[lang==='ne'?'ne':'en']||'')

 function saveCustomAnimal(raw:string,shouldScroll=true):{species:AnimalSpecies;customName:string}{
  const name=normalizeCustomAnimalName(raw)
  if(!name)return {species:'other',customName:''}
  const lower=name.toLowerCase()
  for(const [coreKey,aliases] of Object.entries(CORE_MATCHERS) as [Exclude<AnimalSpecies,'other'>,string[]][]){
   if(aliases.includes(lower)){
    setAnimal(coreKey)
    setCustomAnimal('')
    setChoosingOther(false)
    if(shouldScroll)scrollToService()
    return {species:coreKey,customName:''}
   }
  }
  const result=addCustomAnimalToLivestockCounts(farmer,name)
  if(result.changed){
   setState(prev=>({
    ...prev,
    farmers:prev.farmers.map(f=>f.id===farmerId?{...f,livestockCounts:result.livestockCounts}:f)
   }))
   broadcastWorkspaceUpdate('state')
   notify(tr(
    `${result.name} तपाईंको पशु सूचीमा स्थायी रूपमा थपियो।`,
    `${result.name} saved permanently to your animals.`
   ))
  }
  setAnimal('other')
  setCustomAnimal(result.name)
  setChoosingOther(false)
  if(shouldScroll)scrollToService()
  return {species:'other',customName:result.name}
 }

 function handleSelectService(type:ServiceType){
  if(choosingOther&&normalizeCustomAnimalName(customAnimal)){
   saveCustomAnimal(customAnimal,false)
  }
  setService(type)
  setCallScrollTick(n=>n+1)
 }

 function handleCallSubmitted(){
  setAnimal('')
  setCustomAnimal('')
  setChoosingOther(false)
  setService('')
  setTopScrollTick(n=>n+1)
 }

 return <div className="farmer-explorer-result" ref={topRef}>
 <section className="farmer-service-explorer panel">
  <div className="farmer-explorer-heading">
   <PawPrint size={21}/>
   <div>
    <h2>{tr('पशु र सेवा छान्नुहोस्','Choose animal & service')}</h2>
    <p>{tr('पहिले पशु छान्नुहोस्, त्यसपछि आवश्यक सेवा छान्नुहोस्।','Choose the animal first, then choose the service you need.')}</p>
   </div>
  </div>
  <div className="farmer-tree-progress">
   <span className={animal?'done':''}>{tr('१.','1.')} {animal?`${chosenAnimalLabel} ✓`:tr('पशु','Animal')}</span>
   <span className={service?'done':''}>{tr('२.','2.')} {service?`${t(service)} ✓`:tr('सेवा','Service')}</span>
  </div>
  <section className="farmer-tree-panel">
   <h3>{tr('कुन पशुको लागि सेवा चाहिएको हो?','Which animal needs service?')}</h3>
   <div className="animal-photo-grid">
    {coreSpecies.map(item=>{
     const isSelected=animal===item.key
     return <button
      type="button"
      className={'animal-photo-card '+(isSelected?'selected':'')}
      aria-pressed={isSelected}
      key={item.key}
      onClick={()=>{setAnimal(item.key);setCustomAnimal('');setChoosingOther(false);scrollToService()}}
     >
      <div className="animal-photo-media">
       <img decoding="async" className="animal-photo-img" src={item.photo} alt="" aria-hidden="true"/>
       {isSelected&&<i className="animal-photo-check" aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}
      </div>
      <div className="animal-photo-strap">
       <span>{lang==='ne'?item.ne:item.en}</span>
      </div>
     </button>
    })}
    {customAnimals.map(name=>{
     const isSelected=animal==='other'&&!choosingOther&&customAnimal.toLowerCase()===name.toLowerCase()
     return <button
      type="button"
      className={'animal-photo-card '+(isSelected?'selected':'')}
      aria-pressed={isSelected}
      key={'custom:'+name.toLowerCase()}
      onClick={()=>{setAnimal('other');setCustomAnimal(name);setChoosingOther(false);scrollToService()}}
     >
      <div className="animal-photo-media">
       <img decoding="async" className="animal-photo-img" src={animalCardPhoto('other',name)} alt="" aria-hidden="true"/>
       {isSelected&&<i className="animal-photo-check" aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}
      </div>
      <div className="animal-photo-strap">
       <span>{name}</span>
      </div>
     </button>
    })}
    <button
     type="button"
     className={'animal-photo-card '+(choosingOther?'selected':'')}
     aria-pressed={choosingOther}
     onClick={()=>{setAnimal('other');setCustomAnimal('');setChoosingOther(true)}}
    >
     <div className="animal-photo-media">
      <img decoding="async" className="animal-photo-img" src="/animals/other-photo.jpg" alt="" aria-hidden="true"/>
      {choosingOther&&<i className="animal-photo-check" aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}
     </div>
     <div className="animal-photo-strap">
      <span>{tr('अन्य पशु','Other animal')}</span>
     </div>
    </button>
   </div>
   {choosingOther&&<form className="farmer-custom-animal-box" onSubmit={e=>{e.preventDefault();if(normalizeCustomAnimalName(customAnimal))saveCustomAnimal(customAnimal)}}>
    <label>
     {tr('पशुको नाम लेख्नुहोस् (जस्तै: बङ्गुर, कुखुरा, हाँस, कुकुर)','Enter animal name (e.g. Pig, Hen, Duck, Dog)')}
     <input
      autoFocus
      maxLength={60}
      value={customAnimal}
      onChange={e=>setCustomAnimal(e.target.value)}
      placeholder={tr('जस्तै: बङ्गुर, कुखुरा, हाँस, कुकुर','e.g. Pig, Hen, Duck, Dog')}
     />
    </label>
    <div className="inline-actions" style={{margin:0}}>
     <button type="submit" className="primary compact" disabled={!normalizeCustomAnimalName(customAnimal)}>
      <Plus size={16}/> {normalizeCustomAnimalName(customAnimal)?tr(`"${normalizeCustomAnimalName(customAnimal)}" थप्नुहोस्`,`Add "${normalizeCustomAnimalName(customAnimal)}"`):tr('पशु थप्नुहोस्','Add animal')}
     </button>
     <button type="button" className="secondary compact" onClick={()=>{setChoosingOther(false);setCustomAnimal('');setAnimal('')}}>
      <X size={16}/> {tr('रद्द गर्नुहोस्','Cancel')}
     </button>
    </div>
   </form>}
  </section>
  {animal&&<section className="farmer-tree-panel" ref={servicePanelRef}>
   <h3>{tr('कुन सेवा चाहिएको हो?','Which service do you need?')}</h3>
   <div className="service-photo-grid">
    {serviceTypes.map(type=>{
     const isSelected=service===type
     return <button
      type="button"
      className={'animal-photo-card service-photo-card '+(isSelected?'selected':'')}
      aria-pressed={isSelected}
      key={type}
      onClick={()=>handleSelectService(type)}
     >
      <div className="animal-photo-media">
       <img decoding="async" className="animal-photo-img" src={'/services/'+type+'-photo.jpg'} alt="" aria-hidden="true"/>
       {isSelected&&<i className="animal-photo-check" aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}
      </div>
      <div className="animal-photo-strap">
       <span>{t(type)}</span>
      </div>
     </button>
    })}
   </div>
  </section>}
 </section>
 {animal&&service&&<div ref={callPanelRef}>
   <FarmerCallPanel
    farmerId={farmerId}
    initialServiceType={service}
    initialAnimalSpecies={animal}
    initialCustomAnimalName={cleanedCustom}
    hideServiceChoices
    hideSpeciesChoices
    hideRequestHistory
    onSubmitted={handleCallSubmitted}
   />
 </div>}
 <FarmerRequestHistory farmerId={farmerId}/>
 </div>
}
