import { WRONG_LINE } from './server/claude.js'
import { expect, logIn, PASSWORD, test, TOPIC } from './helpers.js'

const filler = Array.from({ length: 12 }, (_, i) => `Trader number ${i + 1} keeps money in a phone wallet and says why in one short sentence here.`).join(' ')
const page1 = page => page.getByRole('textbox', { name: /chapter text/ })
const kept = (server, project) => server('sql', { sql: "SELECT content::text AS text FROM workspace_documents WHERE project_id = $1 AND section_key = 'chapter-1'", values: [project] })

async function write(page, server, project, words) {
  await page1(page).fill(words)
  await expect(async () => expect((await kept(server, project))[0]?.text ?? '').toContain(words.slice(-60))).toPass()
}
// On a phone the panels open from the bar at the foot of the page.
const openPanel = (page, name) => page.getByRole('group', { name: 'Help' }).getByRole('button', { name }).click()

test('what a student writes is still there on another device', async ({ page, server, student, browser }) => {
  const { email, project } = await student({ topic: TOPIC, onto: '/write' })
  await write(page, server, project, 'Market traders in Mushin save in small amounts.')

  const other = await (await browser.newContext()).newPage()
  await logIn(other, email, PASSWORD, '/write')
  await expect(page1(other)).toContainText('Market traders in Mushin save in small amounts.')
})

test('the AI Supervisor marks a mistake, and the chapter is ready once it is fixed', async ({ page, server, student }) => {
  const { project } = await student({ topic: TOPIC, onto: '/write' })
  await write(page, server, project, `${filler} ${WRONG_LINE}`)
  await openPanel(page, 'Supervisor')
  await page.getByRole('button', { name: 'Check this chapter' }).click()
  await expect(page.getByRole('heading', { name: '1 to fix' })).toBeVisible()
  await expect(page.getByText('You cannot choose 120 traders out of 90.')).toBeVisible()

  await openPanel(page, 'Supervisor') // closes it
  await write(page, server, project, `${filler} The sample of 90 traders was drawn from a population of 120 traders.`)
  await openPanel(page, 'Supervisor')
  await page.getByRole('button', { name: /Check (it|this chapter) again/ }).click()
  await expect(page.getByRole('heading', { name: 'Ready' })).toBeVisible()
})

test('a free student who has used every check is told, and the server refuses one more', async ({ page, server, student }) => {
  const { id, project } = await student({ topic: TOPIC, onto: '/write' })
  await server('sql', { sql: "UPDATE user_entitlements SET run_counts = '{\"chapter_check\": 3}' WHERE user_id = $1", values: [id] })
  await page.reload()
  await write(page, server, project, filler)
  await openPanel(page, 'Supervisor')
  await expect(page.getByRole('button', { name: 'Check this chapter' })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Help with this chapter' }).getByText(/Student Plan/).first()).toBeVisible()

  const reply = await page.evaluate(async text => {
    const { access_token } = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /auth-token$/.test(k))))
    const refused = await fetch('/api/ai?action=workspace', { method: 'POST', headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'review', section: 'chapter-1', title: 'Introduction', text, others: [], student: { topic: 'Savings', department: 'Economics', faculty: 'Social Sciences', level: '400' }, plan: {}, known: [], references: [] }) })
    return { status: refused.status, body: await refused.json() }
  }, filler)
  expect(reply).toMatchObject({ status: 429 })
})
