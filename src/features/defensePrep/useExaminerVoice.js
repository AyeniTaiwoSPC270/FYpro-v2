import { useCallback, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { captureException, withScope } from '../../lib/sentry'
import { examinerIndex } from '../../data/defence'

// Browser voices, used when ElevenLabs does not answer.
const SPEECH = [{ rate: 0.9, pitch: 0.85 }, { rate: 1.0, pitch: 1.1 }, { rate: 1.15, pitch: 0.95 }]
const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis

function speakInBrowser(text, examiner) {
  if (!synth) return
  const i = examinerIndex(examiner)
  synth.cancel()
  const line = new SpeechSynthesisUtterance(text)
  const voices = synth.getVoices().filter(v => v.lang.startsWith('en'))
  if (voices.length) line.voice = voices[Math.min(i, voices.length - 1)]
  Object.assign(line, SPEECH[i], { lang: 'en-NG' })
  synth.speak(line)
}

function reportVoiceFailure(err, examiner) {
  withScope(scope => {
    scope.setTag('feature', 'tts_elevenlabs')
    scope.setTag('error_type', err?.name === 'AbortError' ? 'timeout' : err?.message?.startsWith('speak-api-') ? 'api_error' : 'network_error')
    scope.setTag('examiner_persona', examiner || 'unknown')
    captureException(err instanceof Error ? err : new Error(String(err)))
  })
}

export function useExaminerVoice() {
  const audioRef = useRef(null)
  const requestRef = useRef(null)

  const stop = useCallback(() => {
    requestRef.current?.abort()
    requestRef.current = null
    audioRef.current?.pause()
    audioRef.current = null
    synth?.cancel()
  }, [])

  // Chrome loads its voices late; asking early means they are ready when needed.
  useEffect(() => { synth?.getVoices(); return stop }, [stop])

  const speak = useCallback(async (text, examiner) => {
    stop()
    const request = new AbortController()
    requestRef.current = request
    const timer = setTimeout(() => request.abort(), 10000)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session?.access_token && { Authorization: `Bearer ${session.access_token}` }) },
        body: JSON.stringify({ text, examiner }),
        signal: request.signal,
      })
      // Switched off by us, so it isn't a failure to report.
      if (res.status === 409) { if (requestRef.current === request) speakInBrowser(text, examiner); return }
      if (!res.ok) throw new Error('speak-api-' + res.status)
      const url = URL.createObjectURL(await res.blob())
      if (requestRef.current !== request) { URL.revokeObjectURL(url); return }
      const audio = new Audio(url)
      audioRef.current = audio
      audio.addEventListener('ended', () => URL.revokeObjectURL(url), { once: true })
      await audio.play().catch(() => {})
    } catch (err) {
      if (requestRef.current !== request) return   // stopped, or a newer question is being read
      reportVoiceFailure(err, examiner)
      speakInBrowser(text, examiner)
    } finally {
      clearTimeout(timer)
    }
  }, [stop])

  return { speak, stop }
}

// Speech to text. The words go into the answer box so the student can fix them before sending.
export function useDictation(onText, onActive, onHeard) {
  const recRef = useRef(null)
  const Recognition = typeof window === 'undefined' ? undefined : window.SpeechRecognition || window.webkitSpeechRecognition

  const stop = useCallback(() => { recRef.current?.abort(); recRef.current = null; onActive(false) }, [onActive])
  useEffect(() => () => recRef.current?.abort(), [])

  const toggle = useCallback(() => {
    if (recRef.current) { recRef.current.stop(); return }
    const rec = new Recognition()
    rec.lang = 'en-NG'
    rec.continuous = true
    rec.interimResults = true   // so that we know they are still talking
    rec.onresult = e => {
      if (recRef.current !== rec) return
      onHeard?.()
      const words = Array.from(e.results).slice(e.resultIndex).filter(r => r.isFinal).map(r => r[0].transcript.trim()).join(' ')
      if (words) onText(words)
    }
    rec.onerror = rec.onend = () => { if (recRef.current === rec) { recRef.current = null; onActive(false) } }
    recRef.current = rec
    try { rec.start(); onActive(true) } catch { recRef.current = null; onActive(false) }
  }, [Recognition, onText, onActive, onHeard])

  return { supported: !!Recognition, toggle, stop }
}
