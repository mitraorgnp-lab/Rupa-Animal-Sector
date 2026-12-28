import test from 'node:test'
import assert from 'node:assert/strict'
import {
 DEFAULT_HOUSE_AREA_RADIUS_METERS,
 MAX_HOUSE_AREA_RADIUS_METERS,
 MIN_HOUSE_AREA_RADIUS_METERS,
 acceptTechnicianRequest,
 buildTelHref,
 clampHouseRadius,
 cleanRequestDisplayNote,
 completeTechnicianRequest,
 createTechnicianRequest,
 distanceMeters,
 isApprovedRequest,
 isFlaggedCompletion,
 isPendingAdminApproval,
 isRejectedRequest,
 partitionAdminRequests,
 partitionTechnicianCompletedRequests,
 resubmitRejectedRequest,
 reviewCompletedRequest,
 updateApprovedRequestEarning,
 validateFarmerCallForm,
 verifyCompletionLocation
} from '../src/lib/technicianRequests.ts'

// Coordinates inside Rupa Rural Municipality, Kaski, Nepal.
const farmerHouse={lat:28.14500,lng:84.11200,accuracy:5}
// ~55 meters north (within fixed +-100 m auto-approval range).
const within100m={lat:28.14550,lng:84.11200,accuracy:5}
// ~167 meters north (outside fixed +-100 m range).
const outside100m={lat:28.14650,lng:84.11200,accuracy:8}
// ~333 meters away (technician tapping Completed while returning home).
const returningHome={lat:28.14800,lng:84.11200,accuracy:10}

test('distanceMeters measures identical and 100 m house-area coordinate offsets accurately',()=>{
 assert.equal(distanceMeters(farmerHouse,farmerHouse),0)
 const closeDistance=distanceMeters(farmerHouse,within100m)
 assert.ok(closeDistance>45&&closeDistance<65,`expected ~55 m, got ${closeDistance}`)
 const outsideDistance=distanceMeters(farmerHouse,outside100m)
 assert.ok(outsideDistance>150&&outsideDistance<180,`expected ~167 m, got ${outsideDistance}`)
})

test('createTechnicianRequest requires valid applicant coordinates and fixes +-100 m auto-approval range',()=>{
 assert.equal(DEFAULT_HOUSE_AREA_RADIUS_METERS,100)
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
  assert.equal(ok.request.permittedRadiusMeters,100)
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
 const otherComplete=completeTechnicianRequest(accepted.request,'tech-2',within100m,'2026-12-20T09:20:00Z',{allowProblemOverride:true,problemNote:'Done'})
 assert.deepEqual(otherComplete,{ok:false,reason:'assigned_to_other'})

 // Even within +-100 m, a technician note is now compulsory!
 const missingInRangeNote=completeTechnicianRequest(accepted.request,'tech-1',within100m,'2026-12-20T09:24:00Z',{allowProblemOverride:true,problemNote:'  '})
 assert.equal(missingInRangeNote.ok,false)
 if(!missingInRangeNote.ok)assert.equal(missingInRangeNote.reason,'missing_problem_note')

 // Assigned technician completes within +-100 m WITH compulsory note -> location verified, stays pending until Admin reviews!
 const done=completeTechnicianRequest(accepted.request,'tech-1',within100m,'2026-12-20T09:25:00Z',{allowProblemOverride:true,problemNote:'Deworming bolus given to cow',linkedLogId:'log-1'})
 assert.equal(done.ok,true)
 if(done.ok){
  assert.equal(done.request.status,'completed')
  assert.equal(done.request.completionLocationStatus,'verified')
  assert.equal(done.request.completionProblemNote,'Deworming bolus given to cow')
  assert.equal(done.request.approvalStatus,'pending')
  assert.equal(done.request.autoApproved,false)
  assert.equal(isApprovedRequest(done.request),false)
  assert.equal(isPendingAdminApproval(done.request),true)
  assert.equal(isFlaggedCompletion(done.request),false)
  assert.ok((done.request.completionDistanceMeters??999)<=100)
  const reviewed=reviewCompletedRequest(done.request,'admin-1','approved','Verified','2026-12-20T09:40:00Z',350)
  assert.equal(reviewed.ok,true)
  if(reviewed.ok){
   assert.equal(isApprovedRequest(reviewed.request),true)
   assert.equal(reviewed.request.earnedAmountNpr,350)
  }
 }
})

