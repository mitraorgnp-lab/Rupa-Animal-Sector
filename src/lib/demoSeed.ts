import type {Farmer,FarmerApplication,Log,PaymentBatchRecord,ServiceType,User} from '../data/records.ts'
import type {State} from '../ui/store.tsx'
import {estimateAiDates} from './aiDates.ts'
import type {LocationSecurityAlert} from './locationIntegrity.ts'
import {adToBs,recentBsMonths} from './nepaliDates.ts'
import type {TechnicianRequest} from './technicianRequests.ts'

const pad2=(n:number)=>String(n).padStart(2,'0')

function shiftDays(adDate:string,delta:number):string{
 const [y,m,d]=adDate.split('-').map(Number)
 const dt=new Date(y,m-1,d+delta)
 return `${dt.getFullYear()}-${pad2(dt.getMonth()+1)}-${pad2(dt.getDate())}`
}

function isoAt(adDate:string,hour:number,minute:number):string{
 const [y,m,d]=adDate.split('-').map(Number)
 return new Date(y,m-1,d,hour,minute,0).toISOString()
}

// Local-demo-only realistic municipal dataset for previewing charts, maps, reviews, and exports.
// Never loaded when Supabase shared workspace is active.
export function buildDemoSeedState(todayAd:string,variant=0):State{
 const v=Math.abs(Math.trunc(variant))
 const rates:Record<ServiceType,number|null>={
  ai:250,
  pd:150,
  vaccination:100,
  treatment:200,
  other:120
 }

 const farmers:Farmer[]=[
  {id:'demo-f1',name:'Sita Adhikari',nameNe:'सीता अधिकारी',phone:'9846011001',ward:1,tole:'Phalyangkot',animals:['C-101','B-102'],animalDetails:[{tag:'C-101',species:'cow',breed:'Jersey',ageMonths:36},{tag:'B-102',species:'buffalo',breed:'Murrah',ageMonths:48}],livestockCounts:{cow:2,buffalo:1,goat:4,other:0},gpsLat:28.1482,gpsLng:84.1114},
  {id:'demo-f2',name:'Hari Bahadur Gurung',nameNe:'हरि बहादुर गुरुङ',phone:'9846011002',ward:1,tole:'Simpani',animals:['C-104','G-105'],animalDetails:[{tag:'C-104',species:'cow',breed:'HF Cross',ageMonths:30},{tag:'G-105',species:'goat',breed:'Boer',ageMonths:14}],livestockCounts:{cow:1,buffalo:0,goat:6,other:2,otherNote:'Poultry'},gpsLat:28.1510,gpsLng:84.1142},
  {id:'demo-f3',name:'Kamala Thapa',nameNe:'कमला थापा',phone:'9846011003',ward:2,tole:'Thumki Deurali',animals:['B-201','C-202'],animalDetails:[{tag:'B-201',species:'buffalo',breed:'Lime',ageMonths:42},{tag:'C-202',species:'cow',breed:'Local',ageMonths:28}],livestockCounts:{cow:1,buffalo:2,goat:3,other:0},gpsLat:28.1465,gpsLng:84.1185},
  {id:'demo-f4',name:'Bishnu Maya Poudel',nameNe:'विष्णुमाया पौडेल',phone:'9846011004',ward:2,tole:'Khume',animals:['B-204'],animalDetails:[{tag:'B-204',species:'buffalo',breed:'Murrah',ageMonths:54}],livestockCounts:{cow:0,buffalo:2,goat:2,other:0},gpsLat:28.1438,gpsLng:84.1210},
  {id:'demo-f5',name:'Narayan Subedi',nameNe:'नारायण सुवेदी',phone:'9846011005',ward:3,tole:'Deurali',animals:['C-301','C-302','G-303'],animalDetails:[{tag:'C-301',species:'cow',breed:'Jersey',ageMonths:32},{tag:'C-302',species:'cow',breed:'Jersey',ageMonths:22},{tag:'G-303',species:'goat',breed:'Khari',ageMonths:12}],livestockCounts:{cow:3,buffalo:1,goat:5,other:0},gpsLat:28.1545,gpsLng:84.1072},
  {id:'demo-f6',name:'Mina Kumari Rana',nameNe:'मीना कुमारी राना',phone:'9846011006',ward:3,tole:'Chisapani',animals:['B-305'],animalDetails:[{tag:'B-305',species:'buffalo',breed:'Parkote',ageMonths:39}],livestockCounts:{cow:0,buffalo:2,goat:0,other:1,otherNote:'Pig'},gpsLat:28.1562,gpsLng:84.1095},
  {id:'demo-f7',name:'Prakash Ghimire',nameNe:'प्रकाश घिमिरे',phone:'9846011007',ward:4,tole:'Bhadaure',animals:['C-401','B-402'],animalDetails:[{tag:'C-401',species:'cow',breed:'HF Cross',ageMonths:40},{tag:'B-402',species:'buffalo',breed:'Murrah',ageMonths:60}],livestockCounts:{cow:2,buffalo:2,goat:0,other:0},gpsLat:28.1415,gpsLng:84.1058},
  {id:'demo-f8',name:'Sunita Magar',nameNe:'सुनिता मगर',phone:'9846011008',ward:4,tole:'Polechaur',animals:['G-403','G-404'],animalDetails:[{tag:'G-403',species:'goat',breed:'Jamunapari',ageMonths:18},{tag:'G-404',species:'goat',breed:'Boer',ageMonths:10}],livestockCounts:{cow:0,buffalo:0,goat:8,other:0},gpsLat:28.1398,gpsLng:84.1032},
  {id:'demo-f9',name:'Tek Bahadur Nepali',nameNe:'टेक बहादुर नेपाली',phone:'9846011009',ward:5,tole:'Majhthana',animals:['B-501','C-502'],animalDetails:[{tag:'B-501',species:'buffalo',breed:'Murrah',ageMonths:44},{tag:'C-502',species:'cow',breed:'Jersey',ageMonths:35}],livestockCounts:{cow:1,buffalo:2,goat:2,other:0},gpsLat:28.1588,gpsLng:84.1225},
  {id:'demo-f10',name:'Rina Sharma',nameNe:'रीना शर्मा',phone:'9846011010',ward:5,tole:'Tallo Tole',animals:['C-504'],animalDetails:[{tag:'C-504',species:'cow',breed:'Local',ageMonths:26}],livestockCounts:{cow:2,buffalo:0,goat:3,other:0},gpsLat:28.1604,gpsLng:84.1251},
  {id:'demo-f11',name:'Dipendra Chhetri',nameNe:'दिपेन्द्र क्षेत्री',phone:'9846011011',ward:6,tole:'Akilet',animals:['B-601','G-602'],animalDetails:[{tag:'B-601',species:'buffalo',breed:'Lime',ageMonths:50},{tag:'G-602',species:'goat',breed:'Khari',ageMonths:16}],livestockCounts:{cow:0,buffalo:1,goat:5,other:0},gpsLat:28.1449,gpsLng:84.1274},
  {id:'demo-f12',name:'Sarita Karki',nameNe:'सरिता कार्की',phone:'9846011012',ward:7,tole:'Ramkot',animals:['C-701','B-702'],animalDetails:[{tag:'C-701',species:'cow',breed:'Jersey',ageMonths:33},{tag:'B-702',species:'buffalo',breed:'Murrah',ageMonths:46}],livestockCounts:{cow:2,buffalo:1,goat:4,other:0},gpsLat:28.1384,gpsLng:84.1159}
 ]

 const users:User[]=[
  {id:'demo-admin-1',name:'Rupa Admin',nameNe:'रूपा प्रशासक',phone:'9846000001',email:'admin@rupa.demo',role:'admin',wards:[1,2,3,4,5,6,7],active:true},
  {id:'demo-tech-1',name:'Bikash Gurung',nameNe:'विकास गुरुङ',phone:'9856022001',email:'bikash@rupa.demo',role:'technician',wards:[1,2],active:true,licenseNumber:'RUPA-VET-01'},
  {id:'demo-tech-2',name:'Asha Poudel',nameNe:'आशा पौडेल',phone:'9856022002',email:'asha@rupa.demo',role:'technician',wards:[2,3],active:true,licenseNumber:'RUPA-VET-02'},
  {id:'demo-tech-3',name:'Ramesh Thapa',nameNe:'रमेश थापा',phone:'9856022003',email:'ramesh@rupa.demo',role:'technician',wards:[4,5],active:true,licenseNumber:'RUPA-VET-03'},
  {id:'demo-tech-4',name:'Kiran Adhikari',nameNe:'किरण अधिकारी',phone:'9856022004',email:'kiran@rupa.demo',role:'technician',wards:[5,6],active:true,licenseNumber:'RUPA-VET-04'},
  {id:'demo-tech-5',name:'Anjana Magar',nameNe:'अञ्जना मगर',phone:'9856022005',email:'anjana@rupa.demo',role:'technician',wards:[7],active:false,licenseNumber:'RUPA-VET-05'},
  {id:'demo-u-f1',name:'Sita Adhikari',nameNe:'सीता अधिकारी',phone:'9846011001',email:'sita@rupa.demo',role:'farmer',wards:[1],active:true,farmerId:'demo-f1'},
  {id:'demo-u-f2',name:'Hari Bahadur Gurung',nameNe:'हरि बहादुर गुरुङ',phone:'9846011002',email:'hari@rupa.demo',role:'farmer',wards:[1],active:true,farmerId:'demo-f2'},
  {id:'demo-u-f3',name:'Kamala Thapa',nameNe:'कमला थापा',phone:'9846011003',email:'kamala@rupa.demo',role:'farmer',wards:[2],active:true,farmerId:'demo-f3'},
  {id:'demo-u-f4',name:'Bishnu Maya Poudel',nameNe:'विष्णुमाया पौडेल',phone:'9846011004',email:'bishnu@rupa.demo',role:'farmer',wards:[2],active:true,farmerId:'demo-f4'}
 ]

 const servicePool:ServiceType[]=['ai','pd','vaccination','treatment','other','ai','treatment','ai','vaccination','pd']
 const activeTechIds=['demo-tech-1','demo-tech-2','demo-tech-3','demo-tech-4']
 const months=recentBsMonths(todayAd,2)
 const lastMonthStart=months[1].startAd

 const makeLog=(
  idx:number,
  farmer:Farmer,
  techId:string,
  type:ServiceType,
  date:string,
  status:Log['status'],
  opts?:{flagged?:boolean;historical?:boolean;reason?:string;hour?:number;requestId?:string}
 ):Log=>{
  const species=farmer.animalDetails?.[0]?.species||'cow'
  const tag=farmer.animals[0]||'A-101'
  const baseLat=farmer.gpsLat??28.148
  const baseLng=farmer.gpsLng??84.112
  const lat=opts?.historical?null:baseLat+(opts?.flagged?0.00145:0.00018)
  const lng=opts?.historical?null:baseLng+(opts?.flagged?0.00092:0.00014)
  const hour=opts?.hour??(8+(idx%8))
  const aiMeta=estimateAiDates(type,species,date,'completed')
  const bsDate=adToBs(date)||undefined
  return {
   ...aiMeta,
   id:`demo-log-${v}-${idx}`,
   farmerId:farmer.id,
   userId:techId,
   type,
   date,
   species,
   breed:farmer.animalDetails?.[0]?.breed||'Jersey',
   bull:type==='ai'?`BULL-2083-${pad2((idx%9)+1)}`:'',
   symptoms:type==='treatment'?'Mild fever and low appetite':'',
   medicine:type==='treatment'?'Oxytetracycline + Vitamin B':'',
   vaccine:type==='vaccination'?'FMD Vaccine':'',
   dose:type==='vaccination'?'3 ml':'',
   notes:opts?.historical?'Imported from ward register':opts?.flagged?'Network dropped near cattle shed; logged from ridge trail':'Visited farmer shed and completed service.',
   lat,
   lng,
   accuracy:opts?.historical?null:opts?.flagged?14:6,
   checkedOutAt:opts?.historical?undefined:isoAt(date,hour,(idx*7)%55),
   photo:null,
   status,
   reason:status==='rejected'?(opts?.reason||'Incomplete animal tag details'):'',
   rate:rates[type]??0,
   feedback:'completed',
   animalTag:tag,
   ...(opts?.requestId?{requestId:opts.requestId}:{}),
   ...(opts?.historical?{
    historical:{
     reference:`HIST-2083-${pad2(idx)}`,
     sourceDateBs:bsDate,
     outcome:idx%2===0?'pregnant':'unknown',
     outcomeDate:idx%2===0?date:undefined
    }
   }:{}),
   ...(opts?.flagged?{
    locationVerification:{
     applicantLat:baseLat,
     applicantLng:baseLng,
     distanceMeters:186.4,
     permittedRadiusMeters:100,
     verified:false,
     status:'out_of_range_override',
     problemNote:'Farmer shed was behind hill landslide; verified at nearest road access point.',
     integrity:{
      source:'web_browser',
      riskLevel:'unverified_web',
      flags:['web_fallback_unverified_os'],
      isMockOs:null,
      mockAppEnabled:null,
      playIntegrityPassed:null,
      deviceRooted:null
     }
    }
   }:{})
  }
 }

 const logs:Log[]=[]
 // 20 recent logs spread across the last 14 days (including today)
 for(let i=0;i<20;i++){
  const daysAgo=(i+v)%12===0?0:(i+v*2)%13
  const date=shiftDays(todayAd,-daysAgo)
  const farmer=farmers[(i+v)%farmers.length]
  const techId=activeTechIds[(Math.max(0,Math.min(5,farmer.ward-1))+i)%activeTechIds.length]
  const type=servicePool[(i+v)%servicePool.length]
  let status:Log['status']='approved'
  let flagged=false
  let reason=''
  if(i===2||i===7){status='pending';flagged=true}
  else if(i===4||i===11||i===16){status='pending'}
  else if(i===9||i===18){status='rejected';reason='Duplicate service entry — please verify date.'}
  logs.push(makeLog(i+1,farmer,techId,type,date,status,{flagged,reason,hour:9+(i%7)}))
 }

 // 2 historical AI entries in current window
 logs.push(makeLog(21,farmers[0],'demo-tech-1','ai',shiftDays(todayAd,-3),'approved',{historical:true}))
 logs.push(makeLog(22,farmers[2],'demo-tech-2','ai',shiftDays(todayAd,-6),'pending',{historical:true}))

 // 2 AI entries in the 18–25 day Probable History window for Ward 1/2 (demo-tech-1)
 logs.push(makeLog(27,farmers[0],'demo-tech-1','ai',shiftDays(todayAd,-20),'approved'))
 logs.push(makeLog(28,farmers[2],'demo-tech-1','ai',shiftDays(todayAd,-22),'approved'))

 // 4 logs from last BS month so "Last BS month" and "All time" filters shine
 logs.push(makeLog(23,farmers[0],'demo-tech-1','ai',shiftDays(lastMonthStart,2),'approved'))
 logs.push(makeLog(24,farmers[4],'demo-tech-2','vaccination',shiftDays(lastMonthStart,5),'approved'))
 logs.push(makeLog(25,farmers[6],'demo-tech-3','treatment',shiftDays(lastMonthStart,9),'approved'))
 logs.push(makeLog(26,farmers[8],'demo-tech-4','pd',shiftDays(lastMonthStart,12),'rejected',{reason:'Missing ear tag photo'}))

 // Live farmer requests across waiting, assigned, auto-approved, and out-of-range review
 const technicianRequests:TechnicianRequest[]=[
  {
   id:`demo-req-${v}-1`,farmerId:'demo-f1',requestedByUserId:'demo-u-f1',serviceType:'ai',animalSpecies:'cow',animalTag:'C-101',
   notes:'Cow in heat since morning — urgent AI requested.',requestedDate:todayAd,requestedAt:isoAt(todayAd,7,45),
   applicantLocation:{lat:28.1482,lng:84.1114,accuracy:6},permittedRadiusMeters:100,status:'pending'
  },
  {
   id:`demo-req-${v}-2`,farmerId:'demo-f5',requestedByUserId:'demo-u-f2',serviceType:'treatment',animalSpecies:'goat',animalTag:'G-303',
   notes:'Swelling on leg after grazing.',requestedDate:todayAd,requestedAt:isoAt(todayAd,8,20),
   applicantLocation:{lat:28.1545,lng:84.1072,accuracy:8},permittedRadiusMeters:100,status:'pending'
  },
  {
   id:`demo-req-${v}-3`,farmerId:'demo-f3',requestedByUserId:'demo-u-f3',serviceType:'vaccination',animalSpecies:'buffalo',animalTag:'B-201',
   notes:'Annual FMD booster shot.',requestedDate:todayAd,requestedAt:isoAt(todayAd,8,55),
   applicantLocation:{lat:28.1465,lng:84.1185,accuracy:5},permittedRadiusMeters:100,
   status:'accepted',acceptedByUserId:'demo-tech-1',acceptedAt:isoAt(todayAd,9,10)
  },
  {
   id:`demo-req-${v}-4`,farmerId:'demo-f9',requestedByUserId:'demo-u-f4',serviceType:'pd',animalSpecies:'buffalo',animalTag:'B-501',
   notes:'Check 90 days post-AI.',requestedDate:todayAd,requestedAt:isoAt(todayAd,9,15),
   applicantLocation:{lat:28.1588,lng:84.1225,accuracy:7},permittedRadiusMeters:100,
   status:'accepted',acceptedByUserId:'demo-tech-3',acceptedAt:isoAt(todayAd,9,32)
  },
  ...[0,1,2,3].map(idx=>{
   const f=farmers[(idx*2+1)%farmers.length]
   const day=shiftDays(todayAd,-(idx+1))
   const tId=activeTechIds[idx%activeTechIds.length]
   const svc=servicePool[(idx+v)%servicePool.length]
   return {
    id:`demo-req-${v}-done-${idx}`,farmerId:f.id,requestedByUserId:`demo-u-f${(idx%4)+1}`,serviceType:svc,
    animalSpecies:f.animalDetails?.[0]?.species||'cow',animalTag:f.animals[0],
    notes:'Completed on-site visit.',requestedDate:day,requestedAt:isoAt(day,9,0),
    applicantLocation:{lat:f.gpsLat??28.148,lng:f.gpsLng??84.112,accuracy:6},permittedRadiusMeters:100,
    status:'completed' as const,acceptedByUserId:tId,acceptedAt:isoAt(day,9,12),
    completedByUserId:tId,completedAt:isoAt(day,9,45),
    completionLocation:{lat:(f.gpsLat??28.148)+0.00025,lng:(f.gpsLng??84.112)+0.00018,accuracy:5},
    completionDistanceMeters:28+idx*16,completionLocationStatus:'verified' as const,
    completionProblemNote:'Completed on-site visit.',
    approvalStatus:(idx===0?'pending':'approved') as 'pending'|'approved',autoApproved:idx!==0
   }
  }),
  {
   id:`demo-req-${v}-oor-1`,farmerId:'demo-f4',requestedByUserId:'demo-u-f4',serviceType:'treatment',animalSpecies:'buffalo',animalTag:'B-204',
   notes:'Mastitis symptoms reported.',requestedDate:shiftDays(todayAd,-1),requestedAt:isoAt(shiftDays(todayAd,-1),10,0),
   applicantLocation:{lat:28.1438,lng:84.1210,accuracy:7},permittedRadiusMeters:100,
   status:'completed',acceptedByUserId:'demo-tech-2',acceptedAt:isoAt(shiftDays(todayAd,-1),10,15),
   completedByUserId:'demo-tech-2',completedAt:isoAt(shiftDays(todayAd,-1),11,10),
   completionLocation:{lat:28.1452,lng:84.1219,accuracy:11},
   completionDistanceMeters:179.2,completionLocationStatus:'out_of_range_override',
   completionProblemNote:'Buffalo was moved to lower pasture grazing shed.',
   approvalStatus:'pending',autoApproved:false
  }
 ]

 const locationAlerts:LocationSecurityAlert[]=[
  {
   id:`demo-alert-${v}-1`,
   requestId:`demo-req-${v}-oor-1`,
   farmerId:'demo-f4',
   technicianUserId:'demo-tech-2',
   detectedAt:isoAt(todayAd,10,5),
   source:'web_browser',
   riskLevel:'suspicious',
   flags:['impossible_travel','web_fallback_unverified_os'],
   reportedLocation:{lat:28.1452,lng:84.1219,accuracy:11},
   travelSpeedKmh:148
  }
 ]

 const paymentBatches:PaymentBatchRecord[]=[
  {
   id:`demo-batch-${v}-1`,
   technicianId:'demo-tech-1',
   periodLabel:`${months[1].labelEn}`,
   startDate:months[1].startAd,
   endDate:months[1].endAd,
   totalApprovedCount:3,
   totalAmountNpr:750,
   status:'draft',
   generatedBy:'demo-admin-1',
   generatedAt:isoAt(shiftDays(todayAd,-2),14,0)
  }
 ]

 const farmerApplications:FarmerApplication[]=[
  {
   id:`demo-fapp-${v}-1`,
   applicantId:`demo-pending-f-${v}-1`,
   fullName:'Dipak Gurung',
   email:'dipak_g@id.rupa.app',
   username:'dipak_g',
   phone:'9846099001',
   ward:1,
   tole:'Phalyangkot',
   status:'pending',
   submittedAt:isoAt(todayAd,8,15)
  },
  {
   id:`demo-fapp-${v}-2`,
   applicantId:`demo-pending-f-${v}-2`,
   fullName:'Laxmi Subedi',
   email:'laxmi_s@id.rupa.app',
   username:'laxmi_s',
   phone:'9846099002',
   ward:2,
   tole:'Thumki',
   status:'pending',
   submittedAt:isoAt(todayAd,9,5)
  }
 ]

 return {
  users,
  farmers,
  logs,
  rates,
  technicianRequests,
  locationAlerts,
  paymentBatches,
  farmerApplications,
  followUpResponses:[],
  readFollowUps:[],
  recordReviews:[],
  houseAreaRadiusMeters:100,
  requireAndroidAppForCompletion:false
 }
}
