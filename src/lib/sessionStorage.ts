export interface StorageLike {
 getItem(key:string):string|null
 setItem(key:string,value:string):void
 removeItem(key:string):void
}

export interface PersistentAuthStorage extends StorageLike {
 clearKey(key:string):void
}

// Stores Supabase auth sessions in localStorage so closing mobile tabs or the PWA
// does not sign users out. Automatically migrates any legacy sessionStorage entry
// on first read and clears both storages on explicit logout.
export function createPersistentAuthStorage(
 primary?:StorageLike|null,
 legacy?:StorageLike|null
):PersistentAuthStorage{
 const memory=new Map<string,string>()
 const safeGet=(store:StorageLike|null|undefined,key:string):string|null=>{
  if(!store)return null
  try{return store.getItem(key)}catch{return null}
 }
 const safeSet=(store:StorageLike|null|undefined,key:string,value:string):boolean=>{
  if(!store)return false
  try{store.setItem(key,value);return true}catch{return false}
 }
 const safeRemove=(store:StorageLike|null|undefined,key:string)=>{
  if(!store)return
  try{store.removeItem(key)}catch{/* ignore storage errors */}
 }

 return {
  getItem(key:string):string|null{
   const persisted=safeGet(primary,key)
   if(persisted!==null)return persisted
   const migrated=safeGet(legacy,key)
   if(migrated!==null){
    safeSet(primary,key,migrated)
    safeRemove(legacy,key)
    return migrated
   }
   return memory.get(key)??null
  },
  setItem(key:string,value:string):void{
   memory.set(key,value)
   if(safeSet(primary,key,value)){
    safeRemove(legacy,key)
   }else{
    safeSet(legacy,key,value)
   }
  },
  removeItem(key:string):void{
   memory.delete(key)
   safeRemove(primary,key)
   safeRemove(legacy,key)
  },
  clearKey(key:string):void{
   this.removeItem(key)
  }
 }
}

// Returns true when an error from Supabase RPC/query looks like a network/offline failure
// rather than an explicit authorization rejection.
export function isOfflineOrNetworkError(error:unknown,online:boolean=typeof navigator!=='undefined'?navigator.onLine:true):boolean{
 if(!online)return true
 if(!error||typeof error!=='object')return false
 const status=Number((error as {status?:number|string}).status)
 if(status===401||status===403)return false
 const msg=String((error as {message?:string}).message||'').toLowerCase()
 return /failed to fetch|networkerror|network request failed|load failed|err_internet|offline|timeout|aborted|fetch failed/.test(msg)
}
