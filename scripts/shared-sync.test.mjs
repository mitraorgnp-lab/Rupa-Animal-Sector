import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {changes,versioned,withVisit} from '../src/lib/workspaceChanges.ts'
import {backupPhotos} from './backup-photos.mjs'

const farm={id:'f',animals:[]}
const call={id:'c',status:'pending',revision:'initial'}
const base={users:[],farmers:[farm],rates:{ai:50},logs:[],technicianRequests:[call]}
const log={id:'l',type:'ai',rate:50,status:'pending',farmerId:'f',animalTag:'T1',requestId:'c'}

test('a linked checkout produces one ordered transaction, with no copy of unrelated records',()=>{
 const next=withVisit(base,log,undefined,call,{...call,status:'completed',linkedLogId:'l'})
 const commands=changes(base,next)
 assert.deepEqual(commands.map(c=>c.kind),['call','service'])
 assert.equal(commands[0].data.revision,'initial')
 assert.deepEqual(next.farmers[0].animals,['T1'])
 const saved=versioned(next,{commands,operation:'first'})
 const edited=withVisit(saved,{...log,notes:'changed'},saved.logs[0])
 assert.equal(changes(saved,edited)[0].data.revision,'first')
 assert.throws(()=>withVisit(saved,log,undefined,call),/changed/)
})
test('approval changes send only decision fields and the reviewed revision',()=>{
 const before={...base,logs:[{...log,revision:'old',photo:'private'}]}
 const next={...before,logs:[{...before.logs[0],reason:'',status:'approved'}]}
 assert.deepEqual(changes(before,next),[{kind:'decision',data:{id:'l',reason:'',status:'approved',revision:'old'}}])
 assert.deepEqual(changes(base,base),[])
 assert.throws(()=>changes(base,{...base,users:[]}),/Supabase/)
})
test('private photo backup preserves paths and writes the manifest only on success',async t=>{
 const root=await mkdtemp(path.join(tmpdir(),'rupa-photo-test-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const segments=[randomUUID(),randomUUID(),randomUUID()+'.webp']
 const bucket={
  async list(prefix){
   const i=prefix?prefix.split('/').length:0
   return {data:[{name:segments[i],id:i===2?'photo':null}]}
  },
  async download(){return {data:new Blob(['sample'])}}
 }
 const dest=path.join(root,'test')
 assert.equal(await backupPhotos(bucket,dest),1)
 assert.equal(await readFile(path.join(dest,...segments),'utf8'),'sample')
 assert.deepEqual(JSON.parse(await readFile(path.join(dest,'manifest.json'),'utf8')),[{key:segments.join('/'),size:6}])
 segments[2]='../outside'
 await assert.rejects(backupPhotos(bucket,path.join(root,'bad')),/Unexpected/)
})
