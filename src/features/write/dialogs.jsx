import { Fragment, useRef, useState } from 'react'
import Dialog from '../../components/Dialog'
import Spinner from '../../components/Spinner'
import { chapterLabel, countWords } from './doc.js'
import { endWords } from './endMatter.js'
import { splitAt, startLines, suggestStarts } from './splitChapter.js'

const nameOf = s => (s.number ? chapterLabel(s.number) : s.title)

/** Two paragraphs that say the same thing. The student keeps one, or both. A side's warning is what breaks if it is removed. */
export function RepeatDialog({ first, second, why, onKeep, onBoth, onClose }) {
  const sides = [['Earlier in the chapter', first.text, 'first', second.warning], ['Later in the chapter', second.text, 'second', first.warning]]
  return (
    <Dialog title="Which one do you want to keep?" onClose={onClose} wide>
      <p>{why || 'These two paragraphs use nearly the same words.'} If the one you remove has a point or a source the other lacks, copy it across first.</p>
      <div className="wr-twice">
        {sides.map(([name, text, side, breaks]) => (
          <section key={side}>
            <h3>{name}</h3>
            <p>{text}</p>
            {breaks && <p className="fy-note wr-warn">If you keep this one, the other goes. {breaks}</p>}
            <button type="button" className={`fy-btn fy-btn--small ${breaks ? 'fy-btn--line' : 'fy-btn--blue'}`} onClick={() => onKeep(side)} aria-label={`Keep the ${side === 'first' ? 'earlier' : 'later'} one`}>Keep this one</button>
          </section>
        ))}
      </div>
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onBoth}>Keep both</button>
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Decide later</button>
      </div>
    </Dialog>
  )
}

export function DownloadDialog({ section, warnings, kept, onDownload, onClose }) {
  const [what, setWhat] = useState('chapter')
  const [state, setState] = useState(null) // null | 'busy' | 'failed'
  const notes = what === 'chapter' ? warnings[section.key] ?? [] : Object.values(warnings).flat()
  async function go() {
    setState('busy')
    try { await onDownload(what); onClose() } catch (err) { console.error('[write] Word export failed:', err); setState('failed') }
  }
  return (
    <Dialog title="Download as Word" onClose={onClose}>
      <div className="fy-choices wr-gap">
        <label className="fy-choice"><input type="radio" name="what" checked={what === 'chapter'} onChange={() => setWhat('chapter')} /><span>{nameOf(section)}</span></label>
        <label className="fy-choice"><input type="radio" name="what" checked={what === 'all'} onChange={() => setWhat('all')} /><span>Whole project</span></label>
      </div>
      {what === 'all' && <p>With a title page, a table of contents and your references.{kept && ` The ${kept} from your Word file go back in.`} The pages before Chapter One go in as you see them in the editor. Word may ask to update the contents page when it opens. Choose Yes.</p>}
      {notes.length > 0 && <div className="fy-note wr-warn"><b>Still to do</b><ul>{notes.map(n => <li key={n}>{n}</li>)}</ul></div>}
      {state === 'failed' && <p className="fy-note fy-note--bad" role="alert">The file could not be made. Your writing is safe. Check your connection and try again.</p>}
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={go} disabled={state === 'busy'}>{state === 'busy' ? 'Making the file…' : 'Download'}</button>
      </div>
    </Dialog>
  )
}

/** Names a new page of the student's own, or renames or removes one. */
/** Moves the thing a dialog is about one place. A null handler means it is already at that end. */
function Move({ up, down }) {
  return (
    <div className="wr-move">
      <button type="button" className="fy-btn fy-btn--line fy-btn--small" disabled={!up} onClick={up}>Move up</button>
      <button type="button" className="fy-btn fy-btn--line fy-btn--small" disabled={!down} onClick={down}>Move down</button>
    </div>
  )
}

export function OwnPageDialog({ page, onUp, onDown, onSave, onRemove, onClose }) {
  const [name, setName] = useState(page?.title ?? '')
  const [sure, setSure] = useState(false)
  return (
    <Dialog title={page ? 'Your page' : 'Add a page'} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (name.trim()) onSave(name.trim()) }}>
        <div className="fy-field">
          <label htmlFor="own-page-name">Name of the page</label>
          <input id="own-page-name" className="fy-input" value={name} maxLength={80} autoFocus onChange={e => setName(e.target.value)} placeholder="Approval Page" />
          {!page && <span className="fy-small fy-muted">It goes before Chapter One. For the end of your project, use Appendices.</span>}
        </div>
        {page && <Move up={onUp} down={onDown} />}
        {sure && <p className="fy-note wr-warn">The page and what you wrote on it will be removed. This can’t be undone.</p>}
        <div className="fy-dialog__row">
          {page && <button type="button" className="fy-btn fy-btn--quiet" onClick={() => (sure ? onRemove() : setSure(true))}>{sure ? 'Yes, remove it' : 'Remove page'}</button>}
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
          <button type="submit" className="fy-btn fy-btn--blue" disabled={!name.trim()}>{page ? 'Save' : 'Add page'}</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Names a new chapter, or brings back a deleted one. With `chapter`, renames or deletes it. */
