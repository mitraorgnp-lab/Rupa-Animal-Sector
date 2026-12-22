import type {Farmer,ServiceType,User} from '../data/records.ts'
import {wardLabel} from '../data/records.ts'
import {sortRequestsFifo,type TechnicianRequest} from './technicianRequests.ts'
import {isActiveTodayWardRequest} from './technicianRetention.ts'

export interface BeepSegment {
 durationMs:number
 freqHz:number
 harmonicHz:number
 gain:number
}

// Unique dispatch-style 3-pulse long-beep cadence (~2.25 s total) so technicians
// immediately distinguish an incoming farmer ward request from ordinary phone pings.
export const LONG_BEEP_SEGMENTS:readonly BeepSegment[]=[
 {durationMs:550,freqHz:880,harmonicHz:1320,gain:0.82},
 {durationMs:170,freqHz:0,harmonicHz:0,gain:0},
 {durationMs:830,freqHz:1046.5,harmonicHz:1568,gain:0.9},
 {durationMs:150,freqHz:0,harmonicHz:0,gain:0},
 {durationMs:550,freqHz:880,harmonicHz:1320,gain:0.82}
]

// Synchronized vibration pattern matching the 3 long beeps for Android phones.
export const LONG_BEEP_VIBRATE_PATTERN:readonly number[]=[550,170,830,150,550]

export const RECENT_UNSEEN_WINDOW_MS=2*60*1000

const SERVICE_NAMES:Record<ServiceType,[string,string]>={
 ai:['कृत्रिम गर्भधान','Artificial insemination'],
 pd:['गर्भ परीक्षण','Pregnancy diagnosis'],
 vaccination:['खोप सेवा','Vaccination'],
 treatment:['उपचार / जुकाको औषधी','Treatment / deworming'],
 other:['अन्य पशु सेवा','Other livestock service']
}

export function getResponsiblePendingRequests(input:{
 requests:TechnicianRequest[]|undefined
 farmers:Farmer[]
 technician:User|undefined
 todayAd:string
}):TechnicianRequest[]{
 const {requests,farmers,technician,todayAd}=input
 if(!technician||technician.role!=='technician'||!technician.active||!technician.wards.length)return []
 const farmerMap=new Map(farmers.map(f=>[f.id,f]))
 const matching=(requests||[]).filter(req=>{
  if(req.status!=='pending')return false
  if(!isActiveTodayWardRequest(req,todayAd))return false
  const farmer=farmerMap.get(req.farmerId)
  if(!farmer)return false
  return technician.wards.includes(farmer.ward)
 })
 return sortRequestsFifo(matching)
}

export function findNewWardRequestsForTechnician(input:{
 requests:TechnicianRequest[]|undefined
 farmers:Farmer[]
 technician:User|undefined
 todayAd:string
 seenIds:Set<string>
 isInitialHydration?:boolean
 nowMs?:number
}):TechnicianRequest[]{
 const pending=getResponsiblePendingRequests(input)
 const nowMs=input.nowMs??Date.now()
 return pending.filter(req=>{
  if(input.seenIds.has(req.id))return false
  // On the very first load of the day with no saved seen-list, avoid alerting stale older calls,
  // while still alerting brand-new requests created within the last 2 minutes.
  if(input.isInitialHydration){
   const createdMs=Date.parse(req.requestedAt)
   if(Number.isFinite(createdMs)&&nowMs-createdMs>RECENT_UNSEEN_WINDOW_MS)return false
  }
  return true
 })
}

export interface WardAlertPayload {
 requestId:string
 title:string
 body:string
 tag:string
 farmerName:string
 wardText:string
 serviceText:string
}

export function buildWardAlertPayload(
 req:TechnicianRequest,
 farmer:Farmer|undefined,
 lang:'ne'|'en'
):WardAlertPayload{
 const ne=lang==='ne'
 const farmerName=farmer?(ne?(farmer.nameNe||farmer.name):farmer.name):(ne?'किसान':'Farmer')
 const wardText=farmer?`${wardLabel(farmer.ward,lang)}${farmer.tole?` · ${farmer.tole}`:''}`:''
 const serviceText=SERVICE_NAMES[req.serviceType]?.[ne?0:1]||req.serviceType
 const title=ne
  ?`नयाँ वडा अनुरोध${farmer?` (${wardLabel(farmer.ward,'ne')})`:''}`
  :`New Ward Request${farmer?` (${wardLabel(farmer.ward,'en')})`:''}`
 const bodyParts=[farmerName,wardText,serviceText,req.notes?.trim()].filter(Boolean)
 return {
  requestId:req.id,
  title,
  body:bodyParts.join(' · '),
  tag:`rupa-ward-req-${req.id}`,
  farmerName,
  wardText,
  serviceText
 }
}

// Synthesizes a valid 16-bit mono PCM WAV buffer of the unique 3-pulse long beep
// so mobile browsers have a zero-dependency audio fallback whenever Web Audio is suspended.
export function generateLongBeepWavBytes(
 segments:readonly BeepSegment[]=LONG_BEEP_SEGMENTS,
 sampleRate=16000
):Uint8Array{
 const totalSamples=segments.reduce((sum,seg)=>sum+Math.round((seg.durationMs/1000)*sampleRate),0)
 const dataSize=totalSamples*2
 const buffer=new ArrayBuffer(44+dataSize)
 const view=new DataView(buffer)
 const writeAscii=(offset:number,text:string)=>{
  for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i))
 }

 // Standard RIFF/WAVE PCM header
 writeAscii(0,'RIFF')
 view.setUint32(4,36+dataSize,true)
 writeAscii(8,'WAVE')
 writeAscii(12,'fmt ')
 view.setUint32(16,16,true) // PCM chunk size
 view.setUint16(20,1,true)  // PCM format
 view.setUint16(22,1,true)  // mono
 view.setUint32(24,sampleRate,true)
 view.setUint32(28,sampleRate*2,true) // byte rate
 view.setUint16(32,2,true)  // block align
 view.setUint16(34,16,true) // bits per sample
 writeAscii(36,'data')
 view.setUint32(40,dataSize,true)

 const fadeSamples=Math.round(0.015*sampleRate) // 15 ms smooth click-free attack/release
 let cursor=0
 for(const seg of segments){
  const count=Math.round((seg.durationMs/1000)*sampleRate)
  for(let i=0;i<count;i++){
   let sample=0
   if(seg.freqHz>0&&seg.gain>0){
    const t=i/sampleRate
    const envIn=i<fadeSamples?i/fadeSamples:1
    const envOut=i>=count-fadeSamples?(count-1-i)/fadeSamples:1
    const env=Math.max(0,Math.min(1,envIn,envOut))
    const fundamental=Math.sin(2*Math.PI*seg.freqHz*t)
    const harmonic=seg.harmonicHz>0?0.28*Math.sin(2*Math.PI*seg.harmonicHz*t):0
    sample=(fundamental+harmonic)*0.72*seg.gain*env
   }
   const clamped=Math.max(-1,Math.min(1,sample))
   view.setInt16(44+(cursor+i)*2,Math.round(clamped*32767),true)
  }
  cursor+=count
 }

 return new Uint8Array(buffer)
}
