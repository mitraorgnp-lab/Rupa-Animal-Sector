export const ALL_WARDS=[1,2,3,4,5,6,7] as const

export interface WardSelectionState {
 allSelected:boolean
 individualWards:number[]
}

export function wardSelectionFromWards(wards:number[]):WardSelectionState {
 const clean=[...new Set(wards)].filter(n=>Number.isInteger(n)&&n>=1&&n<=7).sort((a,b)=>a-b)
 if(clean.length===7){
  return {allSelected:true,individualWards:[]}
 }
 return {allSelected:false,individualWards:clean}
}

// 8-option ward assignment rule:
// - Clicking "all" selects All and deselects all individual ward chips.
// - Clicking any individual ward (1..7) deselects "all" and toggles that ward.
// - One or many individual wards are accepted; "all" resolves to [1..7].
export function toggleWardSelection(
 state:WardSelectionState,
 choice:'all'|number
):WardSelectionState {
 if(choice==='all'){
  if(state.allSelected)return {allSelected:false,individualWards:[]}
  return {allSelected:true,individualWards:[]}
 }
 if(!Number.isInteger(choice)||choice<1||choice>7)return state
 if(state.allSelected){
  return {allSelected:false,individualWards:[choice]}
 }
 const exists=state.individualWards.includes(choice)
 const next=exists
  ?state.individualWards.filter(w=>w!==choice)
  :[...state.individualWards,choice].sort((a,b)=>a-b)
 return {allSelected:false,individualWards:next}
}

export function resolvedWardsFromSelection(state:WardSelectionState):number[] {
 if(state.allSelected)return [...ALL_WARDS]
 return [...state.individualWards].sort((a,b)=>a-b)
}
