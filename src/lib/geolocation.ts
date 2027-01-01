import {isValidCoordinates} from './geoMath.ts'
import {
 evaluateNativeIntegrity,
 evaluateWebIntegrity,
 type LocationSource,
 type NativeLocationReading,
 type VerifiedGeoPoint
} from './locationIntegrity.ts'

export type GeolocationFailure='unsupported'|'permission_denied'|'position_unavailable'|'timeout'|'native_bridge_error'
export type GeolocationResult={ok:true;point:VerifiedGeoPoint}|{ok:false;reason:GeolocationFailure}

interface CapacitorRupaLocationPlugin {
 getCurrentLocation:(options?:{highAccuracy?:boolean;timeoutMs?:number})=>Promise<NativeLocationReading>
}

interface AndroidWebViewLocationBridge {
 getCurrentLocationJson?:()=>string|Promise<string>
 getCurrentLocation?:()=>NativeLocationReading|Promise<NativeLocationReading>
}

interface NativeLocationHostWindow {
 Capacitor?:{
  isNativePlatform?:()=>boolean
  Plugins?:{RupaLocation?:CapacitorRupaLocationPlugin}
 }
 RupaAndroidLocation?:AndroidWebViewLocationBridge
}

function hostWindow():NativeLocationHostWindow|undefined{
 if(typeof window==='undefined')return undefined
 return window as unknown as NativeLocationHostWindow
}

export function detectLocationBridge():LocationSource{
 const win=hostWindow()
 if(win?.Capacitor?.Plugins?.RupaLocation)return 'android_capacitor'
 if(win?.RupaAndroidLocation&&(typeof win.RupaAndroidLocation.getCurrentLocation==='function'||typeof win.RupaAndroidLocation.getCurrentLocationJson==='function')){
  return 'android_webview'
 }
 return 'web_browser'
}

function normalizeNativeReading(raw:unknown,source:'android_capacitor'|'android_webview'):GeolocationResult{
 if(!raw||typeof raw!=='object')return {ok:false,reason:'native_bridge_error'}
 const rec=raw as Record<string,unknown>
 if(typeof rec.error==='string'){
  if(rec.error==='permission_denied')return {ok:false,reason:'permission_denied'}
  if(rec.error==='timeout')return {ok:false,reason:'timeout'}
  return {ok:false,reason:'position_unavailable'}
 }
 const lat=Number(rec.lat)
 const lng=Number(rec.lng)
 if(!isValidCoordinates({lat,lng}))return {ok:false,reason:'position_unavailable'}
 const rawAccuracy=rec.accuracy==null?null:Number(rec.accuracy)
 const accuracy=rawAccuracy!=null&&Number.isFinite(rawAccuracy)&&rawAccuracy>=0?Math.round(rawAccuracy*10)/10:null
 const reading:NativeLocationReading={
  lat,
  lng,
  accuracy,
  altitude:typeof rec.altitude==='number'?rec.altitude:null,
  speed:typeof rec.speed==='number'?rec.speed:null,
  timestamp:typeof rec.timestamp==='number'?rec.timestamp:Date.now(),
  isMock:Boolean(rec.isMock),
  mockAppEnabled:Boolean(rec.mockAppEnabled),
  provider:typeof rec.provider==='string'?rec.provider:'fused',
  playIntegrityPassed:typeof rec.playIntegrityPassed==='boolean'?rec.playIntegrityPassed:null,
  deviceRooted:typeof rec.deviceRooted==='boolean'?rec.deviceRooted:null
 }
 const integrity=evaluateNativeIntegrity(reading,source)
 return {ok:true,point:{lat,lng,accuracy,integrity}}
}

