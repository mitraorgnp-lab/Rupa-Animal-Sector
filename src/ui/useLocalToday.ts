import {useEffect,useState} from 'react'
import {formatLocalDate,msUntilNextLocalMidnight} from '../lib/technicianRetention'

// Returns the current local YYYY-MM-DD date and automatically updates at 12:00 AM local midnight
// (and whenever the app/tab regains visibility) so daily and BS month-6 flushes happen live.
export function useLocalToday():string{
 const [today,setToday]=useState(()=>formatLocalDate())

 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>|undefined
  const sync=()=>{
   const current=formatLocalDate()
   setToday(prev=>prev===current?prev:current)
  }
  const scheduleNext=()=>{
   timer=setTimeout(()=>{
    sync()
    scheduleNext()
   },msUntilNextLocalMidnight())
  }
  scheduleNext()
  window.addEventListener('focus',sync)
  document.addEventListener('visibilitychange',sync)
  return ()=>{
   if(timer)clearTimeout(timer)
   window.removeEventListener('focus',sync)
   document.removeEventListener('visibilitychange',sync)
  }
 },[])

 return today
}
