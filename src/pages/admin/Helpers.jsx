import { useCallback, useEffect, useState } from 'react'
import Dialog from '../../components/Dialog'
import { Empty, Failed, Section, Stat, Table, Tag, Waiting } from './parts'
import { fmtDate, naira, plural, tierName } from './format'

const STATUS = { owed: ['warn', 'Not paid yet'], paid: ['good', 'Paid'], cancelled: [null, 'Not paying'] }
const linkFor = code => `https://www.fypro.com.ng/?ref=${code}`

// People who tell students about FYPro, what their codes brought in and what we owe them.
export default function Helpers({ token }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [problem, setProblem] = useState(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [copied, setCopied] = useState(null)

  const call = useCallback(async body => {
    const res = await fetch('/api/admin?action=helpers', {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    const got = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(got.error || 'Please try again.')
    return got
  }, [token])

  const load = useCallback(() => call().then(d => { setData(d); setError(null) }).catch(e => setError(e.message)), [call])
  useEffect(() => { if (token) load() }, [token, load])

  async function change(body) {
    setBusy(true)
    setProblem(null)
    try { await call(body) } catch (e) { setProblem(e.message) }
    await load()
    setBusy(false)
  }

  async function copy(code) {
    try { await navigator.clipboard.writeText(linkFor(code)); setCopied(code) } catch { setProblem(`Copy this link: ${linkFor(code)}`) }
  }

  if (!data) return error ? <Failed what="Helpers" error={error} onRetry={load} /> : <Waiting rows={4} />

  const { enabled, helpers, sales, share } = data
  const total = field => helpers.reduce((n, h) => n + h[field], 0)
  const byId = Object.fromEntries(helpers.map(h => [h.id, h]))

  return (
    <>
      {problem && <p className="fy-note fy-note--bad adm-gap" role="alert">{problem}</p>}
      <Section
        title={<>Helper codes are {enabled ? 'on' : 'off'}</>}
        note={enabled ? 'Students see a box for a code beside the plans.' : 'Students don’t see the box and codes don’t count. What you already owe stays here.'}
        action={(
          <button className={`fy-btn ${enabled ? 'fy-btn--line' : 'fy-btn--blue'}`} disabled={busy} onClick={() => change({ change: 'switch', enabled: !enabled })}>
            {enabled ? 'Turn off for everyone' : 'Turn on'}
          </button>
        )}
      >
        <div className="adm-stats">
          <Stat label="Sales from helpers" value={total('sales').toLocaleString()} />
          <Stat label="You owe helpers" value={naira(total('owed_ngn'))} sub={`${share * 100}% of what each student paid`} />
          <Stat label="Paid to helpers" value={naira(total('paid_ngn'))} sub="You send the money yourself" />
        </div>
      </Section>

      <Section title="Helpers" note="Turning a helper off stops their code. It doesn’t change what you owe them." action={<button className="fy-btn fy-btn--line" onClick={() => setAdding(true)}>Add a helper</button>}>
        {helpers.length === 0 ? <Empty>No helpers yet. Add the first one, then send them their code.</Empty> : (
          <Table head={<><th>Name</th><th>Code</th><th>WhatsApp</th><th>Sales</th><th>You owe</th><th>Paid</th><th>Link</th><th><span className="sr-only">Turn on or off</span></th></>}>
            {helpers.map(h => (
              <tr key={h.id}>
                <td className="is-main">{h.name}</td>
                <td>{h.code} {!h.active && <Tag tone="bad">Off</Tag>}</td>
                <td>{h.whatsapp || 'Not given'}</td>
                <td>{h.sales}</td>
                <td>{naira(h.owed_ngn)}</td>
                <td>{naira(h.paid_ngn)}</td>
                <td><button className="fy-btn fy-btn--line fy-btn--small" onClick={() => copy(h.code)}>{copied === h.code ? 'Copied' : 'Copy link'}</button></td>
                <td className="is-action"><button className="fy-btn fy-btn--line fy-btn--small" disabled={busy} aria-label={`Turn ${h.active ? 'off' : 'on'} ${h.name}`} onClick={() => change({ change: 'active', id: h.id, active: !h.active })}>{h.active ? 'Turn off' : 'Turn on'}</button></td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section title="Sales" note={sales.length ? `${plural(sales.length, 'sale')} confirmed by Paystack. Check the student is not the helper before you pay.` : undefined}>
        {sales.length === 0 ? <Empty>No sales from helpers yet. They show here once Paystack confirms the payment.</Empty> : (
          <Table head={<><th>Date</th><th>Helper</th><th>Student</th><th>Plan</th><th>They paid</th><th>You owe</th><th>Status</th><th><span className="sr-only">Change</span></th></>}>
            {sales.map(s => {
              const [tone, label] = s.refunded ? ['bad', 'Refunded'] : STATUS[s.status]
              const mark = to => change({ change: 'sale', id: s.id, from: s.status, to })
              return (
                <tr key={s.id}>
                  <td>{fmtDate(s.confirmed_at)}</td>
                  <td className="is-main">{byId[s.helper_id]?.name}</td>
                  <td>{s.student || 'Account deleted'}</td>
                  <td>{tierName(s.tier)}</td>
                  <td>{naira(s.amount_ngn)}</td>
                  <td>{naira(s.owed_ngn)}</td>
                  <td><Tag tone={tone}>{label}</Tag></td>
                  <td className="is-action">
                    <span className="adm-row adm-row--tight">
                      {s.status !== 'owed' && <button className="fy-btn fy-btn--line fy-btn--small" disabled={busy} onClick={() => mark('owed')}>Undo</button>}
                      {s.status === 'owed' && !s.refunded && <button className="fy-btn fy-btn--line fy-btn--small" disabled={busy} onClick={() => mark('paid')}>Mark as paid</button>}
                      {s.status === 'owed' && !s.refunded && <button className="fy-btn fy-btn--quiet fy-btn--small" disabled={busy} onClick={() => mark('cancelled')}>Don’t pay</button>}
                    </span>
                  </td>
                </tr>
              )
            })}
          </Table>
        )}
      </Section>

      {adding && <AddHelper call={call} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load() }} />}
    </>
  )
}

function AddHelper({ call, onClose, onDone }) {
  const [form, setForm] = useState({ name: '', code: '', whatsapp: '', email: '' })
  const [problem, setProblem] = useState(null)
  const [busy, setBusy] = useState(false)
  const field = name => ({ id: `helper-${name}`, className: 'fy-input', value: form[name], onChange: e => setForm(f => ({ ...f, [name]: e.target.value })) })

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    try { await call({ change: 'add', ...form }); onDone() } catch (err) { setProblem(err.message); setBusy(false) }
  }

  return (
    <Dialog title="Add a helper" onClose={onClose}>
      <form className="adm-actions" onSubmit={save}>
        <div className="fy-field"><label htmlFor="helper-name">Name</label><input {...field('name')} required maxLength={80} /></div>
        <div className="fy-field"><label htmlFor="helper-code">Code, 3 to 12 letters or numbers</label><input {...field('code')} required minLength={3} maxLength={12} placeholder="TOBI" autoComplete="off" /></div>
        <div className="fy-field"><label htmlFor="helper-whatsapp">WhatsApp number (optional)</label><input {...field('whatsapp')} type="tel" maxLength={30} /></div>
        <div className="fy-field"><label htmlFor="helper-email">Email they use on FYPro (optional)</label><input {...field('email')} type="email" maxLength={200} /></div>
        <p className="fy-small">With their email, FYPro can refuse their code on their own payment.</p>
        {problem && <p className="fy-note fy-note--bad" role="alert">{problem}</p>}
        <button className="fy-btn fy-btn--blue" disabled={busy}>{busy ? 'Saving' : 'Add helper'}</button>
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
      </form>
    </Dialog>
  )
}
