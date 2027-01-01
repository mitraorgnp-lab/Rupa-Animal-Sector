import {CalendarDays} from 'lucide-react'
import './ai-dates.css'
import {estimateAiDates} from '../lib/aiDates'
import {toNepaliDigits} from '../lib/nepaliDates'
import type {Log} from '../data/records'

export function AiDateSummary({log,lang}:{log:Pick<Log,'type'|'species'|'date'|'feedback'>;lang:'ne'|'en'}){
 const dates=estimateAiDates(log.type,log.species,log.date,log.feedback)
 if(!dates)return null
 const fmt=(v:string)=>lang==='ne'?toNepaliDigits(v):v
 const labels=lang==='ne'
  ? ['उल्टी (हिट) जाँच मिति','उल्टी नफर्केको अभिलेख जाँच','अनुमानित ब्याउने मिति','यी अनुमान हुन्। गर्भ पुष्टि गर्न प्राविधिकको जाँच आवश्यक हुन्छ।']
  : ['Return-to-heat check','Non-return record review','Expected calving date','These are estimates. A technician should confirm pregnancy.']
 return <section className="ai-dates"><b><CalendarDays size={17}/> {lang==='ne'?'एआई पछिको तालिका':'After insemination'}</b><dl><div><dt>{labels[0]} ({fmt('+21')})</dt><dd>{fmt(dates.nonReturnCheckDate)}</dd></div><div><dt>{labels[1]} ({fmt('+56')})</dt><dd>{fmt(dates.nonReturnReviewDate)}</dd></div><div><dt>{labels[2]}</dt><dd>{fmt(dates.expectedCalvingDate)}</dd></div></dl><small>{labels[3]}</small></section>
}
