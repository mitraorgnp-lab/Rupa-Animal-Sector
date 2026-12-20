import type {GeoPoint} from './technicianRequests'

export type GeolocationFailure='unsupported'|'permission_denied'|'position_unavailable'|'timeout'
export type GeolocationResult={ok:true;point:GeoPoint}|{ok:false;reason:GeolocationFailure}

function requestPosition(options:PositionOptions):Promise<GeolocationResult>{
 return new Promise(resolve=>{
  if(typeof navigator==='undefined'||!navigator.geolocation){
   resolve({ok:false,reason:'unsupported'})
   return
  }
  navigator.geolocation.getCurrentPosition(
   pos=>resolve({
    ok:true,
    point:{
     lat:pos.coords.latitude,
     lng:pos.coords.longitude,
     accuracy:Number.isFinite(pos.coords.accuracy)?Math.round(pos.coords.accuracy*10)/10:null
    }
   }),
   err=>{
    if(err.code===err.PERMISSION_DENIED)resolve({ok:false,reason:'permission_denied'})
    else if(err.code===err.TIMEOUT)resolve({ok:false,reason:'timeout'})
    else resolve({ok:false,reason:'position_unavailable'})
   },
   options
  )
 })
}

export async function captureCurrentLocation():Promise<GeolocationResult>{
 const highAccuracy=await requestPosition({enableHighAccuracy:true,timeout:12000,maximumAge:0})
 if(highAccuracy.ok||highAccuracy.reason==='unsupported'||highAccuracy.reason==='permission_denied'){
  return highAccuracy
 }
 return requestPosition({enableHighAccuracy:false,timeout:8000,maximumAge:0})
}

export function geolocationErrorMessage(reason:GeolocationFailure,lang:'ne'|'en'):string{
 const ne=lang==='ne'
 if(reason==='unsupported')return ne?'यस उपकरणमा GPS उपलब्ध छैन।':'GPS is not available on this device.'
 if(reason==='permission_denied')return ne?'स्थान (GPS) अनुमति अस्वीकृत भयो। कृपया ब्राउजरमा स्थान अनुमति दिनुहोस्।':'Location permission was denied. Please allow GPS access in your browser.'
 if(reason==='timeout')return ne?'GPS स्थान लिन समय सकियो। खुला ठाउँमा बसेर पुनः प्रयास गर्नुहोस्।':'GPS location timed out. Move to an open area and try again.'
 return ne?'अहिले GPS स्थान उपलब्ध छैन। कृपया स्थान सेवा चालु गरी पुनः प्रयास गर्नुहोस्।':'Current GPS location is unavailable. Turn on location services and try again.'
}
