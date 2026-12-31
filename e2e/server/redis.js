// Stands in for Upstash. Only the commands our code uses. An unknown one is an error, not a silent "OK".
import { Buffer } from 'node:buffer'

export function openRedis() {
  const held = new Map() // key → { value, until }
  const read = key => {
    const item = held.get(key)
    if (item?.until <= Date.now()) { held.delete(key); return null }
    return item?.value ?? null
  }
  const write = (key, value, until = held.get(key)?.until) => held.set(key, { value, until })
  const add = (key, by) => { const next = Number(read(key) ?? 0) + Number(by); write(key, String(next)); return next }

  function run([command, ...args]) {
    const [key] = args
    switch (String(command).toUpperCase()) {
      case 'GET': return read(key)
      case 'GETDEL': { const value = read(key); held.delete(key); return value }
      case 'SET': {
        const options = args.slice(2).map(String)
        const after = word => { const i = options.findIndex(o => o.toUpperCase() === word); return i < 0 ? null : options[i + 1] }
        if (options.some(o => o.toUpperCase() === 'NX') && read(key) !== null) return null
        write(key, String(args[1]), after('EX') ? Date.now() + after('EX') * 1000 : undefined)
        return 'OK'
      }
      case 'INCR': return add(key, 1)
      case 'DECR': return add(key, -1)
      case 'INCRBYFLOAT': return String(add(key, args[1]))
      case 'EXPIRE': if (read(key) === null) return 0; write(key, held.get(key).value, Date.now() + args[1] * 1000); return 1
      case 'DEL': return args.filter(k => held.delete(k)).length
      case 'KEYS': { const like = new RegExp(`^${key.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`); return [...held.keys()].filter(k => like.test(k) && read(k) !== null) }
      case 'SADD': { const set = new Set(read(key) ?? []); const before = set.size; args.slice(1).forEach(v => set.add(String(v))); write(key, [...set]); return set.size - before }
      case 'SCARD': return (read(key) ?? []).length
      case 'EVALSHA': throw new Error('NOSCRIPT No matching script. Please use EVAL.')
      case 'EVAL': return script(args)
      default: throw new Error(`The pretend Redis does not know ${command}`)
    }
  }

  // The rate limiter sends small programs. Two kinds of limit are used, each with "count this" and "what is left".
  function script([source, count, ...rest]) {
    const keys = rest.slice(0, Number(count)), args = rest.slice(Number(count))
    if (source.includes('previousKey')) {
      const [tokens, now, window, by] = args.map(Number)
      const before = Math.floor((1 - (now % window) / window) * Number(read(keys[1]) ?? 0))
      const used = before + Number(read(keys[0]) ?? 0)
      if (used >= tokens) return [-1, tokens]
      return [tokens - (before + add(keys[0], by)), tokens]
    }
    const tokens = Number(args[0])
    if (!source.includes('INCRBY')) return [tokens - Number(read(keys[0]) ?? 0), tokens]
    return [add(keys[0], args[2]), tokens]
  }

  const encode = value => (typeof value === 'string' && value !== 'OK' ? Buffer.from(value).toString('base64') : Array.isArray(value) ? value.map(encode) : value)
  return function answer(url, { method = 'GET', headers, body }) {
    const wrap = command => {
      try {
        const result = run(command)
        return { result: new Headers(headers).get('upstash-encoding') === 'base64' ? encode(result) : result }
      } catch (err) { return { error: err.message } }
    }
    if (method === 'POST' && body) {
      const sent = JSON.parse(body)
      const many = ['/pipeline', '/multi-exec'].includes(url.pathname)
      const out = many ? sent.map(wrap) : wrap(sent)
      return Response.json(out, { status: !many && out.error ? 400 : 200 })
    }
    return Response.json(wrap([...url.pathname.slice(1).split('/').map(decodeURIComponent), ...[...url.searchParams].flat()]))
  }
}
