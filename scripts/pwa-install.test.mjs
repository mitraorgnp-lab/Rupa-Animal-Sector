import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'

test('index.html captures beforeinstallprompt synchronously before appEntry.tsx',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8')
 const captureIdx=html.indexOf("addEventListener('beforeinstallprompt'")
 const entryIdx=html.indexOf('src="/src/appEntry.tsx"')
 assert.ok(captureIdx>0,'Expected early beforeinstallprompt listener in index.html')
 assert.ok(entryIdx>captureIdx,'Expected early capture script before appEntry.tsx')
 assert.ok(html.includes('window.__rupaBip'))
 assert.ok(html.includes("addEventListener('appinstalled'"))
})

test('pwaInstall adopts early window.__rupaBip, invokes prompt() directly, and waits cleanly for delayed events',async()=>{
 const listeners=new Map()
 let prompted=0
 const fakeWindow={
  __rupaBip:{
   async prompt(){prompted++;return undefined},
   userChoice:Promise.resolve({outcome:'accepted'})
  },
  __rupaInstalled:false,
  addEventListener(type,fn){
   const arr=listeners.get(type)||[]
   arr.push(fn)
   listeners.set(type,arr)
  },
  removeEventListener(){},
  setTimeout,
  clearTimeout,
  matchMedia:()=>({matches:false,addEventListener(){}})
 }
 const prevWindow=globalThis.window
 const prevNavigator=globalThis.navigator
 const prevDocument=globalThis.document
 globalThis.window=fakeWindow
 Object.defineProperty(globalThis,'navigator',{value:{userAgent:'Android'},configurable:true})
 globalThis.document={referrer:''}
 try{
  const mod=await import(`../src/lib/pwaInstall.ts?t=${Date.now()}-1`)
  assert.equal(mod.hasNativeInstallPrompt(),true)
  assert.equal(await mod.waitForNativeInstallPrompt(50),true)
  const outcome=await mod.triggerNativeInstallPrompt()
  assert.equal(outcome,'accepted')
  assert.equal(prompted,1)
  assert.equal(fakeWindow.__rupaBip,null)
  assert.equal(fakeWindow.__rupaInstalled,true)
  assert.equal(mod.isStandaloneApp(),true)
  assert.equal(mod.hasNativeInstallPrompt(),false)
 }finally{
  globalThis.window=prevWindow
  if(prevNavigator!==undefined)Object.defineProperty(globalThis,'navigator',{value:prevNavigator,configurable:true})
  if(prevDocument!==undefined)globalThis.document=prevDocument
 }
})

test('waitForNativeInstallPrompt resolves true when beforeinstallprompt arrives during the wait window',async()=>{
 const listeners=new Map()
 const fakeWindow={
  __rupaBip:null,
  __rupaInstalled:false,
  addEventListener(type,fn){
   const arr=listeners.get(type)||[]
   arr.push(fn)
   listeners.set(type,arr)
  },
  removeEventListener(){},
  setTimeout,
  clearTimeout,
  matchMedia:()=>({matches:false,addEventListener(){}})
 }
 const prevWindow=globalThis.window
 const prevNavigator=globalThis.navigator
 const prevDocument=globalThis.document
 globalThis.window=fakeWindow
 Object.defineProperty(globalThis,'navigator',{value:{userAgent:'Android'},configurable:true})
 globalThis.document={referrer:''}
 try{
  const mod=await import(`../src/lib/pwaInstall.ts?t=${Date.now()}-2`)
  assert.equal(mod.hasNativeInstallPrompt(),false)
  const waiting=mod.waitForNativeInstallPrompt(500)
  setTimeout(()=>{
   const ev={
    preventDefault(){},
    async prompt(){},
    userChoice:Promise.resolve({outcome:'dismissed'})
   }
   for(const fn of listeners.get('beforeinstallprompt')||[])fn(ev)
  },20)
  assert.equal(await waiting,true)
  assert.equal(mod.hasNativeInstallPrompt(),true)
  assert.equal(await mod.triggerNativeInstallPrompt(),'dismissed')
  assert.equal(mod.isStandaloneApp(),false)
 }finally{
  globalThis.window=prevWindow
  if(prevNavigator!==undefined)Object.defineProperty(globalThis,'navigator',{value:prevNavigator,configurable:true})
  if(prevDocument!==undefined)globalThis.document=prevDocument
 }
})

test('InstallAppButton renders direct install button without any blocking modal popup in EN and NE',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},esbuild:{jsx:'automatic'},logLevel:'error'})
 t.after(()=>server.close())
 const {InstallAppButton}=await server.ssrLoadModule('/src/ui/InstallAppButton.tsx')
 for(const lang of ['en','ne']){
  const html=renderToStaticMarkup(createElement(InstallAppButton,{lang,floating:true}))
  assert.match(html,/floating-install-fab/)
  assert.doesNotMatch(html,/role="dialog"/)
  assert.doesNotMatch(html,/class="backdrop"/)
  assert.doesNotMatch(html,/class="modal"/)
 }
})
