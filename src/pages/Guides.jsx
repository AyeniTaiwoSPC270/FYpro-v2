import { useEffect } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import PublicLayout from '../components/PublicLayout'
import NotFound from './NotFound'
import { FACULTY_GUIDES, GUIDES, QUESTION_GUIDES } from '../features/guides/guides'

function useTitle(title, description) {
  useEffect(() => {
    const tag = document.querySelector('meta[name="description"]')
    const before = [document.title, tag?.getAttribute('content')]
    document.title = title
    tag?.setAttribute('content', description)
    return () => { document.title = before[0]; if (before[1]) tag?.setAttribute('content', before[1]) }
  }, [title, description])
}

const niceDate = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const List = ({ title, guides }) => (
  <section>
    <h2 className="fy-h2">{title}</h2>
    <ul>
      {guides.map(g => (
        <li key={g.slug}>
          <h3 className="fy-h3"><a href={`/guides/${g.slug}`}>{g.name}</a></h3>
          <p>{g.summary}</p>
          <p className="gd-list__who">{g.who}</p>
        </li>
      ))}
    </ul>
  </section>
)

function GuideList() {
  useTitle('Final year project guides for Nigerian students | FYPro', 'Free guides for every chapter: choosing a topic, literature review, methodology, sample size, results, abstract, corrections and defence questions.')
  return (
    <PublicLayout>
      <div className="fy-wrap gd-list">
        <h1 className="fy-h1">Final year project guides</h1>
        <p className="fy-lead">Free, and you do not need an account. Read the one for what you are stuck on, or the full guide for your faculty.</p>
        <List title="When you are stuck on one thing" guides={QUESTION_GUIDES} />
        <List title="Every chapter, for your faculty" guides={FACULTY_GUIDES} />
      </div>
    </PublicLayout>
  )
}

function Part({ id, title, text, points, table, example }) {
  return (
    <section id={id}>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {table && (
        <div className="gd-table">
          <table className="fy-table">
            <thead><tr>{table[0].map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
            <tbody>{table.slice(1).map(row => <tr key={row[0]}>{row.map((cell, i) => <td key={table[0][i]}>{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
      {points && <ul>{points.map(p => <li key={p}>{p}</li>)}</ul>}
      {example && <div className="gd-example"><h3>{example.title}</h3>{example.lines.map(l => <p key={l}>{l}</p>)}</div>}
    </section>
  )
}

function GuidePage({ guide }) {
  const { hash } = useLocation()
  useTitle(`${guide.title ?? guide.name} | FYPro`, guide.summary)
  // The page loads after the browser has already looked for the #part.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' }) }, [hash])

  return (
    <PublicLayout>
      <div className="fy-wrap gd-guide">
        <nav aria-label="In this guide">
          <a href="/guides">All guides</a>
          <ol>{guide.parts.map(p => <li key={p.id}><a href={`#${p.id}`}>{p.title}</a></li>)}</ol>
        </nav>
        <article className="fy-prose">
          <h1 className="fy-h1">{guide.name}</h1>
          <p className="fy-lead">{guide.summary}</p>
          <p className="gd-date">By <a className="fy-link" href="/about">FYPro</a>. Updated <time dateTime={guide.updated}>{niceDate(guide.updated)}</time></p>
          <div className="gd-example gd-answer"><h2>In short</h2><p>{guide.answer}</p></div>
          <p className="fy-note">{guide.note}</p>
          {guide.parts.map(p => <Part key={p.id} {...p} />)}
          {guide.sources && (
            <section id="sources-used">
              <h2>Sources</h2>
              <ul>{guide.sources.map(({ name, url }) => <li key={name}>{url ? <a className="fy-link" href={url} target="_blank" rel="noopener">{name}</a> : name}</li>)}</ul>
            </section>
          )}
          {guide.related && (
            <section className="gd-related">
              <h2>Read next</h2>
              <ul>{GUIDES.filter(g => guide.related.includes(g.slug)).map(g => <li key={g.slug}><a className="fy-link" href={`/guides/${g.slug}`}>{g.name}</a></li>)}</ul>
            </section>
          )}
          <div className="gd-next">
            <p>{guide.next ?? 'FYPro can check your topic and plan these chapters for it.'}</p>
            <a href="/signup" className="fy-btn fy-btn--blue">Start free</a>
          </div>
        </article>
      </div>
    </PublicLayout>
  )
}

export default function Guides() {
  const { slug } = useParams()
  if (!slug) return <GuideList />
  const guide = GUIDES.find(g => g.slug === slug)
  return guide ? <GuidePage guide={guide} /> : <NotFound />
}
