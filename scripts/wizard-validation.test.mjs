import test from 'node:test'
import assert from 'node:assert/strict'
import {validateServiceStep} from '../src/lib/wizardValidation.ts'

const input={hasFarmer:true,tag:'C-1',type:'ai',date:'2025-06-01',today:'2025-06-02',details:{breed:'Local',bull:'B-1'}}
test('complete service can progress through all four steps',()=>{
 for(let step=0;step<4;step++)assert.equal(validateServiceStep(step,input),null)
})
test('missing farmer and AI tag are caught at their steps',()=>{
 assert.equal(validateServiceStep(0,{...input,hasFarmer:false}),'farmer')
 assert.equal(validateServiceStep(1,{...input,tag:' '}),'tag')
})
test('service date and required fields follow the selected service',()=>{
 assert.equal(validateServiceStep(2,{...input,date:'2025-06-03'}),'date')
 assert.equal(validateServiceStep(2,{...input,details:{breed:'Local'}}),'details')
 assert.equal(validateServiceStep(2,{...input,type:'pd',details:{}}),null)
 assert.equal(validateServiceStep(2,{...input,type:'vaccination',details:{vaccine:'V'}}),'details')
})
