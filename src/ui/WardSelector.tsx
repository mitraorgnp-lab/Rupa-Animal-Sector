import {wardLabel} from '../data/records'
import {
 ALL_WARDS,
 resolvedWardsFromSelection,
 toggleWardSelection,
 wardSelectionFromWards
} from '../lib/wardSelection'
import type {Language} from './store'

interface WardSelectorProps {
 lang:Language
 wards:number[]
 onChange:(wards:number[])=>void
 legend?:string
 compact?:boolean
}

// 8-option ward assignment: "All (1–7)" + individual Ward 1..7.
// Selecting "All" deselects individual buttons; selecting 1 or more individual wards deselects "All".
export function WardSelector({lang,wards,onChange,legend,compact}:WardSelectorProps){
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const selection=wardSelectionFromWards(wards)

 function pick(choice:'all'|number){
  const next=toggleWardSelection(selection,choice)
  onChange(resolvedWardsFromSelection(next))
 }

 return <fieldset className={'ward-selector-box'+(compact?' ward-selector-compact':'')}>
  {legend&&<legend>{legend}</legend>}
  <div className="chips ward-8-options" role="group" aria-label={legend||tr('वडा तोक्नुहोस्','Assign wards')}>
   <button
    type="button"
    className={selection.allSelected?'chip chosen':'chip'}
    aria-pressed={selection.allSelected}
    onClick={()=>pick('all')}
   >
    {tr('सबै वडा (१–७)','All (1–7)')}
   </button>
   {ALL_WARDS.map(n=>{
    const chosen=!selection.allSelected&&selection.individualWards.includes(n)
    return <button
     type="button"
     key={n}
     className={chosen?'chip chosen':'chip'}
     aria-pressed={chosen}
     onClick={()=>pick(n)}
    >
     {compact?`${tr('वडा','Ward')} ${n}`:wardLabel(n,lang)}
    </button>
   })}
  </div>
  <small className="chart-caption">
   {selection.allSelected
    ?tr('सबै ७ वडा छानियो (व्यक्तिगत वडा स्वतः हटाइयो)।','All 7 wards assigned (individual wards deselected).')
    :selection.individualWards.length>0
    ?tr(`छानिएका वडा: ${selection.individualWards.join(', ')}`,`Assigned wards: ${selection.individualWards.join(', ')}`)
    :tr('सबै वडा वा कम्तीमा १ वटा वडा छान्नुहोस्।','Select All or one or more individual wards.')}
  </small>
 </fieldset>
}
