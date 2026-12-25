import test from 'node:test'
import assert from 'node:assert/strict'
import {createCaptchaChallenge,verifyCaptchaAnswer} from '../src/lib/captcha.ts'
import {validateRegistrationValues} from '../src/lib/authValidation.ts'
import {
 resolvedWardsFromSelection,
 toggleWardSelection,
 wardSelectionFromWards
} from '../src/lib/wardSelection.ts'
import {
 createTechnicianRequest,
 sortRequestsFifo,
 tryAcceptRequestAtomic
} from '../src/lib/technicianRequests.ts'
import {login} from '../supabase/functions/rupa-login/login-core.mjs'

test('CAPTCHA creates 5-char visual SVG challenge and verifies case-insensitively',()=>{
 const ch=createCaptchaChallenge()
 assert.equal(ch.code.length,5)
 assert.ok(ch.svgDataUri.startsWith('data:image/svg+xml'))
 assert.equal(verifyCaptchaAnswer(ch.code,ch.code),true)
 assert.equal(verifyCaptchaAnswer(ch.code,ch.code.toLowerCase()),true)
 assert.equal(verifyCaptchaAnswer(ch.code,'  '+ch.code.toLowerCase()+'  '),true)
 assert.equal(verifyCaptchaAnswer(ch.code,'WRONG'),false)
 assert.equal(verifyCaptchaAnswer(ch.code,''),false)
})

test('8-option ward assignment: All deselects individuals, individual deselects All, multiple accepted',()=>{
 let sel=wardSelectionFromWards([])
 assert.deepEqual(sel,{allSelected:false,individualWards:[]})
 assert.deepEqual(resolvedWardsFromSelection(sel),[])

 // Select individual wards 1 and 4
 sel=toggleWardSelection(sel,1)
 sel=toggleWardSelection(sel,4)
 assert.equal(sel.allSelected,false)
 assert.deepEqual(sel.individualWards,[1,4])
 assert.deepEqual(resolvedWardsFromSelection(sel),[1,4])

 // Clicking All deselects individual wards and resolves to [1..7]
 sel=toggleWardSelection(sel,'all')
 assert.equal(sel.allSelected,true)
 assert.deepEqual(sel.individualWards,[])
 assert.deepEqual(resolvedWardsFromSelection(sel),[1,2,3,4,5,6,7])

 // Clicking individual ward 3 while All is active deselects All and selects only ward 3
 sel=toggleWardSelection(sel,3)
 assert.equal(sel.allSelected,false)
 assert.deepEqual(sel.individualWards,[3])
 assert.deepEqual(resolvedWardsFromSelection(sel),[3])

 // Add ward 7 -> multiple wards accepted
 sel=toggleWardSelection(sel,7)
 assert.deepEqual(resolvedWardsFromSelection(sel),[3,7])

 // Re-hydrating [1..7] restores All selected with individuals deselected
 const hydratedAll=wardSelectionFromWards([1,2,3,4,5,6,7])
 assert.deepEqual(hydratedAll,{allSelected:true,individualWards:[]})
})

test('technician registers without ward while farmer still requires ward',async()=>{
 const techValid=validateRegistrationValues({
  fullName:'Ram Tech',
  email:'ramtech@example.org',
  phone:'9806652528',
  ward:'',
  tole:'Simpani',
  role:'technician',
  password:'rupa2083',
  confirmPassword:'rupa2083',
  licenseNumber:'LIC-101'
 })
 assert.equal(techValid.ok,true)

 const farmerNoWard=validateRegistrationValues({
  fullName:'Sita Farmer',
  email:'sita@example.org',
  phone:'9806652529',
  ward:'',
  tole:'Simpani',
  role:'farmer',
  password:'rupa2083',
  confirmPassword:'rupa2083',
  licenseNumber:''
 })
 assert.equal(farmerNoWard.ok,false)
 assert.ok(farmerNoWard.errors.ward)

 // Server login-core accepts technician registration with no ward
 let savedMeta=null
 const auth={async signUp({options}){savedMeta=options.data;return {data:{user:{id:'u1'}}}},async signOut(){return {}}}
 const rpc=async name=>name==='phone_is_registered'?false:null
 const res=await login({
  action:'register',
  name:'Ram Tech',
  identifier:'ramtech@example.org',
  phone:'9806652528',
  tole:'Simpani',
  requestedRole:'technician',
  password:'rupa2083',
  confirmPassword:'rupa2083',
  licenseNumber:'LIC-101'
 },false,undefined,auth,rpc)
 assert.deepEqual(res,{registered:true,pendingApproval:true})
 assert.equal(savedMeta.ward,undefined)
 assert.equal(savedMeta.requested_role,'technician')
})

test('FIFO ordering puts oldest request first and atomic acceptance prevents multiple acceptance',()=>{
 const loc={lat:28.145,lng:84.112,accuracy:5}
 const r2=createTechnicianRequest({
  farmerId:'f2',requestedByUserId:'u2',serviceType:'ai',
  requestedDate:'2026-12-22',requestedAt:'2026-12-22T09:10:00Z',applicantLocation:loc
 },()=>'req-2')
 const r1=createTechnicianRequest({
  farmerId:'f1',requestedByUserId:'u1',serviceType:'treatment',
  requestedDate:'2026-12-22',requestedAt:'2026-12-22T09:00:00Z',applicantLocation:loc
 },()=>'req-1')
 const r3=createTechnicianRequest({
  farmerId:'f3',requestedByUserId:'u3',serviceType:'vaccination',
  requestedDate:'2026-12-22',requestedAt:'2026-12-22T09:20:00Z',applicantLocation:loc
 },()=>'req-3')
 assert.ok(r1.ok&&r2.ok&&r3.ok)

 const fifo=sortRequestsFifo([r2.request,r3.request,r1.request])
 assert.deepEqual(fifo.map(r=>r.id),['req-1','req-2','req-3'])

 // Technician 1 accepts req-1 atomically
 const first=tryAcceptRequestAtomic(fifo,'req-1','tech-1','2026-12-22T09:21:00Z')
 assert.equal(first.ok,true)
 if(!first.ok)return
 assert.equal(first.accepted.status,'accepted')
 assert.equal(first.accepted.acceptedByUserId,'tech-1')

 // Technician 2 trying to accept req-1 -> blocked with already_assigned + winner ID
 const duplicate=tryAcceptRequestAtomic(first.requests,'req-1','tech-2','2026-12-22T09:21:01Z')
 assert.deepEqual(duplicate,{ok:false,reason:'already_assigned',assignedToUserId:'tech-1'})
})
