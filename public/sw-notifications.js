self.addEventListener('notificationclick',(event)=>{
 event.notification.close()
 const rawUrl=event.notification&&event.notification.data&&event.notification.data.url
 const targetUrl=typeof rawUrl==='string'&&rawUrl.startsWith('/')&&!rawUrl.startsWith('//')&&!rawUrl.includes('\\')?rawUrl:'/field'
 event.waitUntil((async()=>{
  const clientsList=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  for(const client of clientsList){
   if('focus' in client){
    await client.focus()
    if('navigate' in client&&!client.url.includes('/field')){
     try{await client.navigate(targetUrl)}catch{/* ignore */}
    }
    return
   }
  }
  if(self.clients.openWindow){
   await self.clients.openWindow(targetUrl)
  }
 })())
})
