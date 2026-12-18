import {db} from './db'
import {dueDate} from '../types'
export async function seedDemo(){
 if(await db.farmers.count())return
 const date=new Date().toISOString().slice(0,10)
 await db.transaction('rw',db.farmers,db.animals,db.rates,db.records,async()=>{
  for(const species of ['cow','buffalo','goat'] as const)await db.rates.put({id:'rate-'+species,species,rate_npr:500,effective_from:date,is_active:true})
  for(let i=1;i<=10;i++){
   const farmer_id='demo-farmer-'+i,animal_id='demo-animal-'+i
   await db.farmers.put({id:farmer_id,farmer_code:'RUP-'+String(i).padStart(4,'0'),full_name:'Sample Farmer '+i,full_name_ne:'नमुना किसान '+i,ward_no:(i-1)%7+1,tole:'Sample tole',phone:'',gps_lat:null,gps_lng:null})
   await db.animals.put({id:animal_id,farmer_id,tag_no:'TAG-'+i,species:'cow',breed:'Local',age_months:null})
   if(i<=5)await db.records.put({id:'demo-record-'+i,farmer_id,animal_id,technician_id:'demo-tech-'+((i-1)%3+1),semen_bull_id:'Sample '+i,species:'cow',breed:'Local',service_date:date,pd_check_due_date:dueDate(date),gps_lat:null,gps_lng:null,photo_url:null,status:i<=2?'approved':'pending',admin_remarks:'',applied_rate:500,synced_from_offline:false,created_at:new Date().toISOString()})
  }
 })
}

