// Opens a nightly backup.
//   node --env-file=.env.local scripts/open-backup.mjs 2027-01-02 /somewhere/private
// The first word can also be a file you downloaded from Cloudflare. It needs the BACKUP_ settings from .env.example.
// It writes restore.sql, which puts back rows that are gone and leaves the rest alone, accounts.json and everything.json.
// They hold students' work and emails: keep them out of this folder and delete them after.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, relative, resolve, isAbsolute } from 'path';
import { asSql, unlock } from '../api/_lib/backup.js';

const [from, folder] = process.argv.slice(2);
const { BACKUP_PASSWORD, BACKUP_CF_ACCOUNT, BACKUP_CF_STORE, BACKUP_CF_TOKEN } = process.env;
if (!from || !folder || !BACKUP_PASSWORD) {
  console.error('Use: node --env-file=.env.local scripts/open-backup.mjs <date or file> <folder>');
  process.exit(1);
}
const inside = relative(resolve(import.meta.dirname, '..'), resolve(folder));
if (!inside.startsWith('..') && !isAbsolute(inside)) {
  console.error('Pick a folder outside the project, so students’ work is never committed.');
  process.exit(1);
}

async function download(date) {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${BACKUP_CF_ACCOUNT}/storage/kv/namespaces/${BACKUP_CF_STORE}/values/${date}`,
    { headers: { Authorization: `Bearer ${BACKUP_CF_TOKEN}` } });
  if (!res.ok) throw new Error(`No backup for ${date} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

const backup = unlock(existsSync(from) ? readFileSync(from) : await download(from), BACKUP_PASSWORD);
mkdirSync(folder, { recursive: true, mode: 0o700 });
const save = (name, text) => writeFileSync(join(folder, name), text, { mode: 0o600 });
save('restore.sql', asSql(backup.tables));
save('accounts.json', JSON.stringify(backup.accounts, null, 2));
save('everything.json', JSON.stringify(backup, null, 2));

console.log(`Backup from ${backup.madeAt}, ${backup.accounts.length} accounts`);
for (const [name, rows] of Object.entries(backup.tables)) console.log(`${String(rows.length).padStart(6)}  ${name}`);