test('completing outside +-100 m or without GPS requires a compulsory note before submitting for Admin approval',()=>{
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

 // Without a note, out-of-range completion is blocked with missing_problem_note
 const missingNote=completeTechnicianRequest(accepted.request,'tech-1',returningHome,'2026-12-20T09:50:00Z',{
  allowProblemOverride:true,
  problemNote:'   '
 })
 assert.equal(missingNote.ok,false)
 if(!missingNote.ok)assert.equal(missingNote.reason,'missing_problem_note')

 // Without GPS and without note -> also blocked with missing_problem_note
 const missingGpsNote=completeTechnicianRequest(accepted.request,'tech-1',null,'2026-12-20T09:50:00Z',{
  allowProblemOverride:true,
  problemNote:''
 })
 assert.equal(missingGpsNote.ok,false)
 if(!missingGpsNote.ok)assert.equal(missingGpsNote.reason,'missing_problem_note')

 // With compulsory note -> accepted with GPS as pending manual Admin approval
 const homeComplete=completeTechnicianRequest(accepted.request,'tech-1',returningHome,'2026-12-20T09:50:00Z',{
  allowProblemOverride:true,
  problemNote:'Marked completed after returning from farm'
 })
 assert.equal(homeComplete.ok,true)
 if(!homeComplete.ok)return
 assert.equal(homeComplete.request.status,'completed')
 assert.equal(homeComplete.request.completionLocationStatus,'out_of_range_override')
 assert.equal(homeComplete.request.approvalStatus,'pending')
 assert.equal(homeComplete.request.autoApproved,false)
 assert.equal(homeComplete.request.completionProblemNote,'Marked completed after returning from farm')
 assert.equal(isPendingAdminApproval(homeComplete.request),true)
 assert.equal(isApprovedRequest(homeComplete.request),false)
 assert.deepEqual(homeComplete.request.completionLocation,returningHome)
 assert.ok((homeComplete.request.completionDistanceMeters??0)>300)

 // Rejecting requires a non-empty reason
 const blankReject=reviewCompletedRequest(homeComplete.request,'admin-1','rejected','   ','2026-12-20T10:00:00Z')
 assert.deepEqual(blankReject,{ok:false,reason:'missing_reason'})

 const rejected=reviewCompletedRequest(homeComplete.request,'admin-1','rejected','Incomplete details','2026-12-20T10:00:00Z')
 assert.equal(rejected.ok,true)
 if(!rejected.ok)return
 assert.equal(rejected.request.approvalStatus,'rejected')
 assert.equal(rejected.request.adminReviewNote,'Incomplete details')

 // Only the owning technician can resubmit a rejected request, with a required note
 const badNotRejected=resubmitRejectedRequest(homeComplete.request,'tech-1',within100m,'2026-12-20T10:02:00Z',{problemNote:'Trying on pending'})
 assert.equal(badNotRejected.ok,false)
 if(!badNotRejected.ok)assert.equal(badNotRejected.reason,'not_rejected')

 const badOwner=resubmitRejectedRequest(rejected.request,'tech-2',within100m,'2026-12-20T10:02:00Z',{problemNote:'Wrong tech'})
 assert.equal(badOwner.ok,false)
 if(!badOwner.ok)assert.equal(badOwner.reason,'assigned_to_other')

 const badEmptyNote=resubmitRejectedRequest(rejected.request,'tech-1',within100m,'2026-12-20T10:02:00Z',{problemNote:'   '})
 assert.equal(badEmptyNote.ok,false)
 if(!badEmptyNote.ok)assert.equal(badEmptyNote.reason,'missing_problem_note')

 const badSpoof=resubmitRejectedRequest(rejected.request,'tech-1',within100m,'2026-12-20T10:02:00Z',{
  problemNote:'Spoofed retry',
  integrity:{source:'android_capacitor',riskLevel:'spoofed',flags:['mock_location_os'],isMockOs:true}
 })
 assert.equal(badSpoof.ok,false)
 if(!badSpoof.ok)assert.equal(badSpoof.reason,'mock_location_detected')

 // Owning technician resubmits with updated note -> preserves past rejection reason & previous note
 const resubmitted=resubmitRejectedRequest(rejected.request,'tech-1',null,'2026-12-20T10:05:00Z',{
  problemNote:'Verified farmer phone and medicine batch #42'
 })
 assert.equal(resubmitted.ok,true)
 if(!resubmitted.ok)return
 assert.equal(resubmitted.request.status,'completed')
 assert.equal(resubmitted.request.approvalStatus,'pending')
 assert.equal(resubmitted.request.autoApproved,false)
 assert.equal(resubmitted.request.adminReviewNote,'')
 assert.equal(resubmitted.request.previousRejectionReason,'Incomplete details')
 assert.equal(resubmitted.request.previousCompletionNote,'Marked completed after returning from farm')
 assert.equal(resubmitted.request.resubmittedAt,'2026-12-20T10:05:00Z')
 assert.equal(resubmitted.request.adminReviewedByUserId,undefined)
 assert.equal(resubmitted.request.adminReviewedAt,undefined)
 assert.equal(resubmitted.request.completionProblemNote,'Verified farmer phone and medicine batch #42')
 assert.deepEqual(resubmitted.request.completionLocation,returningHome)
 assert.equal(isPendingAdminApproval(resubmitted.request),true)

 // Resubmitting with a fresh GPS reading updates the completion coordinates & distance
 const resubmittedFresh=resubmitRejectedRequest(rejected.request,'tech-1',within100m,'2026-12-20T10:06:00Z',{
  problemNote:'Re-visited farm and captured fresh GPS'
 })
 assert.equal(resubmittedFresh.ok,true)
 if(resubmittedFresh.ok){
  assert.deepEqual(resubmittedFresh.request.completionLocation,within100m)
  assert.equal(resubmittedFresh.request.completionLocationStatus,'verified')
  assert.equal(resubmittedFresh.request.approvalStatus,'pending')
  assert.equal(resubmittedFresh.request.autoApproved,false)
 }

 // Admin manually approves after re-request
 const adminApproved=reviewCompletedRequest(resubmitted.request,'admin-1','approved','Verified by phone','2026-12-20T10:10:00Z')
 assert.equal(adminApproved.ok,true)
 if(adminApproved.ok){
  assert.equal(adminApproved.request.approvalStatus,'approved')
  assert.equal(adminApproved.request.autoApproved,false)
  assert.equal(adminApproved.request.adminReviewedByUserId,'admin-1')
  assert.equal(isApprovedRequest(adminApproved.request),true)
  assert.equal(isPendingAdminApproval(adminApproved.request),false)
 }
})

