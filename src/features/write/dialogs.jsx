import { useRef, useState } from 'react'
import Dialog from '../../components/Dialog'
import Spinner from '../../components/Spinner'
import { chapterLabel, countWords } from './doc.js'
import { endWords } from './endMatter.js'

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

export function DownloadDialog({ section, sections, warnings, kept, onDownload, onClose }) {
  const [what, setWhat] = useState('chapter')
  const [state, setState] = useState(null) // null | 'busy' | 'failed'
  const list = what === 'chapter' ? sections.filter(s => s.key === section.key) : sections
  const notes = list.flatMap(s => warnings[s.key] ?? [])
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
      {what === 'all' && <p>With a title page, a table of contents and your references.{kept && ` The ${kept} from your Word file go back in.`} You also get certification, dedication and acknowledgements pages to fill in{kept && ', unless your file already had them'}. Word may ask to update the contents page when it opens. Choose Yes.</p>}
      {notes.length > 0 && <div className="fy-note wr-warn"><b>Still to do</b><ul>{notes.map(n => <li key={n}>{n}</li>)}</ul></div>}
      {state === 'failed' && <p className="fy-note fy-note--bad" role="alert">The file could not be made. Your writing is safe. Check your connection and try again.</p>}
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={go} disabled={state === 'busy'}>{state === 'busy' ? 'Making the file…' : 'Download'}</button>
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
  const label = key => (key === 'abstract' ? 'Abstract' : chapterLabel(Number(key.slice(8))))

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
          <ul className="wr-found">{parts.map(p => <li key={p.key}><b>{label(p.key)}</b><span>{countWords(p.content).toLocaleString()} words</span></li>)}</ul>
          {replaced.length > 0 && <p className="fy-note wr-warn">This replaces what you have now in {replaced.map(p => label(p.key)).join(', ')}.</p>}
          {split && found.sections.length > 0 && <p className="wr-gap">{kept ? `Your ${kept} come in too. You won’t see them in the editor, but they go back in when you download the whole project. ` : ''}The contents page is made again, so check its page numbers.</p>}
          {found.leftOut > 0 && <p className="fy-note wr-warn">{found.leftOut === 1 ? 'One picture is in a form we can’t read, or was too large, and was' : `${found.leftOut} pictures are in a form we can’t read, or were too large, and were`} left out. Add {found.leftOut === 1 ? 'it' : 'them'} again in Word after you download.</p>}
        </>
      )}
      {error && <p className="fy-note fy-note--bad wr-gap" role="alert">{error}</p>}
      <div className="fy-dialog__row">
        <button type="button" className="fy-btn fy-btn--line" onClick={() => onClose(false)}>Cancel</button>
        {found && <button type="button" className="fy-btn fy-btn--blue" onClick={() => { onImport(parts, split ? found.end : null); onClose(true) }}>{replaced.length ? 'Replace and import' : 'Import'}</button>}
      </div>
    </Dialog>
  )
}

export function PageDialog({ page, onSave, onClose }) {
  const [draft, setDraft] = useState(page)
  const field = (id, label, options) => (
    <div className="fy-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="fy-input" value={draft[id]} onChange={e => setDraft({ ...draft, [id]: id === 'font' ? e.target.value : Number(e.target.value) })}>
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
