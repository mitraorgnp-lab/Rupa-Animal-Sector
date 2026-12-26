import {ContactRound} from 'lucide-react'
import type {Language} from './store'

export const MITRA_SOLUTIONS_URL='https://mitrasolution.com.np'

export function PortalCreditFooter({lang='en'}:{lang?:Language}){
 const ariaLabel=lang==='ne'
  ?'मित्र सोलुसन्स द्वारा विकसित — सम्पर्कका लागि mitrasolution.com.np खोल्नुहोस्'
  :'Developed by Mitra Solutions — open mitrasolution.com.np'

 return <footer className="portal-credit-footer">
  <a
   className="portal-credit-link"
   href={MITRA_SOLUTIONS_URL}
   target="_blank"
   rel="noopener noreferrer"
   aria-label={ariaLabel}
   title={MITRA_SOLUTIONS_URL}
  >
   <span className="portal-credit-prefix">Developed by :</span>
   <strong className="portal-credit-brand">Mitra Solutions</strong>
   <span className="portal-credit-icon" aria-hidden="true">
    <ContactRound size={15}/>
   </span>
  </a>
 </footer>
}
