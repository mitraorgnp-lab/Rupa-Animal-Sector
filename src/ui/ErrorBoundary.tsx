import React from 'react'
import {AlertTriangle,RefreshCw,RotateCcw} from 'lucide-react'

interface ErrorFallbackProps {
 lang:'ne'|'en'
 compact?:boolean
 onRetry:()=>void
 onReload:()=>void
}

export function ErrorFallback({lang,compact=false,onRetry,onReload}:ErrorFallbackProps){
 const tr=(ne:string,en:string)=>lang==='ne'?ne:en
 const card=<div className="error-boundary-card" role="alert">
  <div className="error-boundary-head">
   <AlertTriangle size={22}/>
   <div>
    <h2>{tr('केही त्रुटि भयो','Something went wrong')}</h2>
    <p>{tr('यो भाग देखाउँदा समस्या आयो। पुनः प्रयास गर्नुहोस् वा पृष्ठ पुन: लोड गर्नुहोस्।','This view could not be displayed. Try again or reload the app.')}</p>
   </div>
  </div>
  <div className="error-boundary-actions">
   <button type="button" className="secondary" onClick={onRetry}><RotateCcw size={16}/><span>{tr('पुनः प्रयास गर्नुहोस्','Try again')}</span></button>
   <button type="button" className="primary" onClick={onReload}><RefreshCw size={16}/><span>{tr('पृष्ठ पुन: लोड गर्नुहोस्','Reload app')}</span></button>
  </div>
 </div>
 return compact?card:<main className="error-boundary-shell">{card}</main>
}

interface ErrorBoundaryProps {
 children:React.ReactNode
 lang?:'ne'|'en'
 compact?:boolean
}

interface ErrorBoundaryState {
 error:Error|null
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps,ErrorBoundaryState>{
 state:ErrorBoundaryState={error:null}

 static getDerivedStateFromError(error:Error):ErrorBoundaryState{
  return {error}
 }

 componentDidCatch(error:Error){
  console.error('UI error boundary caught:',error)
 }

 render(){
  if(this.state.error){
   const lang:'ne'|'en'=this.props.lang??(typeof document!=='undefined'&&document.documentElement.lang==='en'?'en':'ne')
   return <ErrorFallback
    lang={lang}
    compact={this.props.compact}
    onRetry={()=>this.setState({error:null})}
    onReload={()=>{if(typeof window!=='undefined')window.location.reload()}}
   />
  }
  return this.props.children
 }
}
