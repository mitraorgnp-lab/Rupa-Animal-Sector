import {useEffect} from 'react'
import {MapContainer,TileLayer,CircleMarker,Circle,Polyline,Popup,useMap} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type {MapPreviewProps,SecondaryPoint} from './MapPreview'

function FitMapView({lat,lng,secondary,hasRadius}:{lat:number;lng:number;secondary?:SecondaryPoint|null;hasRadius:boolean}){
 const map=useMap()
 useEffect(()=>{
  if(secondary){
   const sameSpot=Math.abs(lat-secondary.lat)<0.00002&&Math.abs(lng-secondary.lng)<0.00002
   if(sameSpot){
    map.setView([lat,lng],17,{animate:false})
   }else{
    map.fitBounds([[lat,lng],[secondary.lat,secondary.lng]],{padding:[48,48],maxZoom:17,animate:false})
   }
  }else{
   map.setView([lat,lng],hasRadius?17:15,{animate:false})
  }
 },[map,lat,lng,secondary?.lat,secondary?.lng,hasRadius])
 useEffect(()=>{
  const container=map.getContainer()
  if(typeof ResizeObserver==='undefined')return
  const ro=new ResizeObserver(()=>{
   map.invalidateSize({animate:false})
  })
  ro.observe(container)
  return()=>ro.disconnect()
 },[map])
 return null
}

export default function MapPreviewLeaflet({lat,lng,radiusMeters,primaryLabel,secondary,distanceLabel,noSecondaryNote,height=250,lang}:MapPreviewProps){
 const resolvedLang=lang??(typeof document!=='undefined'&&document.documentElement.lang==='ne'?'ne':'en')
 const resolvedPrimary=primaryLabel??(resolvedLang==='ne'?'अनुरोध स्थान':'Request location')
 const resolvedSecondary=secondary?.label??(resolvedLang==='ne'?'सम्पन्न स्थान':'Completed location')
 const validRadius=typeof radiusMeters==='number'&&radiusMeters>0?radiusMeters:null
 return <div className="map-preview-frame">
  <MapContainer center={[lat,lng]} zoom={validRadius!==null?17:15} style={{height,width:'100%',borderRadius:12}}>
   <TileLayer attribution="© OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
   <FitMapView lat={lat} lng={lng} secondary={secondary} hasRadius={validRadius!==null}/>
   {validRadius!==null&&<Circle center={[lat,lng]} radius={validRadius} pathOptions={{color:'#16a34a',fillColor:'#22c55e',fillOpacity:0.16,weight:2}}/>}
   {secondary&&<Polyline positions={[[lat,lng],[secondary.lat,secondary.lng]]} pathOptions={{color:'#dc2626',weight:2.5,dashArray:'6 6',opacity:0.85}}/>}
   <CircleMarker center={[lat,lng]} radius={10} pathOptions={{color:'#14532d',fillColor:'#16a34a',fillOpacity:0.95,weight:3}}>
    <Popup><strong>{resolvedPrimary}</strong></Popup>
   </CircleMarker>
   {secondary&&<CircleMarker center={[secondary.lat,secondary.lng]} radius={10} pathOptions={{color:'#7f1d1d',fillColor:'#dc2626',fillOpacity:0.95,weight:3}}>
    <Popup><strong>{resolvedSecondary}</strong></Popup>
   </CircleMarker>}
  </MapContainer>
  <div className="map-legend-bar">
   <span className="map-legend-item"><i className="legend-dot legend-dot-green"/>{resolvedPrimary}</span>
   {secondary&&<span className="map-legend-item"><i className="legend-dot legend-dot-red"/>{resolvedSecondary}</span>}
   {distanceLabel&&<span className="map-distance-pill">{distanceLabel}</span>}
   {!secondary&&noSecondaryNote&&<span className="map-legend-warn">{noSecondaryNote}</span>}
  </div>
 </div>
}