test('acceptance range is always fixed at +-100 m',()=>{
 assert.equal(clampHouseRadius(undefined),100)
 assert.equal(clampHouseRadius(1),MIN_HOUSE_AREA_RADIUS_METERS)
 assert.equal(clampHouseRadius(10),100)
 assert.equal(clampHouseRadius(5000),MAX_HOUSE_AREA_RADIUS_METERS)

 assert.equal(verifyCompletionLocation(farmerHouse,within100m).allowed,true)
 assert.equal(verifyCompletionLocation(farmerHouse,outside100m).allowed,false)
})

test('cleanRequestDisplayNote removes repeated service prefixes and buildTelHref formats dialer links',()=>{
 assert.equal(cleanRequestDisplayNote('Artificial insemination:'),'')
 assert.equal(cleanRequestDisplayNote('Artificial insemination:   '),'')
 assert.equal(cleanRequestDisplayNote('Artificial insemination: Buffalo in heat since morning'),'Buffalo in heat since morning')
 assert.equal(cleanRequestDisplayNote('कृत्रिम गर्भधान:'),'')
 assert.equal(cleanRequestDisplayNote('कृत्रिम गर्भधान: गाई बालीमा छ'),'गाई बालीमा छ')
 assert.equal(cleanRequestDisplayNote('High fever and low feed'),'High fever and low feed')
 assert.equal(buildTelHref('98560-22001'),'tel:9856022001')
 assert.equal(buildTelHref(''),'')
})

