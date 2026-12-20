import test from 'node:test'
import assert from 'node:assert/strict'
import {captureCheckout,needsCheckout,checkoutTime} from '../src/lib/checkout.ts'

const point={lat:28.1,lng:84.1,accuracy:7,checkedOutAt:'2026-12-19T20:00:00.000Z'}
const completed={...point,userId:'tech',farmerId:'farmer',feedback:'completed'}

test('completed visits require a new checkout even with an earlier manual pin',()=>{
 assert.equal(needsCheckout('completed','farmer','tech'),true)
 assert.equal(needsCheckout('completed','farmer','tech',{...completed,checkedOutAt:undefined}),true)
 assert.equal(needsCheckout('follow_up','farmer','tech'),false)
 assert.equal(needsCheckout('not_completed','farmer','tech'),false)
 assert.equal(needsCheckout('completed','farmer','tech',{historical:{}}),false)
})

test('edits retain a checkout only for the original farmer and technician',()=>{
 assert.equal(needsCheckout('completed','farmer','tech',completed),false)
 assert.equal(needsCheckout('completed','other','tech',completed),true)
 assert.equal(needsCheckout('completed','farmer','other',completed),true)
})

test('checkout uses an uncached location and records the fix time and accuracy',async()=>{
 const timestamp=Date.now()
 const result=await captureCheckout({getCurrentPosition(success,fail,options){
  assert.equal(options.maximumAge,0)
  assert.equal(options.enableHighAccuracy,true)
  assert.ok(options.timeout>0)
  success({coords:{latitude:point.lat,longitude:point.lng,accuracy:point.accuracy},timestamp})
 }})
 assert.deepEqual(result,{...point,checkedOutAt:new Date(timestamp).toISOString()})
 assert.match(checkoutTime(point.checkedOutAt,'en'),/20 Dec 2026.*01:45/)
})

test('denied, missing, invalid and stale locations cannot be checked out',async()=>{
 await assert.rejects(captureCheckout(undefined))
 await assert.rejects(captureCheckout({getCurrentPosition(_,fail){fail(new Error('denied'))}}))
 for(const [latitude,longitude,accuracy,age] of [[91,0,1,0],[0,-181,1,0],[0,0,-1,0],[0,0,NaN,0],[0,0,1,60000]]){
  await assert.rejects(captureCheckout({getCurrentPosition(success){
   success({coords:{latitude,longitude,accuracy},timestamp:Date.now()-age})
  }}))
 }
})
