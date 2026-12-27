import { useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useUser } from '../hooks/useUser'
import { useProjectState } from '../hooks/useProjectState'
import { usePaidFeatures } from '../hooks/usePaidFeatures'
import { resolveLimit, useRunLimit } from '../hooks/useRunLimit'
import Dialog from '../components/Dialog'
import FullPageLoadError from '../components/FullPageLoadError'
import { AppShellSkeleton } from '../components/skeletons/PageSkeletons'
import { LimitNote, Working } from '../features/shell/StepParts'
import { trackEvent } from '../lib/analytics'
import { useWriting } from '../features/write/useWriting'
import { STATUS } from '../features/write/status'
import { askWorkspace } from '../features/write/ai'
import { ConflictDialog } from '../features/write/dialogs'
import { drawPicture } from '../features/write/drawFigure'
import { figureText } from '../features/write/chart'
import { docFigures } from '../features/write/doc'
import { shareOut, writtenSections } from '../features/write/reading'
import SlideView from '../features/slides/SlideView'
import { blankDeck, buildDeck, cleanDeck, gapsIn, MAX_SLIDES, MINUTES, move, newSlide, talkingTime } from '../features/slides/deck'

const MAKING = ['Reading your chapters', 'Choosing what the panel needs to see', 'Writing your slides', 'Writing what you will say']
const READ_CHARS = 60000
const ENOUGH_WORDS = 200