test('validateFarmerCallForm requires animal name for Other species and call description for Other livestock service',()=>{
 // Standard species: tag and notes are optional
 assert.deepEqual(
  validateFarmerCallForm({serviceType:'ai',animalSpecies:'cow',animalTag:'',notes:'Artificial insemination: '}),
  {ok:true,cleanedNotes:'',cleanedTag:''}
 )
 // Choosing Other species (non-other service) requires Animal name
 assert.deepEqual(
  validateFarmerCallForm({serviceType:'treatment',animalSpecies:'other',animalTag:'  ',notes:'Fever'}),
  {ok:false,reason:'missing_animal_name'}
 )
 assert.deepEqual(
  validateFarmerCallForm({serviceType:'treatment',animalSpecies:'other',animalTag:'Pig',notes:'Treatment / deworming: High fever'}),
  {ok:true,cleanedNotes:'High fever',cleanedTag:'Pig'}
 )
 // Choosing Other livestock service requires Call description instead of animal name
 assert.deepEqual(
  validateFarmerCallForm({serviceType:'other',animalSpecies:'other',animalTag:'',notes:'Other livestock service: '}),
  {ok:false,reason:'missing_call_description'}
 )
 assert.deepEqual(
  validateFarmerCallForm({serviceType:'other',animalSpecies:'other',animalTag:'',notes:'Need hoof trimming and shed advice'}),
  {ok:true,cleanedNotes:'Need hoof trimming and shed advice',cleanedTag:''}
 )
})

test('partitionAdminRequests separates pending and completed requests accurately',()=>{
 const base={
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',notes:'',
  requestedDate:'2026-12-20',applicantLocation:farmerHouse,permittedRadiusMeters:100
 }
 const rWaitOld={...base,id:'w1',requestedAt:'2026-12-20T08:00:00Z',status:'pending'}
 const rWaitNew={...base,id:'w2',requestedAt:'2026-12-20T09:00:00Z',status:'pending'}
 const rAssigned={...base,id:'a1',requestedAt:'2026-12-20T07:30:00Z',status:'accepted',acceptedByUserId:'tech-1'}
 const rReview={...base,id:'c-review',requestedAt:'2026-12-20T07:00:00Z',completedAt:'2026-12-20T10:00:00Z',status:'completed',approvalStatus:'pending',autoApproved:false}
 const rApproved={...base,id:'c-ok',requestedAt:'2026-12-20T06:00:00Z',completedAt:'2026-12-20T11:00:00Z',status:'completed',approvalStatus:'approved',autoApproved:true}
 const rRejected={...base,id:'c-rej',requestedAt:'2026-12-20T05:00:00Z',completedAt:'2026-12-20T09:30:00Z',status:'completed',approvalStatus:'rejected',autoApproved:false}
 const rCancelled={...base,id:'x1',requestedAt:'2026-12-20T04:00:00Z',status:'cancelled'}

 const result=partitionAdminRequests([rApproved,rCancelled,rAssigned,rWaitNew,rRejected,rReview,rWaitOld])
 assert.deepEqual(result.pending.map(r=>r.id),['w1','w2','a1'])
 assert.deepEqual(result.completed.map(r=>r.id),['c-review','c-ok','c-rej'])
 assert.deepEqual(result.counts,{
  total:6,
  pendingTotal:3,
  waiting:2,
  assigned:1,
  completedTotal:3,
  pendingApproval:1,
  approved:1,
  rejected:1
 })
})

