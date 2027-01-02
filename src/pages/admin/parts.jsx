import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { featureName, tierName, naira, fmtChartDate, timeAgo } from './format'

// One number. tone puts a coloured dot beside the label: good, warn, bad or none.
export function Stat({ label, value, sub, tone, children }) {
  return (
    <div className="fy-card adm-stat">
      <h3 className={tone ? `adm-dot adm-dot--${tone}` : undefined}>{label}</h3>
      <strong>{value}</strong>
      {children}
      {sub && <p>{sub}</p>}
    </div>
  )
}

export function SpendStat({ spend }) {
  if (!spend) return null
  const pct = spend.cap_usd > 0 ? (spend.spent_usd / spend.cap_usd) * 100 : 0
  const tone = pct >= 80 ? 'bad' : pct >= 50 ? 'warn' : 'good'
  return (
    <Stat
      label="AI spend today" value={`$${spend.spent_usd.toFixed(2)}`} tone={tone}
      sub={`${pct.toFixed(0)}% of the $${spend.cap_usd.toFixed(2)} limit, ${spend.request_count.toLocaleString()} requests`}
    >
      <Meter pct={pct} tone={tone} />
    </Stat>
  )
}

export function Meter({ pct, tone }) {
  return <span className={`adm-meter${tone ? ` adm-meter--${tone}` : ''}`} aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></span>
}

export function Tag({ tone, children }) {
  return <span className={`adm-tag${tone ? ` adm-tag--${tone}` : ''}`}>{children}</span>
}

