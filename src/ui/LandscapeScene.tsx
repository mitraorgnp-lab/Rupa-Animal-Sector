import {useEffect,useMemo} from 'react'
import {Canvas,useThree} from '@react-three/fiber'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import * as THREE from 'three'
function Controls(){
 const {camera,gl,invalidate}=useThree()
 useEffect(()=>{
  const controls=new OrbitControls(camera,gl.domElement)
  controls.target.set(0,0,0);controls.enableDamping=false;controls.enablePan=false
  controls.minDistance=7;controls.maxDistance=15;controls.maxPolarAngle=Math.PI/2.2
  const redraw=()=>invalidate()
  controls.addEventListener('change',redraw);controls.update();invalidate()
  return()=>{controls.removeEventListener('change',redraw);controls.dispose();document.body.style.cursor=''}
 },[camera,gl,invalidate])
 return null
}
function Tree({x,z,y}:{x:number;z:number;y:number}){
 return <group position={[x,y,z]}><mesh position={[0,.23,0]}><cylinderGeometry args={[.055,.07,.46,6]}/><meshStandardMaterial color="#775d3b"/></mesh><mesh position={[0,.7,0]}><icosahedronGeometry args={[.4,1]}/><meshStandardMaterial color="#3c8557" flatShading/></mesh></group>
}
function Cow({x,z,buffalo=false}:{x:number;z:number;buffalo?:boolean}){
 return <group position={[x,.32,z]} rotation={[0,-.25,0]} scale={.65}>
  <mesh position={[0,.48,0]}><boxGeometry args={[.85,.48,.38]}/><meshStandardMaterial color={buffalo?'#55564a':'#f2dfb4'}/></mesh>
  <mesh position={[-.17,.58,.19]}><boxGeometry args={[.26,.25,.025]}/><meshStandardMaterial color="#574c3c"/></mesh>
  <mesh position={[.18,.7,0]}><boxGeometry args={[.25,.08,.37]}/><meshStandardMaterial color="#574c3c"/></mesh>
  <mesh position={[.52,.56,0]}><boxGeometry args={[.28,.34,.29]}/><meshStandardMaterial color={buffalo?'#666555':'#e3c99c'}/></mesh>
  {buffalo&&[-1,1].map(side=><mesh key={side} position={[.53,.78,side*.15]} rotation={[side*.8,0,0]}><coneGeometry args={[.055,.26,6]}/><meshStandardMaterial color="#33372d"/></mesh>)}
  {[-.3,.3].flatMap(a=>[-.13,.13].map(b=><mesh key={a+':'+b} position={[a,.2,b]}><boxGeometry args={[.09,.4,.08]}/><meshStandardMaterial color="#665743"/></mesh>))}
 </group>
}
function Landscape({ward,onWard}:{ward:number;onWard:(n:number)=>void}){
 const markers=useMemo(()=>[[-2,1],[-1,-1],[0,1.7],[1,-1.6],[2,.8],[-2,-1.7],[.1,-2.2]],[])
 return <>
 <ambientLight intensity={1.7}/><directionalLight position={[4,8,5]} intensity={2.5}/>
 <mesh position={[0,-.43,0]}><cylinderGeometry args={[3.7,3.5,.5,32]}/><meshStandardMaterial color="#6e9255" flatShading/></mesh>
 {[[-1.8,-2.1,1.5],[.1,-2.35,1.8],[2,-2,1.2]].map(([x,z,s],i)=><mesh key={i} position={[x,.12,z]} scale={[s,.7+s*.2,s*.65]}><icosahedronGeometry args={[1,1]}/><meshStandardMaterial color={['#71a76d','#599a70','#81ae72'][i]} flatShading/></mesh>)}
 {[0,1,2].map(i=><mesh key={i} position={[0,-.15+i*.15,-.1-i*.12]}><cylinderGeometry args={[3.5-i*.38,3.6-i*.38,.17,32]}/><meshStandardMaterial color={['#8dbb65','#a4c974','#76ae62'][i]} flatShading/></mesh>)}
 {Array.from({length:12},(_,i)=><mesh key={i} position={[-2.5+(i%6)*.84,.28,Math.floor(i/6)*1.0+.45]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[.7,.68]}/><meshStandardMaterial color={i%2?'#a4cb75':'#5d9b55'}/></mesh>)}
 <group position={[.8,.3,-.55]}><mesh position={[0,.38,0]}><boxGeometry args={[.9,.76,.8]}/><meshStandardMaterial color="#e5ba7a"/></mesh><mesh position={[0,.86,0]} rotation={[0,Math.PI/4,0]}><coneGeometry args={[.77,.5,4]}/><meshStandardMaterial color="#ae6244" flatShading/></mesh><mesh position={[.1,.25,.405]}><boxGeometry args={[.23,.5,.03]}/><meshStandardMaterial color="#705238"/></mesh></group>
 {[[-2.8,-.7],[-2.5,-1.2],[-2,-2.2],[2.5,-1.1],[2.6,-.5],[1.9,-2.1]].map(([x,z],i)=><Tree key={i} x={x} z={z} y={.2}/>)}
 <Cow x={-1.5} z={1.8}/><Cow x={-.7} z={2.3} buffalo/>
 {markers.map(([x,z],i)=><group key={i} position={[x,.33,z]} onClick={e=>{e.stopPropagation();onWard(i+1)}} onPointerOver={e=>{e.stopPropagation();document.body.style.cursor='pointer'}} onPointerOut={()=>{document.body.style.cursor=''}}>
 <mesh position={[0,.2,0]}><cylinderGeometry args={[.025,.025,.4,8]}/><meshStandardMaterial color="#315b45"/></mesh>
 <mesh position={[0,.46,0]}><sphereGeometry args={[ward===i+1?.18:.13,16,12]}/><meshStandardMaterial color={ward===i+1?'#f2aa35':'#087e59'}/></mesh>
 </group>)}
 <Controls/>
 </>
}
export default function LandscapeScene({ward,onWard}:{ward:number;onWard:(n:number)=>void}){
 return <Canvas frameloop="demand" dpr={[1,1.5]} camera={{position:[7,6,8],fov:37}} gl={{antialias:true,alpha:true}}><Landscape ward={ward} onWard={onWard}/></Canvas>
}
