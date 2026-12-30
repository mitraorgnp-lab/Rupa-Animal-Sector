import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {login} from '../supabase/functions/rupa-login/login.mjs'

test('Login and Registration portal views, field order, conditional license, and validation',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},esbuild:{jsx:'automatic'},logLevel:'error'})
 t.after(()=>server.close())
 const {AccountSignIn}=await server.ssrLoadModule('/src/ui/AccountSignIn.tsx')
 const {validateLoginValues,validateRegistrationValues}=await server.ssrLoadModule('/src/lib/authValidation.ts')

 await t.test('unified login panel renders identically for farmer, technician, and administrator with no role picker',()=>{
  for(const admin of [false,true]){
   const html=renderToStaticMarkup(createElement(AccountSignIn,{client:null,lang:'en',admin}))
   assert.match(html,/name="identifier"/)
   assert.match(html,/type="password"/)
   assert.match(html,/aria-label="Show password"/)
   assert.doesNotMatch(html,/<select|name="code"|name="requestedRole"|name="licenseNumber"|name="captcha"/)
   assert.equal(html.includes('Register'),true)
   assert.equal(html.includes('Administrator Login'),false)
   assert.equal(html.includes('href="/reset-password"'),true)
   assert.equal(html.includes('href="/admin/reset-password"'),false)
   assert.equal(html.includes('Forgot password?'),true)
  }
 })

 await t.test('reset page starts with email only and returns to the unified login portal',async()=>{
  const {PasswordReset}=await server.ssrLoadModule('/src/ui/PasswordReset.tsx')
  for(const admin of [true,false]){
   const html=renderToStaticMarkup(createElement(PasswordReset,{admin,lang:'en'}))
   assert.match(html,/type="email"/)
   assert.doesNotMatch(html,/name="proof"|name="password"/)
   assert.ok(html.includes('href="/"'))
  }
 })

 await t.test('InstallAppButton renders bilingual install button on login portal without modal open initially',async()=>{
  const {InstallAppButton}=await server.ssrLoadModule('/src/ui/InstallAppButton.tsx')
  const enHtml=renderToStaticMarkup(createElement(InstallAppButton,{lang:'en'}))
  assert.match(enHtml,/<button[^>]*>.*Install app.*<\/button>/)
  assert.doesNotMatch(enHtml,/role="dialog"/)
  const neHtml=renderToStaticMarkup(createElement(InstallAppButton,{lang:'ne'}))
  assert.match(neHtml,/<button[^>]*>.*एप इन्स्टल.*<\/button>/)
  assert.doesNotMatch(neHtml,/role="dialog"/)
 })

 await t.test('registration panel renders exact field order with Farmer default and hidden License Number',()=>{
  const html=renderToStaticMarkup(createElement(AccountSignIn,{client:null,lang:'en',admin:false,initialMode:'register'}))
  const orderedNames=[
   'name="name"',
   'name="identifier"',
   'name="phone"',
   'name="ward"',
   'name="tole"',
   'name="requestedRole"',
   'name="password"',
   'name="confirmPassword"'
  ]
  let lastIdx=-1
  for(const marker of orderedNames){
   const idx=html.indexOf(marker)
   assert.ok(idx>lastIdx,`Expected ${marker} after index ${lastIdx}`)
   lastIdx=idx
  }
  assert.match(html,/<option value="farmer" selected="">Farmer \(ward technician approval required\)<\/option>/)
  assert.doesNotMatch(html,/name="licenseNumber"/)
  assert.doesNotMatch(html,/name="captcha"/)
  assert.match(html,/Already have an account\?/)
 })

 await t.test('client-side validation enforces email, phone, password match, and conditional technician license',()=>{
  assert.equal(validateLoginValues({identifier:'',password:''}).ok,false)
  assert.equal(validateLoginValues({identifier:'bad@email',password:'secret'}).ok,false)
  assert.equal(validateLoginValues({identifier:'farmer@example.org',password:'ValidPass1234'}).ok,true)

  const baseFarmer={
   fullName:'Sita Adhikari',
   email:'sita@example.org',
   phone:'9841234567',
   ward:'3',
   tole:'Deurali Tole',
   role:'farmer',
   password:'Strong12',
   confirmPassword:'Strong12',
   licenseNumber:''
  }
  assert.equal(validateRegistrationValues(baseFarmer).ok,true)

  const over10=validateRegistrationValues({...baseFarmer,phone:'98066585897'})
  assert.equal(over10.ok,false)
  assert.ok(over10.errors.phone)

  const multiPhone=validateRegistrationValues({...baseFarmer,phone:'9841234567, 9841234568'})
  assert.equal(multiPhone.ok,false)
  assert.ok(multiPhone.errors.phone)

  const mismatched=validateRegistrationValues({...baseFarmer,confirmPassword:'Different12'})
  assert.equal(mismatched.ok,false)
  assert.ok(mismatched.errors.confirmPassword)

  const weakPass=validateRegistrationValues({...baseFarmer,password:'short1',confirmPassword:'short1'})
  assert.equal(weakPass.ok,false)
  assert.ok(weakPass.errors.password)

  const techMissingLicense=validateRegistrationValues({...baseFarmer,role:'technician',licenseNumber:''})
  assert.equal(techMissingLicense.ok,false)
  assert.ok(techMissingLicense.errors.licenseNumber)

  const techWithLicense=validateRegistrationValues({...baseFarmer,role:'technician',licenseNumber:'VET-RUPA-2083'})
  assert.equal(techWithLicense.ok,true)
 })

 await t.test('server login handler validates extended registration fields and conditional technician license',async()=>{
  let lastMeta=null
  const mockAuth={
   async signUp({options}){lastMeta=options.data;return {data:{user:{id:'1'}}}},
   async signOut(){return {}}
  }
  const mockRpc=async()=>null

  const badConfirm=await login({
   action:'register',
   name:'Ram Gurung',
   identifier:'ram@example.org',
   phone:'9812345678',
   ward:2,
   tole:'Thumki',
   requestedRole:'farmer',
   password:'StrongPassword123',
   confirmPassword:'MismatchPassword123'
  },false,undefined,mockAuth,mockRpc)
  assert.equal(badConfirm.error,'registration')

  const missingTechLicense=await login({
   action:'register',
   name:'Bikash Thapa',
   identifier:'bikash@example.org',
   phone:'9812345678',
   ward:4,
   tole:'Bazar Tole',
   requestedRole:'technician',
   password:'StrongPassword123',
   confirmPassword:'StrongPassword123',
   licenseNumber:''
  },false,undefined,mockAuth,mockRpc)
  assert.equal(missingTechLicense.error,'registration')

  const countryCodePhone=await login({
   action:'register',
   name:'Bikash Thapa',
   identifier:'bikash@example.org',
   phone:'+977 9812-345678',
   ward:4,
   tole:'Bazar Tole',
   requestedRole:'technician',
   password:'Strong12',
   confirmPassword:'Strong12',
   licenseNumber:'LIC-409'
  },false,undefined,mockAuth,mockRpc)
  assert.equal(countryCodePhone.error,'invalid_phone')

  const duplicatePhone=await login({
   action:'register',
   name:'Bikash Thapa',
   identifier:'bikash@example.org',
   phone:'9812345678',
   ward:4,
   tole:'Bazar Tole',
   requestedRole:'technician',
   password:'Strong12',
   confirmPassword:'Strong12',
   licenseNumber:'LIC-409'
  },false,undefined,mockAuth,async name=>name==='phone_is_registered'?true:null)
  assert.equal(duplicatePhone.error,'duplicate_phone')

  const validTech=await login({
   action:'register',
   name:'Bikash Thapa',
   identifier:'bikash@example.org',
   phone:'9812345678',
   tole:'Bazar Tole',
   requestedRole:'technician',
   password:'Strong12',
   confirmPassword:'Strong12',
   licenseNumber:'LIC-409'
  },false,undefined,mockAuth,mockRpc)
  assert.deepEqual(validTech,{registered:true,pendingApproval:true})
  assert.deepEqual(lastMeta,{
   full_name:'Bikash Thapa',
   phone:'9812345678',
   tole:'Bazar Tole',
   requested_role:'technician',
   requested_license:'LIC-409'
  })
 })
})
