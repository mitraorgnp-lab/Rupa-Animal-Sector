import {useState} from 'react'
import {ArrowLeft,ArrowRight,ClipboardPlus,Landmark,Tractor,UserRound,Users} from 'lucide-react'
import {createWorkspaceProfile,type ProfileDraft,type WorkspaceRole} from '../lib/workspaceProfiles'
import {wardLabel} from '../data/records'
import {useApp,displayName,id} from './store'
import {LanguageSwitch} from './common'
import './workspace-start.css'

const roles=[
 {role:'farmer',Icon:Tractor,ne:'किसान',en:'Farmer',descNe:'आफ्ना पशु, सेवा इतिहास र सूचना हेर्नुहोस्।',descEn:'View your animals, service history and reminders.'},
 {role:'technician',Icon:ClipboardPlus,ne:'प्राविधिक',en:'Technician',descNe:'सेवा दर्ता, भ्रमण र किसानका जवाफ हेर्नुहोस्।',descEn:'Record visits and view farmer responses.'},
 {role:'admin',Icon:Landmark,ne:'प्रशासन',en:'Administration',descNe:'सेवा समीक्षा, किसान सूची र रिपोर्ट हेर्नुहोस्।',descEn:'Review services, farmer records and reports.'}
] as const
const wards=[1,2,3,4,5,6,7]
export function WorkspaceStart({onOpen}:{onOpen:(id:string,role:WorkspaceRole)=>void}){
 const {state,setState,lang,workspaceUsers}=useApp()
 const [role,setRole]=useState<WorkspaceRole|null>(null),[existing,setExisting]=useState(false)
 const [draft,setDraft]=useState<ProfileDraft>({role:'farmer',name:'',phone:'',ward:1,tole:'',license:'',wards:[],tags:''})
 const [error,setError]=useState(''),[selected,setSelected]=useState('')
 const ne=lang==='ne',tr=(n:string,e:string)=>ne?n:e
 const update=<K extends keyof ProfileDraft>(key:K,value:ProfileDraft[K])=>setDraft(d=>({...d,[key]:value}))
 function choose(r:WorkspaceRole){setRole(r);setDraft({role:r,name:'',phone:'',ward:1,tole:'',license:'',wards:[],tags:''});setError('')}
 function save(e:React.FormEvent){e.preventDefault();const result=createWorkspaceProfile(draft,state.users,state.farmers,id)
  if(!result.ok){const messages={name:tr('नाम लेख्नुहोस्।','Enter a name.'),phone:tr('मान्य मोबाइल नम्बर लेख्नुहोस्।','Enter a valid phone number.'),duplicate:tr('यो नम्बरको नमुना खाता पहिले नै छ।','A local profile already uses this phone number.'),ward:tr('कम्तीमा एउटा वडा छान्नुहोस्।','Choose at least one ward.'),license:tr('इजाजतपत्र नम्बर लेख्नुहोस्।','Enter the license number.'),license_duplicate:tr('यो इजाजतपत्र नम्बर पहिले नै छ।','This license number is already recorded.')};setError(messages[result.reason]);return}
  setState(s=>({...s,users:[...s.users,result.user],farmers:result.farmer?(s.farmers.some(f=>f.id===result.farmer?.id)?s.farmers.map(f=>f.id===result.farmer?.id?result.farmer!:f):[result.farmer,...s.farmers]):s.farmers}));onOpen(result.user.id,result.user.role)
 }
 return <main className="workspace-start"><div className="workspace-brand"><div className="brand-lockup"><img src="/icon.svg" alt=""/><div><strong>{tr('रूपा गाउँपालिका','Rupa Rural Municipality')}</strong><small>{tr('पशु सेवा व्यवस्थापन','Livestock services')}</small></div></div><LanguageSwitch/></div>
 <div className="workspace-body"><span className="workspace-badge">{tr('स्थानीय कार्यक्षेत्र','Local workspace')}</span>
 {!role&&!existing?<><h1>{tr('आफ्नो कार्यक्षेत्र छान्नुहोस्','Choose your workspace')}</h1><p>{tr('तल आफ्नो भूमिका छानेर स्थानीय प्रोफाइल बनाउनुहोस्।','Choose your role to prepare a local profile.')}</p>
 {workspaceUsers.some(u=>u.active)&&<section className="quick-profiles"><h2>{tr('पहिलेको प्रोफाइल खोल्नुहोस्','Open an existing profile')}</h2><div className="easy-choices">{workspaceUsers.filter(u=>u.active).slice(0,6).map(u=><button className="easy-choice" key={u.id} onClick={()=>onOpen(u.id,u.role)}><b>{displayName(u,lang)}</b><small>{ne?roles.find(r=>r.role===u.role)?.ne:roles.find(r=>r.role===u.role)?.en}</small></button>)}</div>{workspaceUsers.filter(u=>u.active).length>6&&<button className="secondary" onClick={()=>setExisting(true)}>{tr('सबै प्रोफाइल हेर्नुहोस्','View all profiles')}</button>}</section>}
 <h2>{tr('नयाँ प्रोफाइल बनाउनुहोस्','Create a new profile')}</h2>
 <div className="workspace-roles">{roles.map(({role:r,Icon,ne:n,en,descNe,descEn})=><button className="workspace-role" key={r} onClick={()=>choose(r)}><span className="workspace-icon"><Icon size={27}/></span><strong>{ne?n:en}</strong><span>{ne?descNe:descEn}</span><b>{tr('प्रोफाइल बनाउनुहोस्','Create profile')} <ArrowRight size={17}/></b></button>)}</div>
 <button className="secondary workspace-existing" onClick={()=>setExisting(true)}><Users size={19}/>{tr('पहिलेको स्थानीय प्रोफाइल खोल्नुहोस्','Open a local profile')}</button></>:existing?<><button className="text-button" onClick={()=>{setExisting(false);setSelected('')}}><ArrowLeft size={16}/> {tr('पछाडि','Back')}</button><h1>{tr('स्थानीय प्रोफाइल खोल्नुहोस्','Open local profile')}</h1><label>{tr('प्रोफाइल छान्नुहोस्','Choose profile')}<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{tr('छान्नुहोस्','Select')}</option>{roles.map(r=><optgroup key={r.role} label={ne?r.ne:r.en}>{workspaceUsers.filter(u=>u.role===r.role&&u.active).map(u=><option key={u.id} value={u.id}>{displayName(u,lang)}</option>)}</optgroup>)}</select></label><button className="primary" disabled={!selected} onClick={()=>{const u=workspaceUsers.find(x=>x.id===selected);if(u)onOpen(u.id,u.role)}}>{tr('खोल्नुहोस्','Open')} <ArrowRight size={17}/></button></>:<>
 <button className="text-button" onClick={()=>{setRole(null);setError('')}}><ArrowLeft size={16}/> {tr('पछाडि','Back')}</button><h1>{tr('प्रोफाइल बनाउनुहोस्','Create profile')} · {ne?roles.find(r=>r.role===role)?.ne:roles.find(r=>r.role===role)?.en}</h1>
 <form className="workspace-form" onSubmit={save}>{role==='farmer'&&<label>{tr('पहिलेको किसान विवरण छ भने छान्नुहोस्','Choose an existing farmer record if available')}<select value={draft.farmerId||''} onChange={e=>{const f=state.farmers.find(x=>x.id===e.target.value);setDraft(d=>({...d,farmerId:f?.id,name:f?.name||'',phone:f?.phone||'',ward:f?.ward||1,tole:f?.tole||'',tags:f?.animals.join(', ')||''}))}}><option value="">{tr('नयाँ किसान','New farmer')}</option>{state.farmers.filter(f=>!state.users.some(u=>u.role==='farmer'&&u.farmerId===f.id)).map(f=><option key={f.id} value={f.id}>{displayName(f,lang)} · {f.ward}</option>)}</select></label>}
 <label>{tr('पूरा नाम','Full name')}<input autoComplete="name" required value={draft.name} onChange={e=>update('name',e.target.value)}/></label><label>{tr('मोबाइल नम्बर','Mobile number')}<input type="tel" autoComplete="tel" required value={draft.phone} onChange={e=>update('phone',e.target.value)}/></label>
 {role==='farmer'&&<><label>{tr('वडा','Ward')}<select value={draft.ward} onChange={e=>update('ward',Number(e.target.value))}>{wards.map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label><label>{tr('टोल / ठेगाना','Tole / address')}<input value={draft.tole} onChange={e=>update('tole',e.target.value)}/></label><label>{tr('पशु ट्याग नम्बर (छ भने)','Animal tags (if available)')}<input placeholder="C-01, C-02" value={draft.tags} onChange={e=>update('tags',e.target.value)}/></label></>}
 {role==='technician'&&<><label>{tr('इजाजतपत्र नम्बर','Inseminator license number')}<input required value={draft.license} onChange={e=>update('license',e.target.value)}/></label><fieldset><legend>{tr('कार्य क्षेत्रका वडा छान्नुहोस्','Choose assigned wards')}</legend><div className="chips">{wards.map(n=><button type="button" key={n} className={draft.wards.includes(n)?'chip chosen':'chip'} aria-pressed={draft.wards.includes(n)} onClick={()=>update('wards',draft.wards.includes(n)?draft.wards.filter(w=>w!==n):[...draft.wards,n])}>{wardLabel(n,lang)}</button>)}</div></fieldset></>}
 {role==='admin'&&<p>{tr('यो प्रशासनको स्थानीय प्रोफाइल हो।','This administration profile is local only.')}</p>}
 {error&&<p role="alert" className="workspace-error">{error}</p>}<button className="primary">{tr('सुरक्षित गरेर खोल्नुहोस्','Save and open')} <ArrowRight size={17}/></button></form></>}
 <p className="chart-caption"><UserRound size={15}/> {tr('विवरण यस ब्राउजरमा मात्र सुरक्षित हुन्छ। वास्तविक व्यक्तिगत विवरण नराख्नुहोस्।','Profiles are saved in this browser only. Do not enter real personal data.')}</p></div></main>
}
