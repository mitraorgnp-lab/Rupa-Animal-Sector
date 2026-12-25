import {lazy,Suspense} from 'react'

export interface SecondaryPoint {
 lat:number
 lng:number
 label?:string
 matched?:boolean
}

export interface MapPreviewProps {
 lat:number
 lng:number
 radiusMeters?:number
 primaryLabel?:string
 secondary?:SecondaryPoint|null
 distanceLabel?:string
 noSecondaryNote?:string
 height?:number
}

const MapPreviewLeaflet=lazy(()=>import('./MapPreviewLeaflet'))

export function MapPreview(props:MapPreviewProps){
 const height=props.height??250
 return <Suspense fallback={<div className="map-loading-box" style={{height}} role="status">Loading map… / नक्सा खुल्दैछ…</div>}>
  <MapPreviewLeaflet {...props}/>
 </Suspense>
}
