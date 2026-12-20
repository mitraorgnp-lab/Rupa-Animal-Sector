import {useEffect} from 'react'
import {MapContainer,TileLayer,CircleMarker,Circle,Popup,useMap} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

export interface SecondaryPoint {
 lat:number
 lng:number
 label?:string
 matched?:boolean
}

interface MapPreviewProps {
 lat:number
 lng:number
 radiusMeters?:number
 primaryLabel?:string
 secondary?:SecondaryPoint|null
 height?:number
}

function FitMapView({lat,lng,secondary,hasRadius}:{lat:number;lng:number;secondary?:SecondaryPoint|null;hasRadius:boolean}){
 const map=useMap()
 useEffect(()=>{
  if(secondary){
   map.fitBounds([[lat,lng],[secondary.lat,secondary.lng]],{padding:[42,42],maxZoom:18})
  }else{
   map.setView([lat,lng],hasRadius?18:15)
  }
 },[map,lat,lng,secondary?.lat,secondary?.lng,hasRadius])
 return null
}

export function MapPreview({lat,lng,radiusMeters,primaryLabel,secondary,height=240}:MapPreviewProps){
 const validRadius=typeof radiusMeters==='number'&&radiusMeters>0?radiusMeters:null
 const techColor=secondary?.matched===false?'#dc2626':'#059669'
 return <MapContainer center={[lat,lng]} zoom={validRadius!==null?18:15} style={{height,width:'100%',borderRadius:12}}>
  <TileLayer attribution="© OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
  <FitMapView lat={lat} lng={lng} secondary={secondary} hasRadius={validRadius!==null}/>
  {validRadius!==null&&<Circle center={[lat,lng]} radius={validRadius} pathOptions={{color:'#059669',fillColor:'#10b981',fillOpacity:0.18,weight:2}}/>}
  <CircleMarker center={[lat,lng]} radius={9} pathOptions={{color:'#065f46',fillColor:'#059669',fillOpacity:0.85}}>
   <Popup>{primaryLabel?`${primaryLabel} · `:''}{lat.toFixed(5)}, {lng.toFixed(5)}</Popup>
  </CircleMarker>
  {secondary&&<CircleMarker center={[secondary.lat,secondary.lng]} radius={8} pathOptions={{color:techColor,fillColor:techColor,fillOpacity:0.9}}>
   <Popup>{secondary.label?`${secondary.label} · `:''}{secondary.lat.toFixed(5)}, {secondary.lng.toFixed(5)}</Popup>
  </CircleMarker>}
 </MapContainer>
}
