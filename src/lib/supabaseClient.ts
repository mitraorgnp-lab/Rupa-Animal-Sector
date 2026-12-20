import {createClient} from '@supabase/supabase-js'
import type {ServiceRate} from './supabaseTypes'
import {supabaseKey,supabaseUrl} from './supabaseConfig'

// The auth foundation uses this client; service workflows remain local-only until migrated.
export const supabase=supabaseUrl&&supabaseKey?createClient(supabaseUrl,supabaseKey):null

export async function checkProjectConnection():Promise<'unconfigured'|'reachable'|'unavailable'>{
 if(!supabase)return 'unconfigured'
 try{
  const {error}=await supabase.from('service_rates').select('id',{head:true}).limit(1)
  return error?'unavailable':'reachable'
 }catch{return 'unavailable'}
}

// Read only the general rates used by the demo. Species-specific rates remain separate.
export async function loadGeneralRates():Promise<ServiceRate[]>{
 if(!supabase)throw new Error('Supabase is not configured')
 const {data,error}=await supabase.from('service_rates')
  .select('id,service_type,species,rate_npr,effective_from,is_active,created_at')
  .eq('is_active',true).is('species',null).order('effective_from',{ascending:false})
 if(error)throw new Error('Unable to load service rates')
 return (data||[]) as ServiceRate[]
}
