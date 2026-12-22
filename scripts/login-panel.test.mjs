import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'

test('common and administrator panels render password first with no role picker',async t=>{
 const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},esbuild:{jsx:'automatic'},logLevel:'error'})
 t.after(()=>server.close())
 const {AccountSignIn}=await server.ssrLoadModule('/src/ui/AccountSignIn.tsx')
 for(const admin of [false,true]){
  const html=renderToStaticMarkup(createElement(AccountSignIn,{client:{},lang:'en',admin}))
  assert.match(html,/name="identifier"/)
  assert.match(html,/type="password"/)
  assert.doesNotMatch(html,/<select|name="code"|name="role"/)
  assert.equal(html.includes('Create a farmer account'),!admin)
  assert.equal(html.includes('Administrator'),admin)
 }
})
