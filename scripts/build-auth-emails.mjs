// Writes the sign-up and password emails to supabase/templates/.
import { mkdirSync, writeFileSync } from 'node:fs'
import { authTemplates } from '../api/_lib/emails.js'

mkdirSync('supabase/templates', { recursive: true })
for (const { file, html } of authTemplates()) writeFileSync(`supabase/templates/${file}.html`, `${html}\n`)
