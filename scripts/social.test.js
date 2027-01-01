import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

describe('social accounts', () => {
  it.each(['links/index.html', 'src/components/PublicLayout.jsx', 'src/pages/Contact.jsx', 'public/llms.txt', 'index.html', 'api/_lib/emails.js'])('%s lists TikTok', file => {
    expect(readFileSync(file, 'utf8')).toContain('https://www.tiktok.com/@fyproapp')
  })
})

describe('links page preview', () => {
  const page = readFileSync('links/index.html', 'utf8')
  it.each(['og:description', 'og:image:alt'])('%s names TikTok', tag => {
    expect(page).toMatch(new RegExp(`property="${tag}" content="[^"]*TikTok`))
  })
  it('asks chat apps to fetch the new picture', () => {
    expect(page).toContain('https://links.fypro.com.ng/share.jpg?v=2')
  })
})
