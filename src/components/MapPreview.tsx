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
 lang?:'ne'|'en'
}

const MapPreviewLeaflet=lazy(()=>import('./MapPreviewLeaflet'))

export function MapPreview(props:MapPreviewProps){
 const height=props.height??250
 const resolvedLang=props.lang??(typeof document!=='undefined'&&document.documentElement.lang==='ne'?'ne':'en')
 return <Suspense fallback={<div className="map-loading-box" style={{height}} role="status">{resolvedLang==='ne'?'नक्सा खुल्दैछ…':'Loading map…'}</div>}>
  <MapPreviewLeaflet {...props} lang={resolvedLang}/>
 </Suspense>
}
