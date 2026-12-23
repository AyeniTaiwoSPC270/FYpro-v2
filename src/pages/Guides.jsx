import { useEffect } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import PublicLayout from '../components/PublicLayout'
import NotFound from './NotFound'
import { GUIDES } from '../features/guides/guides'

function useTitle(title, description) {
  useEffect(() => {
    const tag = document.querySelector('meta[name="description"]')
    const before = [document.title, tag?.getAttribute('content')]
    document.title = title
    tag?.setAttribute('content', description)
    return () => { document.title = before[0]; if (before[1]) tag?.setAttribute('content', before[1]) }
  }, [title, description])
}

function GuideList() {
  useTitle('Project guides | FYPro', 'Free guides to writing a final year project in Nigeria, chapter by chapter, and answering your supervisor’s corrections.')
  return (
    <PublicLayout>
      <div className="fy-wrap gd-list">
        <h1 className="fy-h1">How to write each chapter</h1>
        <p className="fy-lead">Free guides for the way your faculty does research. Pick the one closest to your department. The last one is for everybody whose supervisor has sent corrections.</p>
        <ul>
          {GUIDES.map(g => (
            <li key={g.slug}>
              <h2 className="fy-h3"><a href={`/guides/${g.slug}`}>{g.name}</a></h2>
              <p>{g.summary}</p>
              <p className="gd-list__who">{g.who}</p>
            </li>
          ))}
        </ul>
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
            <tbody>{table.slice(1).map(row => <tr key={row[0]}>{row.map(cell => <td key={cell}>{cell}</td>)}</tr>)}</tbody>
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
  useTitle(`${guide.name}: project guide | FYPro`, guide.summary)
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
          <p className="fy-note">{guide.note}</p>
          {guide.parts.map(p => <Part key={p.id} {...p} />)}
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
