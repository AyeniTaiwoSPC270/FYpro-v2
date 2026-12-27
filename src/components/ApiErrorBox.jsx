import { useState, useEffect } from 'react'
import ReportButton from './ReportButton'

export default function ApiErrorBox({ error, onRetry, stepName }) {
  const [retryCount, setRetryCount] = useState(0)

  // Start counting again once the error clears.
  useEffect(() => {
    if (!error) setRetryCount(0)
  }, [error])

  if (!error) return null

  // Trying again before the limit resets only gives the same answer.
  const canRetry = onRetry && !/\b1am\b|limit reached/i.test(error)

  function handleRetry() {
    setRetryCount(c => c + 1)
    onRetry?.()
  }

  return (
    <div className="fy-note fy-note--bad fy-error" role="alert">
      <p>{error}</p>
      {canRetry && <button type="button" className="fy-btn fy-btn--line fy-btn--small" onClick={handleRetry}>Try again</button>}
      {retryCount >= 2 && (
        <ReportButton
          type="error" label="Still not working? Tell us"
          context={{ url: window.location.pathname, ...(stepName && { step_name: stepName }), error_message: error }}
        />
      )}
    </div>
  )
}
