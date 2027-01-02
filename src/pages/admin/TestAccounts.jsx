import { useCallback, useEffect, useState } from 'react'
import { Empty, Failed, Section, Waiting } from './parts'
import { fmtDate, naira, plural, tierName } from './format'

// Tick the accounts you made to try FYPro. They keep working; they just stop counting.
export default function TestAccounts({ token }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [ticked, setTicked] = useState(() => ({ accounts: new Set(), payments: new Set() }))
  const [find, setFind] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)

  const call = useCallback(async body => {
    const res = await fetch('/api/admin?action=test-accounts', {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    const got = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(got.error || 'Please try again.')
    return got
  }, [token])

  const load = useCallback(() => call().then(d => {
    setData(d)
    setTicked({ accounts: new Set(d.chosen.accounts), payments: new Set(d.chosen.payments) })
    setError(null)
  }).catch(e => setError(e.message)), [call])
  useEffect(() => { if (token) load() }, [token, load])

  if (!data) return error ? <Failed what="Accounts" error={error} onRetry={load} /> : <Waiting rows={4} />

  function tick(kind, id) {
    setNote(null)
    setTicked(t => {
      const next = new Set(t[kind])
      if (!next.delete(id)) next.add(id)
      return { ...t, [kind]: next }
    })
  }

  async function save() {
    setBusy(true)
    setNote(null)
    try {
      await call({ accounts: [...ticked.accounts], payments: [...ticked.payments] })
      setNote({ good: true, text: 'Saved. The numbers update within a minute.' })
    } catch (e) {
      setNote({ good: false, text: e.message })
    }
    setBusy(false)
  }

  const box = (kind, id, main, sub) => (
    <label key={id} className="adm-tick">
      <input type="checkbox" checked={ticked[kind].has(id)} disabled={busy} onChange={() => tick(kind, id)} />
      <span><b>{main}</b><span className="fy-muted">{sub}</span></span>
    </label>
  )
  const shown = data.accounts.filter(a => a.email.toLowerCase().includes(find.trim().toLowerCase()))

  return (
    <>
      <Section
        title="Your test accounts"
        note="Ticked accounts are left out of money, sign-up and project numbers, here and in your Telegram bot. Nothing is deleted. AI spend and visits still count."
        action={<button className="fy-btn fy-btn--blue" disabled={busy} onClick={save}>{busy ? 'Saving' : 'Save'}</button>}
      >
        {note && <p className={`fy-note${note.good ? '' : ' fy-note--bad'}`} role={note.good ? 'status' : 'alert'}>{note.text}</p>}
        <p className="fy-muted">{plural(ticked.accounts.size, 'account')} ticked</p>
        <input className="fy-input" type="search" placeholder="Find by email" aria-label="Find by email" value={find} onChange={e => setFind(e.target.value)} />
        <div className="adm-ticks">
          {shown.map(a => box('accounts', a.id, a.email, `Joined ${fmtDate(a.joined)}${a.paid_ngn ? `, paid ${naira(a.paid_ngn)}` : ''}`))}
          {shown.length === 0 && <Empty>No account matches.</Empty>}
        </div>
      </Section>
      {data.ownerless.length > 0 && (
        <Section title="Payments from deleted accounts" note="The account is gone, so tick each test payment. Check Paystack if you are not sure. Then press Save above.">
          <div className="adm-ticks">
            {data.ownerless.map(p => box('payments', p.reference, `${naira(p.naira)} ${tierName(p.tier)}`, `${fmtDate(p.date)}, ${p.reference}`))}
          </div>
        </Section>
      )}
    </>
  )
}
