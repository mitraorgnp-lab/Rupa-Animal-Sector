import {distanceMeters,isValidCoordinates,type GeoPoint} from './geoMath.ts'

export type LocationSource='android_capacitor'|'android_webview'|'web_browser'
export type IntegrityRiskLevel='trusted'|'unverified_web'|'suspicious'|'spoofed'

export type IntegrityFlag=
 |'mock_location_os'
 |'mock_app_enabled'
 |'play_integrity_failed'
 |'device_rooted'
 |'impossible_travel'
 |'synthetic_accuracy'
 |'web_fallback_unverified_os'

export interface NativeLocationReading {
 lat:number
 lng:number
 accuracy:number|null
 altitude?:number|null
 speed?:number|null
 timestamp?:number
 isMock:boolean
 mockAppEnabled?:boolean
 provider?:string
 playIntegrityPassed?:boolean|null
 deviceRooted?:boolean|null
}

export interface LocationIntegrity {
 source:LocationSource
 riskLevel:IntegrityRiskLevel
 flags:IntegrityFlag[]
 isMockOs:boolean|null
 mockAppEnabled:boolean|null
 playIntegrityPassed:boolean|null
 deviceRooted:boolean|null
 provider?:string
 travelSpeedKmh?:number
}

export interface VerifiedGeoPoint extends GeoPoint {
 integrity:LocationIntegrity
}

export interface LocationSecurityAlert {
 id:string
 requestId:string
 farmerId:string
 technicianUserId:string
 detectedAt:string
 source:LocationSource
 riskLevel:IntegrityRiskLevel
 flags:IntegrityFlag[]
 reportedLocation?:GeoPoint
 travelSpeedKmh?:number
}

export interface PriorCompletionSample {
 completedByUserId?:string
 completedAt?:string
 completionLocation?:GeoPoint
}

// Maximum plausible average speed across rural hilly roads in Rupa Municipality.
export const MAX_PLAUSIBLE_TRAVEL_KMH=120
export const MIN_TRAVEL_CHECK_DISTANCE_M=300
export const MAX_TRAVEL_WINDOW_MS=2*60*60*1000

export function detectImpossibleTravel(
 technicianUserId:string,
 currentPoint:{lat:number;lng:number}|null|undefined,
 currentTimestampIso:string,
 priorCompletions:PriorCompletionSample[]
):{flagged:boolean;speedKmh?:number;distanceMeters?:number;elapsedSeconds?:number}{
 if(!technicianUserId||!isValidCoordinates(currentPoint))return {flagged:false}
 const nowMs=Date.parse(currentTimestampIso)
 if(!Number.isFinite(nowMs))return {flagged:false}

 let worstSpeed=0
 let worstDist=0
 let worstElapsed=0

 for(const item of priorCompletions){
  if(item.completedByUserId!==technicianUserId)continue
  if(!item.completedAt||!isValidCoordinates(item.completionLocation))continue
  const prevMs=Date.parse(item.completedAt)
  if(!Number.isFinite(prevMs))continue
  const elapsedMs=Math.abs(nowMs-prevMs)
  if(elapsedMs<=0||elapsedMs>MAX_TRAVEL_WINDOW_MS)continue
  const dist=distanceMeters(item.completionLocation,currentPoint)
  if(dist<MIN_TRAVEL_CHECK_DISTANCE_M)continue
  const hours=elapsedMs/3600000
  const speedKmh=dist/1000/hours
  if(speedKmh>MAX_PLAUSIBLE_TRAVEL_KMH&&speedKmh>worstSpeed){
   worstSpeed=Math.round(speedKmh)
   worstDist=Math.round(dist)
   worstElapsed=Math.round(elapsedMs/1000)
  }
 }

 if(worstSpeed>0){
  return {flagged:true,speedKmh:worstSpeed,distanceMeters:worstDist,elapsedSeconds:worstElapsed}
 }
 return {flagged:false}
}

