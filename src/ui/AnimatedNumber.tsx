import {useEffect,useState} from 'react'
import {animate,useReducedMotion} from 'motion/react'
export function AnimatedNumber({value}:{value:number}){
 const reduced=useReducedMotion()
 const [shown,setShown]=useState(value)
 useEffect(()=>{
  if(reduced){setShown(value);return}
  const controls=animate(0,value,{duration:.55,ease:'easeOut',onUpdate:n=>setShown(Math.round(n))})
  return()=>controls.stop()
 },[value,reduced])
 return <span>{shown.toLocaleString()}</span>
}
