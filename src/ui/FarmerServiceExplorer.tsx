import {useMemo,useState} from 'react'
import {ArrowLeft,PawPrint} from 'lucide-react'
import {serviceTypes,type AnimalSpecies,type ServiceType} from '../data/records'
import {extractCustomAnimalTypes,normalizeCustomAnimalName} from '../lib/farmerLivestock'
import {useApp} from './store'
import {FarmerCallPanel} from './TechnicianCallPanel'

const coreSpecies:{key:Exclude<AnimalSpecies,'other'>;ne:string;en:string}[]=[
 {key:'cow',ne:'गाई',en:'Cow'},
 {key:'buffalo',ne:'भैंसी',en:'Buffalo'},
 {key:'goat',ne:'बाख्रा',en:'Goat'}
]
export function FarmerServiceExplorer({farmerId}:{farmerId:string}){
 const {state,t,lang}=useApp()
 const farmer=state.farmers.find(f=>f.id===farmerId)
 const customAnimals=useMemo(()=>extractCustomAnimalTypes(farmer),[farmer])
 const [animal,setAnimal]=useState<AnimalSpecies|''>('')
 const [customAnimal,setCustomAnimal]=useState('')
 const [choosingOther,setChoosingOther]=useState(false)
 const [service,setService]=useState<ServiceType|''>('')
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const reset=()=>{setAnimal('');setCustomAnimal('');setChoosingOther(false);setService('')}
 const cleanedCustom=animal==='other'?normalizeCustomAnimalName(customAnimal):''
 const chosenAnimalLabel=animal==='other'
  ?(cleanedCustom||tr('अन्य पशु','Other animal'))
  :(coreSpecies.find(x=>x.key===animal)?.[lang==='ne'?'ne':'en']||'')

 if(service&&animal){
  return <section className="farmer-explorer-result">
   <div className="farmer-explorer-breadcrumb">
    <span>{chosenAnimalLabel}</span><span>›</span><span>{t(service)}</span>
    <button type="button" className="text-button" onClick={reset}><ArrowLeft size={15}/>{tr('विकल्प परिवर्तन गर्नुहोस्','Change choices')}</button>
   </div>
   <FarmerCallPanel
    farmerId={farmerId}
    initialServiceType={service}
    initialAnimalSpecies={animal}
    initialCustomAnimalName={cleanedCustom}
    hideServiceChoices
    hideSpeciesChoices
   />
  </section>
 }
 return <section className="farmer-service-explorer panel">
  <div className="farmer-explorer-heading">
   <PawPrint size={21}/>
   <div>
    <h2>{tr('पशु र सेवा छान्नुहोस्','Choose animal & service')}</h2>
    <p>{tr('पहिले पशु छान्नुहोस्, त्यसपछि आवश्यक सेवा छान्नुहोस्।','Choose the animal first, then choose the service you need.')}</p>
   </div>
  </div>
  <div className="farmer-tree-progress">
   <span className={animal?'done':''}>1. {animal?`${chosenAnimalLabel} ✓`:tr('पशु','Animal')}</span>
   <span className={service?'done':''}>2. {tr('सेवा','Service')}{service?' ✓':''}</span>
  </div>
  <section className="farmer-tree-panel">
   <h3>{tr('कुन पशुको लागि सेवा चाहिएको हो?','Which animal needs service?')}</h3>
   <div className="farmer-tree-grid">
    {coreSpecies.map(item=><button
     type="button"
     className={'farmer-tree-choice '+(animal===item.key?'selected':'')}
     key={item.key}
     onClick={()=>{setAnimal(item.key);setCustomAnimal('');setChoosingOther(false)}}
    >
     <img src={'/animals/'+item.key+'.svg'} alt="" aria-hidden="true"/>
     <span>{lang==='ne'?item.ne:item.en}</span>
    </button>)}
    {customAnimals.map(name=>{
     const isSelected=animal==='other'&&!choosingOther&&customAnimal.toLowerCase()===name.toLowerCase()
     return <button
      type="button"
      className={'farmer-tree-choice '+(isSelected?'selected':'')}
      key={'custom:'+name.toLowerCase()}
      onClick={()=>{setAnimal('other');setCustomAnimal(name);setChoosingOther(false)}}
     >
      <img src="/animals/other.svg" alt="" aria-hidden="true"/>
      <span>{name}</span>
     </button>
    })}
    <button
     type="button"
     className={'farmer-tree-choice '+(choosingOther?'selected':'')}
     onClick={()=>{setAnimal('other');setCustomAnimal('');setChoosingOther(true)}}
    >
     <img src="/animals/other.svg" alt="" aria-hidden="true"/>
     <span>{tr('अन्य पशु','Other animal')}</span>
    </button>
   </div>
   {choosingOther&&<div className="farmer-custom-animal-box">
    <label>
     {tr('पशुको नाम लेख्नुहोस् (जस्तै: कुकुर)','Enter animal name (e.g. Dog)')}
     <input
      maxLength={60}
      value={customAnimal}
      onChange={e=>setCustomAnimal(e.target.value)}
      placeholder={tr('जस्तै: कुकुर, बङ्गुर, कुखुरा','e.g. Dog, Pig, Poultry')}
     />
    </label>
   </div>}
  </section>
  {animal&&<section className="farmer-tree-panel">
   <h3>{tr('कुन सेवा चाहिएको हो?','Which service do you need?')}</h3>
   <div className="farmer-tree-grid">
    {serviceTypes.map(type=><button
     type="button"
     className={'farmer-tree-choice '+(service===type?'selected':'')}
     key={type}
     onClick={()=>setService(type)}
    >
     <img src={'/services/'+type+'.svg'} alt="" aria-hidden="true"/>
     <span>{t(type)}</span>
    </button>)}
   </div>
  </section>}
 </section>
}
