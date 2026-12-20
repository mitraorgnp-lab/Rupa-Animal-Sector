export interface GeoPoint {
 lat:number
 lng:number
 accuracy:number|null
}

const EARTH_RADIUS_METERS=6371000

export function isValidCoordinates(point:{lat:number;lng:number}|null|undefined):point is {lat:number;lng:number}{
 if(!point)return false
 return Number.isFinite(point.lat)&&Number.isFinite(point.lng)&&point.lat>=-90&&point.lat<=90&&point.lng>=-180&&point.lng<=180
}

export function distanceMeters(a:{lat:number;lng:number},b:{lat:number;lng:number}):number{
 const toRad=(deg:number)=>(deg*Math.PI)/180
 const dLat=toRad(b.lat-a.lat)
 const dLng=toRad(b.lng-a.lng)
 const lat1=toRad(a.lat)
 const lat2=toRad(b.lat)
 const sinLat=Math.sin(dLat/2)
 const sinLng=Math.sin(dLng/2)
 const h=sinLat*sinLat+Math.cos(lat1)*Math.cos(lat2)*sinLng*sinLng
 return 2*EARTH_RADIUS_METERS*Math.asin(Math.min(1,Math.sqrt(h)))
}

export function formatCoordinates(point:{lat:number;lng:number}):string{
 return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`
}

export function formatDistance(meters:number,lang:'ne'|'en'):string{
 if(meters>=1000){
  const km=(meters/1000).toFixed(2)
  return lang==='ne'?`${km} कि.मि.`:`${km} km`
 }
 const rounded=meters<10?meters.toFixed(1):String(Math.round(meters))
 return lang==='ne'?`${rounded} मि.`:`${rounded} m`
}
