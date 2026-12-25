import {useApp} from './store'
export const REJECTION_REASON_CHOICES={
 ne:['विवरण अपूरो छ','किसानको विवरण जाँच गर्नुहोस्','स्थान जाँच गर्नुहोस्','तस्बिर आवश्यक छ','अन्य'],
 en:['Incomplete details','Check farmer details','Check location','Photo required','Other']
} as const
export function ReasonChoices({value,onChange}:{value:string;onChange:(s:string)=>void}){
 const {lang,t}=useApp()
 const choices=REJECTION_REASON_CHOICES[lang] as readonly string[]
 const label=lang==='ne'?`${t('reason')} (अस्वीकृत गर्दा अनिवार्य)`:`${t('reason')} (required to reject)`
 return <label>{label}<select required value={choices.includes(value)?value:''} onChange={e=>onChange(e.target.value)}><option value="">{t('select')}</option>{choices.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
}