export function ChapterDialog({ chapter, last, onUp, onDown, removed = [], onSave, onRestore, onDelete, onClose }) {
  const [name, setName] = useState(chapter?.title ?? '')
  const [sure, setSure] = useState(false)
  return (
    <Dialog title={chapter ? nameOf(chapter) : 'Add a chapter'} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (name.trim()) onSave(name.trim()) }}>
        <div className="fy-field">
          <label htmlFor="chapter-name">Name of the chapter</label>
          <input id="chapter-name" className="fy-input" value={name} maxLength={150} autoFocus onChange={e => setName(e.target.value)} placeholder="Discussion of Findings" />
          {!chapter && <span className="fy-small fy-muted">It goes after your last chapter.</span>}
        </div>
        {!chapter && removed.length > 0 && (
          <div className="wr-stack wr-gap">
            <p className="fy-small">Or bring back a chapter you deleted:</p>
            {removed.map(r => <button key={r.n} type="button" className="fy-btn fy-btn--line" onClick={() => onRestore(r.n)}>{r.title}</button>)}
          </div>
        )}
        {chapter && !last && <Move up={onUp} down={onDown} />}
        {sure && <p className="fy-note wr-warn">The chapters after it move up a number. What you wrote is kept, and you can bring it back from Add a chapter.</p>}
        <div className="fy-dialog__row">
          {chapter && !last && <button type="button" className="fy-btn fy-btn--quiet" onClick={() => (sure ? onDelete() : setSure(true))}>{sure ? 'Yes, delete it' : 'Delete chapter'}</button>}
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
          <button type="submit" className="fy-btn fy-btn--blue" disabled={!name.trim()}>{chapter ? 'Save' : 'Add chapter'}</button>
        </div>
      </form>
    </Dialog>
  )
}

export function AddSectionDialog({ onSave, onClose }) {
  const [name, setName] = useState('')
  return (
    <Dialog title="Add a section" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (name.trim()) onSave(name.trim()) }}>
        <div className="fy-field">
          <label htmlFor="section-name">Name of the section</label>
          <input id="section-name" className="fy-input" value={name} maxLength={150} autoFocus onChange={e => setName(e.target.value)} placeholder="Theoretical Framework" />
          <span className="fy-small fy-muted">It goes at the end of this chapter, and gets its number by itself.</span>
        </div>
        <div className="fy-dialog__row">
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
          <button type="submit" className="fy-btn fy-btn--blue" disabled={!name.trim()}>Add section</button>
        </div>
      </form>
    </Dialog>
  )
}

export function RemoveSectionDialog({ sections, onRemove, onClose }) {
  const [picked, setPicked] = useState(null)
  return (
    <Dialog title="Delete a section" onClose={onClose}>
      {picked
        ? <p className="fy-note wr-warn">“{picked.title || 'Untitled'}” and the {picked.words.toLocaleString()} {picked.words === 1 ? 'word' : 'words'} under it will be deleted. Undo brings them back.</p>
        : <div className="wr-stack">{sections.map(s => <button key={s.start} type="button" className="fy-btn fy-btn--line" onClick={() => setPicked(s)}>{s.title || 'Untitled'}</button>)}</div>}
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
        {picked && <button type="button" className="fy-btn fy-btn--blue" onClick={() => onRemove(picked)}>Delete section</button>}
      </div>
    </Dialog>
  )
}

