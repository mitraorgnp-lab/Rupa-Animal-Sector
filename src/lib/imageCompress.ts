export async function compressImage(file:File):Promise<string>{
 const bitmap=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas')
  let scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height))
  for(let attempt=0;attempt<8;attempt++){
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable')
   ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
   const data=canvas.toDataURL('image/webp',Math.max(.35,.85-attempt*.07))
   if(data.length<=200*1024*4/3)return data
   scale*=.8
  }
  throw Error('Image is too large')
 }finally{bitmap.close()}
}

