import { randomUUID } from 'node:crypto'
import { ADMIN_EMAIL, LOGIN_CODE } from './settings.js'
import { expect, logIn, PASSWORD, test, TOPIC } from './helpers.js'

test('one student cannot read, change or fake another student’s things', async ({ page, server, student }) => {
  const other = randomUUID()
  await server('sql', { sql: "INSERT INTO auth.users (id, email, password, email_confirmed_at) VALUES ($1, $2, 'x', now())", values: [other, `${other}@example.com`] })
  const [{ id: theirs }] = await server('sql', { sql: "INSERT INTO projects (user_id, title, status) VALUES ($1, 'Their secret topic', 'active') RETURNING id", values: [other] })
  await server('sql', { sql: "INSERT INTO workspace_documents (project_id, user_id, section_key, content) VALUES ($1, $2, 'chapter-1', '{\"type\":\"doc\"}')", values: [theirs, other] })
  const { id } = await student({ topic: TOPIC })

  // The same requests the page sends, but written by hand by someone up to no good.
  const ask = (method, path, body) => page.evaluate(async ([m, p, b]) => {
    const key = Object.keys(localStorage).find(k => /auth-token$/.test(k))
    const { access_token } = JSON.parse(localStorage.getItem(key))
    const reply = await fetch(`/rest/v1/${p}`, { method: m, body: b && JSON.stringify(b), headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json', prefer: 'return=representation' } })
    return { status: reply.status, body: await reply.json().catch(() => null) }
  }, [method, path, body])

  expect((await ask('GET', 'projects?select=id')).body).toHaveLength(1) // their own, so an empty answer below means "not allowed"
  for (const table of ['projects', 'workspace_documents', 'user_entitlements', 'users']) {
    expect((await ask('GET', `${table}?${table === 'users' ? 'id' : 'user_id'}=eq.${other}`)).body, table).toEqual([])
  }
  await ask('PATCH', `projects?id=eq.${theirs}`, { title: 'Mine now' })
  await ask('DELETE', `projects?id=eq.${theirs}`)
  await ask('PATCH', `user_entitlements?user_id=eq.${id}`, { paid_features: ['defense_pack'] })
  await ask('PATCH', `users?id=eq.${id}`, { role: 'admin' })
  await ask('POST', 'payments', { user_id: id, paystack_reference: 'made-up', amount_kobo: 350000, tier: 'defense_pack', status: 'success' })
  await ask('POST', 'defense_certificates', { user_id: id, certificate_number: 'FYP-2026-FAKE01', score: 10 })

  expect(await server('sql', { sql: 'SELECT title FROM projects WHERE id = $1', values: [theirs] })).toEqual([{ title: 'Their secret topic' }])
  expect(await server('sql', { sql: 'SELECT u.role, e.paid_features AS plan FROM users u JOIN user_entitlements e ON e.user_id = u.id WHERE u.id = $1', values: [id] })).toEqual([{ role: 'student', plan: [] }])
  expect(await server('sql', { sql: 'SELECT (SELECT count(*)::int FROM payments WHERE user_id = $1) AS payments, (SELECT count(*)::int FROM defense_certificates WHERE user_id = $1) AS certificates', values: [id] })).toEqual([{ payments: 0, certificates: 0 }])
})

test('the admin page opens for the owner only', async ({ page, server, student }) => {
  await student()
  await page.goto('/admin/health')
  await expect(page).not.toHaveURL(/admin/)
  const refused = await page.evaluate(async () => {
    const key = Object.keys(localStorage).find(k => /auth-token$/.test(k))
    return (await fetch('/api/admin?action=data-tab', { headers: { authorization: `Bearer ${JSON.parse(localStorage.getItem(key)).access_token}` } })).status
  })
  expect([401, 403]).toContain(refused)

  await page.evaluate(() => localStorage.clear())
  await server('sql', { sql: "INSERT INTO auth.users (email, password, email_confirmed_at, raw_user_meta_data) VALUES ($1, crypt($2, gen_salt('bf', 4)), now(), '{\"onboarding_completed\": true}')", values: [ADMIN_EMAIL, PASSWORD] })
  await logIn(page, ADMIN_EMAIL, PASSWORD, '/admin/health')
  // The owner may be asked for a code from an authenticator app first.
  const section = page.getByLabel('Admin section', { exact: true }), code = page.getByLabel('6-number code')
  await expect(section.or(code)).toBeVisible()
  if (await code.isVisible()) {
    await code.fill(LOGIN_CODE)
    await page.getByRole('button', { name: 'Open the admin page' }).click()
  }
  await section.selectOption({ label: 'Students' })
  await expect(page.getByLabel('Search students by email')).toBeVisible()
})
