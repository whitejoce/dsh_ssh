import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const defaultConfigPath = path.join(os.homedir(), '.ssh', 'config')
const MAX_CUSTOM_METRICS = 8
const VALID_GLOBAL_MODES = new Set(['shared', 'isolated'])
const VALID_HOST_MODES = new Set(['inherit', 'shared', 'isolated'])
const DEFAULT_STANDBY_IDLE_MIN = 15
const MAX_SESSION_BINDINGS = 60

export function resolveConfigFile(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return defaultConfigPath
  let s = rawPath.trim()
  if (/[\0\r\n]/.test(s) || s.length > 512) throw new Error('Invalid SSH config path')
  const trailingSep = /[\\/]+$/.test(s)
  if (s === '~') s = os.homedir()
  else if (s.startsWith('~/') || s.startsWith('~\\')) s = path.join(os.homedir(), s.slice(2))
  if (!path.isAbsolute(s)) throw new Error('SSH config path must be absolute')
  const resolved = path.resolve(s)
  if (trailingSep) return path.join(resolved, 'config')
  try {
    if (fs.statSync(resolved).isDirectory()) return path.join(resolved, 'config')
  } catch {}
  return resolved
}

function normalizeSshConfigPath(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  try {
    const resolved = resolveConfigFile(raw)
    return path.resolve(resolved) === path.resolve(defaultConfigPath) ? '' : resolved
  } catch {
    return ''
  }
}

export function policyPathFor(configFile = defaultConfigPath) {
  return path.join(path.dirname(path.resolve(configFile)), 'dsh-ssh.json')
}

function cleanText(raw, maxLen) {
  if (typeof raw !== 'string') return ''
  const s = raw.replace(/[\x00-\x1f\x7f]/g, ' ').trim()
  return s.length > maxLen ? s.slice(0, maxLen) : s
}

function normalizeHostPolicy(raw) {
  const autoConnect = raw?.autoConnect === true
  const connectionMode = VALID_HOST_MODES.has(raw?.connectionMode) ? raw.connectionMode : 'inherit'
  const note = cleanText(raw?.note, 160)
  const defaultCwd = cleanText(raw?.defaultCwd, 512)
  return { autoConnect, connectionMode, note, defaultCwd, pinned: raw?.pinned === true }
}

function compactHostPolicy(norm) {
  const out = {}
  if (norm.pinned) out.pinned = true
  if (norm.autoConnect) out.autoConnect = true
  if (norm.connectionMode !== 'inherit') out.connectionMode = norm.connectionMode
  if (norm.note) out.note = norm.note
  if (norm.defaultCwd) out.defaultCwd = norm.defaultCwd
  return Object.keys(out).length ? out : null
}

function normalizeGlobalMode(raw) {
  return VALID_GLOBAL_MODES.has(raw) ? raw : 'shared'
}

function normalizeStandbyIdleMin(raw) {
  if (raw === undefined || raw === null) return DEFAULT_STANDBY_IDLE_MIN
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0 || n > 1440) return DEFAULT_STANDBY_IDLE_MIN
  return n
}

function normalizeCustomMetric(item) {
  if (!item || typeof item !== 'object') return null
  const key = typeof item.key === 'string' ? item.key.trim() : ''
  const label = typeof item.label === 'string' ? item.label.trim() : ''
  const command = typeof item.command === 'string' ? item.command.trim() : ''
  if (!/^[a-zA-Z0-9_-]{1,32}$/.test(key) || !label || label.length > 64 || !command || command.length > 512 || /[\0\r\n]/.test(command)) {
    return null
  }
  return { key, label, command }
}

function normalizeSessionBindings(raw) {
  const out = Object.create(null)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const entries = []
  for (const [sid, val] of Object.entries(raw)) {
    if (typeof sid !== 'string' || !sid || sid.length > 128) continue
    const alias = typeof val?.alias === 'string' ? val.alias.trim() : ''
    const updatedAt = Number.isFinite(Number(val?.updatedAt)) ? Math.floor(Number(val.updatedAt)) : 0
    if (!alias || alias.length > 255) continue
    entries.push([sid, { alias, updatedAt }])
  }
  entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt)
  for (const [sid, item] of entries.slice(0, MAX_SESSION_BINDINGS)) {
    out[sid] = item
  }
  return out
}

function emptyPolicy(file) {
  return {
    connectionMode: 'shared',
    standbyIdleMin: DEFAULT_STANDBY_IDLE_MIN,
    sshConfigPath: '',
    hosts: Object.create(null),
    metrics: { custom: [], byHost: Object.create(null) },
    sessionBindings: Object.create(null),
    file,
  }
}

