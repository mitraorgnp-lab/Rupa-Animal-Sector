import type {Log} from '../data/records'
import {captureCurrentLocation,detectLocationBridge} from './geolocation.ts'

export interface CheckoutPoint {
 lat:number
 lng:number
 accuracy:number
 checkedOutAt:string
}

export function needsCheckout(feedback:string,farmerId:string,userId:string,existing?:Log){
 return feedback==='completed' && !existing?.historical && !(
  existing?.checkedOutAt && existing.farmerId===farmerId && existing.userId===userId &&
  existing.lat!=null && existing.lng!=null && existing.accuracy!=null
 )
}

// A checkout always requests its own fix. A previous live visit or manual pin is insufficient.
export async function captureCheckout(gps:Geolocation|undefined):Promise<CheckoutPoint>{
 if(detectLocationBridge()!=='web_browser'){
  const result=await captureCurrentLocation()
  if(!result.ok||result.point.accuracy==null||result.point.integrity.riskLevel==='spoofed')throw new Error('invalid')
  const {lat,lng,accuracy}=result.point
  return {lat,lng,accuracy,checkedOutAt:new Date().toISOString()}
 }
 return new Promise((resolve,reject)=>{
  if(!gps){reject(new Error('unavailable'));return}
  gps.getCurrentPosition(({coords,timestamp})=>{
   const {latitude:lat,longitude:lng,accuracy}=coords
   if(![lat,lng,accuracy,timestamp].every(Number.isFinite)||Math.abs(lat)>90||Math.abs(lng)>180||
     accuracy<0||Math.abs(Date.now()-timestamp)>30000){
    reject(new Error('invalid'));return
   }
   resolve({lat,lng,accuracy,checkedOutAt:new Date(timestamp).toISOString()})
  },reject,{enableHighAccuracy:true,maximumAge:0,timeout:20000})
 })
}

export function checkoutError(lang:'ne'|'en'){
 return lang==='ne'
  ?'स्थान प्राप्त भएन। चेकआउट भएको छैन। जीपीएस र ब्राउजरको स्थान अनुमति खोलेर फेरि प्रयास गर्नुहोस्।'
  :'Checkout needs your current location. Enable GPS and allow location in your browser, then try again.'
}

export function checkoutTime(iso:string,lang:'ne'|'en'){
 return new Date(iso).toLocaleString(lang==='ne'?'ne-NP':'en-GB',{
  timeZone:'Asia/Kathmandu',dateStyle:'medium',timeStyle:'short'
 })
}
