const CAPTCHA_CHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export interface CaptchaChallenge {
 code:string
 svgDataUri:string
}

export function generateCaptchaCode(length=5):string {
 const bytes=new Uint8Array(length)
 if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function'){
  crypto.getRandomValues(bytes)
 }else{
  for(let i=0;i<length;i++)bytes[i]=Math.floor(Math.random()*256)
 }
 let out=''
 for(let i=0;i<length;i++){
  out+=CAPTCHA_CHARS[bytes[i]%CAPTCHA_CHARS.length]
 }
 return out
}

export function buildCaptchaSvgDataUri(code:string):string {
 const palette=['#164432','#1e5e44','#9a4e05','#15528a','#8c3718']
 const letters=code.split('').map((ch,idx)=>{
  const x=24+idx*34+((code.charCodeAt(idx)%5)-2)
  const y=35+(((code.charCodeAt(idx)*7+idx*11)%9)-4)
  const rot=((code.charCodeAt(idx)*13+idx*17)%25)-12
  const fill=palette[(code.charCodeAt(idx)+idx)%palette.length]
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="monospace" font-size="27" font-weight="800" transform="rotate(${rot} ${x} ${y})">${ch}</text>`
 }).join('')

 const seed=code.split('').reduce((sum,c,i)=>sum+c.charCodeAt(0)*(i+3),0)
 const l1y=12+(seed%24)
 const l2y=20+((seed*3)%24)
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="52" viewBox="0 0 200 52" role="img" aria-label="Verification code">`
  +`<rect width="200" height="52" rx="10" fill="#f7f4eb" stroke="#d5cebd" stroke-width="1.5"/>`
  +`<path d="M8 ${l1y} Q 100 ${48-l1y} 192 ${l2y}" stroke="#b9d6c4" stroke-width="1.8" fill="none"/>`
  +`<path d="M10 ${44-l2y/2} Q 95 ${l1y} 190 ${l1y+6}" stroke="#e7cc88" stroke-width="1.5" fill="none"/>`
  +`<circle cx="${28+(seed%30)}" cy="14" r="2" fill="#c7d8ce"/>`
  +`<circle cx="${130+(seed%45)}" cy="38" r="2.2" fill="#e6cfa0"/>`
  +letters
  +`</svg>`
 return 'data:image/svg+xml;utf8,'+encodeURIComponent(svg)
}

export function createCaptchaChallenge():CaptchaChallenge {
 const code=generateCaptchaCode(5)
 return {code,svgDataUri:buildCaptchaSvgDataUri(code)}
}

export function verifyCaptchaAnswer(expectedCode:string,userInput:string):boolean {
 const cleanExpected=expectedCode.trim().toUpperCase()
 const cleanUser=userInput.trim().replace(/\s+/g,'').toUpperCase()
 return cleanExpected.length>0&&cleanExpected===cleanUser
}
