import {useState} from 'react'
import {ArrowLeft,ArrowRight,CalendarDays,ClipboardPlus,Landmark,MapPin,Tractor,UserRound,Users} from 'lucide-react'
import {createWorkspaceProfile,type ProfileDraft,type WorkspaceRole} from '../lib/workspaceProfiles'
import {localDate,wardLabel} from '../data/records'
import {formatBilingualDate} from '../lib/nepaliDates'
import {useApp,displayName,id} from './store'
import {LanguageSwitch} from './common'
import {InstallAppButton} from './InstallAppButton'
import {PortalCreditFooter} from './PortalCreditFooter'
import './workspace-start.css'

const roles=[
 {role:'farmer',Icon:Tractor,ne:'किसान पोर्टल',en:'Farmer Workspace',descNe:'पशु ट्याग दर्ता, एआई प्रजनन तथा ब्याउने मिति सूचना र जीपीएस सहित घरमै प्राविधिक बोलाउनुहोस्।',descEn:'Track registered animals, BS/AD AI breeding & calving alerts, and request GPS-verified technician home visits.',highlightsNe:['मेरा पशु र इतिहास','प्रजनन सूचना','प्राविधिक बोलाउनुहोस्'],highlightsEn:['Herd & history','AI reminders','Call technician']},
 {role:'technician',Icon:ClipboardPlus,ne:'प्राविधिक कार्यक्षेत्र',en:'Field Technician',descNe:'सेवा स्थलमै जीपीएस चेकआउट, कृत्रिम गर्भाधान, खोप/उपचार, तस्बिर प्रमाण र पुराना एआई सीएसभी दर्ता।',descEn:'Guided mobile service wizard, on-site GPS checkout, photo proof, farmer call queue, and FY 2083/84 historical AI entry.',highlightsNe:['जीपीएस सेवा चेकआउट','किसान अनुरोध','ऐतिहासिक एआई दर्ता'],highlightsEn:['GPS checkout','Farmer calls','Historical AI CSV']},
 {role:'admin',Icon:Landmark,ne:'प्रशासन र अनुगमन',en:'Municipal Administration',descNe:'वडा १–७ को सेवा प्रमाणीकरण, जीपीएस/नक्सा जाँच, किसान निर्देशिका, सेवा दर र प्राविधिक भुक्तानी ब्याच।',descEn:'Verify field visits with map & anti-spoofing audit, manage Wards 1–7 registry, configure service rates, and print payout reports.',highlightsNe:['प्रमाणीकरण कक्ष','वडा १–७ नक्सा','दर र भुक्तानी रिपोर्ट'],highlightsEn:['Verification queue','Ward 1–7 maps','Rates & payouts']}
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
  if(!result.ok){const messages={name:tr('नाम लेख्नुहोस्।','Enter a name.'),phone:tr('ठीक १० अङ्कको एउटा मात्र मोबाइल नम्बर लेख्नुहोस्।','Enter exactly one 10-digit mobile number.'),duplicate:tr('यो नम्बरको नमुना खाता पहिले नै छ।','A local profile already uses this phone number.'),ward:tr('कम्तीमा एउटा वडा छान्नुहोस्।','Choose at least one ward.'),license:tr('इजाजतपत्र नम्बर लेख्नुहोस्।','Enter the license number.'),license_duplicate:tr('यो इजाजतपत्र नम्बर पहिले नै छ।','This license number is already recorded.')};setError(messages[result.reason]);return}
  setState(s=>({...s,users:[...s.users,result.user],farmers:result.farmer?(s.farmers.some(f=>f.id===result.farmer?.id)?s.farmers.map(f=>f.id===result.farmer?.id?result.farmer!:f):[result.farmer,...s.farmers]):s.farmers}));onOpen(result.user.id,result.user.role)
 }
 return <main className="workspace-start">
  <header className="workspace-brand">
   <div className="brand-lockup">
    <button type="button" className="brand-home-btn" onClick={()=>{setRole(null);setExisting(false);setSelected('');setError('');window.scrollTo(0,0)}} aria-label={tr('गृहपृष्ठमा जानुहोस्','Go to home page')} title={tr('गृहपृष्ठमा जानुहोस्','Go to home page')}>
     <img src="/rupa-logo.png" alt={tr('रूपा गाउँपालिकाको लोगो','Rupa Rural Municipality logo')}/>
     <div>
      <span className="civic-kicker">{tr('कास्की जिल्ला · गण्डकी प्रदेश','Kaski District · Gandaki Province')}</span>
      <strong>{tr('रूपा गाउँपालिका','Rupa Rural Municipality')}</strong>
      <small>{tr('पशु सेवा शाखा · डिजिटल सेवा व्यवस्थापन','Livestock Service Management Section')}</small>
     </div>
    </button>
   </div>
   <div className="portal-top-meta">
    <span className="portal-date-pill"><CalendarDays size={15}/> {formatBilingualDate(localDate(),lang)}</span>
    <LanguageSwitch/>
   </div>
  </header>

  <div className="workspace-body">
   {!role&&!existing?<>
    <section className="portal-hero-card local-hero-card">
     <div className="portal-hero-copy">
      <span className="workspace-badge">{tr('स्थानीय प्रदर्शन कार्यक्षेत्र','Local Demonstration Workspace')}</span>
      <h1>{tr('आफ्नो भूमिका छानेर पशु सेवा कार्यक्षेत्र सुरु गर्नुहोस्','Choose your role to explore Rupa Livestock Services')}</h1>
      <p>{tr('रूपा गाउँपालिकाका वडा १ देखि ७ सम्म कृत्रिम गर्भाधान, गर्भ परीक्षण, खोप, उपचार र जीपीएस प्रमाणित घरदैलो प्राविधिक सेवाको द्विभाषिक कार्यक्षेत्र।','Bilingual, installable municipal workspace for AI breeding schedules, GPS-verified technician visits, vaccination/treatment logs, and Ward 1–7 reporting.')}</p>
      <div className="portal-ward-pills">
       <span className="portal-wards-title"><MapPin size={14}/> {tr('वडा १–७','Wards 1–7')}:</span>
       {wards.map(n=><span className="portal-ward-pill" key={n}>{wardLabel(n,lang)}</span>)}
      </div>
     </div>
     <div className="portal-hero-art">
      <img src="/images/milk-collection.webp" alt={tr('दूध संकलन गर्दै गरेको स्थानीय पशुपालन गतिविधि','Local dairy farming and milk collection activity')}/>
     </div>
    </section>

    {workspaceUsers.some(u=>u.active)&&<section className="quick-profiles"><h2>{tr('पहिलेको स्थानीय प्रोफाइल खोल्नुहोस्','Continue with an existing local profile')}</h2><div className="easy-choices">{workspaceUsers.filter(u=>u.active).slice(0,6).map(u=><button className="easy-choice" key={u.id} onClick={()=>onOpen(u.id,u.role)}><b>{displayName(u,lang)}</b><small>{ne?roles.find(r=>r.role===u.role)?.ne:roles.find(r=>r.role===u.role)?.en}{u.wards?.length?` · ${tr('वडा','Ward')} ${u.wards.join(', ')}`:''}</small></button>)}</div>{workspaceUsers.filter(u=>u.active).length>6&&<button className="secondary" onClick={()=>setExisting(true)}>{tr('सबै प्रोफाइल हेर्नुहोस्','View all profiles')}</button>}</section>}

    <div className="section-head-row">
     <h2>{tr('नयाँ भूमिका प्रोफाइल बनाउनुहोस्','Create a role workspace profile')}</h2>
     {workspaceUsers.some(u=>u.active)&&<button className="secondary compact" onClick={()=>setExisting(true)}><Users size={17}/>{tr('प्रोफाइल सूची','All local profiles')}</button>}
    </div>
    <div className="workspace-roles">{roles.map(({role:r,Icon,ne:n,en,descNe,descEn,highlightsNe,highlightsEn})=><button className="workspace-role" key={r} onClick={()=>choose(r)}>
     <span className="workspace-icon"><Icon size={26}/></span>
     <strong>{ne?n:en}</strong>
     <span>{ne?descNe:descEn}</span>
     <div className="role-highlights">{(ne?highlightsNe:highlightsEn).map(tag=><em key={tag}>{tag}</em>)}</div>
     <b>{tr('प्रोफाइल बनाउनुहोस्','Create profile')} <ArrowRight size={17}/></b>
    </button>)}</div>
   </>:existing?<section className="auth-card local-form-card">
    <button className="text-button" onClick={()=>{setExisting(false);setSelected('')}}><ArrowLeft size={16}/> {tr('पछाडि','Back')}</button>
    <h1>{tr('स्थानीय प्रोफाइल खोल्नुहोस्','Open local profile')}</h1>
    <div className="workspace-form">
     <label>{tr('प्रोफाइल छान्नुहोस्','Choose profile')}<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{tr('छान्नुहोस्','Select')}</option>{roles.map(r=><optgroup key={r.role} label={ne?r.ne:r.en}>{workspaceUsers.filter(u=>u.role===r.role&&u.active).map(u=><option key={u.id} value={u.id}>{displayName(u,lang)}</option>)}</optgroup>)}</select></label>
     <button className="primary" disabled={!selected} onClick={()=>{const u=workspaceUsers.find(x=>x.id===selected);if(u)onOpen(u.id,u.role)}}>{tr('खोल्नुहोस्','Open workspace')} <ArrowRight size={17}/></button>
    </div>
   </section>:<section className="auth-card local-form-card">
    <button className="text-button" onClick={()=>{setRole(null);setError('')}}><ArrowLeft size={16}/> {tr('पछाडि','Back')}</button>
    <h1>{tr('प्रोफाइल बनाउनुहोस्','Create profile')} · {ne?roles.find(r=>r.role===role)?.ne:roles.find(r=>r.role===role)?.en}</h1>
    <form className="workspace-form" onSubmit={save}>{role==='farmer'&&<label>{tr('पहिलेको किसान विवरण छ भने छान्नुहोस्','Choose an existing farmer record if available')}<select value={draft.farmerId||''} onChange={e=>{const f=state.farmers.find(x=>x.id===e.target.value);setDraft(d=>({...d,farmerId:f?.id,name:f?.name||'',phone:f?.phone||'',ward:f?.ward||1,tole:f?.tole||'',tags:f?.animals.join(', ')||''}))}}><option value="">{tr('नयाँ किसान','New farmer')}</option>{state.farmers.filter(f=>!state.users.some(u=>u.role==='farmer'&&u.farmerId===f.id)).map(f=><option key={f.id} value={f.id}>{displayName(f,lang)} · {f.ward}</option>)}</select></label>}
     <label>{tr('पूरा नाम','Full name')}<input autoComplete="name" required value={draft.name} onChange={e=>update('name',e.target.value)}/></label><label>{tr('मोबाइल नम्बर','Mobile number')}<input type="tel" inputMode="numeric" maxLength={25} autoComplete="tel" required placeholder={tr('१० अङ्क (जस्तै ९८१२३४५६७८)','10 digits (e.g. 98XXXXXXXX)')} value={draft.phone} onChange={e=>update('phone',e.target.value)}/></label>
     {role==='farmer'&&<><label>{tr('वडा','Ward')}<select value={draft.ward} onChange={e=>update('ward',Number(e.target.value))}>{wards.map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label><label>{tr('टोल / ठेगाना','Tole / address')}<input value={draft.tole} onChange={e=>update('tole',e.target.value)}/></label><label>{tr('पशु ट्याग नम्बर (छ भने)','Animal tags (if available)')}<input placeholder={tr('जस्तै: गाई-०१, गाई-०२','C-01, C-02')} value={draft.tags} onChange={e=>update('tags',e.target.value)}/></label></>}
     {role==='technician'&&<><label>{tr('इजाजतपत्र नम्बर','Inseminator license number')}<input required value={draft.license} onChange={e=>update('license',e.target.value)}/></label><fieldset><legend>{tr('कार्य क्षेत्रका वडा छान्नुहोस्','Choose assigned wards')}</legend><div className="chips">{wards.map(n=><button type="button" key={n} className={draft.wards.includes(n)?'chip chosen':'chip'} aria-pressed={draft.wards.includes(n)} onClick={()=>update('wards',draft.wards.includes(n)?draft.wards.filter(w=>w!==n):[...draft.wards,n])}>{wardLabel(n,lang)}</button>)}</div></fieldset></>}
     {role==='admin'&&<p>{tr('यो प्रशासनको स्थानीय प्रदर्शन प्रोफाइल हो (सबै ७ वडाको पहुँचसहित)।','This administration profile is local only, with access across all 7 wards.')}</p>}
     {error&&<p role="alert" className="workspace-error">{error}</p>}<button className="primary">{tr('सुरक्षित गरेर खोल्नुहोस्','Save and open')} <ArrowRight size={17}/></button>
    </form>
   </section>}
   <p className="chart-caption"><UserRound size={15}/> {tr('स्थानीय मोडमा विवरण यस ब्राउजरमा मात्र सुरक्षित हुन्छ। साझा डाटाबेस बिना वास्तविक व्यक्तिगत विवरण नराख्नुहोस्।','In local mode, profiles are saved in this browser only. Do not enter real personal data without shared database configuration.')}</p>
  </div>
  <PortalCreditFooter lang={lang}/>
  <InstallAppButton lang={lang} floating/>
 </main>
}
