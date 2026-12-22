import test from 'node:test'
import assert from 'node:assert/strict'
import {
 DEFAULT_HOUSE_AREA_RADIUS_METERS,
 MAX_HOUSE_AREA_RADIUS_METERS,
 MIN_HOUSE_AREA_RADIUS_METERS,
 acceptTechnicianRequest,
 clampHouseRadius,
 completeTechnicianRequest,
 createTechnicianRequest,
 distanceMeters,
 isApprovedRequest,
 isFlaggedCompletion,
 isPendingAdminApproval,
 reviewCompletedRequest,
 verifyCompletionLocation
} from '../src/lib/technicianRequests.ts'

// Coordinates inside Rupa Rural Municipality, Kaski, Nepal.
const farmerHouse={lat:28.14500,lng:84.11200,accuracy:5}
// ~5.6 meters north (within default 10 m auto-approval range).
const within10m={lat:28.14505,lng:84.11200,accuracy:5}
// ~16.7 meters north (just outside default 10 m range).
const outside10m={lat:28.14515,lng:84.11200,accuracy:8}
// ~333 meters away (technician tapping Completed while returning home).
const returningHome={lat:28.14800,lng:84.11200,accuracy:10}

test('distanceMeters measures identical and 10 m house-area coordinate offsets accurately',()=>{
 assert.equal(distanceMeters(farmerHouse,farmerHouse),0)
 const closeDistance=distanceMeters(farmerHouse,within10m)
 assert.ok(closeDistance>4&&closeDistance<7,`expected ~5.6 m, got ${closeDistance}`)
 const outsideDistance=distanceMeters(farmerHouse,outside10m)
 assert.ok(outsideDistance>14&&outsideDistance<19,`expected ~16.7 m, got ${outsideDistance}`)
})

test('createTechnicianRequest requires valid applicant coordinates and defaults to 10 m auto-approval range',()=>{
 assert.equal(DEFAULT_HOUSE_AREA_RADIUS_METERS,10)
 const missing=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'ai',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:null
 },()=>'req-1')
 assert.deepEqual(missing,{ok:false,reason:'missing_location'})

 const ok=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',animalSpecies:'cow',animalTag:'C-101',notes:' Cow in fever ',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:farmerHouse
 },()=>'req-1')
 assert.equal(ok.ok,true)
 if(ok.ok){
  assert.equal(ok.request.status,'pending')
  assert.equal(ok.request.permittedRadiusMeters,10)
  assert.equal(ok.request.animalSpecies,'cow')
  assert.equal(ok.request.notes,'Cow in fever')
 }
})

test('Accept assigns request to first technician and blocks other technicians from accepting or completing it',()=>{
 const created=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:farmerHouse
 },()=>'req-accept')
 assert.equal(created.ok,true)
 if(!created.ok)return

 // First technician accepts -> assigned
 const accepted=acceptTechnicianRequest(created.request,'tech-1','2026-12-20T09:05:00Z')
 assert.equal(accepted.ok,true)
 if(!accepted.ok)return
 assert.equal(accepted.request.status,'accepted')
 assert.equal(accepted.request.acceptedByUserId,'tech-1')

 // Second technician trying to accept -> already_assigned
 const secondAccept=acceptTechnicianRequest(accepted.request,'tech-2','2026-12-20T09:06:00Z')
 assert.deepEqual(secondAccept,{ok:false,reason:'already_assigned'})

 // Second technician trying to complete -> assigned_to_other
 const otherComplete=completeTechnicianRequest(accepted.request,'tech-2',within10m,'2026-12-20T09:20:00Z',{submitPendingWhenOutOfRange:true})
 assert.deepEqual(otherComplete,{ok:false,reason:'assigned_to_other'})

 // Assigned technician completes within 10 m -> auto-approved!
 const done=completeTechnicianRequest(accepted.request,'tech-1',within10m,'2026-12-20T09:25:00Z',{submitPendingWhenOutOfRange:true,linkedLogId:'log-1'})
 assert.equal(done.ok,true)
 if(done.ok){
  assert.equal(done.request.status,'completed')
  assert.equal(done.request.completionLocationStatus,'verified')
  assert.equal(done.request.approvalStatus,'approved')
  assert.equal(done.request.autoApproved,true)
  assert.equal(isApprovedRequest(done.request),true)
  assert.equal(isPendingAdminApproval(done.request),false)
  assert.equal(isFlaggedCompletion(done.request),false)
  assert.ok((done.request.completionDistanceMeters??999)<=10)
 }
})

test('completing outside 10 m (returning home) or without GPS submits as pending for manual Admin approval',()=>{
 const created=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T09:00:00Z',
  applicantLocation:farmerHouse
 },()=>'req-home')
 assert.equal(created.ok,true)
 if(!created.ok)return
 const accepted=acceptTechnicianRequest(created.request,'tech-1','2026-12-20T09:05:00Z')
 assert.equal(accepted.ok,true)
 if(!accepted.ok)return

 // Technician taps Completed while returning home (> 10 m) -> accepted with GPS, pending Admin review
 const homeComplete=completeTechnicianRequest(accepted.request,'tech-1',returningHome,'2026-12-20T09:50:00Z',{
  submitPendingWhenOutOfRange:true
 })
 assert.equal(homeComplete.ok,true)
 if(!homeComplete.ok)return
 assert.equal(homeComplete.request.status,'completed')
 assert.equal(homeComplete.request.completionLocationStatus,'out_of_range_override')
 assert.equal(homeComplete.request.approvalStatus,'pending')
 assert.equal(homeComplete.request.autoApproved,false)
 assert.equal(isPendingAdminApproval(homeComplete.request),true)
 assert.equal(isApprovedRequest(homeComplete.request),false)
 assert.deepEqual(homeComplete.request.completionLocation,returningHome)
 assert.ok((homeComplete.request.completionDistanceMeters??0)>300)

 // Admin cannot reject without a reason
 const badReject=reviewCompletedRequest(homeComplete.request,'admin-1','rejected','   ','2026-12-20T10:00:00Z')
 assert.deepEqual(badReject,{ok:false,reason:'missing_reason'})

 // Admin manually approves after verifying GPS
 const adminApproved=reviewCompletedRequest(homeComplete.request,'admin-1','approved','Verified by phone','2026-12-20T10:01:00Z')
 assert.equal(adminApproved.ok,true)
 if(adminApproved.ok){
  assert.equal(adminApproved.request.approvalStatus,'approved')
  assert.equal(adminApproved.request.autoApproved,false)
  assert.equal(adminApproved.request.adminReviewedByUserId,'admin-1')
  assert.equal(isApprovedRequest(adminApproved.request),true)
  assert.equal(isPendingAdminApproval(adminApproved.request),false)
 }
})

test('house-area radius is clamped and enforced when customized',()=>{
 assert.equal(clampHouseRadius(undefined),DEFAULT_HOUSE_AREA_RADIUS_METERS)
 assert.equal(clampHouseRadius(1),MIN_HOUSE_AREA_RADIUS_METERS)
 assert.equal(clampHouseRadius(5000),MAX_HOUSE_AREA_RADIUS_METERS)
 assert.equal(clampHouseRadius(20),20)

 // ~16.7 m fails default 10 m auto-approval, passes if admin widens radius to 20 m
 assert.equal(verifyCompletionLocation(farmerHouse,outside10m,10).allowed,false)
 assert.equal(verifyCompletionLocation(farmerHouse,outside10m,20).allowed,true)
})
