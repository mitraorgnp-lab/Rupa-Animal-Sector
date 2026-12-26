import test from 'node:test'
import assert from 'node:assert/strict'
import {
 LONG_BEEP_SEGMENTS,
 LONG_BEEP_VIBRATE_PATTERN,
 buildWardAlertPayload,
 findNewWardRequestsForTechnician,
 generateLongBeepWavBytes,
 getResponsiblePendingRequests
} from '../src/lib/wardAlertLogic.ts'

test('ward alert matching scopes strictly to technician assigned wards, last 30 days, and pending status',()=>{
 const farmers=[
  {id:'f-w1',name:'Ram Gurung',nameNe:'राम गुरुङ',phone:'9846000001',ward:1,tole:'Khume',animals:['C-01']},
  {id:'f-w3',name:'Maya Thapa',nameNe:'माया थापा',phone:'9846000002',ward:3,tole:'Polyang',animals:['B-02']}
 ]
 const techWard1And2={
  id:'t1',name:'Ashish',nameNe:'आशिष',phone:'9800000001',email:'t1@rupa.np',
  role:'technician',wards:[1,2],active:true,licenseNumber:'L-1'
 }
 const inactiveTech={...techWard1And2,id:'t-inactive',active:false}
 const today='2026-12-23'
 const nowMs=Date.parse('2026-12-23T05:00:00.000Z')

 const requests=[
  // Responsible ward (Ward 1), today, pending -> MATCH
  {id:'r1',farmerId:'f-w1',requestedByUserId:'u1',serviceType:'treatment',notes:'Fever',requestedDate:today,requestedAt:'2026-12-23T04:59:30.000Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:6},permittedRadiusMeters:100,status:'pending'},
  // Outside technician's assigned wards (Ward 3) -> EXCLUDE
  {id:'r2',farmerId:'f-w3',requestedByUserId:'u2',serviceType:'ai',notes:'AI needed',requestedDate:today,requestedAt:'2026-12-23T04:59:40.000Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:6},permittedRadiusMeters:100,status:'pending'},
  // Yesterday's request (within 30-day window) -> INCLUDE in queue, skip initial alert burst
  {id:'r3',farmerId:'f-w1',requestedByUserId:'u1',serviceType:'vaccination',notes:'Yesterday',requestedDate:'2026-12-22',requestedAt:'2026-12-22T12:00:00.000Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:6},permittedRadiusMeters:100,status:'pending'},
  // Expired request (>30 days old) -> EXCLUDE
  {id:'rExpired',farmerId:'f-w1',requestedByUserId:'u1',serviceType:'other',notes:'Expired',requestedDate:'2026-11-22',requestedAt:'2026-11-22T12:00:00.000Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:6},permittedRadiusMeters:100,status:'pending'},
  // Already accepted -> EXCLUDE
  {id:'r4',farmerId:'f-w1',requestedByUserId:'u1',serviceType:'pd',notes:'Taken',requestedDate:today,requestedAt:'2026-12-23T04:59:00.000Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:6},permittedRadiusMeters:100,status:'accepted',acceptedByUserId:'t2'},
  // Older request from 30 minutes ago today -> skipped only during initial hydration
  {id:'r5',farmerId:'f-w1',requestedByUserId:'u1',serviceType:'other',notes:'Earlier today',requestedDate:today,requestedAt:'2026-12-23T04:20:00.000Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:6},permittedRadiusMeters:100,status:'pending'}
 ]

 const allResp=getResponsiblePendingRequests({requests,farmers,technician:techWard1And2,todayAd:today})
 assert.deepEqual(allResp.map(r=>r.id),['r3','r5','r1'])

 // Inactive technician receives no alerts
 assert.equal(getResponsiblePendingRequests({requests,farmers,technician:inactiveTech,todayAd:today}).length,0)

 // Initial hydration alerts only brand-new (<2 min) request r1, not stale r3 or 40-min-old r5
 const initialAlerts=findNewWardRequestsForTechnician({
  requests,farmers,technician:techWard1And2,todayAd:today,
  seenIds:new Set(),isInitialHydration:true,nowMs
 })
 assert.deepEqual(initialAlerts.map(r=>r.id),['r1'])

 // After marking r3, r1 and r5 seen, no duplicate alert fires
 const afterSeen=findNewWardRequestsForTechnician({
  requests,farmers,technician:techWard1And2,todayAd:today,
  seenIds:new Set(['r3','r1','r5']),isInitialHydration:false,nowMs
 })
 assert.equal(afterSeen.length,0)

 // New incoming request r6 arrives -> triggers alert immediately
 const withNew=[
  ...requests,
  {id:'r6',farmerId:'f-w1',requestedByUserId:'u1',serviceType:'ai',notes:'Urgent cow',requestedDate:today,requestedAt:'2026-12-23T05:01:00.000Z',applicantLocation:{lat:28.145,lng:84.112,accuracy:6},permittedRadiusMeters:100,status:'pending'}
 ]
 const liveAlerts=findNewWardRequestsForTechnician({
  requests:withNew,farmers,technician:techWard1And2,todayAd:today,
  seenIds:new Set(['r3','r1','r5']),isInitialHydration:false,nowMs:nowMs+60_000
 })
 assert.deepEqual(liveAlerts.map(r=>r.id),['r6'])

 // Bilingual alert payload formatting
 const enPayload=buildWardAlertPayload(withNew[withNew.length-1],farmers[0],'en')
 assert.match(enPayload.title,/Ward 1/)
 assert.match(enPayload.body,/Ram Gurung/)
 assert.match(enPayload.body,/Artificial insemination/)
 const nePayload=buildWardAlertPayload(withNew[withNew.length-1],farmers[0],'ne')
 assert.match(nePayload.title,/वडा १/)
 assert.match(nePayload.body,/राम गुरुङ/)
})

test('generateLongBeepWavBytes produces a valid 16-bit PCM WAV file for the unique 3-pulse long-beep cadence',()=>{
 assert.equal(LONG_BEEP_SEGMENTS.length,5)
 assert.deepEqual(LONG_BEEP_VIBRATE_PATTERN,[550,170,830,150,550])

 const wav=generateLongBeepWavBytes(LONG_BEEP_SEGMENTS,16000)
 const header=String.fromCharCode(...wav.slice(0,4))
 const waveTag=String.fromCharCode(...wav.slice(8,12))
 const dataTag=String.fromCharCode(...wav.slice(36,40))
 assert.equal(header,'RIFF')
 assert.equal(waveTag,'WAVE')
 assert.equal(dataTag,'data')

 // Total duration is 2250 ms at 16 kHz * 2 bytes/sample = 72000 bytes PCM + 44 byte header
 const view=new DataView(wav.buffer,wav.byteOffset,wav.byteLength)
 assert.equal(view.getUint32(40,true),72000)
 assert.equal(wav.byteLength,72044)

 // Verify audible non-zero signal during beep 1 and silence during pause 1
 let beepPeak=0
 for(let i=2000;i<6000;i++)beepPeak=Math.max(beepPeak,Math.abs(view.getInt16(44+i*2,true)))
 assert.ok(beepPeak>10000,`Expected audible tone peak, got ${beepPeak}`)

 let pausePeak=0
 const pauseStartSample=Math.round(0.57*16000)
 for(let i=0;i<1500;i++)pausePeak=Math.max(pausePeak,Math.abs(view.getInt16(44+(pauseStartSample+i)*2,true)))
 assert.equal(pausePeak,0)
})
