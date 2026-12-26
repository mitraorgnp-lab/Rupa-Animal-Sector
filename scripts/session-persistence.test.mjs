import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {createPersistentAuthStorage,isOfflineOrNetworkError} from '../src/lib/sessionStorage.ts'

function memoryStore(){
 const map=new Map()
 return {
  getItem:k=>map.has(k)?map.get(k):null,
  setItem:(k,v)=>{map.set(k,String(v))},
  removeItem:k=>{map.delete(k)},
  clear:()=>{map.clear()},
  size:()=>map.size
 }
}

test('persistent auth storage survives closing mobile tabs and clears on explicit logout',()=>{
 const local=memoryStore()
 const session=memoryStore()
 const storage=createPersistentAuthStorage(local,session)
 const key='rupa-verified-https://example.supabase.co'

 // 1. Saving a login session writes to localStorage (not ephemeral sessionStorage)
 storage.setItem(key,'{"access_token":"tok-1","refresh_token":"ref-1"}')
 assert.equal(local.getItem(key),'{"access_token":"tok-1","refresh_token":"ref-1"}')
 assert.equal(session.getItem(key),null)

 // 2. Simulating closing recent mobile tabs wipes sessionStorage, yet session persists
 session.clear()
 const reopened=createPersistentAuthStorage(local,session)
 assert.equal(reopened.getItem(key),'{"access_token":"tok-1","refresh_token":"ref-1"}')

 // 3. Legacy sessionStorage tokens migrate automatically into localStorage
 const local2=memoryStore()
 const legacySession=memoryStore()
 legacySession.setItem(key,'{"access_token":"legacy-tok"}')
 const migrated=createPersistentAuthStorage(local2,legacySession)
 assert.equal(migrated.getItem(key),'{"access_token":"legacy-tok"}')
 assert.equal(local2.getItem(key),'{"access_token":"legacy-tok"}')
 assert.equal(legacySession.getItem(key),null)

 // 4. Explicit logout removes the session from both storages
 reopened.clearKey(key)
 assert.equal(reopened.getItem(key),null)
 assert.equal(local.getItem(key),null)
 assert.equal(session.getItem(key),null)
})

test('isOfflineOrNetworkError distinguishes offline/fetch errors from 401/403 auth denials',()=>{
 assert.equal(isOfflineOrNetworkError({message:'any'},false),true)
 assert.equal(isOfflineOrNetworkError({message:'TypeError: Failed to fetch'},true),true)
 assert.equal(isOfflineOrNetworkError({message:'NetworkError when attempting to fetch resource'},true),true)
 assert.equal(isOfflineOrNetworkError({status:401,message:'JWT expired'},true),false)
 assert.equal(isOfflineOrNetworkError({status:403,message:'Forbidden'},true),false)
})

test('PortalCreditFooter renders Developed by : Mitra Solutions with contact link to mitrasolution.com.np',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},esbuild:{jsx:'automatic'},logLevel:'error'})
 t.after(()=>server.close())
 const {PortalCreditFooter,MITRA_SOLUTIONS_URL}=await server.ssrLoadModule('/src/ui/PortalCreditFooter.tsx')

 const html=renderToStaticMarkup(createElement(PortalCreditFooter,{lang:'en'}))
 assert.equal(MITRA_SOLUTIONS_URL,'https://mitrasolution.com.np')
 assert.match(html,/Developed by :/)
 assert.match(html,/Mitra Solutions/)
 assert.match(html,/href="https:\/\/mitrasolution\.com\.np"/)
 assert.match(html,/target="_blank"/)
 assert.match(html,/rel="noopener noreferrer"/)
 assert.match(html,/<svg/)
})
