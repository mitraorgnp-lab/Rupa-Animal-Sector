import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {historicalOutcomeLabel,roleDisplayLabel} from '../src/data/records.ts'
import {formatBilingualDate} from '../src/lib/nepaliDates.ts'
import {formatPhotoSizeKb} from '../src/lib/imageCompress.ts'
import {checkoutError} from '../src/lib/checkout.ts'
import {geolocationErrorMessage} from '../src/lib/geolocation.ts'
import {integrityFlagLabel,locationSourceLabel} from '../src/lib/locationIntegrity.ts'
import {words} from '../src/ui/strings.ts'

const DEVANAGARI_RE=/[\u0900-\u097F]/
const LATIN_WORD_RE=/[A-Za-z]{2,}/

function stripTagsAndAttrs(html){
 return html
  .replace(/<[^>]+>/g,' ')
  .replace(/&amp;/g,'&')
  .replace(/&lt;/g,'<')
  .replace(/&gt;/g,'>')
  .replace(/&quot;/g,'"')
  .replace(/&#x27;/g,"'")
  .replace(/\s+/g,' ')
  .trim()
}

test('words dictionary keeps en strictly English and ne strictly Nepali',()=>{
 for(const [key,val] of Object.entries(words.en)){
  assert.doesNotMatch(val,DEVANAGARI_RE,`words.en.${key} leaked Devanagari: ${val}`)
 }
 for(const [key,val] of Object.entries(words.ne)){
  assert.doesNotMatch(val,LATIN_WORD_RE,`words.ne.${key} leaked Latin word: ${val}`)
 }
})

test('core formatting and label helpers stay single-script per language',()=>{
 const enDate=formatBilingualDate('2026-12-22','en')
 const neDate=formatBilingualDate('2026-12-22','ne')
 assert.doesNotMatch(enDate,DEVANAGARI_RE)
 assert.doesNotMatch(neDate,/[A-Za-z0-9]/)

 assert.equal(formatPhotoSizeKb(2048,'en'),'2 KB')
 assert.equal(formatPhotoSizeKb(2048,'ne'),'२ केबी')
 assert.doesNotMatch(formatPhotoSizeKb(2048,'ne'),/[A-Za-z0-9]/)

 assert.doesNotMatch(checkoutError('en'),DEVANAGARI_RE)
 assert.doesNotMatch(checkoutError('ne'),LATIN_WORD_RE)

 for(const reason of ['unsupported','permission_denied','timeout','native_bridge_error','unavailable']){
  assert.doesNotMatch(geolocationErrorMessage(reason,'en'),DEVANAGARI_RE)
  assert.doesNotMatch(geolocationErrorMessage(reason,'ne'),LATIN_WORD_RE)
 }

 for(const flag of ['mock_location_os','mock_app_enabled','play_integrity_failed','device_rooted','impossible_travel','synthetic_accuracy','web_fallback_unverified_os']){
  assert.doesNotMatch(integrityFlagLabel(flag,'en'),DEVANAGARI_RE)
  assert.doesNotMatch(integrityFlagLabel(flag,'ne'),LATIN_WORD_RE)
 }

 for(const src of ['android_capacitor','android_webview','web_browser']){
  assert.doesNotMatch(locationSourceLabel(src,'en'),DEVANAGARI_RE)
  assert.doesNotMatch(locationSourceLabel(src,'ne'),LATIN_WORD_RE)
 }

 for(const outcome of ['unknown','pregnant','not_pregnant','calved']){
  assert.doesNotMatch(historicalOutcomeLabel(outcome,'en'),DEVANAGARI_RE)
  assert.doesNotMatch(historicalOutcomeLabel(outcome,'ne'),LATIN_WORD_RE)
 }

 for(const role of ['admin','technician','farmer']){
  assert.doesNotMatch(roleDisplayLabel(role,'en'),DEVANAGARI_RE)
  assert.doesNotMatch(roleDisplayLabel(role,'ne'),LATIN_WORD_RE)
 }
})

test('shared UI components render pure English in en mode and pure Nepali in ne mode',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},esbuild:{jsx:'automatic'},logLevel:'error'})
 t.after(()=>server.close())

 const {PortalCreditFooter}=await server.ssrLoadModule('/src/ui/PortalCreditFooter.tsx')
 const {InstallAppButton}=await server.ssrLoadModule('/src/ui/InstallAppButton.tsx')
 const {LoginForm}=await server.ssrLoadModule('/src/ui/LoginForm.tsx')
 const {RegisterForm}=await server.ssrLoadModule('/src/ui/RegisterForm.tsx')
 const {PasswordReset}=await server.ssrLoadModule('/src/ui/PasswordReset.tsx')

 const noop=()=>{}
 const cases=[
  ['PortalCreditFooter',lang=>createElement(PortalCreditFooter,{lang})],
  ['InstallAppButton',lang=>createElement(InstallAppButton,{lang})],
  ['LoginForm',lang=>createElement(LoginForm,{lang,busy:false,onSubmit:noop,onSwitchToRegister:noop})],
  ['RegisterForm',lang=>createElement(RegisterForm,{lang,busy:false,onSubmit:noop,onSwitchToLogin:noop})],
  ['PasswordReset',lang=>createElement(PasswordReset,{lang})]
 ]

 for(const [name,render] of cases){
  const enText=stripTagsAndAttrs(renderToStaticMarkup(render('en')))
  const neText=stripTagsAndAttrs(renderToStaticMarkup(render('ne')))
  assert.doesNotMatch(enText,DEVANAGARI_RE,`${name} (en) leaked Devanagari: ${enText}`)
  assert.doesNotMatch(neText,LATIN_WORD_RE,`${name} (ne) leaked English word: ${neText}`)
 }

 const neFooter=stripTagsAndAttrs(renderToStaticMarkup(createElement(PortalCreditFooter,{lang:'ne'})))
 assert.match(neFooter,/विकासकर्ता :/)
 assert.match(neFooter,/मित्र सोलुसन्स/)
 const enFooter=stripTagsAndAttrs(renderToStaticMarkup(createElement(PortalCreditFooter,{lang:'en'})))
 assert.match(enFooter,/Developed by :/)
 assert.match(enFooter,/Mitra Solutions/)
})
