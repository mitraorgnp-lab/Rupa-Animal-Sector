import {useState} from 'react'
import {ArrowLeft,GitBranch,Stethoscope,PawPrint} from 'lucide-react'
import {serviceTypes,type AnimalSpecies,type ServiceType} from '../data/records'
import {useApp} from './store'
import {FarmerCallPanel} from './TechnicianCallPanel'

type StartPath='service'|'animal'|null
const species:{key:AnimalSpecies;ne:string;en:string}[]=[
 {key:'cow',ne:'गाई',en:'Cow'},
 {key:'buffalo',ne:'भैंसी',en:'Buffalo'},
 {key:'goat',ne:'बाख्रा',en:'Goat'},
 {key:'other',ne:'अन्य पशु',en:'Other animals'}
]
export function FarmerServiceExplorer({farmerId}:{farmerId:string}){
 const {t,lang}=useApp()
 const [path,setPath]=useState<StartPath>(null)
 const [service,setService]=useState<ServiceType|''>('')
 const [animal,setAnimal]=useState<AnimalSpecies|''>('')
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const reset=()=>{setPath(null);setService('');setAnimal('')}
 const chooseService=()=> <section className="farmer-tree-panel">
  <h3>{tr('कुन सेवा चाहिएको हो?','Which service do you need?')}</h3>
  <div className="farmer-tree-grid">
   {serviceTypes.map(type=><button type="button" className={'farmer-tree-choice '+(service===type?'selected':'')} key={type} onClick={()=>setService(type)}>
    <img src={'/services/'+type+'.svg'} alt="" aria-hidden="true"/>
    <span>{t(type)}</span>
   </button>)}
  </div>
 </section>
 const chooseAnimal=()=> <section className="farmer-tree-panel">
  <h3>{tr('कुन पशुको लागि सेवा चाहिएको हो?','Which animal needs service?')}</h3>
  <div className="farmer-tree-grid">
   {species.map(item=><button type="button" className={'farmer-tree-choice '+(animal===item.key?'selected':'')} key={item.key} onClick={()=>setAnimal(item.key)}>
    <img src={'/animals/'+item.key+'.svg'} alt="" aria-hidden="true"/>
    <span>{lang==='ne'?item.ne:item.en}</span>
   </button>)}
  </div>
 </section>
 if(service&&animal){
  return <section className="farmer-explorer-result">
   <div className="farmer-explorer-breadcrumb">
    <span>{t(service)}</span><span>›</span><span>{species.find(x=>x.key===animal)?.[lang==='ne'?'ne':'en']}</span>
    <button type="button" className="text-button" onClick={reset}><ArrowLeft size={15}/>{tr('विकल्प परिवर्तन गर्नुहोस्','Change choices')}</button>
   </div>
   <FarmerCallPanel farmerId={farmerId} initialServiceType={service} initialAnimalSpecies={animal} hideServiceChoices hideSpeciesChoices/>
  </section>
 }
 return <section className="farmer-service-explorer panel">
  <div className="farmer-explorer-heading">
   <GitBranch size={21}/>
   <div><h2>{tr('आफ्नो आवश्यकता अनुसार सेवा खोज्नुहोस्','Find a service your way')}</h2><p>{tr('सेवा वा पशु — जुनसुकैबाट सुरु गर्न सक्नुहुन्छ।','Start with either the service or the animal.')}</p></div>
  </div>
  {!path?<div className="farmer-tree-grid farmer-tree-start">
   <button type="button" className="farmer-tree-choice farmer-tree-start-choice" onClick={()=>setPath('service')}>
    <Stethoscope size={30}/><strong>{tr('सेवाबाट खोज्नुहोस्','Browse by service')}</strong><small>{tr('उपचार, खोप, गर्भ परीक्षण…','Treatment, vaccination, pregnancy check…')}</small>
   </button>
   <button type="button" className="farmer-tree-choice farmer-tree-start-choice" onClick={()=>setPath('animal')}>
    <PawPrint size={30}/><strong>{tr('पशुबाट खोज्नुहोस्','Browse by animal')}</strong><small>{tr('गाई, भैंसी, बाख्रा…','Cow, buffalo, goat…')}</small>
   </button>
  </div>:<>
   <div className="farmer-tree-progress">
    <span className={service?'done':''}>{tr('सेवा','Service')}{service?' ✓':''}</span>
    <span className={animal?'done':''}>{tr('पशु','Animal')}{animal?' ✓':''}</span>
   </div>
   {path==='service'?<>{chooseService()}{service&&chooseAnimal()}</>:<>{chooseAnimal()}{animal&&chooseService()}</>}
   <button type="button" className="text-button" onClick={reset}><ArrowLeft size={15}/>{tr('सुरुमा फर्कनुहोस्','Start again')}</button>
  </>}
 </section>
}
