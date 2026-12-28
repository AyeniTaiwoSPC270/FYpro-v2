import { useEffect, useRef, useState } from 'react'
import Dialog from '../../components/Dialog'
import { countAnswers, EMPTY_FIGURE, figureProblem, MAX_ROWS, MAX_SERIES, parseTable, toNumber } from './chart.js'
import { figureElement } from './drawFigure.js'

const KINDS = [['bar', 'Bars'], ['pie', 'Pie'], ['line', 'Line']]
const SHOWS = [['both', 'Table and chart'], ['chart', 'Chart only'], ['table', 'Table only']]
const BLANK = { label: '', values: [''] }

function Preview({ figure }) {
  const box = useRef(null)
  useEffect(() => { box.current.replaceChildren(figureElement(figure, { width: 420 })) }, [figure])
  return <div className="wr-figure" ref={box} />
}

function Choices({ legend, name, options, value, onPick }) {
  return (
    <fieldset>
      <legend className="fy-label">{legend}</legend>
      <div className="fy-choices">
        {options.map(([id, text]) => <label key={id} className="fy-choice"><input type="radio" name={name} checked={value === id} onChange={() => onPick(id)} /><span>{text}</span></label>)}
      </div>
    </fieldset>
  )
}

export default function FigureDialog({ figure, onSave, onDelete, onClose }) {
  // Numbers stay as typed until they are used, so "12." doesn't jump while typing.
  const [draft, setDraft] = useState(() => (figure
    ? { ...figure, rows: figure.rows.map(r => ({ ...r, values: r.values.map(String) })) }
    : { ...EMPTY_FIGURE, rows: [BLANK, BLANK, BLANK] }))
  const [paste, setPaste] = useState(null) // null | 'table' | 'answers'
  const [text, setText] = useState('')
  const [error, setError] = useState(null)

  const change = next => { setDraft(d => ({ ...d, ...next })); setError(null) }
  const setRow = (i, next) => change({ rows: draft.rows.map((r, n) => (n === i ? { ...r, ...next } : r)) })
  const setValue = (i, s, value) => setRow(i, { values: draft.series.map((_, n) => (n === s ? value : draft.rows[i].values[n] ?? '')) })

  function fill(found) {
    change({
      rows: found.rows.map(r => ({ label: r.label, values: r.values.map(String) })),
      series: found.series ?? found.rows[0].values.map((_, s) => draft.series[s] ?? `Group ${s + 1}`),
      ...(found.first && { first: found.first }),
      // Counted answers add up to everyone asked, so a share of the total means something.
      ...(paste === 'answers' && { percent: true }),
    })
  }
  function read() {
    const found = paste === 'table' ? parseTable(text) : { rows: countAnswers(text) }
    if (!found?.rows.length) { setError(paste === 'table' ? 'We could not find numbers in that. Copy the names and the numbers together.' : 'Paste the answers first, one on each line.'); return }
    if (paste === 'answers' && found.rows.length > MAX_ROWS) { setError(`That has ${found.rows.length} different answers, which is too many for one chart. Copy a question with set choices.`); return }
    fill(found)
    setPaste(null)
    setText('')
  }
  function pasteInto(e) {
    const copied = e.clipboardData.getData('text/plain')
    if (!/[\t\n]/.test(copied.trim())) return
    const found = parseTable(copied)
    if (found) { e.preventDefault(); fill(found) }
  }

  const used = draft.rows.filter(r => r.label.trim() || r.values.some(v => v.trim()))
  const ready = { ...draft, title: draft.title.trim(), rows: used.map(r => ({ label: r.label.trim(), values: draft.series.map((_, s) => toNumber(r.values[s]) ?? 0) })) }
  const notNumber = used.flatMap(r => r.values).find(v => v.trim() && toNumber(v) === null)
  const problem = notNumber !== undefined ? `“${notNumber}” is not a number.` : figureProblem(ready)
  const drawable = notNumber === undefined && (!problem || figureProblem({ ...ready, title: 'x' }) === null)

  return (
    <Dialog title={figure ? 'Edit this chart' : 'Add a chart or table'} onClose={onClose} wide>
      <div className="wr-chart">
        <div className="wr-chart__form">
          <div className="fy-field">
            <label htmlFor="figure-title">What does it show?</label>
            <input id="figure-title" className="fy-input" value={draft.title} maxLength={200} onChange={e => change({ title: e.target.value, caption: undefined })} placeholder="Age of respondents" />
          </div>

          {paste ? (
            <div className="fy-field">
              <label htmlFor="figure-paste">{paste === 'table' ? 'Paste the cells you copied' : 'Paste one question’s answers'}</label>
              <textarea id="figure-paste" className="fy-input" autoFocus value={text} maxLength={200000} onChange={e => { setText(e.target.value); setError(null) }} placeholder={paste === 'table' ? '18-25\t45\n26-35\t60' : 'Agree\nStrongly agree\nAgree'} />
              <p className="wr-chart__note">{paste === 'table' ? 'From Excel, Google Sheets or Word. Include the names and the numbers.' : 'In your Google Forms sheet, copy the column under the question. We count each answer.'}</p>
              <div className="wr-chart__links">
                <button type="button" className="fy-btn fy-btn--blue fy-btn--small" onClick={read}>{paste === 'table' ? 'Use this' : 'Count them'}</button>
                <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={() => { setPaste(null); setError(null) }}>Back</button>
              </div>
            </div>
          ) : (
            <div>
              <p className="fy-label">Your numbers</p>
              <div className="wr-chart__links">
                <button type="button" className="fy-link" onClick={() => setPaste('table')}>Paste from Excel</button>
                <button type="button" className="fy-link" onClick={() => setPaste('answers')}>Count survey answers</button>
              </div>
              <div className="wr-cells" onPaste={pasteInto}>
                <table>
                  <thead>
                    <tr>
                      <th><input aria-label="Name of the first column" value={draft.first} maxLength={80} onChange={e => change({ first: e.target.value })} /></th>
                      {draft.series.map((name, s) => <th key={s}><input aria-label={`Name of column ${s + 2}`} value={name} maxLength={80} onChange={e => change({ series: draft.series.map((n, i) => (i === s ? e.target.value : n)) })} /></th>)}
                      <td />
                    </tr>
                  </thead>
                  <tbody>
                    {draft.rows.map((row, i) => (
                      <tr key={i}>
                        <td><input aria-label={`Row ${i + 1} name`} value={row.label} maxLength={120} onChange={e => setRow(i, { label: e.target.value })} /></td>
                        {draft.series.map((name, s) => <td key={s}><input aria-label={`Row ${i + 1}, ${name}`} inputMode="decimal" value={row.values[s] ?? ''} maxLength={20} onChange={e => setValue(i, s, e.target.value)} /></td>)}
                        <td><button type="button" aria-label={`Remove row ${i + 1}`} disabled={draft.rows.length < 2} onClick={() => change({ rows: draft.rows.filter((_, n) => n !== i) })}>×</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="wr-chart__links">
                {draft.rows.length < MAX_ROWS && <button type="button" className="fy-link" onClick={() => change({ rows: [...draft.rows, BLANK] })}>Add a row</button>}
                {draft.series.length < MAX_SERIES && <button type="button" className="fy-link" onClick={() => change({ series: [...draft.series, `Group ${draft.series.length + 1}`] })}>Compare another group</button>}
                {draft.series.length > 1 && <button type="button" className="fy-link" onClick={() => change({ series: draft.series.slice(0, -1) })}>Remove the last group</button>}
              </div>
            </div>
          )}

          <Choices legend="Show" name="figure-show" options={SHOWS} value={draft.show} onPick={show => change({ show })} />
          {draft.show !== 'table' && <Choices legend="Chart" name="figure-kind" options={KINDS} value={draft.kind} onPick={kind => change({ kind })} />}
          {draft.show !== 'chart' && <label className="wr-check"><input type="checkbox" checked={draft.percent} onChange={e => change({ percent: e.target.checked })} />{draft.series.length > 1 ? 'Add a total row' : 'Add percentages and a total'}</label>}
          {draft.show !== 'chart' && draft.series.length === 1 && <p className="wr-chart__note">Tick this only if each person is counted in one row, as in ages or a single choice.</p>}
        </div>

        <div className="wr-chart__preview" aria-live="polite">
          {drawable ? <Preview figure={ready} /> : <p>{used.length ? problem : 'Your chart appears here as you add numbers.'}</p>}
        </div>
      </div>
      {error && <p className="fy-note fy-note--bad wr-gap" role="alert">{error}</p>}
      <div className="fy-dialog__row">
        {figure && <button type="button" className="fy-btn fy-btn--line" onClick={() => { onDelete(); onClose() }}>Delete</button>}
        <button type="button" className="fy-btn fy-btn--line" onClick={onClose}>Cancel</button>
        <button type="button" className="fy-btn fy-btn--blue" onClick={() => { if (paste) { setError('Finish pasting first, or go back.'); return } if (problem) { setError(problem); return } onSave(ready); onClose() }}>{figure ? 'Save' : 'Add to my chapter'}</button>
      </div>
    </Dialog>
  )
}