async function captureNativeLocation(source:'android_capacitor'|'android_webview'):Promise<GeolocationResult>{
 const win=hostWindow()
 try{
  if(source==='android_capacitor'){
   const plugin=win?.Capacitor?.Plugins?.RupaLocation
   if(!plugin)return {ok:false,reason:'native_bridge_error'}
   const raw=await plugin.getCurrentLocation({highAccuracy:true,timeoutMs:15000})
   return normalizeNativeReading(raw,'android_capacitor')
  }
  const bridge=win?.RupaAndroidLocation
  if(!bridge)return {ok:false,reason:'native_bridge_error'}
  if(typeof bridge.getCurrentLocation==='function'){
   const raw=await Promise.resolve(bridge.getCurrentLocation())
   return normalizeNativeReading(raw,'android_webview')
  }
  if(typeof bridge.getCurrentLocationJson==='function'){
   const json=await Promise.resolve(bridge.getCurrentLocationJson())
   const parsed=JSON.parse(json) as unknown
   return normalizeNativeReading(parsed,'android_webview')
  }
  return {ok:false,reason:'native_bridge_error'}
 }catch(err){
  const msg=err instanceof Error?err.message.toLowerCase():''
  if(msg.includes('permission'))return {ok:false,reason:'permission_denied'}
  if(msg.includes('timeout'))return {ok:false,reason:'timeout'}
  return {ok:false,reason:'native_bridge_error'}
 }
}

export function requestBrowserPosition(options:PositionOptions):Promise<GeolocationResult>{
 return new Promise(resolve=>{
  if(typeof navigator==='undefined'||!navigator.geolocation){
   resolve({ok:false,reason:'unsupported'})
   return
  }
  let settled=false
  const finish=(result:GeolocationResult)=>{
   if(settled)return
   settled=true
   clearTimeout(timer)
   resolve(result)
  }
  const timer=setTimeout(()=>finish({ok:false,reason:'timeout'}),(options.timeout??10000)+1000)
  try{
   navigator.geolocation.getCurrentPosition(
    pos=>{
     const accuracy=Number.isFinite(pos.coords.accuracy)?Math.round(pos.coords.accuracy*10)/10:null
     const base={lat:pos.coords.latitude,lng:pos.coords.longitude,accuracy}
     finish({ok:true,point:{...base,integrity:evaluateWebIntegrity(base)}})
    },
    err=>{
     if(err.code===err.PERMISSION_DENIED)finish({ok:false,reason:'permission_denied'})
     else if(err.code===err.TIMEOUT)finish({ok:false,reason:'timeout'})
     else finish({ok:false,reason:'position_unavailable'})
    },
    options
   )
  }catch{
   finish({ok:false,reason:'position_unavailable'})
  }
 })
}

export async function captureCurrentLocation():Promise<GeolocationResult>{
 const source=detectLocationBridge()
 if(source==='android_capacitor'||source==='android_webview'){
  return captureNativeLocation(source)
 }
 const highAccuracy=await requestBrowserPosition({enableHighAccuracy:true,timeout:8000,maximumAge:0})
 if(highAccuracy.ok||highAccuracy.reason==='unsupported'||highAccuracy.reason==='permission_denied'){
  return highAccuracy
 }
 return requestBrowserPosition({enableHighAccuracy:false,timeout:5000,maximumAge:0})
}

export function geolocationErrorMessage(reason:GeolocationFailure,lang:'ne'|'en'):string{
 const ne=lang==='ne'
 if(reason==='unsupported')return ne?'यस उपकरणमा जीपीएस उपलब्ध छैन।':'GPS is not available on this device.'
 if(reason==='permission_denied')return ne?'स्थान (जीपीएस) अनुमति अस्वीकृत भयो। कृपया एप वा ब्राउजरमा स्थान अनुमति दिनुहोस्।':'Location permission was denied. Please allow GPS access in the app or browser.'
 if(reason==='timeout')return ne?'जीपीएस स्थान लिन समय सकियो। खुला ठाउँमा बसेर पुनः प्रयास गर्नुहोस्।':'GPS location timed out. Move to an open area and try again.'
 if(reason==='native_bridge_error')return ne?'एन्ड्रोइड स्थान सेवामा त्रुटि आयो। कृपया जीपीएस चालु गरी पुनः प्रयास गर्नुहोस्।':'Android location bridge error. Turn on GPS and try again.'
 return ne?'अहिले जीपीएस स्थान उपलब्ध छैन। कृपया स्थान सेवा चालु गरी पुनः प्रयास गर्नुहोस्।':'Current GPS location is unavailable. Turn on location services and try again.'
}
