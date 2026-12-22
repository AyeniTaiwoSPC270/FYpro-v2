import ApiErrorBox from './ApiErrorBox'

// Shown in place of a redirect or blank shell when a page can't load because a
// required fetch (project state, entitlements, project mode) failed — never guess
// a destination or render an empty page on a network blip.
export default function FullPageLoadError({ message = 'Your project did not load. Check your connection and try again.', onRetry, stepName }) {
  return (
    <main className="fy-page fy-auth">
      <div style={{ width: '100%', maxWidth: 440 }}><ApiErrorBox error={message} onRetry={onRetry} stepName={stepName} /></div>
    </main>
  )
}
