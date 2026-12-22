export const LIVE_CHANNEL_NAME='rupa-workspace-live-v1'

export function broadcastWorkspaceUpdate(kind:'state'|'new_request'|'accepted'='state',meta?:Record<string,unknown>){
 if(typeof BroadcastChannel==='undefined')return
 try{
  const ch=new BroadcastChannel(LIVE_CHANNEL_NAME)
  ch.postMessage({kind,at:Date.now(),...meta})
  ch.close()
 }catch{/* ignore unsupported environments */}
}
