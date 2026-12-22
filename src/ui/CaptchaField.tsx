import {RefreshCw,ShieldCheck} from 'lucide-react'
import type {CaptchaChallenge} from '../lib/captcha'
import type {Language} from './store'

interface CaptchaFieldProps {
 lang:Language
 challenge:CaptchaChallenge
 value:string
 error?:string
 disabled?:boolean
 onChange:(value:string)=>void
 onRefresh:()=>void
}

export function CaptchaField({
 lang,
 challenge,
 value,
 error,
 disabled,
 onChange,
 onRefresh
}:CaptchaFieldProps){
 const tr=(en:string,ne:string)=>lang==='ne'?ne:en
 return <div className={'portal-field captcha-field '+(error?'has-error':'')}>
  <label htmlFor="reg-captcha">
   <ShieldCheck size={15}/> {tr('Human Verification (CAPTCHA)','मानव प्रमाणीकरण (क्याप्चा)')}
  </label>
  <div className="captcha-visual-row">
   <img
    src={challenge.svgDataUri}
    alt={tr('CAPTCHA security code image','क्याप्चा सुरक्षा कोड चित्र')}
    className="captcha-img"
    width={200}
    height={52}
   />
   <button
    type="button"
    className="secondary compact captcha-refresh-btn"
    disabled={disabled}
    aria-label={tr('Refresh CAPTCHA code','नयाँ क्याप्चा कोड लिनुहोस्')}
    onClick={onRefresh}
   >
    <RefreshCw size={16}/>
    <span>{tr('New code','नयाँ कोड')}</span>
   </button>
  </div>
  <input
   id="reg-captcha"
   name="captcha"
   type="text"
   autoComplete="off"
   autoCapitalize="characters"
   maxLength={8}
   required
   disabled={disabled}
   placeholder={tr('Type the 5 characters shown above','माथि देखिएको ५ अक्षर/अङ्क लेख्नुहोस्')}
   value={value}
   aria-invalid={Boolean(error)}
   aria-describedby={error?'reg-captcha-error':undefined}
   onChange={e=>onChange(e.target.value)}
  />
  {error&&<small id="reg-captcha-error" className="field-error" role="alert">{error}</small>}
 </div>
}