export default function Slides() {
  const { state, isOnboarded, onboardingResolved } = useApp()
  const { user } = useUser()
  const { projectId, isLoading, loadError, retryLoad } = useProjectState()
  const { features, loading: featuresLoading } = usePaidFeatures()
  const { isOverLimit, getRemainingRuns } = useRunLimit(features, featuresLoading)
  const { store, docs, conflicts, status, ready } = useWriting(projectId, user?.id)

  const [at, setAt] = useState(0)
  const [minutes, setMinutes] = useState(10)
  const [busy, setBusy] = useState(null)     // making | download
  const [error, setError] = useState(null)
  const [askAgain, setAskAgain] = useState(false)
  const [removed, setRemoved] = useState(null) // { slide, index }

  const deck = useMemo(() => cleanDeck(docs.slides?.content), [docs.slides?.content])
  const sections = useMemo(() => writtenSections(state.chapterStructure?.chapters, docs), [state.chapterStructure, docs])
  const figures = useMemo(() => sections.flatMap(s => docFigures(docs[s.key]?.content)), [sections, docs])

  if (loadError) return <FullPageLoadError onRetry={retryLoad} stepName="slides" />
  if (isLoading || !onboardingResolved) return <AppShellSkeleton />
  if (!isOnboarded) return <Navigate to="/start" replace />
  if (!projectId) return <Navigate to="/dashboard" replace />
  if (!ready) return <AppShellSkeleton />

  const project = { topic: state.validatedTopic || state.roughTopic, name: state.name, department: state.department, university: state.university }
  const save = next => store.update('slides', { title: 'Slides', content: next })
  const setItems = items => save({ ...deck, items })
  const enough = sections.reduce((n, s) => n + s.text.split(/\s+/).length, 0) >= ENOUGH_WORDS
  const over = isOverLimit('project_slides')
  const left = getRemainingRuns('project_slides')

  async function make() {
    setAskAgain(false)
    setBusy('making')
    setError(null)
    try {
      const out = await askWorkspace({
        mode: 'slides', section: 'slides', title: 'Defence slides', text: '', minutes,
        others: shareOut(sections, READ_CHARS),
        student: { topic: project.topic, department: state.department, faculty: state.faculty, level: String(state.level ?? '') },
        plan: { method: state.chosenMethodology },
        figures: figures.slice(0, 30).map(f => figureText(f).slice(0, 1500)),
      })
      save(buildDeck(out.slides, figures, project, minutes))
      setAt(0)
      setRemoved(null)
      trackEvent('slides_made', { minutes })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  async function download() {
    setBusy('download')
    setError(null)
    try {
      const { toSlides } = await import('../features/slides/toSlides')
      const url = URL.createObjectURL(await toSlides(deck.items, { draw: drawPicture, title: project.topic || 'Defence slides' }))
      Object.assign(document.createElement('a'), { href: url, download: 'Defence slides.pptx' }).click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      trackEvent('slides_downloaded')
    } catch (err) {
      console.error('[slides] PowerPoint export failed:', err)
      setError('The file could not be made. Your slides are safe. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  const index = Math.min(at, (deck?.items.length ?? 1) - 1)
  const slide = deck?.items[index]
  const change = patch => setItems(deck.items.map((s, i) => (i === index ? { ...s, ...patch } : s)))
  const shift = by => { setItems(move(deck.items, index, by)); setAt(index + by) }
  function add() { setItems([...deck.items.slice(0, index + 1), newSlide(), ...deck.items.slice(index + 1)]); setAt(index + 1) }
  function remove() { setRemoved({ slide, index }); setItems(deck.items.filter((_, i) => i !== index)); setAt(Math.max(0, index - 1)) }
  function putBack() { setItems([...deck.items.slice(0, removed.index), removed.slide, ...deck.items.slice(removed.index)]); setAt(removed.index); setRemoved(null) }

  // The slide may hold a chart the chapter has changed since, so it stays in the list as it is.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const chosen = slide?.figure ? figures.findIndex(f => same(f, slide.figure)) : -1
  const time = deck ? Math.round(talkingTime(deck.items)) : 0
  const gaps = deck ? gapsIn(deck.items) : 0

  const minutesField = (
    <fieldset>
      <legend className="fy-label">How long do you have to present?</legend>
      <div className="fy-choices">
        {MINUTES.map(m => <label key={m} className="fy-choice"><input type="radio" name="minutes" checked={minutes === m} onChange={() => setMinutes(m)} /><span>{m} minutes</span></label>)}
      </div>
    </fieldset>
  )

  return (
    <div className="sl">
      <a href="#slides" className="skip-to-content">Skip to your slides</a>
      <header className="wr-head">
        <Link to="/dashboard" className="wr-head__back" aria-label="Back to my project">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4l-6 6 6 6" /></svg>
          <span>My project</span>
        </Link>
        <p className="wr-head__topic">Defence slides</p>
        {deck && <p className={`wr-status is-${status}`} role="status"><span>{STATUS[status]}</span></p>}
        {deck && busy !== 'making' && <button type="button" className="fy-btn fy-btn--blue fy-btn--small" onClick={download} disabled={busy === 'download'}>{busy === 'download' ? 'Making the file…' : 'Download PowerPoint'}</button>}
      </header>

      <main id="slides" className="sl-main">
        {items.length > 0 && <h1 className="sr-only">Defence slides</h1>}
        {error && <p className="fy-note fy-note--bad sl-note" role="alert">{error}</p>}

        {busy === 'making' && <div className="sl-busy"><Working messages={MAKING}><p>This usually takes about a minute.</p></Working></div>}

        {!deck && busy !== 'making' && (
          <section className="sl-begin">
            <h1>Turn your project into slides</h1>
            {enough
              ? <p>FYPro reads your chapters and makes a PowerPoint for your defence, with your own charts and notes on what to say. You can change every slide.</p>
              : <p>The slides come from your own chapters, so write or import at least {ENOUGH_WORDS} words first. You can also start with empty slides and fill them in yourself.</p>}
            {enough && !over && minutesField}
            {enough && over && <LimitNote stepKey="project_slides" features={features} />}
            <div className="sl-begin__row">
              {enough && !over && <button type="button" className="fy-btn fy-btn--blue fy-btn--large" onClick={make}>Make my slides</button>}
              {!enough && <Link to="/write" className="fy-btn fy-btn--blue fy-btn--large">Go to my chapters</Link>}
              <button type="button" className="fy-btn fy-btn--line fy-btn--large" onClick={() => { save(blankDeck(project)); setAt(0) }}>Start with empty slides</button>
            </div>
            {enough && !over && left !== null && <p className="fy-small">{left} of {resolveLimit('project_slides', features)} left on your plan.</p>}
          </section>
        )}

        {deck && busy !== 'making' && (
          <div className="sl-grid">
            <nav className="sl-list" aria-label="Slides">
              <ol>
                {deck.items.map((s, i) => (
                  <li key={s.id}>
                    <button type="button" aria-current={i === index ? 'true' : undefined} aria-label={`Slide ${i + 1}: ${s.title || 'no title'}`} onClick={() => setAt(i)}>
                      <span>{i + 1}</span><SlideView slide={s} number={i + 1} />
                    </button>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="sl-now">
              {gaps > 0 && <p className="fy-note wr-warn">{gaps === 1 ? 'One gap needs' : `${gaps} gaps need`} your own figures. Look for square brackets.</p>}
              {removed && <p className="fy-note" role="status">Slide deleted. <button type="button" className="fy-link" onClick={putBack}>Put it back</button></p>}
              <SlideView slide={slide} number={index + 1} />
              <div className="sl-tools">
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" disabled={index === 0} onClick={() => shift(-1)}>Move up</button>
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" disabled={index === deck.items.length - 1} onClick={() => shift(1)}>Move down</button>
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" disabled={deck.items.length >= MAX_SLIDES} onClick={add}>Add a slide</button>
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" disabled={deck.items.length === 1} onClick={remove}>Delete</button>
              </div>
            </div>

            <form className="sl-form" onSubmit={e => e.preventDefault()}>
              <div className="fy-field">
                <label htmlFor="slide-title">Title</label>
                <textarea id="slide-title" className="fy-input sl-title" rows={2} value={slide.title} maxLength={300} onChange={e => change({ title: e.target.value.replace(/\n/g, ' ') })} />
              </div>
              <div className="fy-field">
                <label htmlFor="slide-points">{slide.cover ? 'Under the title' : 'Points, one on each line'}</label>
                <textarea id="slide-points" className="fy-input" value={slide.points.join('\n')} maxLength={1500} onChange={e => change({ points: e.target.value.split('\n') })} />
              </div>
              {!slide.cover && (figures.length > 0 || slide.figure) && (
                <div className="fy-field">
                  <label htmlFor="slide-figure">Chart from your chapters</label>
                  <select id="slide-figure" className="fy-input" value={slide.figure ? (chosen === -1 ? 'own' : chosen) : ''} onChange={e => change({ figure: e.target.value === '' ? null : figures[Number(e.target.value)] ?? slide.figure })}>
                    <option value="">No chart</option>
                    {slide.figure && chosen === -1 && <option value="own">{slide.figure.title} (older version)</option>}
                    {figures.map((f, i) => <option key={i} value={i}>{f.title}</option>)}
                  </select>
                </div>
              )}
              <div className="fy-field">
                <label htmlFor="slide-notes">What you will say</label>
                <textarea id="slide-notes" className="fy-input sl-notes" value={slide.notes} maxLength={3000} onChange={e => change({ notes: e.target.value })} />
                <p className="fy-small">Only you see this, in PowerPoint’s notes.{time > 0 && ` All your notes take about ${time} ${time === 1 ? 'minute' : 'minutes'} to say.`}</p>
              </div>
              {enough && <button type="button" className="fy-link sl-again" onClick={() => setAskAgain(true)}>Make new slides from my chapters</button>}
            </form>
          </div>
        )}
      </main>

      {askAgain && (
        <Dialog title="Make new slides?" onClose={() => setAskAgain(false)}>
          <p>This replaces the slides you have now, including your changes.</p>
          <div className="wr-gap">{over ? <LimitNote stepKey="project_slides" features={features} /> : minutesField}</div>
          {!over && left !== null && <p>{left} of {resolveLimit('project_slides', features)} left on your plan.</p>}
          <div className="fy-dialog__row">
            <button type="button" className="fy-btn fy-btn--line" onClick={() => setAskAgain(false)}>Keep these</button>
            {!over && <button type="button" className="fy-btn fy-btn--blue" onClick={make}>Make new slides</button>}
          </div>
        </Dialog>
      )}
      {conflicts.slides && <ConflictDialog section={{ key: 'slides', title: 'Your slides' }} mine={docs.slides} theirs={conflicts.slides} onChoose={choice => store.resolve('slides', choice)} />}
    </div>
  )
}
