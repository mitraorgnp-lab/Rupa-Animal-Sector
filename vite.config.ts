import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
const publicKeysOnly:Plugin={
 name:'rupa-public-credentials',
 configResolved({env}){
  for(const [name,value] of Object.entries(env)){
   if(!name.startsWith('VITE_')||typeof value!=='string')continue
   let serviceRole=false
   if(value.startsWith('eyJ')){
    try{
     const payload=value.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
     serviceRole=JSON.parse(atob(payload)).role==='service_role'
    }catch{/* Other build settings need not contain a JWT. */}
   }
   if(serviceRole||value.trim().startsWith('sb_secret_')||/SERVICE_ROLE|SECRET_KEY|DATABASE_URL|DB_PASSWORD/.test(name)){
    throw new Error('Private credentials cannot be included in VITE_ variables. Use only the Supabase publishable key.')
   }
  }
 }
}
const localLogin:Plugin={
 name:'rupa-login',
 configureServer(server){
  const env=loadEnv(server.config.mode,server.config.root,['VITE_SUPABASE_','NEXT_PUBLIC_SUPABASE_','SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_ANON_KEY'])
  for(const path of ['/api/auth','/api/admin'])server.middlewares.use(path,async(req,res)=>{
   const {endpoint}=await server.ssrLoadModule('/server/login.mjs')
   await endpoint(path==='/api/admin',env)(req,res)
  })
 }
}
export default defineConfig({
  plugins: [publicKeysOnly,localLogin,react(), VitePWA({
    registerType: 'autoUpdate',
    manifestFilename: 'manifest.json',
    includeAssets: ['rupa-logo.png'],
    manifest: {
      id: '/',
      name: 'Rupa Livestock Services',
      short_name: 'Rupa',
      description: 'Rupa Rural Municipality Livestock Service Management Portal (Admin, Technician & Farmer)',
      theme_color: '#143e2c',
      background_color: '#f4f6f5',
      display: 'standalone',
      display_override: ['window-controls-overlay', 'standalone'],
      prefer_related_applications: false,
      start_url: '/',
      scope: '/',
      icons: [
        {src:'/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
        {src:'/icon-192.png',sizes:'192x192',type:'image/png',purpose:'maskable'},
        {src:'/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
        {src:'/icon-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}
      ],
      shortcuts: [
        {name:'Admin Panel',short_name:'Admin',url:'/admin',icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'}]},
        {name:'Technician Panel',short_name:'Technician',url:'/field',icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'}]}
      ]
    },
    workbox: {
      importScripts: ['/sw-notifications.js'],
      navigateFallbackDenylist:[/^\/api\//],
      globPatterns: ['**/*.{js,css,html,svg,woff2}'],
      globIgnores: ['**/LandscapeScene-*.js', '**/xlsx-*.js', '**/MapPreviewLeaflet-*.js'],
      runtimeCaching: [
        {urlPattern: /\/assets\/(?:LandscapeScene|xlsx|MapPreviewLeaflet)-.*\.js$/, handler:'CacheFirst', options:{cacheName:'rupa-lazy-chunks'}},
        {urlPattern: /\.(?:png|jpg|jpeg|webp|svg)$/, handler:'StaleWhileRevalidate', options:{cacheName:'rupa-media'}}
      ]
    }
  })]
})
