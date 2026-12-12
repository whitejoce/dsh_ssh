import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

const defaultPath = path.join(os.homedir(), '.ssh', 'config')
const names = ['HostName', 'Port', 'User', 'IdentityFile', 'ProxyJump']
const directives = new Map(['Host', 'Match', 'Include', ...names].map(k => [k.toLowerCase(), k]))
const hostAlias = /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,254}$/
const hostNamePattern = /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]*$/
const maxBytes = 2 * 1024 * 1024
const backupDir = '.dsh-ssh-backups'
const fold = s => s.toLowerCase()

function checkText(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > maxBytes || /\0|\r(?!\n)/.test(text) || !text.isWellFormed()) {
    throw new Error('Expected UTF-8 SSH config up to 2 MiB with LF or CRLF lines')
  }
}

function load(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return null
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes) throw new Error('Expected a regular, unlinked SSH config file up to 2 MiB')
  const bytes = fs.readFileSync(file)
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  checkText(text)
  return text
}

// Keep the actual lines. A parsed option map alone cannot round-trip comments or Include order.
function parse(text, source, included = false) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : ''
  const lines = text.slice(bom.length).match(/[^\n]*\n|[^\n]+$/g) ?? []
  const rows = [], includes = []
  let block
  for (const [i, line] of lines.entries()) {
    const m = /^([ \t]*)([a-zA-Z]+)([ \t]*=[ \t]*|[ \t]+)([^\r\n]*)(\r?\n)?$/.exec(line)
    if (!m) continue
    const [, indent, key, sep, raw, end = ''] = m
    const name = directives.get(fold(key))
    if (!name) continue
    const tokens = raw.match(/(?:"[^"]*"|[^"#\s]+)+|#.*/g) ?? []
    if (tokens.at(-1)?.startsWith('#')) tokens.pop()
    const values = tokens.map(token => token.replace(/^"(.*)"$/, '$1'))
    const value = values[0] ?? ''
    const suffix = raw.slice(tokens[0]?.length ?? 0)
    const single = tokens.length === 1 && raw.startsWith(tokens[0]) && /^[ \t]*(?:#[^\r\n]*)?$/.test(suffix)
    const option = { i, indent, prefix: indent + key + sep, quoted: raw.startsWith('"'), suffix, end }
    if (name === 'Host' || name === 'Match' || name === 'Include') {
      block = undefined
      if (name === 'Include') includes.push(...values)
      if (name !== 'Host') continue
      const simple = single && hostAlias.test(value)
      const hosts = values.filter(alias => hostAlias.test(alias)).map(alias => ({ alias, fields: {}, editable: !included && simple, line: i + 1, source }))
      block = { hosts, header: option, options: new Map() }
      for (const host of hosts) rows.push({ host, block })
    } else if (block) {
      if (!single || !value || block.options.has(name)) {
        for (const host of block.hosts) host.editable = false
        continue
      }
      block.options.set(name, option)
      for (const host of block.hosts) host.fields[name] = value
    }
  }
  return { bom, lines, rows, includes }
}

// OpenSSH resolves relative user Includes against ~/.ssh. Limit UI discovery to
// regular files under the chosen config directory, never following directory links.
function includeFiles(root, pattern) {
  const target = path.resolve(root, pattern.replace(/^~[\\/]\.ssh[\\/]/, ''))
  const relative = path.relative(root, target)
  if (!relative || path.isAbsolute(relative) || relative.split(path.sep).includes('..')) return []
  const dir = path.dirname(target)
  let current = root
  for (const part of path.relative(root, dir).split(path.sep).filter(Boolean)) {
    if (fold(part) === backupDir || /[*?]/.test(part)) return []
    current = path.join(current, part)
    if (!fs.lstatSync(current, { throwIfNoEntry: false })?.isDirectory()) return []
  }
  const mask = path.basename(target)
  if (!/[*?[]/.test(mask)) return [target]
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile() && path.matchesGlob(e.name, mask)).map(e => path.join(dir, e.name)).sort()
}

function snapshot(file) {
  const root = path.dirname(file)
  if (fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Unsafe SSH config directory link')
  const original = load(file)
  const text = original ?? ''
  const doc = parse(text, file)
  const hash = createHash('sha256').update(JSON.stringify([file, original]))
  const seen = new Set([file])
  const hosts = doc.rows.map(row => row.host)
  let size = 0
  for (const pattern of doc.includes) {
    if (doc.includes.length > 512) throw new Error('Too many SSH Include patterns')
    for (const source of includeFiles(root, pattern)) {
      if (seen.has(source)) continue
      seen.add(source)
      if (seen.size > 128) throw new Error('Too many SSH Include files')
      const stat = fs.lstatSync(source, { throwIfNoEntry: false })
      if (!stat?.isFile() || stat.nlink !== 1) continue
      size += stat.size
      if (size > maxBytes * 4) throw new Error('SSH Includes exceed 8 MiB')
      const included = load(source)
      if (included === null) continue
      hash.update(JSON.stringify([source, included]))
      const child = parse(included, source, true)
      for (const row of child.rows) hosts.push(row.host)
      doc.includes.push(...child.includes)
    }
  }
  const aliases = new Map()
  for (const host of hosts) {
    const key = fold(host.alias)
    const previous = aliases.get(key)
    if (previous) previous.editable = host.editable = false
    aliases.set(key, host)
  }
  const revision = hash.digest('hex')
  return { doc, aliases, original, result: { text, revision, hosts } }
}

export function readConfig(file = defaultPath) {
  return snapshot(path.resolve(file)).result
}

function current(file, revision) {
  const state = snapshot(file)
  if (state.result.revision !== revision) throw new Error('SSH config conflict: reload before editing')
  return state
}

function validate(name, value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\x00-\x1f\x7f]/.test(value)) throw new Error(`Invalid ${name}`)
  if (!value && name !== 'Host') return
  const port = s => /^\d{1,5}$/.test(s) && Number(s) > 0 && Number(s) <= 65535
  const jump = s => {
    const m = /^(?:[\w.][\w.-]*@)?(?:[\w][\w.-]*|\[[\da-fA-F:]+\])(?::(\d+))?$/.exec(s)
    return !!m && (!m[1] || port(m[1]))
  }
  const valid = name === 'Port' ? port(value)
    : name === 'ProxyJump' ? value.split(',').every(jump)
    : name === 'IdentityFile' ? /^[\p{L}\p{N}~._:/\\][\p{L}\p{N}~._: /\\@+-]*$/u.test(value) && !value.endsWith('\\')
    : name === 'User' ? /^[\w.][\w.-]*$/.test(value)
    : name === 'HostName' ? hostNamePattern.test(value)
    : hostAlias.test(value)
  if (!valid) throw new Error(`Invalid ${name}`)
}

