import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins: [react(), tailwindcss(), VitePWA({
    registerType: 'autoUpdate',
    manifestFilename: 'manifest.json',
    manifest: { name: 'Rupa Livestock Services', short_name: 'Rupa', theme_color: '#059669', background_color: '#f5f7f2', display: 'standalone', start_url:'/field', icons: [{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'},{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}] },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      globIgnores: ['**/LandscapeScene-*.js'],
      runtimeCaching: [{urlPattern: /\/assets\/LandscapeScene-.*\.js$/, handler:'CacheFirst', options:{cacheName:'rupa-3d-scene'}}]
    }
  })]
})
