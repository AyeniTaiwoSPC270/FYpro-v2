import { PORT } from './settings.js'

// Everything our server tried to reach that the tests don't pretend to be. Usually a new outside service or a new AI prompt.
export default async function finish() {
  const { unexpected } = await (await fetch(`http://localhost:${PORT}/__test/outbox`)).json()
  if (unexpected.length) throw new Error(`Our server asked for something the tests don't know (add it to e2e/server):\n${[...new Set(unexpected)].join('\n')}`)
}
