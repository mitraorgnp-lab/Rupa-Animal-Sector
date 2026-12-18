import React from 'react'
import {Modal} from './common'
import {useApp,id} from './store'
import {wardLabel} from '../data/mockData'
export function FarmerModal({onClose,onAdded}:{onClose:()=>void;onAdded?:(id:string)=>void}){
 const {setState,t,notify,lang}=useApp()
 function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const farmer={id:id(),name:String(f.get('name')),nameNe:String(f.get('nameNe')),phone:String(f.get('phone')),ward:Number(f.get('ward')),tole:String(f.get('tole')),animals:[] as string[]};setState(s=>({...s,farmers:[farmer,...s.farmers]}));onAdded?.(farmer.id);notify(t('saved'));onClose()}
 return <Modal title={t('addFarmer')} onClose={onClose}><form className="form-grid" onSubmit={save}>{(['name','nameNe','phone','tole'] as const).map(k=><label key={k}>{t(k)}<input name={k} required={k==='name'}/></label>)}<label>{t('ward')}<select name="ward">{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{wardLabel(n,lang)}</option>)}</select></label><button className="primary">{t('save' as never)}</button></form></Modal>
}
