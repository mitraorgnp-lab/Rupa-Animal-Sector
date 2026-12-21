// Run only on a trusted backup host. No credentials belong in the Vite app.
import {createClient} from '@supabase/supabase-js'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const folder=/^[a-f0-9-]{36}$/
const photo=/^[a-f0-9-]{36}\.webp$/
export async function backupPhotos(bucket,destination){
 const manifest=[]
 async function walk(prefix,depth){
  for(let offset=0;;offset+=100){
   const {data,error}=await bucket.list(prefix,{limit:100,offset,sortBy:{column:'name',order:'asc'}})
   if(error)throw error
   for(const object of data){
    const name=object.name
    const key=prefix?prefix+'/'+name:name
    if(depth<2&&folder.test(name)&&!object.id){await walk(key,depth+1);continue}
    if(depth!==2||!photo.test(name)||!object.id)throw new Error('Unexpected object name in service-photos')
    const result=await bucket.download(key)
    if(result.error)throw result.error
    const bytes=Buffer.from(await result.data.arrayBuffer())
    if(!bytes.length||object.metadata?.size!=null&&bytes.length!==Number(object.metadata.size))throw new Error('Photo size mismatch')
    const target=path.join(destination,key)
    await mkdir(path.dirname(target),{recursive:true,mode:0o700})
    await writeFile(target,bytes,{flag:'wx',mode:0o600})
    manifest.push({key,size:bytes.length})
   }
   if(data.length<100)break
  }
 }
 await mkdir(destination,{mode:0o700})
 await walk('',0)
 await writeFile(path.join(destination,'manifest.json'),JSON.stringify(manifest,null,2),{flag:'wx',mode:0o600})
 return manifest.length
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const {SUPABASE_URL,SUPABASE_SECRET_KEY,RUPA_BACKUP_DIR}=process.env
 if(!SUPABASE_URL||!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL)||!SUPABASE_SECRET_KEY||!RUPA_BACKUP_DIR){
  console.error('Set SUPABASE_URL, SUPABASE_SECRET_KEY and RUPA_BACKUP_DIR on a trusted host.')
  process.exitCode=1
 }else{
  const client=createClient(SUPABASE_URL,SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const target=path.join(RUPA_BACKUP_DIR,'photos-'+new Date().toISOString().replaceAll(':','-'))
  try{
   const n=await backupPhotos(client.storage.from('service-photos'),target)
   console.log('Saved',n,'photos and a manifest to',target)
  }catch{console.error('Photo backup incomplete. Check access and destination space.');process.exitCode=1}
 }
}