export function readPolicy(configFile = defaultConfigPath) {
  const file = policyPathFor(configFile)
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!stat || !stat.isFile() || stat.nlink !== 1 || stat.size > 256 * 1024) {
      return emptyPolicy(file)
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    const hosts = Object.create(null)
    if (parsed?.hosts && typeof parsed.hosts === 'object' && !Array.isArray(parsed.hosts)) {
      for (const [alias, value] of Object.entries(parsed.hosts)) {
        if (typeof alias === 'string' && alias && alias.length <= 255) {
          const compact = compactHostPolicy(normalizeHostPolicy(value))
          if (compact) hosts[alias] = compact
        }
      }
    }
    const byHost = Object.create(null)
    for (const [alias, items] of Object.entries(parsed?.metrics?.byHost || {})) {
      if (Array.isArray(items)) byHost[alias] = items.map(normalizeCustomMetric).filter(Boolean).slice(0, MAX_CUSTOM_METRICS)
    }
    const custom = Array.isArray(parsed?.metrics?.custom)
      ? parsed.metrics.custom.map(normalizeCustomMetric).filter(Boolean).slice(0, MAX_CUSTOM_METRICS)
      : []
    return {
      connectionMode: normalizeGlobalMode(parsed?.connectionMode),
      standbyIdleMin: normalizeStandbyIdleMin(parsed?.standbyIdleMin),
      sshConfigPath: normalizeSshConfigPath(parsed?.sshConfigPath),
      hosts,
      metrics: { custom, byHost },
      sessionBindings: normalizeSessionBindings(parsed?.sessionBindings),
      file,
    }
  } catch {
    return emptyPolicy(file)
  }
}

export function getHostPolicy(policy, alias) {
  return normalizeHostPolicy(policy?.hosts?.[alias])
}

export function resolveConnectionMode(policy, alias) {
  const hostMode = getHostPolicy(policy, alias).connectionMode
  if (hostMode === 'shared' || hostMode === 'isolated') return hostMode
  return normalizeGlobalMode(policy?.connectionMode)
}

function writePolicyObject(configFile, next) {
  const file = policyPathFor(configFile)
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('Unsafe SSH policy file')
  const sshConfigPath = normalizeSshConfigPath(next.sshConfigPath)
  const sessionBindings = normalizeSessionBindings(next.sessionBindings)
  const hasBindings = Object.keys(sessionBindings).length > 0
  const payload = JSON.stringify({
    connectionMode: normalizeGlobalMode(next.connectionMode),
    standbyIdleMin: normalizeStandbyIdleMin(next.standbyIdleMin),
    ...(sshConfigPath ? { sshConfigPath } : {}),
    hosts: next.hosts,
    metrics: next.metrics,
    ...(hasBindings ? { sessionBindings } : {}),
  }, null, 2) + '\n'
  if (Buffer.byteLength(payload) > 256 * 1024) throw new Error('SSH policy exceeds 256 KiB')
  const tmp = path.join(dir, `.dsh-ssh-policy-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.tmp`)
  fs.writeFileSync(tmp, payload, { mode: 0o600, flag: 'wx' })
  try {
    fs.renameSync(tmp, file)
  } finally {
    fs.rmSync(tmp, { force: true })
  }
  return readPolicy(configFile)
}

export function saveGlobalPolicy({ connectionMode, standbyIdleMin, sshConfigPath }, configFile = defaultConfigPath) {
  const current = readPolicy(configFile)
  let nextMode = current.connectionMode
  if (connectionMode !== undefined) {
    if (!VALID_GLOBAL_MODES.has(connectionMode)) throw new Error('Invalid SSH connection mode')
    nextMode = connectionMode
  }
  let nextIdle = current.standbyIdleMin
  if (standbyIdleMin !== undefined) {
    if (!Number.isInteger(standbyIdleMin) || standbyIdleMin < 0 || standbyIdleMin > 1440) {
      throw new Error('Invalid standby idle timeout (0–1440 minutes)')
    }
    nextIdle = standbyIdleMin
  }
  let nextConfigPath = current.sshConfigPath
  if (sshConfigPath !== undefined) {
    if (typeof sshConfigPath !== 'string') throw new Error('Invalid SSH config path')
    const trimmed = sshConfigPath.trim()
    if (!trimmed) {
      nextConfigPath = ''
    } else {
      const resolved = resolveConfigFile(trimmed)
      nextConfigPath = path.resolve(resolved) === path.resolve(defaultConfigPath) ? '' : resolved
    }
  }
  return writePolicyObject(configFile, {
    connectionMode: nextMode,
    standbyIdleMin: nextIdle,
    sshConfigPath: nextConfigPath,
    hosts: current.hosts,
    metrics: current.metrics,
    sessionBindings: current.sessionBindings,
  })
}

