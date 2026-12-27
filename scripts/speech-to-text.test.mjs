import test from 'node:test'
import assert from 'node:assert/strict'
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
 speechErrorMessage
} from '../src/lib/speechToText.ts'

test('DEFAULT_SPEECH_LOCALE defaults to Nepali (ne-NP) and restart constants are positive', () => {
 assert.equal(DEFAULT_SPEECH_LOCALE, 'ne-NP')
 assert.equal(MAX_SILENT_RESTARTS, 8)
 assert.equal(MAX_TRANSIENT_RESTART_RETRIES, 3)
})

test('isRetryableRestartError retries no-speech, aborted, and InvalidStateError only', () => {
 assert.equal(isRetryableRestartError('no-speech'), true)
 assert.equal(isRetryableRestartError('aborted'), true)
 assert.equal(isRetryableRestartError('InvalidStateError'), true)
 assert.equal(isRetryableRestartError('not-allowed'), false)
 assert.equal(isRetryableRestartError('network'), false)
 assert.equal(isRetryableRestartError('audio-capture'), false)
})

test('isFatalSpeechError treats no-speech as non-fatal and all other errors as fatal', () => {
 assert.equal(isFatalSpeechError('no-speech'), false)
 assert.equal(isFatalSpeechError('not-allowed'), true)
 assert.equal(isFatalSpeechError('service-not-allowed'), true)
 assert.equal(isFatalSpeechError('audio-capture'), true)
 assert.equal(isFatalSpeechError('network'), true)
 assert.equal(isFatalSpeechError('language-not-supported'), true)
 assert.equal(isFatalSpeechError('aborted'), true)
 assert.equal(isFatalSpeechError('unknown'), true)
})

test('getSpeechRecognitionCtor and isSpeechRecognitionSupported handle standard, webkit, and missing APIs', () => {
 class StandardRec {}
 class WebkitRec {}

 assert.equal(getSpeechRecognitionCtor(null), null)
 assert.equal(getSpeechRecognitionCtor({}), null)
 assert.equal(isSpeechRecognitionSupported({}), false)

 assert.equal(getSpeechRecognitionCtor({ SpeechRecognition: StandardRec, webkitSpeechRecognition: WebkitRec }), StandardRec)
 assert.equal(getSpeechRecognitionCtor({ webkitSpeechRecognition: WebkitRec }), WebkitRec)
 assert.equal(isSpeechRecognitionSupported({ webkitSpeechRecognition: WebkitRec }), true)
 assert.equal(getSpeechRecognitionCtor({ SpeechRecognition: 'not-a-fn' }), null)
})

test('appendTranscript cleanly appends, normalizes whitespace, preserves existing text, and respects maxLength', () => {
 assert.equal(appendTranscript('', 'गाईलाई   ज्वरो   आएको छ'), 'गाईलाई ज्वरो आएको छ')
 assert.equal(appendTranscript('पहिले लेखेको', '  '), 'पहिले लेखेको')
 assert.equal(appendTranscript('पहिले लेखेको', 'नयाँ विवरण'), 'पहिले लेखेको नयाँ विवरण')
 assert.equal(appendTranscript('Line 1   ', 'Line 2'), 'Line 1 Line 2')
 assert.equal(appendTranscript('Hello', 'world wide web', 11), 'Hello world')
 assert.equal(appendTranscript('abc', 'def', 0), 'abc def')
})

test('extractSessionTranscript combines final and interim results cleanly', () => {
 const res = extractSessionTranscript({
  length: 3,
  0: { isFinal: true, length: 1, 0: { transcript: 'गाईलाई  ज्वरो' } },
  1: { isFinal: true, length: 1, 0: { transcript: 'आएको' } },
  2: { isFinal: false, length: 1, 0: { transcript: 'छ' } }
 })
 assert.deepEqual(res, {
  finalText: 'गाईलाई ज्वरो आएको',
  interimText: 'छ',
  combined: 'गाईलाई ज्वरो आएको छ'
 })

 const emptyRes = extractSessionTranscript({ length: 0 })
 assert.deepEqual(emptyRes, { finalText: '', interimText: '', combined: '' })
})

test('micPermissionErrorMessage handles blocked, missing, busy, security, and unknown errors', () => {
 assert.match(micPermissionErrorMessage('NotAllowedError', 'en'), /Microphone permission is blocked/)
 assert.match(micPermissionErrorMessage('PermissionDeniedError', 'ne'), /माइक्रोफोन अनुमति अस्वीकृत/)
 assert.match(micPermissionErrorMessage('NotFoundError', 'en'), /No microphone detected/)
 assert.match(micPermissionErrorMessage('NotReadableError', 'en'), /busy/)
 assert.match(micPermissionErrorMessage('SecurityError', 'en'), /HTTPS or localhost/)
 assert.match(micPermissionErrorMessage('WeirdErr', 'en'), /WeirdErr/)
})

test('speechErrorMessage returns clear bilingual messages for all speech error cases', () => {
 assert.equal(speechErrorMessage('aborted', 'ne', true), '')
 assert.equal(speechErrorMessage('aborted', 'en', true), '')
 assert.match(speechErrorMessage('aborted', 'en', false), /stopped unexpectedly/)
 assert.match(speechErrorMessage('aborted', 'ne', false), /अचानक रोकियो/)

 assert.match(speechErrorMessage('not-allowed', 'ne'), /माइक्रोफोन/)
 assert.match(speechErrorMessage('service-not-allowed', 'en'), /Microphone permission denied/)
 assert.match(speechErrorMessage('audio-capture', 'en'), /No microphone/)
 assert.match(speechErrorMessage('no-speech', 'ne'), /कुनै बोली सुनिएन/)
 assert.match(speechErrorMessage('network', 'en'), /unreachable \(network\)/)
 assert.match(speechErrorMessage('language-not-supported', 'en'), /not supported/)
 assert.match(speechErrorMessage('something-else', 'en'), /Could not start voice typing \(something-else\)/)
 assert.match(speechErrorMessage('something-else', 'ne'), /आवाज टाइप सुरु गर्न सकिएन \(something-else\)/)
})
