import {MapContainer,TileLayer,CircleMarker,Popup} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
export function MapPreview({lat,lng}:{lat:number;lng:number}){
 return <MapContainer center={[lat,lng]} zoom={15} style={{height:240,width:'100%'}}><TileLayer attribution="© OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/><CircleMarker center={[lat,lng]} radius={9}><Popup>{lat.toFixed(5)}, {lng.toFixed(5)}</Popup></CircleMarker></MapContainer>
}

