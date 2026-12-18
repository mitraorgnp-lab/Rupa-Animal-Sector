import {useState} from 'react'
import {motion} from 'motion/react'
import {useApp} from './store'

export function WardChart({counts}:{counts:number[]}){
 const {t}=useApp()
 const [selected,setSelected]=useState(1)
 const max=Math.max(1,...counts)
 return <section className="panel"><h2>{t('distribution')}</h2>
  <div className="ward-chart">{counts.map((count,index)=>{
   const ward=index+1
   return <button key={ward} className={'ward-chart-row '+(selected===ward?'selected':'')} aria-pressed={selected===ward} onClick={()=>setSelected(ward)}>
    <span>{t('ward')} {ward}</span><span className="bar-track"><motion.i initial={{scaleX:0}} animate={{scaleX:1}} transition={{duration:.45}} style={{width:Math.max(2,count/max*100)+'%'}}/></span><b>{count}</b>
   </button>
  })}</div>
  <p className="chart-caption">{t('ward')} {selected} · {counts[selected-1]||0} {t('service')}</p>
 </section>
}
