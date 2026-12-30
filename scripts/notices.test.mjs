import test from 'node:test'
import assert from 'node:assert/strict'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {
 NOTICE_FLOAT_DURATION_MS,
 findUnnotifiedNotices,
 normalizeNoticeRow,
 selectNoticeForBroadcast,
 validateNoticeDraft
} from '../src/lib/notices.ts'

test('notice validation enforces non-empty title and message within limits',()=>{
 assert.equal(NOTICE_FLOAT_DURATION_MS,8000)
 assert.deepEqual(validateNoticeDraft('','Hello'),{ok:false,reason:'empty_title'})
 assert.deepEqual(validateNoticeDraft('Title','   '),{ok:false,reason:'empty_message'})
 assert.deepEqual(validateNoticeDraft('a'.repeat(141),'Body'),{ok:false,reason:'title_too_long'})
 assert.deepEqual(validateNoticeDraft('Title','b'.repeat(1001)),{ok:false,reason:'message_too_long'})
 assert.deepEqual(validateNoticeDraft('  Vaccination Camp  ','  Starts 10 AM  '),{
  ok:true,
  title:'Vaccination Camp',
  message:'Starts 10 AM'
 })
})

test('notice broadcast targets logged-in farmers and technicians after login and on new notices',()=>{
 const notices=[
  {id:'n-old',title:'Old Notice',message:'Yesterday',createdAt:'2026-12-29T08:00:00Z',createdBy:'a1',active:true},
  {id:'n-new',title:'New Notice',message:'Today',createdAt:'2026-12-30T08:00:00Z',createdBy:'a1',active:true},
  {id:'n-hidden',title:'Hidden',message:'Inactive',createdAt:'2026-12-30T09:00:00Z',createdBy:'a1',active:false}
 ]

 // Admin does not receive floating broadcast
 assert.equal(selectNoticeForBroadcast({
  notices,
  role:'admin',
  sessionShownIds:new Set(),
  isLoginHydration:true
 }),null)

 // Farmer on fresh login gets newest active notice
 const farmerLogin=selectNoticeForBroadcast({
  notices,
  role:'farmer',
  sessionShownIds:new Set(),
  isLoginHydration:true
 })
 assert.equal(farmerLogin?.id,'n-new')

 // Technician after seeing n-new does not re-float n-new in same session,
 // but receives a newly added notice immediately
 const shown=new Set(['n-new','n-old'])
 assert.equal(selectNoticeForBroadcast({
  notices,
  role:'technician',
  sessionShownIds:shown,
  isLoginHydration:false
 }),null)

 const withBrandNew=[
  ...notices,
  {id:'n-live',title:'Urgent Alert',message:'Ward 2 camp',createdAt:'2026-12-30T10:00:00Z',createdBy:'a1',active:true}
 ]
 const techLive=selectNoticeForBroadcast({
  notices:withBrandNew,
  role:'technician',
  sessionShownIds:shown,
  isLoginHydration:false
 })
 assert.equal(techLive?.id,'n-live')

 // App notification deduplication
 const unnotified=findUnnotifiedNotices(withBrandNew,new Set(['n-old','n-new']),'farmer')
 assert.deepEqual(unnotified.map(n=>n.id),['n-live'])
 assert.deepEqual(findUnnotifiedNotices(withBrandNew,new Set(),'admin'),[])
})

test('normalizeNoticeRow supports snake_case Supabase rows and camelCase local rows',()=>{
 const fromDb=normalizeNoticeRow({
  id:'11111111-1111-4111-8111-111111111111',
  title:'DB Notice',
  message:'Body text',
  is_active:true,
  created_by:'22222222-2222-4222-8222-222222222222',
  created_by_name:'Municipal Admin',
  created_at:'2026-12-30T08:00:00Z'
 })
 assert.deepEqual(fromDb,{
  id:'11111111-1111-4111-8111-111111111111',
  title:'DB Notice',
  message:'Body text',
  active:true,
  createdBy:'22222222-2222-4222-8222-222222222222',
  createdByName:'Municipal Admin',
  createdAt:'2026-12-30T08:00:00Z'
 })
})

test('InstallAppButton renders as floating button by default on uninstalled devices',async t=>{
 const server=await createServer({configFile:false,cacheDir:'node_modules/.vite-test',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null},esbuild:{jsx:'automatic'},logLevel:'error'})
 t.after(()=>server.close())
 const {InstallAppButton}=await server.ssrLoadModule('/src/ui/InstallAppButton.tsx')
 const html=renderToStaticMarkup(createElement(InstallAppButton,{lang:'en',floating:true}))
 assert.match(html,/class="floating-install-fab"/)
 assert.match(html,/Install app/)
 const liftedHtml=renderToStaticMarkup(createElement(InstallAppButton,{lang:'ne',floating:true,lifted:true}))
 assert.match(liftedHtml,/floating-install-fab-lifted/)
 assert.match(liftedHtml,/एप इन्स्टल/)
})