export function saveHostPolicy({ alias, pinned, autoConnect, connectionMode, note, defaultCwd }, configFile = defaultConfigPath) {
  if (typeof alias !== 'string' || !alias || alias.length > 255) throw new Error('Invalid SSH alias')
  const current = readPolicy(configFile)
  const prev = getHostPolicy(current, alias)
  const next = { ...prev }
  if (pinned !== undefined) {
    if (typeof pinned !== 'boolean') throw new Error('Invalid pinned value')
    next.pinned = pinned
  }
  if (autoConnect !== undefined) {
    if (typeof autoConnect !== 'boolean') throw new Error('Invalid autoConnect value')
    next.autoConnect = autoConnect
  }
  if (connectionMode !== undefined) {
    if (!VALID_HOST_MODES.has(connectionMode)) throw new Error('Invalid host connection mode')
    next.connectionMode = connectionMode
  }
  if (note !== undefined) {
    if (typeof note !== 'string' || note.length > 160 || /[\x00-\x1f\x7f]/.test(note)) throw new Error('Invalid host note')
    next.note = note.trim()
  }
  if (defaultCwd !== undefined) {
    if (typeof defaultCwd !== 'string' || defaultCwd.length > 512 || /[\x00-\x1f\x7f]/.test(defaultCwd)) throw new Error('Invalid default working directory')
    next.defaultCwd = defaultCwd.trim()
  }
  const hosts = { ...current.hosts }
  const compact = compactHostPolicy(next)
  if (compact) hosts[alias] = compact
  else delete hosts[alias]
  return writePolicyObject(configFile, {
    connectionMode: current.connectionMode,
    standbyIdleMin: current.standbyIdleMin,
    sshConfigPath: current.sshConfigPath,
    hosts,
    metrics: current.metrics,
    sessionBindings: current.sessionBindings,
  })
}

export function saveMetricsConfig({ alias, custom, inherit = false }, configFile = defaultConfigPath) {
  if (alias !== undefined && (typeof alias !== 'string' || !alias || alias.length > 255)) throw new Error('Invalid SSH alias')
  if (inherit && !alias) throw new Error('Expected an SSH alias')
  if (inherit) custom = []
  if (!Array.isArray(custom) || custom.length > MAX_CUSTOM_METRICS) {
    throw new Error(`Custom metrics must be an array of up to ${MAX_CUSTOM_METRICS} items`)
  }
  const normalized = []
  const seen = new Set()
  for (const item of custom) {
    const clean = normalizeCustomMetric(item)
    if (!clean || seen.has(clean.key)) throw new Error('Invalid custom metric definition')
    seen.add(clean.key)
    normalized.push(clean)
  }
  const current = readPolicy(configFile)
  if (inherit) delete current.metrics.byHost[alias]
  else if (alias) current.metrics.byHost[alias] = normalized
  else current.metrics.custom = normalized
  return writePolicyObject(configFile, current)
}

export function getSessionBinding(policy, sessionId) {
  if (typeof sessionId !== 'string' || !sessionId) return null
  const item = policy?.sessionBindings?.[sessionId]
  return item?.alias ? { alias: item.alias, updatedAt: item.updatedAt || 0 } : null
}

export function saveSessionBinding(sessionId, alias, configFile = defaultConfigPath) {
  if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 128) return null
  if (typeof alias !== 'string' || !alias || alias.length > 255) return null
  const current = readPolicy(configFile)
  const bindings = { ...current.sessionBindings, [sessionId]: { alias, updatedAt: Date.now() } }
  return writePolicyObject(configFile, {
    connectionMode: current.connectionMode,
    standbyIdleMin: current.standbyIdleMin,
    sshConfigPath: current.sshConfigPath,
    hosts: current.hosts,
    metrics: current.metrics,
    sessionBindings: bindings,
  })
}

export function clearSessionBinding(sessionId, configFile = defaultConfigPath) {
  if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 128) return null
  const current = readPolicy(configFile)
  if (!current.sessionBindings?.[sessionId]) return current
  const bindings = { ...current.sessionBindings }
  delete bindings[sessionId]
  return writePolicyObject(configFile, {
    connectionMode: current.connectionMode,
    standbyIdleMin: current.standbyIdleMin,
    sshConfigPath: current.sshConfigPath,
    hosts: current.hosts,
    metrics: current.metrics,
    sessionBindings: bindings,
  })
}
