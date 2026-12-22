import { guideFor, guidePart } from '../guides/guideFor'

// Opens in a new tab so the student doesn't lose their place.
function GuideLink({ section, student }) {
  const slug = guideFor(student)
  const part = guidePart(section.title)
  return (
    <a className="fy-link fy-small wr-guide" href={slug ? `/guides/${slug}${part ? `#${part}` : ''}` : '/guides'} target="_blank" rel="noopener">
      {slug && part ? 'Read the guide to this chapter' : 'Read the project guides'}
    </a>
  )
}

// What the earlier steps decided, next to the chapter it is about.
export default function PlanPanel({ section, method, themes, hasPlan, student, onOpenStep }) {
  if (!hasPlan) {
    return (
      <div className="wr-panel">
        <h2>No plan yet</h2>
        <p>The Chapter Architect works out what goes in each chapter for your topic. You can write without it.</p>
        <button type="button" className="fy-btn fy-btn--blue fy-btn--wide" onClick={() => onOpenStep(1)}>Plan my chapters</button>
        <GuideLink section={section} student={student} />
      </div>
    )
  }
  const isMethod = /method/i.test(section.title)
  const isLiterature = /literature|theor/i.test(section.title)
  return (
    <div className="wr-panel">
      <h2>{section.key === 'abstract' ? 'Your abstract' : 'Plan for this chapter'}</h2>
      {section.key === 'abstract' && <p>Write this last. One paragraph: the problem, what you set out to do, how you did it, what you found and what you recommend.</p>}
      {section.question && <><h3>The question it answers</h3><p>{section.question}</p></>}
      {section.points.length > 0 && <><h3>What goes in it</h3><ul className="st-list">{section.points.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
      {isMethod && method?.chosen && <><h3>Your method</h3><p>{method.chosen}{method.watchOut ? `. Be ready for this: ${method.watchOut}` : ''}</p></>}
      {isLiterature && themes?.length > 0 && <><h3>Themes to cover</h3><ul className="st-list">{themes.map(t => <li key={t}>{t}</li>)}</ul></>}
      <button type="button" className="fy-link fy-small" onClick={() => onOpenStep(isMethod ? 2 : 1)}>{isMethod ? 'Open my method' : 'Change the plan'}</button>
      <GuideLink section={section} student={student} />
    </div>
  )
}
