import test from 'node:test'
import assert from 'node:assert/strict'
import {
 DEFAULT_HOUSE_AREA_RADIUS_METERS,
 MAX_HOUSE_AREA_RADIUS_METERS,
 MIN_HOUSE_AREA_RADIUS_METERS,
 clampHouseRadius,
 completeTechnicianRequest,
 createTechnicianRequest,
 distanceMeters,
 isFlaggedCompletion,
 verifyCompletionLocation
} from '../src/lib/technicianRequests.ts'

// Coordinates inside Rupa Rural Municipality, Kaski, Nepal.
const farmerHouse={lat:28.14500,lng:84.11200,accuracy:8}
// ~22 meters north (same house/shed compound).
const sameHomestead={lat:28.14520,lng:84.11200,accuracy:10}
// ~49.5 meters north (just inside default 50 m house radius).
const insideBoundary={lat:28.145445,lng:84.11200,accuracy:6}
// ~55.6 meters north (just outside default 50 m house radius).
const justOutsideBoundary={lat:28.14550,lng:84.11200,accuracy:6}
// ~333 meters away (down the road / another ward cluster).
const farAway={lat:28.14800,lng:84.11200,accuracy:12}

test('distanceMeters measures identical and house-area coordinate offsets accurately',()=>{
 assert.equal(distanceMeters(farmerHouse,farmerHouse),0)
 const shedDistance=distanceMeters(farmerHouse,sameHomestead)
 assert.ok(shedDistance>20&&shedDistance<24,`expected ~22 m, got ${shedDistance}`)
 const outsideDistance=distanceMeters(farmerHouse,justOutsideBoundary)
 assert.ok(outsideDistance>53&&outsideDistance<58,`expected ~55.6 m, got ${outsideDistance}`)
})

test('createTechnicianRequest requires valid applicant coordinates and stores house-area radius',()=>{
 const missing=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'ai',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:null
 },()=>'req-1')
 assert.deepEqual(missing,{ok:false,reason:'missing_location'})

 const invalidCoord=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'ai',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:{lat:95,lng:84.1,accuracy:5}
 },()=>'req-bad')
 assert.deepEqual(invalidCoord,{ok:false,reason:'missing_location'})

 const ok=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',animalTag:'C-101',notes:' Cow in fever ',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:farmerHouse
 },()=>'req-1')
 assert.equal(ok.ok,true)
 if(ok.ok){
  assert.equal(ok.request.status,'pending')
  assert.equal(ok.request.permittedRadiusMeters,DEFAULT_HOUSE_AREA_RADIUS_METERS)
  assert.deepEqual(ok.request.applicantLocation,farmerHouse)
  assert.equal(ok.request.notes,'Cow in fever')
 }
})

test('completeTechnicianRequest succeeds only when technician is within permitted house area',()=>{
 const created=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'ai',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:farmerHouse
 },()=>'req-2')
 assert.equal(created.ok,true)
 if(!created.ok)return

 // Far away -> blocked
 const rejectedFar=completeTechnicianRequest(created.request,'tech-1',farAway,'2026-12-20T09:30:00Z')
 assert.equal(rejectedFar.ok,false)
 if(!rejectedFar.ok){
  assert.equal(rejectedFar.reason,'out_of_range')
  assert.ok((rejectedFar.check?.distanceMeters??0)>300)
 }

 // Just outside 50 m -> blocked
 const rejectedEdge=completeTechnicianRequest(created.request,'tech-1',justOutsideBoundary,'2026-12-20T09:35:00Z')
 assert.equal(rejectedEdge.ok,false)
 if(!rejectedEdge.ok)assert.equal(rejectedEdge.reason,'out_of_range')

 // Missing technician GPS -> blocked
 const rejectedMissing=completeTechnicianRequest(created.request,'tech-1',null,'2026-12-20T09:36:00Z')
 assert.equal(rejectedMissing.ok,false)
 if(!rejectedMissing.ok)assert.equal(rejectedMissing.reason,'missing_technician_location')

 // Inside boundary (~49.5 m) -> accepted
 const acceptedEdge=verifyCompletionLocation(farmerHouse,insideBoundary,50)
 assert.equal(acceptedEdge.allowed,true)

 // At same homestead (~22 m) -> accepted and marked completed
 const accepted=completeTechnicianRequest(created.request,'tech-1',sameHomestead,'2026-12-20T09:40:00Z',{linkedLogId:'log-9'})
 assert.equal(accepted.ok,true)
 if(accepted.ok){
  assert.equal(accepted.request.status,'completed')
  assert.equal(accepted.request.completionLocationStatus,'verified')
  assert.equal(isFlaggedCompletion(accepted.request),false)
  assert.equal(accepted.request.completedByUserId,'tech-1')
  assert.equal(accepted.request.linkedLogId,'log-9')
  assert.ok((accepted.request.completionDistanceMeters??999)<=50)
  // Cannot complete twice
  const secondTry=completeTechnicianRequest(accepted.request,'tech-1',sameHomestead,'2026-12-20T09:45:00Z')
  assert.deepEqual(secondTry,{ok:false,reason:'not_pending'})
 }
})

