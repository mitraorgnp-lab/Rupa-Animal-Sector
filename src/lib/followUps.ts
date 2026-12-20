import {estimateAiDates} from './aiDates.ts'
import type {Log} from '../data/records'

export type FollowUpKind='service'|'heat_watch'|'heat_check'|'non_return'|'calving_14'|'calving_3'
export type FollowUpChoice='heat_seen'|'heat_not_seen'|'request_technician'|'calved'
export interface FollowUpResponse {eventId:string;logId:string;farmerId:string;technicianId:string;choice:FollowUpChoice;respondedAt:string;respondedOn:string;requestId?:string;applicantLat?:number;applicantLng?:number;applicantAccuracy?:number|null}
export interface FollowUpEvent {id:string;logId:string;farmerId:string;technicianId:string;kind:FollowUpKind;date:string;animalTag?:string}

export function addCalendarDays(date:string,days:number):string {
 const d=new Date(date+'T00:00:00Z')
 return new Date(d.getTime()+days*86400000).toISOString().slice(0,10)
}

export function dueFollowUps(logs:Log[],today:string,responses:FollowUpResponse[]=[]):FollowUpEvent[]{
 const events:FollowUpEvent[]=[]
 for(const log of logs){
  if(log.historical)continue // Backfilled records must not send retrospective reminders.
  const dates=estimateAiDates(log.type,log.species,log.date,log.feedback)
  if(log.status==='rejected'||!dates)continue
  const stop=responses.filter(r=>r.logId===log.id&&(r.choice==='heat_seen'||r.choice==='calved')).map(r=>r.respondedOn).sort()[0]
  const schedule:[FollowUpKind,string][]=[['service',log.date],['heat_watch',addCalendarDays(log.date,18)],['heat_check',dates.nonReturnCheckDate],['non_return',dates.nonReturnReviewDate],['calving_14',addCalendarDays(dates.expectedCalvingDate,-14)],['calving_3',addCalendarDays(dates.expectedCalvingDate,-3)]]
  for(const [kind,date] of schedule){
   if(date<=today&&(!stop||date<=stop))events.push({id:log.id+':'+kind,logId:log.id,farmerId:log.farmerId,technicianId:log.userId,kind,date,animalTag:log.animalTag})
  }
 }
 return events.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))
}

export const followUpMessages:Record<FollowUpKind,[string,string]>={
 service:['AI सेवा सम्पन्न भयो। आगामी जाँचको तालिका हेर्नुहोस्।','AI service completed. View the follow-up schedule.'],
 heat_watch:['AI पछि १८–२४ दिनमा उल्टी (हिट) का लक्षण ध्यान दिनुहोस्।','Watch for signs of heat 18–24 days after AI.'],
 heat_check:['उल्टी देखियो वा देखिएन छान्नुहोस्।','Please report whether heat was observed.'],
 non_return:['उल्टी नफर्केको अभिलेख समीक्षा गर्नुहोस्। गर्भ पुष्टि गर्न प्राविधिकलाई सम्पर्क गर्नुहोस्।','Review the non-return record. Contact a technician to confirm pregnancy.'],
 calving_14:['अनुमानित ब्याउने मिति नजिक छ। तयारी गर्नुहोस्।','Prepare for the estimated calving date.'],
 calving_3:['अनुमानित ब्याउने समय नजिक छ। आवश्यक परे प्राविधिकलाई बोलाउनुहोस्।','Estimated calving is near. Contact a technician if needed.']
}
export const followUpChoices:Record<FollowUpChoice,[string,string]>={
 heat_seen:['उल्टी देखियो','Heat observed'],heat_not_seen:['उल्टी देखिएन','Heat not observed'],request_technician:['प्राविधिक बोलाउनुहोस्','Request technician'],calved:['पशु ब्यायो','Animal calved']
}
