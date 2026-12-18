import {createClient} from '@supabase/supabase-js'

const url=import.meta.env.VITE_SUPABASE_URL
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY

// Optional project connection. The demo remains local until an integration is completed.
export const supabase=url&&key?createClient(url,key):null

export async function checkProjectConnection():Promise<'unconfigured'|'reachable'|'unavailable'>{
 if(!supabase)return 'unconfigured'
 try{
  const {error}=await supabase.from('service_rates').select('id',{head:true}).limit(1)
  return error?'unavailable':'reachable'
 }catch{return 'unavailable'}
}
