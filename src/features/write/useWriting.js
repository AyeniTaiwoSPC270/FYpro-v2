import { useEffect, useState, useSyncExternalStore } from 'react'
import { WritingStore } from './store.js'
import { documentsDb } from './db.js'

const WAITING = { docs: {}, revs: {}, conflicts: {}, status: 'saved', ready: false }
const nothing = () => () => {}

/** One project's documents, kept saved. Null store until the project and student are known. */
export function useWriting(projectId, userId) {
  const [store, setStore] = useState(null)

  useEffect(() => {
    if (!projectId || !userId) return
    const next = new WritingStore({ db: documentsDb(projectId, userId), storage: localStorage, prefix: `fypro_write:${userId}:${projectId}` })
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the store is an outside resource with its own lifetime
    setStore(next)
    next.load()
    const save = () => { next.flush() }
    const hide = () => { if (document.visibilityState === 'hidden') save() }
    const warn = e => { if (next.status() === 'unsafe') e.preventDefault() }
    window.addEventListener('online', save)
    window.addEventListener('pagehide', save)
    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('online', save)
      window.removeEventListener('pagehide', save)
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', hide)
      // The editor hands over its last words as it unmounts, which can be just after this.
      setTimeout(async () => { await next.flush(); await next.flush(); next.close() })
    }
  }, [projectId, userId])

  const snapshot = useSyncExternalStore(store?.subscribe ?? nothing, () => store?.getSnapshot() ?? WAITING)
  return { store, ...snapshot }
}