test('problem override accepts completion while storing completion location and flagging for admin',()=>{
 const created=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:farmerHouse
 },()=>'req-override')
 assert.equal(created.ok,true)
 if(!created.ok)return

 // Override without a note is rejected
 const missingNote=completeTechnicianRequest(created.request,'tech-1',farAway,'2026-12-20T09:50:00Z',{
  allowProblemOverride:true,problemNote:'   '
 })
 assert.equal(missingNote.ok,false)
 if(!missingNote.ok)assert.equal(missingNote.reason,'missing_problem_note')

 // Out-of-range override with a reason is accepted and records the exact completion coordinates
 const outOfRangeAccepted=completeTechnicianRequest(created.request,'tech-1',farAway,'2026-12-20T09:51:00Z',{
  allowProblemOverride:true,problemNote:'Weak GPS signal / indoors'
 })
 assert.equal(outOfRangeAccepted.ok,true)
 if(outOfRangeAccepted.ok){
  assert.equal(outOfRangeAccepted.request.status,'completed')
  assert.equal(outOfRangeAccepted.request.completionLocationStatus,'out_of_range_override')
  assert.equal(isFlaggedCompletion(outOfRangeAccepted.request),true)
  assert.deepEqual(outOfRangeAccepted.request.completionLocation,farAway)
  assert.ok((outOfRangeAccepted.request.completionDistanceMeters??0)>300)
  assert.equal(outOfRangeAccepted.request.completionProblemNote,'Weak GPS signal / indoors')
 }

 // GPS-unavailable override with a reason is also accepted and flagged
 const noGpsAccepted=completeTechnicianRequest(created.request,'tech-1',null,'2026-12-20T09:52:00Z',{
  allowProblemOverride:true,problemNote:'Device GPS unavailable'
 })
 assert.equal(noGpsAccepted.ok,true)
 if(noGpsAccepted.ok){
  assert.equal(noGpsAccepted.request.status,'completed')
  assert.equal(noGpsAccepted.request.completionLocationStatus,'gps_unavailable_override')
  assert.equal(isFlaggedCompletion(noGpsAccepted.request),true)
  assert.equal(noGpsAccepted.request.completionLocation,undefined)
  assert.equal(noGpsAccepted.request.completionProblemNote,'Device GPS unavailable')
 }
})

test('house-area radius is clamped and enforced when customized',()=>{
 assert.equal(clampHouseRadius(undefined),DEFAULT_HOUSE_AREA_RADIUS_METERS)
 assert.equal(clampHouseRadius(2),MIN_HOUSE_AREA_RADIUS_METERS)
 assert.equal(clampHouseRadius(5000),MAX_HOUSE_AREA_RADIUS_METERS)
 assert.equal(clampHouseRadius(20),20)

 // ~22 m distance passes at 50 m, fails when house-area radius is tightened to 15 m.
 assert.equal(verifyCompletionLocation(farmerHouse,sameHomestead,50).allowed,true)
 const tight=verifyCompletionLocation(farmerHouse,sameHomestead,15)
 assert.equal(tight.allowed,false)
 assert.equal(tight.reason,'out_of_range')
})