// Writing that landed in one chapter goes to the chapters it belongs to. The student checks where each one starts.
export function SplitDialog({ doc, current, nameAt, hasWriting, onSplit, onClose }) {
  const [lines] = useState(() => startLines(doc))
  const [starts, setStarts] = useState(() => suggestStarts(lines, current))
  const targets = [...(current === 1 ? ['front'] : []), ...Array.from({ length: Math.max(0, 5 - current) }, (_, i) => String(current + 1 + i)), 'references', 'appendices']
  const label = what => (what === 'front' ? `${nameAt(current)} itself` : what === 'references' ? 'References' : what === 'appendices' ? 'Appendices' : nameAt(Number(what)))
  const picked = Object.values(starts)
  const twice = new Set(picked).size < picked.length
  const out = twice || !picked.length ? null : splitAt(doc, starts)
  const wordsIn = what => (what === 'front' ? countWords(out.front) : what === 'references' ? countWords({ content: out.references }) : what === 'appendices' ? countWords({ content: out.appendices[0]?.blocks }) : out.chapters.find(c => String(c.number) === what)?.words ?? 0)

  function pick(what, value) {
    const next = { ...starts, [what]: Number(value) }
    if (value === '') delete next[what]
    setStarts(next)
  }

  return (
    <Dialog title="Split into chapters" onClose={onClose}>
      <p>Choose the line where each part starts. That line and everything under it moves there, up to the next part.</p>
      <div className="wr-stack wr-gap">
        {targets.map(what => (
          <div key={what} className="fy-field">
            <label htmlFor={`split-${what}`}>{label(what)} {Number(what) || what === 'front' ? 'starts' : 'start'} at</label>
            <select id={`split-${what}`} className="fy-input" value={starts[what] ?? ''} onChange={e => pick(what, e.target.value)}>
              <option value="">{what === 'front' ? 'At the very top' : 'Not in this chapter'}</option>
              {lines.map(l => <option key={l.index} value={l.index}>{l.text.slice(0, 80)}</option>)}
            </select>
          </div>
        ))}
      </div>
      {twice && <p className="fy-note fy-note--bad wr-gap" role="alert">The same line is chosen twice.</p>}
      {out && (
        <>
          <ul className="wr-found">
            <li><b>Stays in {nameAt(current)}</b><span>{countWords(out.stay).toLocaleString()} words</span></li>
            {out.chapters.some(c => c.key === 'abstract') && <li><b>Abstract</b><span>{out.chapters.find(c => c.key === 'abstract').words.toLocaleString()} words</span></li>}
            {targets.filter(what => what in starts).map(what => <li key={what}><b>{what === 'front' ? 'To the front pages' : label(what)}</b><span>{wordsIn(what).toLocaleString()} words</span></li>)}
          </ul>
          {out.chapters.some(c => hasWriting(c.key === 'abstract' ? 0 : c.number)) && <p className="fy-note wr-warn">Where a chapter already has writing, this goes below it. Nothing there is replaced.</p>}
          {(out.references.length > 0 || out.appendices.length > 0) && <p className="wr-gap">{out.appendices.length ? 'Appendices get their own page here. ' : ''}{out.references.length ? 'References are kept and put back in your whole project download.' : ''}</p>}
          <p className="fy-note wr-gap">Nothing is deleted, the writing only moves. The Undo button can’t move it back, so check the list first.</p>
        </>
      )}
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" disabled={!out} onClick={() => onSplit(out)}>Move the writing</button>
      </div>
    </Dialog>
  )
}

const MAX_BYTES = 30 * 1024 * 1024

export function ImportDialog({ section, docs, onRead, onImport, onClose }) {
  const input = useRef(null)
  const [state, setState] = useState(null) // null | busy
  const [error, setError] = useState(null)
  const [found, setFound] = useState(null)
  const [split, setSplit] = useState(true)

  async function read(file) {
    if (!file) return
    setError(null)
    if (!/\.docx$/i.test(file.name)) { setError('Choose a Word file that ends in .docx. In Word, use Save As and pick Word Document.'); return }
    if (file.size > MAX_BYTES) { setError('That file is over 30 MB, usually because of pictures. Remove them and try again.'); return }
    setState('busy')
    try {
      const out = await onRead(file)
      if (!countWords(out.whole)) throw new Error('empty')
      setFound(out)
      setSplit(out.sections.length > 0)
    } catch {
      setError('We could not read any text in that file. If it opens in Word, save it again as a Word Document and try once more.')
    } finally {
      setState(null)
    }
  }

  const parts = !found ? [] : split ? found.sections : [{ key: section.key, title: '', content: found.whole }]
  const kept = split ? endWords(found?.end) : ''
  const replaced = parts.filter(p => countWords(docs[p.key]?.content) > 0)
  const label = p => (!split ? nameOf(section) : p.key === 'abstract' ? 'Abstract' : chapterLabel(p.number))

  return (
    <Dialog title="Bring in a Word file" onClose={() => onClose(false)}>
      {!found && (
        <>
          <p>One chapter or the whole project. If the file has lines like “Chapter Two”, each chapter goes to its own place.</p>
          <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={e => { read(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="st-drop wr-gap" onClick={() => input.current?.click()} disabled={state === 'busy'} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); read(e.dataTransfer.files?.[0]) }}>
            {state === 'busy' ? <><Spinner size={28} /><b>Reading your file</b></> : <><b>Choose a file</b><span>Word, .docx</span></>}
          </button>
        </>
      )}
      {found && (
        <>
          {found.sections.length > 0 && (
            <div className="fy-choices wr-gap">
              <label className="fy-choice"><input type="radio" name="split" checked={split} onChange={() => setSplit(true)} /><span>Split into chapters</span></label>
              <label className="fy-choice"><input type="radio" name="split" checked={!split} onChange={() => setSplit(false)} /><span>All into {nameOf(section)}</span></label>
            </div>
          )}
          <ul className="wr-found">{parts.map(p => <li key={p.key}><b>{label(p)}</b><span>{countWords(p.content).toLocaleString()} words</span></li>)}</ul>
          {replaced.length > 0 && <p className="fy-note wr-warn">This replaces what you have now in {replaced.map(label).join(', ')}.</p>}
          {split && found.sections.length > 0 && <p className="wr-gap">{kept ? `Your ${kept} come in too. Declaration, certification, dedication, acknowledgements and appendices get their own pages here, and everything goes back into your whole project download. ` : ''}The contents page is made again, so check its page numbers.</p>}
          {found.leftOut > 0 && <p className="fy-note wr-warn">{found.leftOut === 1 ? 'One picture is in a form we can’t read, or was too large, and was' : `${found.leftOut} pictures are in a form we can’t read, or were too large, and were`} left out. Add {found.leftOut === 1 ? 'it' : 'them'} again in Word after you download.</p>}
        </>
      )}
      {error && <p className="fy-note fy-note--bad wr-gap" role="alert">{error}</p>}
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={() => onClose(false)}>Cancel</button>
        {found && <button type="button" className="fy-btn fy-btn--blue" onClick={() => { onImport(parts, split ? found.end : null, split ? found.settings : null); onClose(true) }}>{replaced.length ? 'Replace and import' : 'Import'}</button>}
      </div>
    </Dialog>
  )
}

