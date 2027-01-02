import { useEffect, useState } from 'react'
import { Bars, Failed, Section, Stat, Trend, Waiting } from './parts'
import { plural, timeAgo } from './format'

const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days']]
const DASHBOARD = 'https://us.posthog.com/project/417184/dashboard/2553686'

const visits = r => ({ name: r.name, value: r.visits })
const views = r => ({ name: r.name, value: r.views, note: plural(r.visitors, 'visitor') })
const people = r => ({ name: r.name, value: r.visitors, note: r.views > r.visitors ? `${r.views.toLocaleString()} times` : undefined })

function Box({ title, children }) {
  return <div className="fy-card adm-box"><h3>{title}</h3>{children}</div>
}

// Who comes to the site and what they use, from PostHog through /api/admin?action=visits.
export default function Visits({ token }) {
  const [days, setDays] = useState(7)
  const [tries, setTries] = useState(0)
  const [got, setGot] = useState(null) // { days, data } or { days, error }

  useEffect(() => {
    if (!token) return
    let stale = false
    fetch(`/api/admin?action=visits&days=${days}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => { if (data.error) throw new Error(data.error); if (!stale) setGot({ days, data }) })
      .catch(e => { if (!stale) setGot({ days, error: e.message }) })
    return () => { stale = true }
  }, [token, days, tries])

  const now = got?.days === days ? got : null
  const retry = () => { setGot(null); setTries(n => n + 1) }

  if (now?.data && !now.data.ready) return (
    <Section title="Not set up yet">
      <div className="fy-card adm-box">
        <p>This page needs a key from PostHog before it can show visits.</p>
        <ol className="adm-steps">
          <li>In PostHog, open Settings, then Personal API keys, and create a key for this project. Give it one permission: Endpoint, Read.</li>
          <li>In Vercel, add it to the project as <code>POSTHOG_PERSONAL_API_KEY</code>.</li>
          <li>Redeploy, then come back here.</li>
        </ol>
      </div>
    </Section>
  )

  return (
    <>
      <div className="fy-choices adm-gap" role="radiogroup" aria-label="Which days to show">
        {RANGES.map(([n, label]) => (
          <label key={n} className="fy-choice">
            <input type="radio" name="adm-days" checked={days === n} onChange={() => setDays(n)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {!now ? <div className="adm-gap"><Waiting rows={5} /></div>
        : now.error ? <div className="adm-gap"><Failed what="Visits" error={now.error} onRetry={retry} /></div>
          : <Numbers n={now.data} />}
    </>
  )
}

function Numbers({ n }) {
  const { total, path, left } = n
  return (
    <>
      <Section
        title="Visits" note={`Only people who allowed cookies, since the relaunch on 23 December 2026. Our own devices are left out. Updated ${timeAgo(n.as_of).toLowerCase()}.`}
        action={<a className="fy-btn fy-btn--line fy-btn--small" href={DASHBOARD} target="_blank" rel="noreferrer">Open PostHog</a>}
      >
        <div className="adm-stats">
          <Stat label="Visitors" value={total.visitors.toLocaleString()} sub="Different people" />
          <Stat label="Visits" value={total.visits.toLocaleString()} sub="Also called sessions" />
          <Stat label="Page views" value={total.views.toLocaleString()} sub={total.visits > 0 ? `${(total.views / total.visits).toFixed(1)} each visit` : undefined} />
        </div>
        {n.by_day.length > 1 && (
          <div className="adm-two adm-gap">
            <Box title="Visits by day"><Trend data={n.by_day} field="visits" name="Visits" bars={n.by_day.length < 15} /></Box>
            <Box title="Page views by day"><Trend data={n.by_day} field="views" name="Page views" bars={n.by_day.length < 15} /></Box>
          </div>
        )}
      </Section>

      <Section title="Where they come from and what they read">
        <div className="adm-two">
          <Box title="Where visits come from"><Bars rows={n.sources.slice(0, 8).map(visits)} /></Box>
          <Box title="Most seen pages"><Bars rows={n.pages.slice(0, 8).map(views)} /></Box>
        </div>
      </Section>

      <Section title="What students use" note="Counted by people, so one busy student does not hide the rest.">
        <div className="adm-two">
          <Box title="Tools"><Bars rows={n.tools.map(people)} /></Box>
          <div className="adm-stack">
            <Box title="Tools that failed"><Bars rows={n.failed.map(r => ({ ...views(r), note: plural(r.visitors, 'person', 'people') }))} tone="bad" empty="No failures" /></Box>
            <Box title="Phone or computer"><Bars rows={n.devices.map(r => ({ name: r.name, value: r.visitors }))} /></Box>
          </div>
        </div>
      </Section>

      <Section title="On the way to paying" note="People who did each of these. The Payments tab has the real money.">
        <Box title="From visiting to paying"><Bars rows={path.map(r => ({ name: r.name, value: r.visitors }))} /></Box>
        <div className="adm-stats adm-gap">
          <Stat label="Closed Paystack without paying" value={left.closed.toLocaleString()} />
          <Stat label="Payment declined" value={left.declined.toLocaleString()} />
          <Stat label="Left a defence early" value={left.defence.toLocaleString()} />
        </div>
      </Section>
    </>
  )
}
