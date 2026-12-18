import test from 'node:test'
import assert from 'node:assert/strict'
import {dueFollowUps} from '../src/lib/followUps.ts'

const log={id:'ai1',farmerId:'f1',userId:'t1',type:'ai',species:'cow',date:'2025-01-01',status:'pending',animalTag:'C-1'}
test('notifications appear only when due and retain their farmer and animal',()=>{
 const events=dueFollowUps([log],'2025-01-22')
 assert.deepEqual(events.map(e=>e.kind),['heat_check','heat_watch','service'])
 assert.ok(events.every(e=>e.farmerId==='f1'&&e.animalTag==='C-1'))
 assert.equal(dueFollowUps([log],'2025-01-01').length,1)
})
test('rejected and incomplete services do not produce notifications',()=>{
 assert.equal(dueFollowUps([{...log,status:'rejected'},{...log,feedback:'not_completed'}],'2026-01-01').length,0)
})
test('reported heat or calving stops later reminders for that service',()=>{
 const response={logId:'ai1',choice:'heat_seen',respondedOn:'2025-01-22'}
 assert.equal(dueFollowUps([log],'2026-01-01',[response]).length,3)
 assert.equal(dueFollowUps([log],'2026-01-01',[{...response,choice:'heat_not_seen'}]).length,6)
})
