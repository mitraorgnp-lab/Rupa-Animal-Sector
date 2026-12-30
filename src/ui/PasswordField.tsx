import {useState} from 'react'
import {Eye,EyeOff,LockKeyhole} from 'lucide-react'

interface PasswordFieldProps {
 id:string
 name:string
 label:string
 value:string
 placeholder?:string
 autoComplete?:string
 disabled?:boolean
 required?:boolean
 error?:string
 hint?:React.ReactNode
 showLabel:string
 hideLabel:string
 onChange:(value:string)=>void
 onBlur?:()=>void
}

export function PasswordField({
 id,
 name,
 label,
 value,
 placeholder='••••••••••••',
 autoComplete='current-password',
 disabled=false,
 required=true,
 error,
 hint,
 showLabel,
 hideLabel,
 onChange,
 onBlur
}:PasswordFieldProps){
 const [visible,setVisible]=useState(false)
 const errorId=error?`${id}-error`:undefined
 return <div className={'portal-field '+(error?'has-error':'')}>
  <label htmlFor={id}>{label}</label>
  <div className="password-input-wrap">
   <LockKeyhole size={18} aria-hidden="true"/>
   <input
    id={id}
    name={name}
    type={visible?'text':'password'}
    value={value}
    placeholder={placeholder}
    autoComplete={autoComplete}
    disabled={disabled}
    required={required}
    aria-invalid={Boolean(error)}
    aria-describedby={errorId}
    onChange={e=>onChange(e.target.value)}
    onBlur={onBlur}
   />
   <button
    type="button"
    className="password-toggle-btn"
    disabled={disabled}
    aria-label={visible?hideLabel:showLabel}
    aria-pressed={visible}
    onClick={()=>setVisible(v=>!v)}
   >
    {visible?<EyeOff size={18}/>:<Eye size={18}/>}
   </button>
  </div>
  {hint&&!error&&<div className="field-hint">{hint}</div>}
  {error&&<small id={errorId} className="field-error" role="alert">{error}</small>}
 </div>
}