function edit(state, alias, fields) {
  if (typeof alias !== 'string' || !fields || !Object.hasOwn(fields, 'Host')) throw new Error('Expected alias and fields.Host')
  for (const name of Object.keys(fields)) if (name !== 'Host' && !names.includes(name)) throw new Error('Unsupported SSH field')
  const { doc, aliases, result } = state
  const row = doc.rows.find(r => r.host.alias === alias)
  if (alias && !row?.host.editable) throw new Error('Unknown or read-only SSH host')
  validate('Host', fields.Host)
  const collision = aliases.get(fold(fields.Host))
  if (collision && collision !== row?.host) throw new Error('Duplicate SSH alias')
  const lines = doc.lines.slice()
  const eol = result.text.match(/\r?\n/)?.[0] ?? '\n'
  const block = row?.block
  const indent = block?.options.values().next().value?.indent ?? '    '
  const additions = []
  for (const name of ['Host', ...names]) {
    if (!Object.hasOwn(fields, name) || (!block && name === 'Host')) continue
    const value = fields[name]
    const old = name === 'Host' ? alias : row?.host.fields[name] ?? ''
    if (old === value) continue
    validate(name, value)
    const item = name === 'Host' ? block?.header : block?.options.get(name)
    const rendered = item?.quoted || value.includes(' ') ? `"${value}"` : value
    if (!item) {
      if (value) additions.push(`${indent}${name} ${rendered}`)
    } else if (value) {
      lines[item.i] = item.prefix + rendered + item.suffix + item.end
    } else {
      lines[item.i] = item.suffix.includes('#') ? item.indent + item.suffix.trimStart() + item.end : ''
    }
  }
  if (block && additions.length) {
    const i = block.header.i
    lines[i] = lines[i].replace(/\r?\n$/, '') + eol + additions.join(eol) + block.header.end
  } else if (!block) {
    // Insert before wildcard defaults: first obtained value wins in OpenSSH.
    const index = lines.findIndex(line => /^\s*(Host|Match)[\s=]/i.test(line))
    const i = index < 0 ? lines.length : index
    const prefix = i && !lines[i - 1].endsWith('\n') ? eol : ''
    lines.splice(i, 0, prefix + [`Host ${fields.Host}`, ...additions].join(eol) + eol + (i < lines.length ? eol : ''))
  }
  const text = doc.bom + lines.join('')
  checkText(text)
  return { text }
}

export function previewConfig({ revision, alias, fields }, file = defaultPath) {
  return edit(current(path.resolve(file), revision), alias, fields)
}

// Treat the browser as untrusted. Reconstruct a single permitted edit from the
// candidate and compare every byte, including directive order and unchanged text.
function verify(state, text, file) {
  checkText(text)
  const before = state.doc.rows.map(row => row.host)
  const after = parse(text, file).rows.map(row => row.host)
  const adding = after.length === before.length + 1
  const i = adding ? 0 : after.findIndex((h, n) => h.alias !== before[n]?.alias || JSON.stringify(h.fields) !== JSON.stringify(before[n]?.fields))
  const changed = after[i]
  if (changed?.editable && (adding || before[i]?.editable)) {
    const fields = { Host: changed.alias }
    for (const name of names) fields[name] = changed.fields[name] ?? ''
    if (edit(state, adding ? '' : before[i].alias, fields).text === text) return
  }
  throw new Error('Unsafe SSH config edit: save only a single host preview')
}

export function saveConfig({ revision, text }, file = defaultPath) {
  file = path.resolve(file)
  const state = current(file, revision)
  if (state.result.text === text) return state.result
  verify(state, text, file)
  const dir = path.join(path.dirname(file), backupDir)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!fs.lstatSync(dir).isDirectory()) throw new Error('Unsafe backup directory')
  const lock = path.join(dir, 'write.lock')
  const id = `${Date.now()}-${randomUUID()}`
  const temp = path.join(dir, `${id}.tmp`)
  const opts = { mode: 0o600, flag: 'wx', flush: true }
  fs.writeFileSync(lock, '', opts)
  try {
    current(file, revision)
    if (state.original !== null) fs.writeFileSync(path.join(dir, `${id}.bak`), state.original, opts)
    fs.writeFileSync(temp, text, opts)
    current(file, revision)
    fs.renameSync(temp, file)
    return readConfig(file)
  } finally {
    fs.rmSync(temp, { force: true })
    fs.rmSync(lock, { force: true })
  }
}