export function PageDialog({ page, onSave, onClose }) {
  const [draft, setDraft] = useState(page)
  const field = (id, label, options, off) => (
    <div className="fy-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="fy-input" value={draft[id]} disabled={off} onChange={e => setDraft({ ...draft, [id]: typeof options[0][0] === 'number' ? Number(e.target.value) : e.target.value })}>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </div>
  )
  return (
    <Dialog title="Page style" onClose={onClose}>
      <p>Your department’s guide says which to use. It applies to every chapter and to the Word file.</p>
      <div className="wr-page-form">
        {field('font', 'Font', ['Times New Roman', 'Arial', 'Calibri', 'Georgia'].map(f => [f, f]))}
        {field('size', 'Size', [11, 12, 13, 14].map(s => [s, String(s)]))}
        {field('spacing', 'Line spacing', [[1, 'Single'], [1.15, '1.15'], [1.5, '1.5 lines'], [2, 'Double']])}
      </div>
      <p><b>The Word file for your whole project</b></p>
      <div className="wr-page-form">
        {field('abstract', 'Abstract goes', [['after', 'Just before Chapter One'], ['before', 'Before the contents page']])}
        {field('start', 'Page 1 is', draft.abstract === 'before' ? [['chapter', 'Chapter One']] : [['chapter', 'Chapter One'], ['abstract', 'The abstract']], draft.abstract === 'before')}
        {field('number', 'Page numbers', [['centre', 'Bottom centre'], ['right', 'Bottom right'], ['top', 'Top right']])}
      </div>
      <p><b>Margins, in inches</b></p>
      <div className="wr-page-form wr-page-form--two">
        {[['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']].map(([side, name]) => <Fragment key={side}>{field(side, name, [0.75, 1, 1.25, 1.5].map(n => [n, String(n)]))}</Fragment>)}
      </div>
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={() => { onSave(draft); onClose() }}>Save</button>
      </div>
    </Dialog>
  )
}

export function ConflictDialog({ section, mine, theirs, onChoose }) {
  const slides = section.key === 'slides'
  const words = d => (slides ? `${d?.content?.items?.length ?? 0} slides` : `${countWords(d?.content).toLocaleString()} words`)
  return (
    <Dialog title={slides ? 'Your slides were changed on another device' : `${nameOf(section)} was changed on another device`} onClose={() => {}}>
      <p>This device has {words(mine)}. The other one has {words(theirs)}. Nothing has been deleted. Which one do you want?</p>
      <div className="wr-stack">
        {!slides && <button type="button" className="fy-btn fy-btn--blue" onClick={() => onChoose('both')}>Keep both, one after the other</button>}
        <button type="button" className="fy-btn fy-btn--line" onClick={() => onChoose('mine')}>Keep this device’s version</button>
        <button type="button" className="fy-btn fy-btn--line" onClick={() => onChoose('theirs')}>Keep the other version</button>
      </div>
    </Dialog>
  )
}
