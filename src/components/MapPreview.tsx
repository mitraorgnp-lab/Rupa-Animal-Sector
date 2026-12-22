import {useEffect} from 'react'
import {MapContainer,TileLayer,CircleMarker,Circle,Polyline,Popup,useMap} from 'react-leaflet'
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
 distanceLabel?:string
 noSecondaryNote?:string
 height?:number
}

function FitMapView({lat,lng,secondary,hasRadius}:{lat:number;lng:number;secondary?:SecondaryPoint|null;hasRadius:boolean}){
 const map=useMap()
 useEffect(()=>{
  if(secondary){
   const sameSpot=Math.abs(lat-secondary.lat)<0.00002&&Math.abs(lng-secondary.lng)<0.00002
   if(sameSpot){
    map.setView([lat,lng],17)
   }else{
    map.fitBounds([[lat,lng],[secondary.lat,secondary.lng]],{padding:[48,48],maxZoom:17})
   }
  }else{
   map.setView([lat,lng],hasRadius?17:15)
  }
 },[map,lat,lng,secondary?.lat,secondary?.lng,hasRadius])
 return null
}

export function MapPreview({lat,lng,radiusMeters,primaryLabel='Request location',secondary,distanceLabel,noSecondaryNote,height=250}:MapPreviewProps){
 const validRadius=typeof radiusMeters==='number'&&radiusMeters>0?radiusMeters:null
 return <div className="map-preview-frame">
  <MapContainer center={[lat,lng]} zoom={validRadius!==null?17:15} style={{height,width:'100%',borderRadius:12}}>
   <TileLayer attribution="© OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
   <FitMapView lat={lat} lng={lng} secondary={secondary} hasRadius={validRadius!==null}/>
   {validRadius!==null&&<Circle center={[lat,lng]} radius={validRadius} pathOptions={{color:'#16a34a',fillColor:'#22c55e',fillOpacity:0.16,weight:2}}/>}
   {secondary&&<Polyline positions={[[lat,lng],[secondary.lat,secondary.lng]]} pathOptions={{color:'#dc2626',weight:2.5,dashArray:'6 6',opacity:0.85}}/>}
   <CircleMarker center={[lat,lng]} radius={10} pathOptions={{color:'#14532d',fillColor:'#16a34a',fillOpacity:0.95,weight:3}}>
    <Popup><strong>{primaryLabel}</strong></Popup>
   </CircleMarker>
   {secondary&&<CircleMarker center={[secondary.lat,secondary.lng]} radius={10} pathOptions={{color:'#7f1d1d',fillColor:'#dc2626',fillOpacity:0.95,weight:3}}>
    <Popup><strong>{secondary.label||'Completed location'}</strong></Popup>
   </CircleMarker>}
  </MapContainer>
  <div className="map-legend-bar">
   <span className="map-legend-item"><i className="legend-dot legend-dot-green"/>{primaryLabel}</span>
   {secondary&&<span className="map-legend-item"><i className="legend-dot legend-dot-red"/>{secondary.label||'Completed location'}</span>}
   {distanceLabel&&<span className="map-distance-pill">{distanceLabel}</span>}
   {!secondary&&noSecondaryNote&&<span className="map-legend-warn">{noSecondaryNote}</span>}
  </div>
 </div>
}
