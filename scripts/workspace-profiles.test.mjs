import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorkspaceProfile} from '../src/lib/workspaceProfiles.ts'

const base={role:'farmer',name:'Sita',phone:'9800000001',ward:3,tole:'Hill',license:'',wards:[],tags:'C-1, C-2'}
const ids=()=>{let n=0;return ()=>String(++n)}
test('farmer and profile are linked in one operation',()=>{
 const result=createWorkspaceProfile(base,[],[],ids())
 assert.equal(result.ok,true)
 assert.equal(result.user.farmerId,result.farmer.id)
 assert.deepEqual(result.farmer.animals,['C-1','C-2'])
})
test('existing farmer record is reused',()=>{
 const farmer={id:'f1',name:'Sita',nameNe:'सीता',phone:base.phone,ward:3,tole:'Hill',animals:['C-1']}
 const result=createWorkspaceProfile({...base,farmerId:'f1'},[],[farmer],ids())
 assert.equal(result.ok,true)
 assert.equal(result.user.farmerId,'f1')
 assert.equal(result.farmer.nameNe,'सीता')
})
test('technician needs a license and at least one ward',()=>{
 assert.equal(createWorkspaceProfile({...base,role:'technician'},[],[],ids()).ok,false)
 const result=createWorkspaceProfile({...base,role:'technician',license:'L-1',wards:[3,1,3]},[],[],ids())
 assert.equal(result.ok,true)
 assert.deepEqual(result.user.wards,[1,3])
})
test('duplicate phone is reported',()=>{
 assert.equal(createWorkspaceProfile(base,[{phone:base.phone}],[],ids()).reason,'duplicate')
 assert.equal(createWorkspaceProfile({...base,phone:'९८०००००००१'},[{phone:base.phone}],[],ids()).reason,'duplicate')
})
test('phone must be strictly one 10-digit number',()=>{
 assert.equal(createWorkspaceProfile({...base,phone:'98066585897'},[],[],ids()).reason,'phone')
 assert.equal(createWorkspaceProfile({...base,phone:'980000000'},[],[],ids()).reason,'phone')
 assert.equal(createWorkspaceProfile({...base,phone:'9800000001, 9800000002'},[],[],ids()).reason,'phone')
})
