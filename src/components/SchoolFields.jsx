import { useState } from 'react'
import { UNIVERSITIES, getFaculties, getDepartments } from '../data/universities'

const LEVELS = ['400', '500', 'HND 2']
const OTHER = 'other'

// One list plus "not on the list": shows a text box when the school, faculty
// or department is missing, so nobody gets stuck at sign-up.
function PickOrType({ id, label, options, value, onChange, disabled }) {
  const [typing, setTyping] = useState(value !== '' && !options.includes(value))
  if (typing || options.length === 0) {
    return (
      <div className="fy-field">
        <label htmlFor={id}>{label}</label>
        <input id={id} className="fy-input" type="text" maxLength={120} disabled={disabled} required value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    )
  }
  return (
    <div className="fy-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id} className="fy-input" disabled={disabled} required value={value}
        onChange={(e) => {
          if (e.target.value === OTHER) { setTyping(true); onChange('') } else onChange(e.target.value)
        }}
      >
        <option value="">Choose…</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Not on this list</option>
      </select>
    </div>
  )
}

// School, faculty, department and level. `value` holds all four; `onChange` gets the new set.
export default function SchoolFields({ value, onChange }) {
  const { university, faculty, department, level } = value
  return (
    <>
      <PickOrType
        id="school-university" label="School" options={Object.keys(UNIVERSITIES)} value={university}
        onChange={(v) => onChange({ ...value, university: v, faculty: '', department: '' })}
      />
      <PickOrType
        key={`f-${getFaculties(university).length ? university : ''}`} id="school-faculty" label="Faculty" options={getFaculties(university)} value={faculty}
        disabled={!university.trim()} onChange={(v) => onChange({ ...value, faculty: v, department: '' })}
      />
      <PickOrType
        key={`d-${university}-${getFaculties(university).includes(faculty) ? faculty : ''}`}
        id="school-department" label="Department" options={getDepartments(university, faculty)} value={department}
        disabled={!faculty.trim()} onChange={(v) => onChange({ ...value, department: v })}
      />
      <fieldset>
        <legend className="fy-label">Level</legend>
        <div className="fy-choices">
          {(!level || LEVELS.includes(level) ? LEVELS : [level, ...LEVELS]).map(l => (
            <label key={l} className="fy-choice">
              <input type="radio" name="level" value={l} checked={level === l} onChange={() => onChange({ ...value, level: l })} />
              <span>{l}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  )
}
