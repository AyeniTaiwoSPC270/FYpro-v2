import { useEffect, useId, useState } from 'react'
import { helperCode, keepHelperCode, tidyCode } from '../lib/helperCode'

const ask = code => fetch(`/api/payments?action=helper-code${code ? `&code=${code}` : ''}`).then(r => (r.ok ? r.json() : {}))

const SAYS = {
  good: 'Code added. The price stays the same.',
  bad: 'We don’t know that code. Check it, or leave it out. You can still pay.',
}

// Optional box beside the plans. It shows only while the switch in admin is on.
// The code itself is read from the device when the student pays (usePaystackCheckout).
export default function HelperCode() {
  const id = useId()
  const [on, setOn] = useState(false)
  const [code, setCode] = useState('')
  const [state, setState] = useState(null)

  async function check(value) {
    if (!value) return setState(null)
    try {
      const { valid } = await ask(value)
      setState(valid === undefined ? null : valid ? 'good' : 'bad')
    } catch { setState(null) }
  }

  useEffect(() => {
    let gone = false
    ask().then(({ enabled }) => {
      if (gone || !enabled) return
      const kept = helperCode()
      setCode(kept)
      setOn(true)
      check(kept)
    }).catch(() => {})
    return () => { gone = true }
  }, [])

  if (!on) return null
  return (
    <div className="fy-field fy-code">
      <label htmlFor={id}>Did someone tell you about FYPro? Enter their code (optional)</label>
      <input
        id={id} className="fy-input" value={code} placeholder="TOBI" maxLength={12}
        autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby={`${id}-says`}
        onChange={e => { const next = tidyCode(e.target.value); setCode(next); keepHelperCode(next); setState(null) }}
        onBlur={() => check(code)}
      />
      <p id={`${id}-says`} role="status" className={state ? `fy-code__says fy-code__says--${state}` : 'fy-code__says'}>{SAYS[state]}</p>
    </div>
  )
}
