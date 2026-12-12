import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const defaultConfigPath = path.join(os.homedir(), '.ssh', 'config')
const MAX_CUSTOM_METRICS = 8

export function policyPathFor(configFile = defaultConfigPath) {
  return path.join(path.dirname(path.resolve(configFile)), 'dsh-ssh.json')
}

function normalizeHostPolicy(raw) {
  return { autoConnect: raw?.autoConnect === true }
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

export function readPolicy(configFile = defaultConfigPath) {
  const file = policyPathFor(configFile)
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!stat || !stat.isFile() || stat.nlink !== 1 || stat.size > 256 * 1024) {
      return { hosts: Object.create(null), metrics: { custom: [] }, file }
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    const hosts = Object.create(null)
    if (parsed?.hosts && typeof parsed.hosts === 'object' && !Array.isArray(parsed.hosts)) {
      for (const [alias, value] of Object.entries(parsed.hosts)) {
        if (typeof alias === 'string' && alias && alias.length <= 255) {
          const norm = normalizeHostPolicy(value)
          if (norm.autoConnect) hosts[alias] = norm
        }
      }
    }
    const custom = Array.isArray(parsed?.metrics?.custom)
      ? parsed.metrics.custom.map(normalizeCustomMetric).filter(Boolean).slice(0, MAX_CUSTOM_METRICS)
      : []
    return { hosts, metrics: { custom }, file }
  } catch {
    return { hosts: Object.create(null), metrics: { custom: [] }, file }
  }
}

export function getHostPolicy(policy, alias) {
  return normalizeHostPolicy(policy?.hosts?.[alias])
}

function writePolicyObject(configFile, next) {
  const file = policyPathFor(configFile)
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('Unsafe SSH policy file')
  const payload = JSON.stringify({ hosts: next.hosts, metrics: next.metrics }, null, 2) + '\n'
  const tmp = path.join(dir, `.dsh-ssh-policy-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.tmp`)
  fs.writeFileSync(tmp, payload, { mode: 0o600, flag: 'wx' })
  try {
    fs.renameSync(tmp, file)
  } finally {
    fs.rmSync(tmp, { force: true })
  }
  return readPolicy(configFile)
}

export function saveHostPolicy({ alias, autoConnect }, configFile = defaultConfigPath) {
  if (typeof alias !== 'string' || !alias || alias.length > 255) throw new Error('Invalid SSH alias')
  if (typeof autoConnect !== 'boolean') throw new Error('Invalid autoConnect value')
  const current = readPolicy(configFile)
  const hosts = { ...current.hosts }
  if (autoConnect) hosts[alias] = { autoConnect: true }
  else delete hosts[alias]
  return writePolicyObject(configFile, { hosts, metrics: current.metrics })
}

export function saveMetricsConfig({ custom }, configFile = defaultConfigPath) {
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
  return writePolicyObject(configFile, { hosts: current.hosts, metrics: { custom: normalized } })
}
