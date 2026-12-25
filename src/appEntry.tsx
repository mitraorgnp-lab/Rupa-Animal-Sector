import React from 'react'
import {createRoot} from 'react-dom/client'
import {registerSW} from 'virtual:pwa-register'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/noto-sans-devanagari/devanagari-400.css'
import '@fontsource/noto-sans-devanagari/devanagari-700.css'
import App from './App'
import {initPwaInstallCapture} from './lib/pwaInstall'
import './ui/app.css'
import './ui/easy-use.css'
import './ui/agri-theme.css'
if(import.meta.env.DEV){
 void navigator.serviceWorker?.getRegistrations().then(list=>{
  if(list.length){
   Promise.all(list.map(r=>r.unregister())).then(()=>location.reload())
  }
 })
}else{
 registerSW({immediate:true})
}
initPwaInstallCapture()
createRoot(document.getElementById('root')!).render(<App/>)
