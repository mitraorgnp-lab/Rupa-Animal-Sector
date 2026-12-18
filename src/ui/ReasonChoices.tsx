import {useApp} from './store'
export function ReasonChoices({value,onChange}:{value:string;onChange:(s:string)=>void}){
 const {lang,t}=useApp()
 const choices=lang==='ne'?['विवरण अपूरो छ','किसानको विवरण जाँच गर्नुहोस्','स्थान जाँच गर्नुहोस्','तस्बिर आवश्यक छ']:['Incomplete details','Check farmer details','Check location','Photo required']
 return <label>{t('reason')}<select value={choices.includes(value)?value:''} onChange={e=>onChange(e.target.value)}><option value="">{t('select')}</option>{choices.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
}
