export const NOTICE_FLOAT_DURATION_MS=8000
export const NOTICE_TITLE_MAX=140
export const NOTICE_MESSAGE_MAX=1000
export const NOTICE_LOCAL_STORAGE_KEY='rupa-admin-notices-v1'
export const NOTICE_EVENT_NAME='rupa-admin-notices-updated'

export interface AppNotice {
 id:string
 title:string
 message:string
 createdAt:string
 createdBy:string
 createdByName?:string
 active:boolean
}

export type NoticeValidationResult=
 |{ok:true;title:string;message:string}
 |{ok:false;reason:'empty_title'|'empty_message'|'title_too_long'|'message_too_long'}

export function validateNoticeDraft(title:string,message:string):NoticeValidationResult{
 const cleanTitle=title.trim()
 const cleanMessage=message.trim()
 if(!cleanTitle)return {ok:false,reason:'empty_title'}
 if(cleanTitle.length>NOTICE_TITLE_MAX)return {ok:false,reason:'title_too_long'}
 if(!cleanMessage)return {ok:false,reason:'empty_message'}
 if(cleanMessage.length>NOTICE_MESSAGE_MAX)return {ok:false,reason:'message_too_long'}
 return {ok:true,title:cleanTitle,message:cleanMessage}
}

export function normalizeNoticeRow(row:unknown):AppNotice|null{
 if(!row||typeof row!=='object')return null
 const r=row as Record<string,unknown>
 const id=typeof r.id==='string'?r.id.trim():''
 const title=typeof r.title==='string'?r.title.trim():''
 const message=typeof r.message==='string'?r.message.trim():''
 const createdAt=typeof r.created_at==='string'
  ?r.created_at
  :typeof r.createdAt==='string'
  ?r.createdAt
  :''
 const createdBy=typeof r.created_by==='string'
  ?r.created_by
  :typeof r.createdBy==='string'
  ?r.createdBy
  :''
 const createdByName=typeof r.created_by_name==='string'
  ?r.created_by_name
  :typeof r.createdByName==='string'
  ?r.createdByName
  :undefined
 const active=typeof r.is_active==='boolean'
  ?r.is_active
  :typeof r.active==='boolean'
  ?r.active
  :true
 if(!id||!title||!message||!createdAt)return null
 return {id,title,message,createdAt,createdBy,createdByName,active}
}

export function sortNoticesNewestFirst(notices:AppNotice[]|undefined):AppNotice[]{
 if(!Array.isArray(notices)||!notices.length)return []
 return notices.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
}

export function getActiveNotices(notices:AppNotice[]|undefined):AppNotice[]{
 return sortNoticesNewestFirst(notices).filter(n=>n.active)
}

export function shouldReceiveBroadcastNotice(role:string|undefined):boolean{
 return role==='farmer'||role==='technician'
}

export function selectNoticeForBroadcast(params:{
 notices:AppNotice[]|undefined
 role:string|undefined
 sessionShownIds:Set<string>
 isLoginHydration:boolean
}):AppNotice|null{
 if(!shouldReceiveBroadcastNotice(params.role))return null
 const active=getActiveNotices(params.notices)
 if(!active.length)return null
 // On fresh login hydration, float the latest active notice for 8 seconds.
 if(params.isLoginHydration){
  const latest=active[0]
  return params.sessionShownIds.has(latest.id)?null:latest
 }
 // While already logged in, float the newest active notice not yet shown in this session.
 for(const item of active){
  if(!params.sessionShownIds.has(item.id))return item
 }
 return null
}

export function findUnnotifiedNotices(
 notices:AppNotice[]|undefined,
 notifiedIds:Set<string>,
 role:string|undefined
):AppNotice[]{
 if(!shouldReceiveBroadcastNotice(role))return []
 return getActiveNotices(notices).filter(n=>!notifiedIds.has(n.id))
}

const NOTIFIED_PREFIX='rupa-notified-notices-v1:'
const SESSION_SHOWN_PREFIX='rupa-session-notices-v1:'

export function loadNotifiedNoticeIds(userId:string):Set<string>{
 try{
  const raw=localStorage.getItem(NOTIFIED_PREFIX+userId)
  if(!raw)return new Set()
  const parsed=JSON.parse(raw)
  return new Set(Array.isArray(parsed)?parsed.filter((x):x is string=>typeof x==='string'):[])
 }catch{
  return new Set()
 }
}

export function saveNotifiedNoticeIds(userId:string,ids:Set<string>):void{
 try{
  localStorage.setItem(NOTIFIED_PREFIX+userId,JSON.stringify(Array.from(ids).slice(-100)))
 }catch{/* ignore storage errors */}
}

export function loadSessionShownNoticeIds(userId:string):Set<string>{
 try{
  const raw=sessionStorage.getItem(SESSION_SHOWN_PREFIX+userId)
  if(!raw)return new Set()
  const parsed=JSON.parse(raw)
  return new Set(Array.isArray(parsed)?parsed.filter((x):x is string=>typeof x==='string'):[])
 }catch{
  return new Set()
 }
}

export function saveSessionShownNoticeIds(userId:string,ids:Set<string>):void{
 try{
  sessionStorage.setItem(SESSION_SHOWN_PREFIX+userId,JSON.stringify(Array.from(ids).slice(-100)))
 }catch{/* ignore storage errors */}
}

export function clearSessionShownNotices(userId?:string):void{
 try{
  if(userId){
   sessionStorage.removeItem(SESSION_SHOWN_PREFIX+userId)
   return
  }
  for(let i=sessionStorage.length-1;i>=0;i--){
   const k=sessionStorage.key(i)
   if(k&&k.startsWith(SESSION_SHOWN_PREFIX))sessionStorage.removeItem(k)
  }
 }catch{/* ignore */}
}

export function loadLocalFallbackNotices():AppNotice[]{
 try{
  const raw=localStorage.getItem(NOTICE_LOCAL_STORAGE_KEY)
  if(!raw)return []
  const parsed=JSON.parse(raw)
  if(!Array.isArray(parsed))return []
  return parsed.map(normalizeNoticeRow).filter((x):x is AppNotice=>Boolean(x))
 }catch{
  return []
 }
}

export function saveLocalFallbackNotices(notices:AppNotice[]):void{
 try{
  localStorage.setItem(NOTICE_LOCAL_STORAGE_KEY,JSON.stringify(notices.slice(0,50)))
 }catch{/* ignore */}
}

export function dispatchLocalNoticeUpdate(notices:AppNotice[]):void{
 if(typeof window==='undefined')return
 try{
  window.dispatchEvent(new CustomEvent<AppNotice[]>(NOTICE_EVENT_NAME,{detail:notices}))
 }catch{/* ignore */}
}
