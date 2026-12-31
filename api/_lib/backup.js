// A copy of the database every night, kept away from Supabase in Cloudflare KV.
// It is locked with BACKUP_PASSWORD before it leaves, and each copy deletes itself.
// To open one: scripts/open-backup.mjs

import crypto from 'crypto';
import { gzipSync, gunzipSync } from 'zlib';
import { supabaseAdmin } from './supabase-admin.js';

const DAYS_KEPT = 28; // The privacy page promises 30 at most
const PAGE = 500;
// Logs. Nothing a student made is in these.
const LEFT_OUT = new Set(['ai_call_log', 'auth_attempts', 'dead_letter_queue', 'response_times', 'system_logs']);
const MUST_HAVE = ['users', 'projects'];

const keyFrom = (password, salt) => crypto.scryptSync(password, salt, 32);

/** @param {object} content @param {string} password */
export function lock(content, password) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFrom(password, salt), iv);
  const body = Buffer.concat([cipher.update(gzipSync(JSON.stringify(content))), cipher.final()]);
  return Buffer.concat([salt, iv, cipher.getAuthTag(), body]);
}

/** @param {Buffer} file @param {string} password */
export function unlock(file, password) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFrom(password, file.subarray(0, 16)), file.subarray(16, 28));
  decipher.setAuthTag(file.subarray(28, 44));
  return JSON.parse(gunzipSync(Buffer.concat([decipher.update(file.subarray(44)), decipher.final()])).toString());
}

// Asks the database what tables it has, so a new one is never forgotten. Returns name and primary key.
async function listTables() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Couldn't get the list of tables (${res.status})`);
  const { definitions = {} } = await res.json();
  if (MUST_HAVE.some(t => !definitions[t])) throw new Error('The list of tables is not complete');
  return Object.entries(definitions)
    .filter(([name]) => !LEFT_OUT.has(name))
    .map(([name, d]) => ({ name, key: Object.keys(d.properties ?? {}).filter(c => d.properties[c].description?.includes('<pk/>')) }));
}

async function readTable({ name, key }) {
  const all = [];
  for (;;) {
    let query = supabaseAdmin.from(name).select('*', { count: 'exact' });
    for (const column of key) query = query.order(column);
    const { data, count, error } = await query.range(all.length, all.length + PAGE - 1);
    if (error) throw new Error(`${name}: ${error.message}`);
    all.push(...data);
    if (all.length >= count) return all;
    if (data.length === 0) throw new Error(`${name}: got ${all.length} of ${count} rows`);
  }
}

async function readAccounts() {
  const all = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000, page });
    if (error) throw new Error(`accounts: ${error.message}`);
    all.push(...data.users);
    if (data.users.length < 1000) return all;
  }
}

/** Throws when anything is missing, so half a backup is never mistaken for a whole one. */
export async function runBackup(now = new Date()) {
  const { BACKUP_PASSWORD: password, BACKUP_CF_ACCOUNT: account, BACKUP_CF_STORE: store, BACKUP_CF_TOKEN: token } = process.env;
  if (!password || !account || !store || !token) return { saved: false, reason: 'not set up' };
  if (password.length < 16) throw new Error('BACKUP_PASSWORD needs at least 16 characters');

  const tables = {};
  for (const table of await listTables()) tables[table.name] = await readTable(table);
  const file = lock({ madeAt: now.toISOString(), tables, accounts: await readAccounts() }, password);

  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${store}/values/${now.toISOString().slice(0, 10)}?expiration_ttl=${DAYS_KEPT * 86400}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
    body: file,
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`The store refused the backup (${res.status})`);
  return { saved: true, rows: Object.values(tables).reduce((n, t) => n + t.length, 0), megabytes: Math.round(file.length / 1e5) / 10 };
}

/** SQL that puts back rows that are gone. Rows that are still there are left as they are. */
export function asSql(tables) {
  const parts = Object.entries(tables).filter(([, list]) => list.length > 0).map(([name, list]) =>
    `INSERT INTO public."${name}" SELECT * FROM json_populate_recordset(null::public."${name}", '${JSON.stringify(list).replace(/'/g, "''")}') ON CONFLICT DO NOTHING;`);
  return ['BEGIN;', "SET LOCAL session_replication_role = replica; -- tables can go in any order", ...parts, 'COMMIT;', ''].join('\n');
}