test('reviewCompletedRequest and updateApprovedRequestEarning persist custom earnedAmountNpr on approved requests',()=>{
 const base={
  id:'req-earn-1',farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',notes:'',
  requestedDate:'2026-12-20',requestedAt:'2026-12-20T08:00:00Z',
  applicantLocation:farmerHouse,permittedRadiusMeters:100,
  status:'completed',acceptedByUserId:'tech-1',completedByUserId:'tech-1',
  completedAt:'2026-12-20T09:00:00Z',completionLocationStatus:'out_of_range_override',
  completionProblemNote:'Visited shed offline',approvalStatus:'pending',autoApproved:false
 }
 const approved=reviewCompletedRequest(base,'admin-1','approved','Checked with farmer','2026-12-20T10:00:00Z',450.5)
 assert.equal(approved.ok,true)
 if(!approved.ok)return
 assert.equal(approved.request.approvalStatus,'approved')
 assert.equal(approved.request.earnedAmountNpr,450.5)

 const updated=updateApprovedRequestEarning(approved.request,'admin-1',625.256,'2026-12-20T11:00:00Z')
 assert.equal(updated.ok,true)
 if(updated.ok){
  assert.equal(updated.request.earnedAmountNpr,625.26)
  assert.equal(updated.request.adminReviewNote,'Checked with farmer')
 }
 assert.deepEqual(updateApprovedRequestEarning(base,'admin-1',300,'2026-12-20T11:00:00Z'),{ok:false,reason:'not_approved'})
 assert.deepEqual(updateApprovedRequestEarning(approved.request,'admin-1',-10,'2026-12-20T11:00:00Z'),{ok:false,reason:'invalid_amount'})
})

test('completeTechnicianRequest enforces combined proof photo when required and resubmitRejectedRequest preserves or replaces it',()=>{
 const req={
  id:'req-photo-1',farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',notes:'Fever',
  requestedDate:'2026-12-28',requestedAt:'2026-12-28T08:00:00Z',
  applicantLocation:farmerHouse,permittedRadiusMeters:100,
  status:'accepted',acceptedByUserId:'tech-1',acceptedAt:'2026-12-28T08:05:00Z'
 }

 const missing=completeTechnicianRequest(req,'tech-1',within100m,'2026-12-28T09:00:00Z',{
  problemNote:'Treated cow',
  requireCompletionPhoto:true
 })
 assert.equal(missing.ok,false)
 assert.equal(missing.reason,'missing_completion_photo')

 const firstPhoto='data:image/webp;base64,YWJj'
 const completed=completeTechnicianRequest(req,'tech-1',within100m,'2026-12-28T09:00:00Z',{
  problemNote:'Treated cow with farmer and citizenship visible',
  completionPhoto:firstPhoto,
  requireCompletionPhoto:true
 })
 assert.equal(completed.ok,true)
 if(!completed.ok)return
 assert.equal(completed.request.completionPhoto,firstPhoto)

 const rejected=reviewCompletedRequest(completed.request,'admin-1','rejected','Photo blurry','2026-12-28T09:30:00Z')
 assert.equal(rejected.ok,true)
 if(!rejected.ok)return

 // Resubmitting without a new photo keeps the existing photo.
 const kept=resubmitRejectedRequest(rejected.request,'tech-1',null,'2026-12-28T10:00:00Z',{
  problemNote:'Added medicine dosage details'
 })
 assert.equal(kept.ok,true)
 if(kept.ok){
  assert.equal(kept.request.completionPhoto,firstPhoto)
 }

 // Resubmitting with a replacement photo updates it cleanly.
 const secondPhoto='data:image/webp;base64,ZGVm'
 const replaced=resubmitRejectedRequest(rejected.request,'tech-1',null,'2026-12-28T10:05:00Z',{
  problemNote:'Retook clearer combined photo',
  completionPhoto:secondPhoto
 })
 assert.equal(replaced.ok,true)
 if(replaced.ok){
  assert.equal(replaced.request.completionPhoto,secondPhoto)
 }
})

