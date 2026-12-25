import test from 'node:test'
import assert from 'node:assert/strict'
import {
 detectImpossibleTravel,
 evaluateNativeIntegrity,
 evaluateWebIntegrity
} from '../src/lib/locationIntegrity.ts'
import {requestBrowserPosition} from '../src/lib/geolocation.ts'
import {
 completeTechnicianRequest,
 createTechnicianRequest,
 isFlaggedCompletion
} from '../src/lib/technicianRequests.ts'

const house={lat:28.14500,lng:84.11200,accuracy:5}
// ~5.6 m north (inside default 10 m auto-approval range)
const atHouse={lat:28.14505,lng:84.11200,accuracy:5}
// ~4.5 km away (another ward in Rupa Rural Municipality)
const otherWard={lat:28.18500,lng:84.11200,accuracy:10}

function makePendingRequest(){
 const created=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'ai',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:house
 },()=>'req-sec-1')
 assert.equal(created.ok,true)
 return created.ok?created.request:null
}

test('Android OS mock location is hard-blocked even inside house radius and even with problem override',()=>{
 const req=makePendingRequest()
 assert.ok(req)
 const spoofedIntegrity=evaluateNativeIntegrity({...atHouse,isMock:true,provider:'gps'},'android_capacitor')
 assert.equal(spoofedIntegrity.riskLevel,'spoofed')
 assert.ok(spoofedIntegrity.flags.includes('mock_location_os'))

 const blockedNormal=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:15:00Z',{
  integrity:spoofedIntegrity
 })
 assert.equal(blockedNormal.ok,false)
 if(!blockedNormal.ok)assert.equal(blockedNormal.reason,'mock_location_detected')

 // Pending out-of-range submission MUST NOT bypass OS-detected fake GPS either.
 const blockedPending=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:15:00Z',{
  integrity:spoofedIntegrity,
  submitPendingWhenOutOfRange:true
 })
 assert.equal(blockedPending.ok,false)
 if(!blockedPending.ok)assert.equal(blockedPending.reason,'mock_location_detected')

 // Problem override MUST NOT bypass OS-detected fake GPS.
 const blockedOverride=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:15:00Z',{
  integrity:spoofedIntegrity,
  allowProblemOverride:true,
  problemNote:'Trying to override mock GPS'
 })
 assert.equal(blockedOverride.ok,false)
 if(!blockedOverride.ok)assert.equal(blockedOverride.reason,'mock_location_detected')
})

test('mock app enabled and Play Integrity failure are both blocked as spoofed',()=>{
 const req=makePendingRequest()
 assert.ok(req)
 const mockApp=evaluateNativeIntegrity({...atHouse,isMock:false,mockAppEnabled:true},'android_capacitor')
 assert.equal(mockApp.riskLevel,'spoofed')
 const r1=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:20:00Z',{integrity:mockApp})
 assert.equal(r1.ok,false)
 if(!r1.ok)assert.equal(r1.reason,'mock_location_detected')

 const integrityFail=evaluateNativeIntegrity({...atHouse,isMock:false,playIntegrityPassed:false},'android_webview')
 assert.equal(integrityFail.riskLevel,'spoofed')
 const r2=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:20:00Z',{integrity:integrityFail})
 assert.equal(r2.ok,false)
 if(!r2.ok)assert.equal(r2.reason,'mock_location_detected')
})

test('trusted native Android completion passes cleanly and is not flagged',()=>{
 const req=makePendingRequest()
 assert.ok(req)
 const trusted=evaluateNativeIntegrity({...atHouse,isMock:false,mockAppEnabled:false,deviceRooted:false,playIntegrityPassed:true},'android_capacitor')
 assert.equal(trusted.riskLevel,'trusted')
 const res=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:25:00Z',{
  integrity:trusted,
  requireAndroidApp:true,
  problemNote:'AI straw #12 completed at shed'
 })
 assert.equal(res.ok,true)
 if(res.ok){
  assert.equal(res.request.status,'completed')
  assert.equal(res.request.completionIntegrity?.source,'android_capacitor')
  assert.equal(isFlaggedCompletion(res.request),false)
 }
})

test('requireAndroidApp policy rejects web browser completions while accepting Android wrapper',()=>{
 const req=makePendingRequest()
 assert.ok(req)
 const webIntegrity=evaluateWebIntegrity(atHouse)
 assert.equal(webIntegrity.source,'web_browser')

 const blockedWeb=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:25:00Z',{
  integrity:webIntegrity,
  requireAndroidApp:true
 })
 assert.equal(blockedWeb.ok,false)
 if(!blockedWeb.ok)assert.equal(blockedWeb.reason,'android_app_required')

 const allowedWhenPolicyOff=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:25:00Z',{
  integrity:webIntegrity,
  requireAndroidApp:false,
  problemNote:'Completed via web browser'
 })
 assert.equal(allowedWhenPolicyOff.ok,true)
})

test('impossible travel speed between consecutive visits flags completion for administration review',()=>{
 const req=makePendingRequest()
 assert.ok(req)
 // Previous visit ~4.5 km away just 90 seconds earlier (~180 km/h!).
 const prior=[{
  completedByUserId:'tech-1',
  completedAt:'2026-12-20T09:23:30Z',
  completionLocation:otherWard
 }]
 const travel=detectImpossibleTravel('tech-1',atHouse,'2026-12-20T09:25:00Z',prior)
 assert.equal(travel.flagged,true)
 assert.ok((travel.speedKmh??0)>120)

 const trusted=evaluateNativeIntegrity({...atHouse,isMock:false},'android_webview')
 const res=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:25:00Z',{
  integrity:trusted,
  priorCompletions:prior,
  problemNote:'Visit done'
 })
 assert.equal(res.ok,true)
 if(res.ok){
  assert.equal(res.request.completionIntegrity?.riskLevel,'suspicious')
  assert.ok(res.request.completionIntegrity?.flags.includes('impossible_travel'))
  assert.equal(isFlaggedCompletion(res.request),true)
 }
})

test('rooted Android device flags completion as suspicious for admin visibility',()=>{
 const req=makePendingRequest()
 assert.ok(req)
 const rooted=evaluateNativeIntegrity({...atHouse,isMock:false,deviceRooted:true},'android_capacitor')
 assert.equal(rooted.riskLevel,'suspicious')
 const res=completeTechnicianRequest(req,'tech-1',atHouse,'2026-12-20T09:30:00Z',{integrity:rooted,problemNote:'Completed on rooted test phone'})
 assert.equal(res.ok,true)
 if(res.ok){
  assert.equal(isFlaggedCompletion(res.request),true)
  assert.ok(res.request.completionIntegrity?.flags.includes('device_rooted'))
 }
})

test('requestBrowserPosition recovers from hanging or throwing geolocation overrides',async()=>{
 const originalDescriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator')
 try{
  Object.defineProperty(globalThis,'navigator',{
   configurable:true,
   value:{geolocation:{getCurrentPosition(){/* simulate swallowed callback */}}}
  })
  const timedOut=await requestBrowserPosition({timeout:50})
  assert.deepEqual(timedOut,{ok:false,reason:'timeout'})

  Object.defineProperty(globalThis,'navigator',{
   configurable:true,
   value:{geolocation:{getCurrentPosition(){throw new Error('extension blocked')}}}
  })
  const failed=await requestBrowserPosition({timeout:50})
  assert.deepEqual(failed,{ok:false,reason:'position_unavailable'})
 }finally{
  if(originalDescriptor){
   Object.defineProperty(globalThis,'navigator',originalDescriptor)
  }else{
   delete globalThis.navigator
  }
 }
})
