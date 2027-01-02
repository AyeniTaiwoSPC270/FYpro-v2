import { Empty, Failed, Meter, Section, Table, Waiting } from '../parts'
import { featureName } from '../format'

// Scores run from -1 (all bad) to 1 (all good).
const tone = (score) => (score > 0.3 ? 'good' : score > -0.3 ? 'warn' : 'bad')

export default function FeatureFeedbackWidget({ data, loading, error, onRetry }) {
  return (
    <Section title="Feedback on each feature" note="Last 30 days. A score of 1 means everyone liked it, and -1 means nobody did.">
      {loading ? <Waiting rows={4} />
        : error ? <Failed what="Feedback" error={error} onRetry={onRetry} />
        : !data?.length ? <Empty>No feedback yet</Empty>
        : (
          <Table head={['Feature', 'Good', 'Bad', 'Score', 'Total'].map((h) => <th key={h}>{h}</th>)}>
            {data.map((row) => (
              <tr key={row.feature}>
                <td className="is-main">{featureName(row.feature)}</td>
                <td>{row.up}</td>
                <td>{row.down}</td>
                <td>
                  {row.score == null ? 'No score' : (
                    <span className="adm-score"><Meter pct={((row.score + 1) / 2) * 100} tone={tone(row.score)} />{row.score.toFixed(2)}</span>
                  )}
                </td>
                <td>{row.total}</td>
              </tr>
            ))}
          </Table>
        )}
    </Section>
  )
}
