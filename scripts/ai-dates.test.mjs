import test from 'node:test'
import assert from 'node:assert/strict'
import {estimateAiDates} from '../src/lib/aiDates.ts'

test('cow dates use calendar days across a leap day',()=>{
 assert.deepEqual(estimateAiDates('ai','cow','2024-02-20','completed'),{
  nonReturnCheckDate:'2024-03-12',nonReturnReviewDate:'2024-04-16',expectedCalvingDate:'2024-11-29'
 })
})
test('buffalo uses a longer calving estimate',()=>{
 assert.equal(estimateAiDates('ai','buffalo','2025-01-01')?.expectedCalvingDate,'2025-11-07')
})
test('other services, species, incomplete records and invalid dates have no estimates',()=>{
 for(const args of [['pd','cow','2025-01-01'],['ai','goat','2025-01-01'],['ai','cow','2025-01-01','not_completed'],['ai','cow','2025-02-30'],['ai','cow','']]){
  assert.equal(estimateAiDates(...args),null)
 }
})
