import {lazy,Suspense,useEffect,useState} from 'react'
import {Box,MapPin,Syringe,HeartPulse} from 'lucide-react'
import {motion,useMotionValue,useReducedMotion,useSpring} from 'motion/react'
import {useApp,displayName} from './store'
const LandscapeScene=lazy(()=>import('./LandscapeScene'))
class SceneBoundary extends React.Component<{children:React.ReactNode;fallback:React.ReactNode},{failed:boolean}>{
 state={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 render(){return this.state.failed?this.props.fallback:this.props.children}
}
import React from 'react'
export function AgriHero({compact=false}:{compact?:boolean}){
 const {state,lang,t,notify,activeUserId}=useApp()
 const [ward,setWard]=useState(1),[scene,setScene]=useState(false),[webgl,setWebgl]=useState(false)
 const reduced=useReducedMotion()
 const mx=useMotionValue(0),my=useMotionValue(0)
 const x=useSpring(mx,{stiffness:100,damping:25}),y=useSpring(my,{stiffness:100,damping:25})
 useEffect(()=>{if(reduced)setScene(false)},[reduced])
 function explore(){
  if(scene){setScene(false);return}
  try{
   const canvas=document.createElement('canvas')
   const gl=canvas.getContext('webgl2')
   setWebgl(!!gl)
   if(gl&&!reduced){gl.getExtension('WEBGL_lose_context')?.loseContext();setScene(true)}
   else notify(lang==='ne'?'यस उपकरणमा स्थिर चित्र उपलब्ध छ।':'A static illustration is available on this device.')
  }catch{setWebgl(false);notify(lang==='ne'?'स्थिर चित्र देखाइएको छ।':'Showing the static illustration.')}
 }
 const count=state.logs.filter(l=>state.farmers.find(f=>f.id===l.farmerId)?.ward===ward).length
 const user=state.users.find(u=>u.id===activeUserId)
 const fallback=<motion.img className="landscape-art" src="/rupa-landscape.svg" alt={lang==='ne'?'रूपाका पहाड र कृषि फार्मको चित्र':'Illustration of terraced hills and a farm'} style={reduced?undefined:{x,y}}/>
 return <section className={'agri-hero '+(compact?'hero-compact':'')} onPointerMove={e=>{if(reduced||scene||e.pointerType!=='mouse')return;const r=e.currentTarget.getBoundingClientRect();mx.set((e.clientX-r.left-r.width/2)/55);my.set((e.clientY-r.top-r.height/2)/55)}} onPointerLeave={()=>{mx.set(0);my.set(0)}}>
 <div className="hero-copy"><div className="hero-eyebrow"><span className="hero-dot"/>{t('brand')}</div><h2>{compact?t('overview'):t('welcome')+' · '+displayName(user,lang)}</h2><p>{compact?t('distribution'):t('wards')+' · '+(user?.wards.join(', ')||'—')}</p>
 <button className="hero-button" onClick={explore} disabled={!!reduced}><Box size={18}/>{scene?(lang==='ne'?'चित्र हेर्नुहोस्':'View illustration'):(lang==='ne'?'३डी दृश्य हेर्नुहोस्':'Explore 3D scene')}</button>
 {(!webgl&&scene===false&&reduced)&&<small>{lang==='ne'?'स्थिर दृश्य':'Static illustration'}</small>}
 </div>
 <div className="hero-visual">{scene?<SceneBoundary fallback={fallback}><Suspense fallback={fallback}><LandscapeScene ward={ward} onWard={setWard}/></Suspense></SceneBoundary>:<>{fallback}<span className="art-badge badge-one" aria-hidden="true"><Syringe size={17}/></span><span className="art-badge badge-two" aria-hidden="true"><HeartPulse size={17}/></span></>}</div>
 <div className="hero-wards"><div className="ward-caption"><MapPin size={15}/>{t('ward')} · {ward} <span>· {count} {t('service')}</span></div><div className="ward-buttons">{[1,2,3,4,5,6,7].map(n=><button key={n} aria-pressed={ward===n} className={ward===n?'ward-selected':''} onClick={()=>setWard(n)}>{n}</button>)}</div></div>
 </section>
}
