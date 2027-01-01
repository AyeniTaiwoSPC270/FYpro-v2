import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

describe('social accounts', () => {
  it.each(['links/index.html', 'src/components/PublicLayout.jsx', 'src/pages/Contact.jsx', 'public/llms.txt', 'index.html', 'api/_lib/emails.js'])('%s lists TikTok', file => {
    expect(readFileSync(file, 'utf8')).toContain('https://www.tiktok.com/@fyproapp')
  })
})
