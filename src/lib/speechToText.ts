export type SpeechLocale = 'ne-NP' | 'en-US'

export interface SpeechRecognitionAlternativeLike {
 transcript: string
 confidence?: number
}

export interface SpeechRecognitionResultLike {
 isFinal: boolean
 length: number
 [index: number]: SpeechRecognitionAlternativeLike
}

export interface SpeechRecognitionEventLike {
 resultIndex: number
 results: {
  length: number
  [index: number]: SpeechRecognitionResultLike
 }
}

export interface SpeechRecognitionErrorEventLike {
 error: string
 message?: string
}

export interface SpeechRecognitionLike {
 lang: string
 continuous: boolean
 interimResults: boolean
 maxAlternatives?: number
 start(): void
 stop(): void
 abort(): void
 onstart?: (() => void) | null
 onaudiostart?: (() => void) | null
 onsoundstart?: (() => void) | null
 onspeechstart?: (() => void) | null
 onnomatch?: (() => void) | null
 onresult: ((event: SpeechRecognitionEventLike) => void) | null
 onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
 onend: (() => void) | null
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

export const DEFAULT_SPEECH_LOCALE: SpeechLocale = 'ne-NP'
export const MAX_SILENT_RESTARTS = 8
export const MAX_TRANSIENT_RESTART_RETRIES = 3

export function isFatalSpeechError(code: string): boolean {
 return code !== 'no-speech'
}

export function isRetryableRestartError(code: string): boolean {
 return code === 'no-speech' || code === 'aborted' || code === 'InvalidStateError'
}

export function getSpeechRecognitionCtor(win?: unknown): SpeechRecognitionConstructor | null {
 const target = (win !== undefined ? win : typeof window !== 'undefined' ? window : undefined) as
  | { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }
  | undefined
 if (!target) return null
 const ctor = target.SpeechRecognition ?? target.webkitSpeechRecognition
 return typeof ctor === 'function' ? (ctor as SpeechRecognitionConstructor) : null
}

export function isSpeechRecognitionSupported(win?: unknown): boolean {
 return getSpeechRecognitionCtor(win) !== null
}

export function appendTranscript(existing: string, spoken: string, maxLength?: number): string {
 const cleanSpoken = spoken.replace(/\s+/g, ' ').trim()
 if (!cleanSpoken) return existing
 const combined = existing.trim() ? `${existing.trimEnd()} ${cleanSpoken}` : cleanSpoken
 if (typeof maxLength === 'number' && maxLength > 0 && combined.length > maxLength) {
  return combined.slice(0, maxLength)
 }
 return combined
}

export function extractSessionTranscript(results: SpeechRecognitionEventLike['results']): {
 finalText: string
 interimText: string
 combined: string
} {
 const finals: string[] = []
 const interims: string[] = []
 for (let i = 0; i < results.length; i++) {
  const res = results[i]
  const raw = res?.[0]?.transcript
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  if (!text) continue
  if (res.isFinal) finals.push(text)
  else interims.push(text)
 }
 const finalText = finals.join(' ')
 const interimText = interims.join(' ')
 const combined = [finalText, interimText].filter(Boolean).join(' ')
 return { finalText, interimText, combined }
}

export function micPermissionErrorMessage(errorName: string, lang: 'ne' | 'en'): string {
 const tr = (ne: string, en: string) => (lang === 'ne' ? ne : en)
 switch (errorName) {
  case 'NotAllowedError':
  case 'PermissionDeniedError':
   return tr(
    'माइक्रोफोन अनुमति अस्वीकृत वा रोकिएको छ। URL बारको बायाँ आइकनमा क्लिक गरी Microphone अनुमति Allow गर्नुहोस्।',
    'Microphone permission is blocked. Click the site-info icon beside the URL bar and set Microphone to Allow.'
   )
  case 'NotFoundError':
  case 'DevicesNotFoundError':
   return tr(
    'कुनै माइक्रोफोन भेटिएन। कृपया हेडसेट वा डिभाइसको माइक्रोफोन जडान जाँच गर्नुहोस्।',
    'No microphone detected. Please check that a microphone is connected and enabled.'
   )
  case 'NotReadableError':
  case 'TrackStartError':
   return tr(
    'माइक्रोफोन अर्को एपले प्रयोग गरिरहेको छ। कृपया अन्य एप बन्द गरी पुनः प्रयास गर्नुहोस्।',
    'Your microphone is busy or being used by another app. Close other mic apps and try again.'
   )
  case 'SecurityError':
   return tr(
    'माइक्रोफोन प्रयोगका लागि HTTPS वा localhost आवश्यक छ।',
    'Microphone access requires HTTPS or localhost.'
   )
  default:
   return tr(
    `माइक्रोफोन सुरु गर्न सकिएन${errorName ? ` (${errorName})` : ''}। कृपया अनुमति र डिभाइस जाँच गर्नुहोस्।`,
    `Could not access the microphone${errorName ? ` (${errorName})` : ''}. Please check permissions and device settings.`
   )
 }
}

export function speechErrorMessage(code: string, lang: 'ne' | 'en', isManualStop = false): string {
 const tr = (ne: string, en: string) => (lang === 'ne' ? ne : en)
 switch (code) {
  case 'not-allowed':
  case 'service-not-allowed':
   return tr(
    'माइक्रोफोन अनुमति अस्वीकृत भयो। कृपया URL बारको सेटिङमा Microphone Allow गर्नुहोस्।',
    'Microphone permission denied. Please allow Microphone access in your browser site settings.'
   )
  case 'audio-capture':
   return tr(
    'कुनै माइक्रोफोन भेटिएन। कृपया डिभाइसको माइक्रोफोन जाँच गर्नुहोस्।',
    'No microphone found. Please check your device microphone.'
   )
  case 'no-speech':
   return tr(
    'कुनै बोली सुनिएन। कृपया माइक्रोफोन नजिक स्पष्ट बोल्नुहोस्।',
    'No speech detected. Please speak clearly closer to your microphone.'
   )
  case 'network':
   return tr(
    'बोली पहिचान सेवामा जडान हुन सकेन (network)। इन्टरनेट जाँच गर्नुहोस् — Brave जस्ता ब्राउजरले वेब बोली सेवा रोक्ने हुँदा Chrome वा Edge प्रयोग गर्नुहोस्।',
    'Speech recognition service is unreachable (network). Check internet and use Google Chrome or Edge (browsers like Brave block Web Speech by default).'
   )
  case 'language-not-supported':
   return tr(
    'छानिएको भाषा यो ब्राउजरमा समर्थित छैन। Google Chrome प्रयोग गर्नुहोस् वा ने / EN बदल्नुहोस्।',
    'Selected speech language is not supported in this browser. Try Google Chrome or switch ने / EN.'
   )
  case 'aborted':
   if (isManualStop) return ''
   return tr(
    'आवाज पहिचान अचानक रोकियो (aborted)। कृपया फेरि प्रयास गर्नुहोस्।',
    'Speech recognition stopped unexpectedly (aborted). Please try again.'
   )
  default:
   return tr(
    `आवाज टाइप सुरु गर्न सकिएन${code ? ` (${code})` : ''}। कृपया फेरि प्रयास गर्नुहोस्।`,
    `Could not start voice typing${code ? ` (${code})` : ''}. Please try again.`
   )
 }
}
