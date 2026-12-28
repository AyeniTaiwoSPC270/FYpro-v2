// The defence in progress, kept on this device so a refresh or a closed tab doesn't lose it. The server's seal travels
// with the conversation, so an edited copy is refused. It is not cleared by an expired session, or signing in again would
// lose it. Signing out on purpose clears it.
const KEY = 'fypro_defence_room'
const KEPT_FOR = 24 * 60 * 60 * 1000

export function saveRoom(userId, projectId, room) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...room, userId, projectId, at: Date.now() })) } catch { /* private window */ }
}

/** The unfinished defence for this student and project, or null. */
export function readRoom(userId, projectId) {
  try {
    const room = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!room?.talk || !userId || room.userId !== userId || room.projectId !== projectId) return null
    return Date.now() - room.at < KEPT_FOR ? room : null
  } catch { return null }
}

export function clearRoom() {
  try { localStorage.removeItem(KEY) } catch { /* private window */ }
}
