import CertificateUnlock from '../../components/defense/CertificateUnlock'
import { PANEL, examinerIndex, scoreBand } from '../../data/defence'

export default function DefenceResults({ data, topic, sessionId }) {
  const score = data.panel_score ?? 0
  const band = scoreBand(score)
  return (
    <>
      <div className={`st-lead st-lead--${band.tone} dr-score`}>
        <p className="dr-score__num">{score}<small>/10</small></p>
        <div>
          <h1>{band.label}</h1>
          <p>{data.panel_verdict}</p>
          {data.ended_early && <p>The panel stopped after three weak answers. Work on the points below, then try again.</p>}
        </div>
      </div>

      <CertificateUnlock score={score} defenseSessionId={sessionId} topic={topic} />

      <section className="st-card">
        <h2>Work on these</h2>
        <ul className="st-list">{(data.gaps || []).map((gap, i) => <li key={i}>{gap}</li>)}</ul>
        {data.final_advice && <p className="fy-note" style={{ marginTop: 18 }}>{data.final_advice}</p>}
      </section>

      {data.strengths?.length > 0 && (
        <section className="st-card">
          <h2>What you did well</h2>
          <ul className="st-list">{data.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </section>
      )}

      {data.verdicts?.length > 0 && (
        <section className="st-card">
          <h2>What each examiner said</h2>
          <ul className="st-rows">
            {data.verdicts.map((v, i) => (
              <li key={i}><b>{PANEL[examinerIndex(v.examiner)].name}, {v.overall_score ?? '?'}/10</b><p>{v.verdict}</p></li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
