import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'

test('ErrorBoundary captures errors and renders bilingual fallback UI',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},esbuild:{jsx:'automatic'},logLevel:'error'})
 t.after(()=>server.close())
 const {ErrorBoundary,ErrorFallback}=await server.ssrLoadModule('/src/ui/ErrorBoundary.tsx')

 await t.test('getDerivedStateFromError stores the thrown error',()=>{
  const err=new Error('boom')
  const state=ErrorBoundary.getDerivedStateFromError(err)
  assert.deepEqual(state,{error:err})
  assert.equal(state.error.message,'boom')
 })

 await t.test('ErrorFallback renders English and Nepali recovery copy',()=>{
  const enHtml=renderToStaticMarkup(createElement(ErrorFallback,{lang:'en',onRetry:()=>{},onReload:()=>{}}))
  assert.match(enHtml,/Something went wrong/)
  assert.match(enHtml,/Try again/)
  assert.match(enHtml,/Reload app/)
  assert.match(enHtml,/role="alert"/)
  assert.match(enHtml,/error-boundary-shell/)

  const neHtml=renderToStaticMarkup(createElement(ErrorFallback,{lang:'ne',compact:true,onRetry:()=>{},onReload:()=>{}}))
  assert.match(neHtml,/केही त्रुटि भयो/)
  assert.match(neHtml,/पुनः प्रयास गर्नुहोस्/)
  assert.match(neHtml,/पृष्ठ पुन: लोड गर्नुहोस्/)
  assert.doesNotMatch(neHtml,/error-boundary-shell/)
 })
})