export function Section({ title, note, action, children }) {
  return (
    <section className="adm-section">
      <div className="adm-section__head">
        <div>
          <h2 className="fy-h3">{title}</h2>
          {note && <p className="fy-muted">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Empty({ children }) {
  return <p className="adm-empty">{children}</p>
}

export function Waiting({ rows = 3, label = 'Loading' }) {
  return (
    <div className="adm-list" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton-shimmer adm-wait" />)}
    </div>
  )
}

export function Failed({ what, error, onRetry }) {
  return (
    <div className="fy-note fy-note--bad fy-error" role="alert">
      <p>{what} did not load. {error}</p>
      {onRetry && <button className="fy-btn fy-btn--line fy-btn--small" onClick={onRetry}>Try again</button>}
    </div>
  )
}

export function Table({ head, children }) {
  return (
    <div className="fy-card adm-table" tabIndex={0} role="region" aria-label="Table, scrolls sideways">
      <table>
        <thead><tr>{head}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export function SortHead({ children, active, dir, onSort }) {
  return (
    <th aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button onClick={onSort}>{children}<span aria-hidden="true">{active ? (dir === 'asc' ? '↑' : '↓') : '↕'}</span></button>
    </th>
  )
}

const TICK = { fontSize: 14, fill: 'var(--ink-3)' }
const TIP = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--rule)', borderRadius: 12, fontSize: 14, color: 'var(--ink)', boxShadow: 'var(--card-shadow)' },
  labelStyle: { color: 'var(--ink-3)' },
  itemStyle: { color: 'var(--ink)' },
}

// Numbers by day: a line, or bars when each one matters by itself. Give `day` for a label that is not a date.
export function Trend({ data, field = 'count', name, bars = false, money = false, height = 200, empty = 'Nothing yet' }) {
  if (!data?.length || data.every((d) => !d[field])) return <Empty>{empty}</Empty>
  const rows = data.map((d) => ({ ...d, day: d.day ?? fmtChartDate(d.date) }))
  const shared = [
    <CartesianGrid key="grid" vertical={false} stroke="var(--rule)" />,
    <XAxis key="x" dataKey="day" tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--rule-strong)' }} minTickGap={24} tickMargin={8} height={38} />,
    <YAxis key="y" tick={TICK} tickLine={false} axisLine={false} allowDecimals={false} width={money ? 64 : 40} tickFormatter={money ? shortNaira : undefined} />,
    <Tooltip key="tip" {...TIP} cursor={bars ? { fill: 'var(--blue-wash)' } : { stroke: 'var(--rule-strong)' }} formatter={(v) => [money ? naira(v) : v, name]} />,
  ]
  return (
    <ResponsiveContainer width="100%" height={height}>
      {bars ? (
        <BarChart data={rows}>{shared}<Bar dataKey={field} fill="var(--blue)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} /></BarChart>
      ) : (
        <LineChart data={rows}>{shared}<Line type="linear" dataKey={field} stroke="var(--blue)" strokeWidth={2} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} /></LineChart>
      )}
    </ResponsiveContainer>
  )
}

const shortNaira = (v) => (v >= 1000 ? `₦${(v / 1000).toLocaleString()}k` : `₦${v}`)

// Named amounts side by side. rows: [{ name, value, text, note }]
export function Bars({ rows, tone, empty = 'Nothing yet' }) {
  if (!rows?.length || rows.every((r) => !r.value)) return <Empty>{empty}</Empty>
  const most = Math.max(...rows.map((r) => r.value), 1)
  return (
    <ul className="adm-bars">
      {rows.map((r) => (
        <li key={r.name}>
          <span>{r.name}</span>
          <b>{r.text ?? r.value.toLocaleString()}</b>
          <Meter pct={(r.value / most) * 100} tone={r.tone || tone} />
          {r.note && <small>{r.note}</small>}
        </li>
      ))}
    </ul>
  )
}

const EVENTS = {
  signup:  { tone: 'blue', tag: 'Sign-up' },
  payment: { tone: 'good', tag: 'Payment' },
  feature: { tone: null,   tag: 'Step' },
  failure: { tone: 'bad',  tag: 'AI failed' },
}

export function LiveFeed({ events }) {
  if (!events?.length) return <Empty>No recent activity</Empty>
  return (
    <ul className="adm-feed" tabIndex={0} aria-label="Recent activity">
      {events.slice(0, 20).map((e, i) => {
        const kind = EVENTS[e.type] || { tone: null, tag: e.type }
        return (
          <li key={`${e.type}:${e.user_prefix}:${e.time}:${i}`}>
            <Tag tone={kind.tone}>{kind.tag}</Tag>
            <span>{[e.user_prefix, eventText(e)].filter(Boolean).join(', ')}</span>
            <time dateTime={e.time}>{timeAgo(e.time)}</time>
          </li>
        )
      })}
    </ul>
  )
}

function eventText(e) {
  const key = String(e.label || '').replace(/ /g, '_')
  if (e.type === 'payment') return e.amount != null ? `${tierName(e.label)} ${naira(e.amount)}` : tierName(key)
  if (e.type === 'signup') return ''
  return featureName(key)
}

const LIMIT_NAMES = {
  claude: 'AI requests', defense: 'Defence Simulator', supervisor: 'Supervisor',
  'supervisor-prep': 'Supervisor', reviewer: 'Project Reviewer',
  research: 'Paper search', auth: 'Sign in', admin: 'Admin',
}

function LimitRow({ limit }) {
  const name = limit.split(':')[2] || 'unknown'
  const day = limit.match(/\d{4}-\d{2}-\d{2}/)
  return <div><dt>{LIMIT_NAMES[name] || name}</dt><dd>{day ? fmtChartDate(day[0]) : 'Today'}</dd></div>
}

export function DiagnoseResult({ result }) {
  const { user_rl_keys = [], ip_rl_keys = [], last_ip, cap_hit, cap_pct, spent_usd, cap_usd, is_blocked, block_reasons = [] } = result
  return (
    <>
      <div className={`fy-note ${is_blocked ? 'fy-note--bad' : 'fy-note--good'} adm-gap`}>
        <b>{is_blocked ? 'This student is blocked.' : 'This student is not blocked.'}</b>
        {block_reasons.length > 0 && <ul>{block_reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      </div>
      <dl className="adm-facts">
        <div><dt>Daily AI limit reached (whole site)</dt><dd>{cap_hit ? 'Yes' : 'No'}</dd></div>
        <div><dt>AI spend today (whole site)</dt><dd>${(spent_usd || 0).toFixed(2)} of ${(cap_usd || 0).toFixed(2)} ({cap_pct ?? 0}%)</dd></div>
        <div><dt>Last IP address</dt><dd>{last_ip || 'Not known'}</dd></div>
      </dl>
      <LimitList title="Limits on the account" limits={user_rl_keys} />
      <LimitList title="Limits on the IP address" limits={ip_rl_keys} />
    </>
  )
}

function LimitList({ title, limits }) {
  return (
    <>
      <h3 className="fy-label adm-gap">{title}</h3>
      {limits.length === 0
        ? <p className="fy-muted">None active</p>
        : <dl className="adm-facts">{limits.map((k) => <LimitRow key={k} limit={k} />)}</dl>}
    </>
  )
}
