import test from 'node:test'
import assert from 'node:assert/strict'
import {bsToAd} from '../src/lib/nepaliDates.ts'
import {FY_2083_START,historyColumns,csvLine,readHistoryRows,validateHistoryRows,historicalLog,historyExportLines} from '../src/lib/historicalAi.ts'
import {dueFollowUps} from '../src/lib/followUps.ts'

const farmers=[{id:'f1',name:'Farmer',nameNe:'',phone:'',ward:1,tole:'',animals:['A1']}]
const users=[{id:'t1',role:'technician'}]
const row={reference:'register-1',farmer_id:'f1',animal_tag:'A1',species:'cow',service_date:'',technician_id:'',breed:'Local',bull_reference:'',source_date_bs:'२०८३-०४-०१',outcome:'unknown',outcome_date:'',notes:'line, "quoted"'}
const check=rows=>validateHistoryRows(rows,farmers,users,[],'t1','2026-12-18')
test('BS dates convert and invalid dates are rejected',()=>{
 assert.equal(bsToAd('२०८३-०४-०१'),FY_2083_START)
 assert.equal(bsToAd('2083-04-32'),null)
})
test('CSV supports quoted fields and BS-only dates',()=>{
 const csv=[csvLine(historyColumns),csvLine(historyColumns.map(k=>row[k]))].join('\r\n')
 const result=check(readHistoryRows('\uFEFF'+csv))[0]
 assert.deepEqual(result.errors,[])
 assert.equal(result.row.service_date,FY_2083_START)
 assert.equal(result.row.notes,row.notes)
 const log=historicalLog(result.row,result.technician,result.outcome,'l1')
 assert.equal(log.rate,0);assert.equal(log.status,'pending')
 assert.equal(dueFollowUps([log],'2026-12-18').length,0)
 assert.equal(readHistoryRows(historyExportLines([log]).join('\n'))[0].reference,row.reference)
})
test('duplicates, mismatched dates and unconfirmed outcomes are checked',()=>{
 assert.ok(check([row,row])[1].errors.includes('duplicate_reference'))
 assert.ok(check([{...row,service_date:'2026-07-18'}])[0].errors.includes('source_date_bs'))
 assert.ok(check([{...row,outcome:'pregnant'}])[0].errors.includes('outcome_date'))
 assert.ok(check([{...row,source_date_bs:'',service_date:'2026-07-16'}])[0].errors.includes('service_date'))
})
