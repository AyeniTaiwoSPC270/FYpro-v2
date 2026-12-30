import { useId } from 'react'
import { METHODS, STAGES, hasChapters } from '../data/stages'

const TOPIC = {
  topic:       ['Your topic so far', 'A rough idea is enough. No topic yet? Type an area that interests you, such as mobile banking.'],
  approved:    ['Your approved topic', 'Type it exactly as it was approved. FYPro will not change it.'],
  writing:     ['Your topic', 'Type it exactly as it is on your title page. FYPro will not change it.'],
  corrections: ['Your topic', 'Type it exactly as it is on your title page. FYPro will not change it.'],
}
const NEXT = {
  approved:    'Next, you plan your chapters.',
  writing:     'Next, you bring in your Word file. The planning steps stay open if you want them.',
  corrections: 'Next, you bring in your Word file, then paste what your supervisor wrote.',
}

/** @param {{ stage: string, topic: string, method: string }} value */
export default function WhereNow({ value, onChange }) {
  const id = useId()
  const { stage, topic, method } = value
  const [label, hint] = TOPIC[stage]
  const change = part => onChange({ ...value, ...part })
  return (
    <>
      <fieldset className="fy-field">
        <legend className="fy-label">Where are you now?</legend>
        <div className="fy-choices fy-choices--stack">
          {STAGES.map(s => (
            <label key={s.key} className="fy-choice">
              <input type="radio" name={`${id}-stage`} checked={stage === s.key} onChange={() => change({ stage: s.key })} />
              <span>{s.name}</span>
            </label>
          ))}
        </div>
        {NEXT[stage] && <span className="fy-small fy-muted">{NEXT[stage]}</span>}
      </fieldset>
      <div className="fy-field">
        <label htmlFor={`${id}-topic`}>{label}{stage === 'topic' && <span className="fy-muted" style={{ fontWeight: 400 }}> (optional)</span>}</label>
        <textarea
          id={`${id}-topic`} className="fy-input" style={{ minHeight: 84 }} maxLength={400}
          placeholder="For example: mobile banking and small traders in Lagos"
          value={topic} onChange={e => change({ topic: e.target.value })}
        />
        <span className="fy-small fy-muted">{hint}</span>
      </div>
      {hasChapters(stage) && (
        <div className="fy-field">
          <label htmlFor={`${id}-method`}>Your method <span className="fy-muted" style={{ fontWeight: 400 }}>(optional)</span></label>
          <select id={`${id}-method`} className="fy-input" value={method} onChange={e => change({ method: e.target.value })}>
            <option value="">I have not chosen one</option>
            {METHODS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      )}
    </>
  )
}