export function evaluateNativeIntegrity(
 reading:NativeLocationReading,
 source:'android_capacitor'|'android_webview'
):LocationIntegrity{
 const flags:IntegrityFlag[]=[]
 if(reading.isMock)flags.push('mock_location_os')
 if(reading.mockAppEnabled)flags.push('mock_app_enabled')
 if(reading.playIntegrityPassed===false)flags.push('play_integrity_failed')
 if(reading.deviceRooted===true)flags.push('device_rooted')
 if(reading.accuracy!==null&&Number.isFinite(reading.accuracy)&&reading.accuracy<=0){
  flags.push('synthetic_accuracy')
 }

 const isSpoofed=flags.includes('mock_location_os')||flags.includes('mock_app_enabled')||flags.includes('play_integrity_failed')
 const isSuspicious=flags.includes('device_rooted')||flags.includes('synthetic_accuracy')
 const riskLevel:IntegrityRiskLevel=isSpoofed?'spoofed':isSuspicious?'suspicious':'trusted'

 return {
  source,
  riskLevel,
  flags,
  isMockOs:Boolean(reading.isMock),
  mockAppEnabled:reading.mockAppEnabled??false,
  playIntegrityPassed:reading.playIntegrityPassed??null,
  deviceRooted:reading.deviceRooted??null,
  provider:reading.provider||'fused'
 }
}

export function evaluateWebIntegrity(point:GeoPoint):LocationIntegrity{
 const flags:IntegrityFlag[]=['web_fallback_unverified_os']
 if(point.accuracy!==null&&Number.isFinite(point.accuracy)&&point.accuracy<=0){
  flags.push('synthetic_accuracy')
 }
 const riskLevel:IntegrityRiskLevel=flags.includes('synthetic_accuracy')?'suspicious':'unverified_web'
 return {
  source:'web_browser',
  riskLevel,
  flags,
  isMockOs:null,
  mockAppEnabled:null,
  playIntegrityPassed:null,
  deviceRooted:null,
  provider:'browser_geolocation'
 }
}

export function enrichIntegrityWithHistory(
 base:LocationIntegrity|undefined,
 technicianUserId:string,
 currentPoint:GeoPoint|null|undefined,
 currentTimestampIso:string,
 priorCompletions:PriorCompletionSample[]
):LocationIntegrity|undefined{
 if(!base)return undefined
 const travel=detectImpossibleTravel(technicianUserId,currentPoint,currentTimestampIso,priorCompletions)
 if(!travel.flagged)return base
 const flags:IntegrityFlag[]=base.flags.includes('impossible_travel')?base.flags:[...base.flags,'impossible_travel']
 const riskLevel:IntegrityRiskLevel=base.riskLevel==='spoofed'?'spoofed':'suspicious'
 return {...base,flags,riskLevel,travelSpeedKmh:travel.speedKmh}
}

export function isSpoofedIntegrity(integrity:LocationIntegrity|undefined):boolean{
 return integrity?.riskLevel==='spoofed'
}

export function isSuspiciousIntegrity(integrity:LocationIntegrity|undefined):boolean{
 return integrity?.riskLevel==='suspicious'||integrity?.riskLevel==='spoofed'
}

export function isNativeAndroidSource(source:LocationSource|undefined):boolean{
 return source==='android_capacitor'||source==='android_webview'
}

export function integrityFlagLabel(flag:IntegrityFlag,lang:'ne'|'en'):string{
 const labels:Record<IntegrityFlag,[string,string]>={
  mock_location_os:['एन्ड्रोइड प्रणाली नक्कली जीपीएस स्थान फेला पर्‍यो','Android OS mock location detected'],
  mock_app_enabled:['नक्कली जीपीएस एप सक्रिय छ','Mock location app enabled in Developer Options'],
  play_integrity_failed:['प्ले इन्टेग्रिटी जाँच असफल','Play Integrity check failed'],
  device_rooted:['रूट गरिएको उपकरण','Rooted / tampered device detected'],
  impossible_travel:['असम्भव यात्रा गति (स्थान जम्प)','Impossible travel speed between visits'],
  synthetic_accuracy:['अस्वाभाविक जीपीएस सटीकता (० मि.)','Synthetic GPS accuracy (0 m)'],
  web_fallback_unverified_os:['वेब ब्राउजर जीपीएस (प्रणाली जाँच उपलब्ध छैन)','Web browser GPS (no OS mock check)']
 }
 return labels[flag][lang==='ne'?0:1]
}

export function locationSourceLabel(source:LocationSource|undefined,lang:'ne'|'en'):string{
 if(source==='android_capacitor')return lang==='ne'?'एन्ड्रोइड एप (क्यापासिटर प्रणाली जाँच)':'Android App (Capacitor OS check)'
 if(source==='android_webview')return lang==='ne'?'एन्ड्रोइड एप (वेबभ्यू प्रणाली जाँच)':'Android App (WebView OS check)'
 return lang==='ne'?'वेब ब्राउजर':'Web browser'
}
