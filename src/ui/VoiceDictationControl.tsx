import {useEffect,useRef,useState} from 'react'
import {Mic,MicOff,Square} from 'lucide-react'
import {
 DEFAULT_SPEECH_LOCALE,
 MAX_SILENT_RESTARTS,
 MAX_TRANSIENT_RESTART_RETRIES,
 appendTranscript,
 extractSessionTranscript,
 getSpeechRecognitionCtor,
 isFatalSpeechError,
 isRetryableRestartError,
 isSpeechRecognitionSupported,
 micPermissionErrorMessage,
 speechErrorMessage,
 type SpeechLocale,
 type SpeechRecognitionLike
} from '../lib/speechToText'
import {useApp} from './store'

// Ensure only one dictation session listens across the entire portal at a time.
let activeStop: (() => void) | null = null
// Once permission is confirmed in this tab, start() runs synchronously inside the click gesture.
let micPermissionConfirmed = false

type DictationPhase = 'idle' | 'requesting' | 'listening'

export interface VoiceDictationControlProps {
 lang: 'ne' | 'en'
 value: string
 onChange: (nextValue: string) => void
 maxLength?: number
 disabled?: boolean
 defaultLocale?: SpeechLocale
}

export function VoiceDictationControl({
 lang,
 value,
 onChange,
 maxLength,
 disabled = false,
 defaultLocale = DEFAULT_SPEECH_LOCALE
}: VoiceDictationControlProps){
 const {online} = useApp()
 const tr = (ne: string, en: string) => (lang === 'ne' ? ne : en)
 const [supported] = useState<boolean>(() => isSpeechRecognitionSupported())
 const [locale, setLocale] = useState<SpeechLocale>(defaultLocale)
 const [phase, setPhase] = useState<DictationPhase>('idle')
 const [audioHeard, setAudioHeard] = useState(false)
 const [interim, setInterim] = useState('')
 const [error, setError] = useState('')

 const listening = phase === 'listening'
 const active = phase !== 'idle'

 const valueRef = useRef(value)
 const baseValueRef = useRef(value)
 const onChangeRef = useRef(onChange)
 const maxLengthRef = useRef(maxLength)
 const localeRef = useRef(locale)
 const wrapRef = useRef<HTMLDivElement | null>(null)
 const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
 const startTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
 const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
 const wantListeningRef = useRef(false)
 const stoppingManuallyRef = useRef(false)
 const hadErrorRef = useRef(false)
 const receivedTranscriptRef = useRef(false)
 const sessionGotTextRef = useRef(false)
 const silentRestartsRef = useRef(0)
 const restartRetriesRef = useRef(0)
 const stopFnRef = useRef<() => void>(() => {})

 valueRef.current = value
 onChangeRef.current = onChange
 maxLengthRef.current = maxLength
 localeRef.current = locale

 function clearStartTimer(){
  if(startTimerRef.current !== null){
   clearTimeout(startTimerRef.current)
   startTimerRef.current = null
  }
 }

 function clearRestartTimer(){
  if(restartTimerRef.current !== null){
   clearTimeout(restartTimerRef.current)
   restartTimerRef.current = null
  }
 }

 function hitMaxLength(): boolean{
  const limit = maxLengthRef.current
  return typeof limit === 'number' && limit > 0 && valueRef.current.length >= limit
 }

 function scrollSiblingTextareaToBottom(){
  if(typeof window === 'undefined') return
  const scroll = () => {
   const ta = wrapRef.current
    ?.closest('.farmer-extra-service-note, .completion-note-field')
    ?.querySelector('textarea')
   if(ta) ta.scrollTop = ta.scrollHeight
  }
  if(typeof window.requestAnimationFrame === 'function'){
   window.requestAnimationFrame(scroll)
  }else{
   scroll()
  }
 }

 function stop(){
  wantListeningRef.current = false
  stoppingManuallyRef.current = true
  clearStartTimer()
  clearRestartTimer()
  const rec = recognitionRef.current
  recognitionRef.current = null
  if(rec){
   try{
    rec.stop()
   }catch{
    try{ rec.abort() }catch{}
   }
  }
  setPhase('idle')
  setAudioHeard(false)
  setInterim('')
  if(activeStop === stopFnRef.current) activeStop = null
 }

 stopFnRef.current = stop

 useEffect(() => {
  return () => {
   wantListeningRef.current = false
   stoppingManuallyRef.current = true
   clearStartTimer()
   clearRestartTimer()
   const rec = recognitionRef.current
   recognitionRef.current = null
   if(rec){
    try{ rec.abort() }catch{}
   }
   if(activeStop === stopFnRef.current) activeStop = null
  }
 }, [])

 useEffect(() => {
  if(!online && active) stop()
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [online])

 async function ensureMicrophonePermission(): Promise<boolean>{
  let permState: PermissionState | 'unknown' = 'unknown'
  try{
   if(typeof navigator !== 'undefined' && navigator.permissions?.query){
    const status = await navigator.permissions.query({name: 'microphone' as PermissionName})
    permState = status.state
   }
  }catch{
   permState = 'unknown'
  }
  if(permState === 'granted'){
   micPermissionConfirmed = true
   return true
  }

  if(typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia){
   try{
    const stream = await navigator.mediaDevices.getUserMedia({audio: true})
    stream.getTracks().forEach(track => {
     try{ track.stop() }catch{}
    })
    micPermissionConfirmed = true
    return true
   }catch(err){
    const errName = (err && typeof err === 'object' && 'name' in err && typeof err.name === 'string')
     ? err.name
     : 'unknown'
    if(errName === 'NotAllowedError' || errName === 'PermissionDeniedError'){
     micPermissionConfirmed = false
    }
    setError(micPermissionErrorMessage(errName, lang))
    return false
   }
  }
  return true
 }

 function launchSession(isRestart: boolean){
  clearRestartTimer()
  clearStartTimer()
  if(!wantListeningRef.current || stoppingManuallyRef.current) return

  if(hitMaxLength()){
   wantListeningRef.current = false
   setPhase('idle')
   setAudioHeard(false)
   setInterim('')
   if(activeStop === stopFnRef.current) activeStop = null
   setError(tr('अधिकतम अक्षर सीमा पुग्यो।','Maximum character limit reached.'))
   return
  }

  const Ctor = getSpeechRecognitionCtor()
  if(!Ctor){
   wantListeningRef.current = false
   setPhase('idle')
   setAudioHeard(false)
   if(activeStop === stopFnRef.current) activeStop = null
   setError(tr(
    'यो ब्राउजरमा आवाज टाइप समर्थित छैन। कृपया Google Chrome वा Edge प्रयोग गर्नुहोस्।',
    'Voice typing is not supported in this browser. Please use Google Chrome or Edge.'
   ))
   return
  }

  // Lock in all text transcribed so far so this new session appends cleanly after it.
  baseValueRef.current = valueRef.current
  sessionGotTextRef.current = false
  hadErrorRef.current = false
  if(!isRestart) setInterim('')

  const rec = new Ctor()
  rec.lang = localeRef.current
  rec.continuous = true
  rec.interimResults = true
  rec.maxAlternatives = 1

  rec.onstart = () => {
   clearStartTimer()
   restartRetriesRef.current = 0
   if(recognitionRef.current === rec){
    setPhase('listening')
   }
  }

  rec.onsoundstart = () => {
   setAudioHeard(true)
  }

  rec.onspeechstart = () => {
   setAudioHeard(true)
  }

  rec.onresult = event => {
   const {interimText, combined} = extractSessionTranscript(event.results)
   if(combined){
    receivedTranscriptRef.current = true
    sessionGotTextRef.current = true
    silentRestartsRef.current = 0
    restartRetriesRef.current = 0
    const next = appendTranscript(baseValueRef.current, combined, maxLengthRef.current)
    valueRef.current = next
    onChangeRef.current(next)
    scrollSiblingTextareaToBottom()
   }
   setInterim(interimText)
  }

  rec.onerror = event => {
   clearStartTimer()
   if(stoppingManuallyRef.current && event.error === 'aborted'){
    return
   }
   // Non-fatal pause (e.g. 'no-speech'): let onend seamlessly restart until silent cap.
   if(!isFatalSpeechError(event.error) && wantListeningRef.current){
    return
   }
   // Recover from mid-session Chrome cutoffs/teardown races (including session #1 once speech has started).
   const canRecoverTransient =
    (isRestart || receivedTranscriptRef.current) &&
    (typeof document === 'undefined' || document.visibilityState !== 'hidden')
   if(
    canRecoverTransient &&
    isRetryableRestartError(event.error) &&
    wantListeningRef.current &&
    restartRetriesRef.current < MAX_TRANSIENT_RESTART_RETRIES
   ){
    restartRetriesRef.current += 1
    return
   }
   if(event.error === 'not-allowed' || event.error === 'service-not-allowed'){
    micPermissionConfirmed = false
   }
   hadErrorRef.current = true
   wantListeningRef.current = false
   const msg = speechErrorMessage(event.error, lang, stoppingManuallyRef.current)
   if(msg) setError(msg)
   if(recognitionRef.current === rec) recognitionRef.current = null
   setPhase('idle')
   setAudioHeard(false)
   setInterim('')
   if(activeStop === stopFnRef.current) activeStop = null
  }

  rec.onend = () => {
   clearStartTimer()
   if(recognitionRef.current === rec) recognitionRef.current = null
   setInterim('')

   // Stop cleanly if the tab moved to the background so it never fights another tab for the mic.
   if(typeof document !== 'undefined' && document.visibilityState === 'hidden'){
    wantListeningRef.current = false
    setPhase('idle')
    setAudioHeard(false)
    if(activeStop === stopFnRef.current) activeStop = null
    return
   }

   if(wantListeningRef.current && !stoppingManuallyRef.current && !hadErrorRef.current){
    if(hitMaxLength()){
     wantListeningRef.current = false
     setPhase('idle')
     setAudioHeard(false)
     if(activeStop === stopFnRef.current) activeStop = null
     setError(tr('अधिकतम अक्षर सीमा पुग्यो।','Maximum character limit reached.'))
     return
    }

    if(!sessionGotTextRef.current){
     silentRestartsRef.current += 1
    }else{
     silentRestartsRef.current = 0
    }

    if(silentRestartsRef.current < MAX_SILENT_RESTARTS){
     // Keep phase as 'listening' (no flicker) and restart promptly after Chrome settles.
     const delayMs = restartRetriesRef.current > 0 ? 400 : 150
     setAudioHeard(false)
     restartTimerRef.current = setTimeout(() => {
      launchSession(true)
     }, delayMs)
     return
    }

    wantListeningRef.current = false
    setPhase('idle')
    setAudioHeard(false)
    if(activeStop === stopFnRef.current) activeStop = null
    if(!receivedTranscriptRef.current){
     setError(tr(
      'कुनै बोली चिनिएन। माइक्रोफोन अन छ कि जाँच्नुहोस् वा ने/EN बदली पुनः प्रयास गर्नुहोस्।',
      'No speech was captured. Check your active microphone or try switching ने / EN.'
     ))
    }
    return
   }

   setPhase('idle')
   setAudioHeard(false)
   if(activeStop === stopFnRef.current) activeStop = null
  }

  try{
   recognitionRef.current = rec
   activeStop = stopFnRef.current
   startTimerRef.current = setTimeout(() => {
    if(recognitionRef.current === rec){
     hadErrorRef.current = true
     wantListeningRef.current = false
     setError(tr(
      'आवाज पहिचान सुरु हुन ढिला भयो। इन्टरनेट र माइक्रोफोन जाँच गरी फेरि प्रयास गर्नुहोस्।',
      'Speech recognition timed out while starting. Check your internet and microphone, then try again.'
     ))
     recognitionRef.current = null
     setPhase('idle')
     setAudioHeard(false)
     setInterim('')
     if(activeStop === stopFnRef.current) activeStop = null
     try{ rec.abort() }catch{}
    }
   }, 5000)
   rec.start()
  }catch(err){
   clearStartTimer()
   recognitionRef.current = null
   const code = err && typeof err === 'object' && 'name' in err && typeof err.name === 'string'
    ? err.name
    : 'start-error'
   if(
    isRestart &&
    wantListeningRef.current &&
    restartRetriesRef.current < MAX_TRANSIENT_RESTART_RETRIES
   ){
    restartRetriesRef.current += 1
    setAudioHeard(false)
    restartTimerRef.current = setTimeout(() => {
     launchSession(true)
    }, 450)
    return
   }
   wantListeningRef.current = false
   if(activeStop === stopFnRef.current) activeStop = null
   setPhase('idle')
   setAudioHeard(false)
   setError(speechErrorMessage(code, lang, false))
  }
 }

 function start(){
  if(disabled || !online) return
  if(typeof window !== 'undefined' && window.isSecureContext === false){
   setError(tr(
    'माइक्रोफोन प्रयोगका लागि HTTPS वा localhost आवश्यक छ।',
    'Microphone access requires HTTPS or localhost.'
   ))
   return
  }
  const Ctor = getSpeechRecognitionCtor()
  if(!Ctor){
   setError(tr(
    'यो ब्राउजरमा आवाज टाइप समर्थित छैन। कृपया Google Chrome वा Edge प्रयोग गर्नुहोस्।',
    'Voice typing is not supported in this browser. Please use Google Chrome or Edge.'
   ))
   return
  }
  if(activeStop && activeStop !== stopFnRef.current){
   activeStop()
  }

  clearStartTimer()
  clearRestartTimer()
  setError('')
  setInterim('')
  setAudioHeard(false)
  hadErrorRef.current = false
  receivedTranscriptRef.current = false
  sessionGotTextRef.current = false
  silentRestartsRef.current = 0
  restartRetriesRef.current = 0
  stoppingManuallyRef.current = false
  wantListeningRef.current = true

  // Run synchronously inside the user gesture when permission is already confirmed.
  if(micPermissionConfirmed){
   setPhase('listening')
   launchSession(false)
   return
  }

  setPhase('requesting')
  void ensureMicrophonePermission().then(allowed => {
   if(stoppingManuallyRef.current || !wantListeningRef.current){
    wantListeningRef.current = false
    setPhase('idle')
    return
   }
   if(!allowed){
    wantListeningRef.current = false
    setPhase('idle')
    return
   }
   launchSession(false)
  })
 }

 const disableLocaleToggle = active || disabled || !supported
 const langLabel = locale === 'ne-NP' ? tr('नेपाली','Nepali') : tr('अङ्ग्रेजी','English')

 return <div ref={wrapRef} className="voice-stt-wrap">
  <div className="voice-stt-controls">
   <div className="voice-lang-toggle" role="group" aria-label={tr('बोली भाषा','Speech language')}>
    <button
     type="button"
     className={locale === 'ne-NP' ? 'active' : ''}
     aria-pressed={locale === 'ne-NP'}
     disabled={disableLocaleToggle}
     onClick={() => setLocale('ne-NP')}
     title={tr('नेपाली बोली (ne-NP)','Nepali speech (ne-NP)')}
    >
     ने
    </button>
    <button
     type="button"
     className={locale === 'en-US' ? 'active' : ''}
     aria-pressed={locale === 'en-US'}
     disabled={disableLocaleToggle}
     onClick={() => setLocale('en-US')}
     title={tr('अङ्ग्रेजी बोली (en-US)','English speech (en-US)')}
    >
     EN
    </button>
   </div>
   {!supported ? (
    <button
     type="button"
     className="voice-mic-btn"
     disabled
     title={tr(
      'यो ब्राउजरमा आवाज टाइप उपलब्ध छैन (Chrome वा Edge प्रयोग गर्नुहोस्)।',
      'Voice typing is unavailable in this browser (use Chrome or Edge).'
     )}
    >
     <MicOff size={13}/> <span>{tr('उपलब्ध छैन','Unsupported')}</span>
    </button>
   ) : !online ? (
    <button
     type="button"
     className="voice-mic-btn"
     disabled
     title={tr(
      'आवाज टाइपका लागि इन्टरनेट आवश्यक छ।',
      'Internet connection is required for voice typing.'
     )}
    >
     <MicOff size={13}/> <span>{tr('अफलाइन','Offline')}</span>
    </button>
   ) : phase === 'requesting' ? (
    <button
     type="button"
     className="voice-mic-btn listening"
     onClick={stop}
     aria-label={tr('माइक्रोफोन अनुरोध रद्द गर्नुहोस्','Cancel microphone request')}
    >
     <Square size={11}/> <span>{tr('माइक…','Mic…')}</span>
    </button>
   ) : listening ? (
    <button
     type="button"
     className="voice-mic-btn listening"
     onClick={stop}
     aria-label={tr('आवाज टाइप रोक्नुहोस्','Stop voice typing')}
    >
     <Square size={11}/> <span>{tr('रोक्नुहोस्','Stop')}</span>
    </button>
   ) : (
    <button
     type="button"
     className="voice-mic-btn"
     disabled={disabled}
     onClick={start}
     aria-label={tr('बोलेर लेख्नुहोस्','Dictate note with voice')}
     title={locale === 'ne-NP'
      ? tr('नेपालीमा बोलेर टिपोट थप्नुहोस्','Speak in Nepali to append to note')
      : tr('अङ्ग्रेजीमा बोलेर टिपोट थप्नुहोस्','Speak in English to append to note')}
    >
     <Mic size={13}/> <span>{tr('बोल्नुहोस्','Speak')}</span>
    </button>
   )}
  </div>
  {phase === 'requesting' && (
   <div className="voice-status-line voice-status-live" role="status" aria-live="polite">
    <span className="voice-live-dot" aria-hidden="true"/>
    <span>{tr('माइक्रोफोन अनुमति जाँच्दैछ…','Requesting microphone…')}</span>
   </div>
  )}
  {listening && (
   <div className="voice-status-line voice-status-live" role="status" aria-live="polite">
    <span className="voice-live-dot" aria-hidden="true"/>
    <span>
     {audioHeard
      ? tr(`${langLabel} बोली सुन्दैछ…`,`Hearing speech (${langLabel})…`)
      : tr(`${langLabel} सुन्दैछ — बोल्नुहोस्…`,`Listening (${langLabel}) — speak now…`)}
     {interim ? ` "${interim}"` : ''}
    </span>
   </div>
  )}
  {error && !active && (
   <div className="voice-status-line voice-status-error" role="alert">
    {error}
   </div>
  )}
 </div>
}
