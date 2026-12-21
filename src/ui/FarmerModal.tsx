import React from 'react'
import {Modal} from './common'
import {useApp,id} from './store'
import {wardLabel} from '../data/records'
export function FarmerModal({onClose,onAdded}:{onClose:()=>void;onAdded?:(id:string)=>void}){
 const {setState,t,notify,lang,shared,state,activeUserId}=useApp()
 const user=state.users.find(u=>u.id===activeUserId)
 const wards=shared&&user?.role==='technician'?user.wards:[1,2,3,4,5,6,7]
 function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const farmer={id:id(),name:String(f.get('name')),nameNe:String(f.get('nameNe')),phone:String(f.get('phone')),ward:Number(f.get('ward')),tole:String(f.get('tole')),animals:Array.from(new Set(String(f.get('animals')||'').split(',').map(s=>s.trim()).filter(Boolean)))};setState(s=>({...s,farmers:[farmer,...s.farmers]}));onAdded?.(farmer.id);if(!shared)notify(t('saved'));onClose()}
 return <Modal title={t('addFarmer')} onClose={onClose}><form className="form-grid" onSubmit={save}>{(['name','nameNe','phone','tole'] as const).map(k=><label key={k}>{t(k)}<input name={k} required={k==='name'||k==='phone'}/></label>)}<label>{t('ward')}<select name="ward" required>{wards.map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label><label>{lang==='ne'?'पशु ट्याग नम्बरहरू (अल्पविरामले छुट्याउनुहोस्)':'Animal tags (comma separated)'}<input name="animals"/></label><button className="primary">{t('save' as never)}</button></form></Modal>
}