test('partitionTechnicianCompletedRequests separates rejected work from history, ignores retention cutoff for rejected items, and moves resubmitted work back to history',()=>{
 const base={
  farmerId:'f1',requestedByUserId:'u-farmer',serviceType:'treatment',notes:'Fever',
  applicantLocation:farmerHouse,permittedRadiusMeters:100
 }
 const rejOld={
  ...base,id:'r-rej-old',requestedDate:'2026-10-01',requestedAt:'2026-10-01T08:00:00Z',
  status:'completed',acceptedByUserId:'tech-1',acceptedAt:'2026-10-01T08:05:00Z',
  completedByUserId:'tech-1',completedAt:'2026-10-01T09:00:00Z',
  completionLocation:within100m,completionDistanceMeters:55,completionLocationStatus:'verified',
  completionProblemNote:'Initial note',approvalStatus:'rejected',
  adminReviewedByUserId:'admin-1',adminReviewedAt:'2026-12-27T10:00:00Z',adminReviewNote:'Blurry photo'
 }
 const rejNew={
  ...rejOld,id:'r-rej-new',requestedDate:'2026-12-28',requestedAt:'2026-12-28T08:00:00Z',
  completedAt:'2026-12-28T09:00:00Z',adminReviewedAt:'2026-12-28T11:00:00Z',adminReviewNote:'Missing tag'
 }
 const rejOtherTech={
  ...rejNew,id:'r-rej-other',acceptedByUserId:'tech-2',completedByUserId:'tech-2'
 }
 const approvedRecent={
  ...rejOld,id:'r-app-recent',requestedDate:'2026-12-28',requestedAt:'2026-12-28T07:00:00Z',
  completedAt:'2026-12-28T10:00:00Z',approvalStatus:'approved',adminReviewedAt:'2026-12-28T10:15:00Z',adminReviewNote:''
 }
 const pendingReviewRecent={
  ...rejOld,id:'r-pend-recent',requestedDate:'2026-12-26',requestedAt:'2026-12-26T07:00:00Z',
  completedAt:'2026-12-26T10:00:00Z',approvalStatus:'pending',adminReviewedAt:undefined,adminReviewNote:''
 }
 const approvedExpired={
  ...rejOld,id:'r-app-expired',requestedDate:'2026-10-01',requestedAt:'2026-10-01T07:00:00Z',
  completedAt:'2026-10-01T08:00:00Z',approvalStatus:'approved',adminReviewedAt:'2026-10-02T08:00:00Z',adminReviewNote:''
 }
 const stillAccepted={
  ...base,id:'r-accepted',requestedDate:'2026-12-28',requestedAt:'2026-12-28T06:00:00Z',
  status:'accepted',acceptedByUserId:'tech-1',acceptedAt:'2026-12-28T06:05:00Z'
 }

 assert.equal(isRejectedRequest(rejOld),true)
 assert.equal(isRejectedRequest(approvedRecent),false)
 assert.equal(isRejectedRequest(pendingReviewRecent),false)
 assert.equal(isRejectedRequest(stillAccepted),false)

 const inRetention=r=>(r.completedAt||'')>='2026-12-01'
 const split=partitionTechnicianCompletedRequests(
  [rejOld,rejNew,rejOtherTech,approvedRecent,pendingReviewRecent,approvedExpired,stillAccepted],
  'tech-1',
  inRetention
 )
 // Rejected tab includes old unresolved rejected item, sorted newest reviewed first.
 assert.deepEqual(split.rejected.map(r=>r.id),['r-rej-new','r-rej-old'])
 // History includes only non-rejected items within retention, sorted newest completed first.
 assert.deepEqual(split.history.map(r=>r.id),['r-app-recent','r-pend-recent'])

 // After resubmitting a rejected request, it moves from rejected to history.
 const resubmitted=resubmitRejectedRequest(rejNew,'tech-1',null,'2026-12-28T12:00:00Z',{problemNote:'Added animal tag'})
 assert.equal(resubmitted.ok,true)
 if(!resubmitted.ok)return
 const after=partitionTechnicianCompletedRequests(
  [rejOld,resubmitted.request,approvedRecent,pendingReviewRecent],
  'tech-1',
  inRetention
 )
 assert.deepEqual(after.rejected.map(r=>r.id),['r-rej-old'])
 assert.deepEqual(after.history.map(r=>r.id),['r-rej-new','r-app-recent','r-pend-recent'])
})
