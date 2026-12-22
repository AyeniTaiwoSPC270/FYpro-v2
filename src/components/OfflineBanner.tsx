// Offline indicator — shown at the top of the app when connectivity is lost.
// Does NOT block the UI. Students in Nigerian universities lose connectivity routinely.
// isOfflineMode = true means the app loaded from the offline snapshot (Supabase unreachable).

import { useEffect, useState } from 'react'
import { onStatusChange, getStatus, drain } from '../lib/sync-queue'

interface Props {
  isOfflineMode?: boolean
}

export default function OfflineBanner({ isOfflineMode = false }: Props) {
  const [status, setStatus] = useState(getStatus())

  useEffect(() => {
    const unsub = onStatusChange(setStatus)
    return unsub
  }, [])

  const isVisible = isOfflineMode || status !== 'online'
  if (!isVisible) return null

  const text = isOfflineMode
    ? 'You are offline. This is your last saved project.'
    : status === 'reconnecting' ? 'Saving your changes…' : 'You are offline. Your changes will save when you are back.'
  return (
    <div className="fy-offline" role="status">
      <span>{text}</span>
      {!isOfflineMode && status === 'offline' && <button type="button" className="fy-link" onClick={() => drain()}>Try now</button>}
    </div>
  )
}
