import { useEffect, useRef, useState } from 'react'
import Dialog from '../../components/Dialog'
import { toMathML } from './equation.js'

/**
 * The words under a picture or above a table. FYPro adds "Figure 4.1" or "Table 4.2" in front.
 * For a new picture, `src` shows what was picked.
 */
export function CaptionDialog({ kind, src, value, onSave, onRemove, onClose }) {
  const [text, setText] = useState(value ?? '')
  return (
    <Dialog title={src ? 'Add this picture' : `${kind} caption`} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onSave(text.trim()) }}>
        {src && <img className="wr-preview" src={src} alt="" />}
        <div className="fy-field">
          <label htmlFor="wr-caption">What does it show?</label>
          <input id="wr-caption" className="fy-input" maxLength={200} value={text} onChange={e => setText(e.target.value)} placeholder={kind === 'Table' ? 'Hardness of the samples' : 'The test rig in the laboratory'} />
          <p className="wr-hint">FYPro numbers it and lists it at the front of your Word file.</p>
        </div>
        <div className="fy-dialog__row">
          {onRemove && <button type="button" className="fy-btn fy-btn--line" onClick={onRemove}>{kind === 'Table' ? 'Remove caption' : 'Delete picture'}</button>}
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
          <button type="submit" className="fy-btn fy-btn--blue">{src ? 'Add it' : 'Save'}</button>
        </div>
      </form>
    </Dialog>
  )
}

const MATH = 'http://www.w3.org/1998/Math/MathML'
function element([tag, inside]) {
  const node = document.createElementNS(MATH, tag)
  if (typeof inside === 'string') node.textContent = inside
  else node.append(...inside.map(element))
  return node
}

export function EquationDialog({ onSave, onClose }) {
  const [text, setText] = useState('')
  const preview = useRef(null)
  useEffect(() => { preview.current?.replaceChildren(element(toMathML(text))) }, [text])
  return (
    <Dialog title="Add an equation" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (text.trim()) onSave(text.trim()) }}>
        <div className="fy-field">
          <label htmlFor="wr-equation">Type it on one line</label>
          <input id="wr-equation" className="fy-input" maxLength={300} value={text} onChange={e => setText(e.target.value)} placeholder="sigma = F / A" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <p className="wr-hint">/ for a fraction, ^ for a power, _ for a small letter below, sqrt( ) for a root, and names like sigma, mu, sum.</p>
        </div>
        <div className="wr-math" ref={preview} aria-live="polite" />
        <div className="fy-dialog__row">
          <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
          <button type="submit" className="fy-btn fy-btn--blue" disabled={!text.trim()}>Add it</button>
        </div>
      </form>
    </Dialog>
  )
}
