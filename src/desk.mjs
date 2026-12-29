import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createEngine } from './engine.mjs'
import { login, vaultKey } from './auth.mjs'
import { vault as windowsVault } from './vault.mjs'
import { readConfig, previewConfig, saveConfig } from './config.mjs'
import { defaultConfigPath, resolveConfigFile, readPolicy, getHostPolicy, resolveConnectionMode, saveGlobalPolicy, saveHostPolicy, saveMetricsConfig, getSessionBinding, saveSessionBinding, clearSessionBinding } from './policy.mjs'
import { formatCredentialHostKey } from './core/transport.mjs'

const pkgVersion = (() => {
  try {
    const raw = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    return typeof raw?.version === 'string' ? raw.version.trim() : ''
  } catch { return '' }
})()

const str = (description, extra = {}) => ({type:'string', description, ...extra})
const int = (description, extra = {}) => ({type:'integer', description, ...extra})
const host = str('Exact current SSH alias from the session context. Switching machines requires user selection or ssh_connect for allowed hosts.', {minLength:1})
const timeout = int('Maximum execution time in seconds (1–600, default 30).', {minimum:1, maximum:600, default:30})
const uploadProps = {
  host,
  localPath: str('Local source file or directory path (absolute or relative to the session working directory).', {minLength:1}),
  remotePath: str('Remote destination file or directory path on the SSH host.', {minLength:1}),
  recursive: {type:'boolean', default:false, description:'Upload directories recursively. Defaults to false.'},
  overwrite: {type:'boolean', default:false, description:'Allow replacing existing remote files. Defaults to false.'},
  timeout,
}
const downloadProps = {
  host,
  remotePath: str('Remote source file or directory path on the SSH host.', {minLength:1}),
  localPath: str('Local destination file or directory path (absolute or relative to the session working directory).', {minLength:1}),
  recursive: {type:'boolean', default:false, description:'Download directories recursively. Defaults to false.'},
  overwrite: {type:'boolean', default:false, description:'Allow replacing existing local files. Defaults to false.'},
  timeout,
}
const specs = {
  ssh_connect: [
    'Connect this session to an SSH host that the user enabled for autonomous agent access.',
    { host: str('Exact SSH alias listed as available for ssh_connect.', {minLength:1}) },
    ['host'],
  ],
  ssh_exec: [
    'Execute a non-interactive shell command on the SSH host authorized for this session (default timeout 30s, max 600s). Do not run commands that wait for interactive input. Non-zero exit codes are returned in exitCode and are not tool errors. Output over ~8 KiB/call or ~128 KiB/turn is truncated and returns an outputId for ssh_output. If the connection drops, verify remote state before retrying.',
    {
      host,
      command: str('Remote shell command to execute non-interactively.', {minLength:1}),
      stdin: str('Optional UTF-8 text (up to 512 KiB) piped to the remote command stdin and closed (EOF). Useful for multi-line scripts (e.g. "python3 -" or "bash -s") without shell quoting issues.'),
      cwd: str('Remote working directory. Defaults to host defaultCwd when configured, otherwise the remote user home directory.', {minLength:1}),
      timeout,
    },
    ['host', 'command'],
  ],
  ssh_output: [
    'Read a page of a truncated SSH command result from the current connection. Returns line range metadata (startLine, endLine, totalLines, hasMore, nextOffset). When tail is set, it takes precedence over offset and limit.',
    {
      outputId: str('Exact full outputId returned by ssh_exec (format "<uuid>:out_NNN").', {pattern:'^[0-9a-fA-F-]+:out_\\d+$'}),
      offset: int('1-based starting line number (default 1). Ignored when tail is set.', {minimum:1, default:1}),
      limit: int('Maximum lines to return (1–2000, default 200; also capped by per-call byte limit). Ignored when tail is set.', {minimum:1, maximum:2000, default:200}),
      tail: int('Read the last N lines (1–2000). Takes precedence over offset and limit.', {minimum:1, maximum:2000}),
    },
    ['outputId'],
  ],
  ssh_upload: ['Upload a local file or directory over SFTP to the selected SSH host.', uploadProps, ['host', 'localPath', 'remotePath']],
  ssh_download: ['Download a remote file or directory over SFTP from the selected SSH host to the local machine.', downloadProps, ['host', 'remotePath', 'localPath']],
  ssh_status: [
    'Read the current SSH connection state, authorized auto-connect hosts, or sample read-only Linux resource usage on the selected host. Can be called without host to inspect session state.',
    {
      host: str('Optional SSH alias. Defaults to the currently connected host.', {minLength:1}),
      metrics: {type:'boolean', default:false, description:'Run read-only Linux resource checks (CPU, memory, disk, uptime, load, latency) on the connected host.'},
    },
    [],
  ],
}
const connected = state => state?.hosts.find(h => h.alias === state.host && h.status === 'connected')?.alias
const output = {
  schema:{
    type:'object',
    properties:{
      text:{type:'string'},
      status:{type:'string'},
      exitCode:{type:'integer'},
      outputId:{type:'string'},
      startLine:{type:'integer'},
      endLine:{type:'integer'},
      totalLines:{type:'integer'},
      nextOffset:{type:'integer'},
      hasMore:{type:'boolean'},
      truncated:{type:'boolean'},
      filesTransferred:{type:'integer'},
      bytesTransferred:{type:'integer'},
      data:{type:'object'},
    },
    required:['text'],
  },
  render(_,v){
    const pageInfo = v.totalLines != null
      ? `lines ${v.startLine}-${v.endLine}/${v.totalLines}${v.hasMore ? ` (hasMore=true, nextOffset=${v.nextOffset})` : ' (end)'}`
      : ''
    return [{type:'text',text:[v.text, v.exitCode != null ? `exit ${v.exitCode}` : '', pageInfo, v.outputId ? `outputId ${v.outputId}` : ''].filter(Boolean).join('\n') || v.status || 'OK'}]
  },
  presentationMeta(_,v){return v.exitCode == null ? {} : {exitCode:v.exitCode}},
}

export function installDesk(ctx, make = createEngine, file, vault = windowsVault, idleMs = 600000) {
  // Only the sessions map authorizes agent tools. Pooled engines are shared across
  // sessions and management views for reuse without granting agent permissions;
  // isolated sessions own a dedicated engine outside the shared pool.
  const sessions = new Map(), management = new Map(), pool = new Map(), closing = new Set()
  const standbyRow = { kind: 'standby' }
  // Short-lived existence cache avoids spawning PowerShell on repeated hover previews.
  const presence = new Map(), presenceTtl = 30000
  const trackedVault = {
    get available() { return vault.available },
    read: key => vault.read(key),
    async write(key, secret) {
      presence.delete(key)
      const res = await vault.write(key, secret)
      presence.set(key, { saved: true, at: Date.now() })
      return res
    },
    async remove(key) {
      presence.delete(key)
      const res = await vault.remove(key)
      presence.set(key, { saved: false, at: Date.now() })
      return res
    },
    async has(key) {
      const cached = presence.get(key)
      if (cached && Date.now() - cached.at < presenceTtl) return cached.saved
      const saved = !!(vault.has ? await vault.has(key) : await vault.read(key))
      presence.set(key, { saved, at: Date.now() })
      return saved
    },
  }

  const sandboxMode = agent => agent?.session ? ctx.sandboxPolicy.resolve({session:agent.session}).mode : null
  const approver = () => ctx.get?.('approval') ?? ctx.approval
  const dirPicker = () => ctx.get?.('directoryPicker') ?? ctx.directoryPicker
  const canPickDir = () => {
    try { return dirPicker()?.capability?.()?.kind === 'native' } catch { return false }
  }
  const activeConfigFile = () => {
    if (file) return file
    try { return resolveConfigFile(readPolicy().sshConfigPath) } catch { return defaultConfigPath }
  }
  const approvalService = () => {
    const service = approver()
    return typeof service?.request === 'function' ? service : undefined
  }
  const hasApproval = () => !!approvalService()
  const approvalPolicy = agent => {
    const service = approvalService()
    if (!service) return undefined
    try {
      return service.overrideOf?.(agent?.session) ?? service.config?.policy ?? 'ask'
    } catch {
      return undefined
    }
  }
  const canPrompt = agent => hasApproval() && approvalPolicy(agent) !== 'never'
  // Keep execution attempts wired to the approval service; `when` and prompt text
  // use canAuthorize so a never policy does not advertise unusable remote writes.
  const canAttempt = agent => {
    const mode = sandboxMode(agent)
    return mode === 'danger-full-access' || (!!mode && hasApproval())
  }
  const canAuthorize = agent => {
    const mode = sandboxMode(agent)
    return mode === 'danger-full-access' || (!!mode && canPrompt(agent))
  }
  const active = row => !row?.login && connected(row?.entry?.engine?.status())
  const selected = agent => active(sessions.get(agent?.id))
  const sessionIdOf = ref => {
    const session = ref?.session ?? ref
    return typeof session === 'string' ? session : typeof session?.id === 'string' ? session.id : ''
  }
  const recent = new Map()
  const rememberSessionHost = (sessionId, alias) => {
    if (!alias) return
    recent.delete(alias)
    recent.set(alias, Date.now())
    if (recent.size > 60) recent.delete(recent.keys().next().value)
    if (!sessionId) return
    try { saveSessionBinding(sessionId, alias, file) } catch {}
  }
  const forgetSessionHost = sessionId => {
    if (!sessionId) return
    try { clearSessionBinding(sessionId, file) } catch {}
  }
  function sessionRestoreInfo(row, sessionId) {
    if (active(row) || row?.login) return null
    if (row?.entry?.alias) {
      const st = row.entry.engine?.status?.()
      const info = st?.hosts?.find(h => h.alias === row.entry.alias)
      return {
        dropped: true,
        lastAlias: row.entry.alias,
        dropReason: info?.lastError || '',
        poolOnline: connected(pool.get(row.entry.alias)?.engine?.status()) === row.entry.alias,
      }
    }
    if (!sessionId || row?.dismissedRestore) return null
    try {
      const policy = readPolicy(file)
      const binding = getSessionBinding(policy, sessionId)
      if (!binding?.alias) return null
      const config = readConfig(activeConfigFile())
      if (!config.hosts.some(h => h.alias === binding.alias)) return null
      return {
        dropped: false,
        lastAlias: binding.alias,
        dropReason: '',
        poolOnline: connected(pool.get(binding.alias)?.engine?.status()) === binding.alias,
      }
    } catch { return null }
  }

  function autoHostsWithMeta() {
    try {
      const config = readConfig(activeConfigFile())
      const policy = readPolicy(file)
      return config.hosts
        .map(h => ({ alias: h.alias, ...getHostPolicy(policy, h.alias) }))
        .filter(h => h.autoConnect)
    } catch { return [] }
  }

  const retirements = new WeakMap()
  function retire(engine) {
    if (!engine) return
    if (retirements.has(engine)) return retirements.get(engine)
    const work = Promise.resolve().then(() => engine.dispose()).catch(() => {}).finally(() => closing.delete(work))
    retirements.set(engine, work)
    closing.add(work)
    return work
  }

  function clearStandbyTimer(entry) {
    if (entry?.standbyTimer) {
      clearTimeout(entry.standbyTimer)
      entry.standbyTimer = undefined
    }
  }

  function refreshStandbyTimer(entry) {
    if (!entry || entry.isolated) return
    clearStandbyTimer(entry)
    if (pool.get(entry.alias) !== entry || retirements.has(entry.engine)) return
    // Only reap entries held exclusively by standbyRow (no live sessions or active management scope).
    if (entry.refs.size !== 1 || !entry.refs.has(standbyRow)) return
    let idleMin = 15
    try { idleMin = readPolicy(file).standbyIdleMin } catch {}
    if (!idleMin || idleMin <= 0) return
    entry.standbyTimer = setTimeout(() => {
      if (entry.refs.size !== 1 || !entry.refs.has(standbyRow)) return
      entry.refs.delete(standbyRow)
      if (pool.get(entry.alias) === entry) pool.delete(entry.alias)
      void retire(entry.engine)
    }, idleMin * 60000)
    entry.standbyTimer.unref?.()
  }

  function refreshAllStandbyTimers() {
    for (const entry of pool.values()) refreshStandbyTimer(entry)
  }

  function unbind(row) {
    const entry = row?.entry
    if (!entry) return
    row.entry = undefined
    if (row.agentId) entry.engine.releaseSession?.(row.agentId)
    entry.refs.delete(row)
    if (entry.refs.size === 0) {
      clearStandbyTimer(entry)
      if (pool.get(entry.alias) === entry) pool.delete(entry.alias)
      return retire(entry.engine)
    }
    refreshStandbyTimer(entry)
  }

  function bind(row, entry) {
    if (row.entry === entry) {
      refreshStandbyTimer(entry)
      return
    }
    const prev = unbind(row)
    row.entry = entry
    entry.refs.add(row)
    clearStandbyTimer(entry)
    return prev
  }

  function newEntry(alias, engine, revision, isolated) {
    const endpoint = Object.freeze({ ...engine.endpoint?.() })
    return { alias, engine, revision, isolated, refs: new Set(), endpoint,
      connectionId: randomUUID(), configPath: activeConfigFile() }
  }

  function currentRevision() {
    try { return readConfig(activeConfigFile()).revision } catch { return '' }
  }

  function describe(entry, revision) {
    return entry ? { connectionId: entry.connectionId, endpoint: entry.endpoint,
      configChanged: entry.revision !== revision, connectedConfigPath: entry.configPath } : {}
  }

  function promotePoolEntry(alias, engine, revision) {
    const existing = pool.get(alias)
    const entry = newEntry(alias, engine, revision, false)
    pool.set(alias, entry)
    if (existing && existing !== entry) {
      clearStandbyTimer(existing)
      existing.refs.delete(standbyRow)
      // Detach existing pool slot; old refs keep their old entry until released or replaced.
      if (existing.refs.size === 0) retire(existing.engine)
    }
    return entry
  }

  function createIsolatedEntry(alias, engine, revision) {
    return newEntry(alias, engine, revision, true)
  }

  function cancel(row) {
    const attempt = row?.login
    if (!attempt) return
    row.login = undefined
    attempt.cancel()
    return retire(attempt.engine)
  }

  async function release(map, id) {
    const row = map.get(id)
    map.delete(id)
    clearTimeout(row?.timer)
    await Promise.all([cancel(row), unbind(row)])
  }

  async function disconnectHostAll(alias) {
    const waits = []
    for (const row of [...sessions.values(), ...management.values()]) {
      if (row.login?.alias === alias) waits.push(cancel(row))
      if (row.entry?.alias === alias) {
        if (row.agentId) forgetSessionHost(sessionIdOf(row.session))
        waits.push(unbind(row))
      }
    }
    const entry = pool.get(alias)
    if (entry) {
      clearStandbyTimer(entry)
      entry.refs.delete(standbyRow)
      pool.delete(alias)
      for (const r of [...entry.refs]) {
        if (r.agentId) entry.engine.releaseSession?.(r.agentId)
        r.entry = undefined
        entry.refs.delete(r)
      }
      waits.push(retire(entry.engine))
    }
    await Promise.all(waits)
  }

  function reusableEntry(alias, revision) {
    const entry = pool.get(alias)
    if (!entry || entry.isolated || entry.revision !== revision) return null
    return connected(entry.engine.status()) === alias ? entry : null
  }

  function findEntry(alias, preferredAgentId, manageRow, revision) {
    let stale
    const live = entry => {
      if (entry?.alias !== alias || connected(entry.engine.status()) !== alias) return
      if (entry.revision === revision) return entry
      stale ??= entry
    }
    const selected = live(sessions.get(preferredAgentId)?.entry) || live(manageRow?.entry) || live(pool.get(alias))
    if (selected) return selected
    for (const session of sessions.values()) {
      const match = live(session.entry)
      if (match) return match
    }
    return stale
  }

  function requireEntry(data, row, strictSession = false) {
    const alias = data.alias || active(row)
    const revision = currentRevision()
    const entry = strictSession ? row?.entry : findEntry(alias, data.agentId, row, revision)
    if (!alias || !entry || connected(entry.engine.status()) !== alias) throw Error('请先连接这台主机')
    if (entry.revision !== revision) throw Error('SSH 配置已更改，请重新连接后再操作')
    if (data.connectionId && data.connectionId !== entry.connectionId) throw Error('SSH 连接已切换，请刷新后重试')
    refreshStandbyTimer(entry)
    return entry
  }

  async function sampleMetrics(entry, signal, includeCustom, refresh) {
    const metrics = readPolicy(file).metrics
    const custom = includeCustom ? metrics.byHost[entry.alias] ?? metrics.custom : []
    const key = JSON.stringify(custom)
    const cached = entry.sample
    if (cached?.key === key && (cached.pending || (!refresh && Date.now() - cached.at < 5000))) {
      return cached.pending || cached.data
    }
    const sample = entry.sample = { key }
    try {
      sample.pending = entry.engine.metrics(signal, custom)
      sample.data = await sample.pending
      sample.at = Date.now()
      return sample.data
    } finally { sample.pending = null }
  }

  function buildOverview(preferredAgentId, manageRow) {
    let config = { hosts: [], revision: '', text: '' }
    const cfgPath = activeConfigFile()
    try { config = readConfig(cfgPath) } catch {}
    const policy = readPolicy(file)
    const lastUsed = new Map(recent)
    for (const item of Object.values(policy.sessionBindings)) {
      lastUsed.set(item.alias, Math.max(lastUsed.get(item.alias) || 0, item.updatedAt))
    }
    const hostSessions = new Map()
    const allSessions = []
    for (const [agentId, row] of sessions.entries()) {
      const st = row.entry?.engine?.status()
      const alias = row.login?.alias || st?.host || row.entry?.alias || ''
      if (!alias) continue
      const hostInfo = st?.hosts?.find(h => h.alias === alias)
      const status = row.login ? 'connecting' : (hostInfo?.status || 'disconnected')
      const activeChannels = hostInfo?.activeChannels || 0
      const lastError = hostInfo?.lastError || ''
      const isolated = row.login ? !!row.login.isolated : !!row.entry?.isolated
      let title = ''
      try { title = (row.session && ctx.get?.('sessionTitle')?.get?.(row.session)?.title) || '' } catch {}
      const summary = {
        agentId,
        sessionId: sessionIdOf(row.session),
        ...describe(row.entry, config.revision),
        title,
        alias,
        status,
        isolated,
        activeChannels,
        lastError,
      }
      allSessions.push(summary)
      if (!hostSessions.has(alias)) hostSessions.set(alias, [])
      hostSessions.get(alias).push(summary)
    }
    const knownAliases = new Set(config.hosts.map(h => h.alias))
    const extraAliases = [...new Set([...pool.keys(), ...hostSessions.keys()])].filter(a => !knownAliases.has(a))
    const hostRows = [
      ...config.hosts,
      ...extraAliases.map(alias => ({ alias, fields: {}, editable: false, missing: true })),
    ].map(h => {
      const alias = h.alias
      const boundSessions = hostSessions.get(alias) ?? []
      const pooled = pool.get(alias)
      const pStatus = pooled?.engine?.status()
      const pHost = pStatus?.hosts?.find(x => x.alias === alias)
      const hasConnectedSession = boundSessions.some(s => s.status === 'connected')
      const hasConnecting = boundSessions.some(s => s.status === 'connecting') ||
        [...management.values()].some(r => r.login?.alias === alias)
      const isLive = hasConnectedSession || pHost?.status === 'connected' || active(manageRow) === alias
      const hasError = !isLive && (pHost?.status === 'error' || boundSessions.some(s => s.status === 'error'))
      const poolState = hasConnecting ? 'connecting'
        : hasConnectedSession ? 'active'
        : isLive ? 'standby'
        : hasError ? 'error'
        : 'offline'
      const activeChannels = (pHost?.activeChannels || 0) +
        boundSessions.filter(s => s.isolated).reduce((sum, s) => sum + (s.activeChannels || 0), 0)
      const lastError = pHost?.lastError || boundSessions.find(s => s.lastError)?.lastError || ''
      const hostPolicy = getHostPolicy(policy, alias)
      const target = findEntry(alias, preferredAgentId, manageRow, config.revision)
      return {
        alias,
        ...describe(target, config.revision),
        pinned: hostPolicy.pinned,
        lastUsed: lastUsed.get(alias) || 0,
        fields: h.fields,
        editable: h.editable,
        missing: !!h.missing,
        source: h.source,
        line: h.line,
        poolState,
        connected: isLive,
        standby: !!pooled?.refs.has(standbyRow),
        activeChannels,
        lastError,
        lastSample: target?.sample?.data ? {
          cpu: target.sample.data.cpu, memory: target.sample.data.memory,
          latency: target.sample.data.latency, at: target.sample.at,
        } : null,
        autoConnect: hostPolicy.autoConnect,
        connectionMode: hostPolicy.connectionMode,
        effectiveConnectionMode: resolveConnectionMode(policy, alias),
        note: hostPolicy.note,
        defaultCwd: hostPolicy.defaultCwd,
        isolatedCount: boundSessions.filter(s => s.isolated && s.status === 'connected').length,
        sessions: boundSessions,
      }
    })
    return {
      version: pkgVersion,
      revision: config.revision,
      vault: !!trackedVault.available,
      connectionMode: policy.connectionMode,
      standbyIdleMin: policy.standbyIdleMin,
      configPath: path.resolve(cfgPath),
      configDir: path.dirname(path.resolve(cfgPath)),
      defaultConfigPath: path.resolve(defaultConfigPath),
      isCustomConfig: !file && path.resolve(cfgPath) !== path.resolve(defaultConfigPath),
      canPickDir: canPickDir(),
      hosts: hostRows,
      sessions: allSessions,
      metricsConfig: policy.metrics,
      policyFile: policy.file,
    }
  }

  ctx.on('agent/disposed', ({agent}) => { void release(sessions, agent.id) })
  ctx.effect(() => () => {
    const poolEngines = [...pool.values()].map(e => { clearStandbyTimer(e); return retire(e.engine) })
    pool.clear()
    return Promise.allSettled([
      ...[...sessions.keys()].map(id => release(sessions, id)),
      ...[...management.keys()].map(id => release(management, id)),
      ...poolEngines,
      ...[...closing],
    ])
  })
  ctx.on('agent/pre-step', ({agent, turn}, next) => {
    const row = sessions.get(agent.id)
    if (row && row.turn !== turn) { row.turn = turn; row.entry?.engine?.resetTurnBudget(agent.id) }
    return next()
  })
  ctx.systemPrompt.context({name:'ssh-target', order:880, interpolate:false, text:({scope}) => {
    const alias = selected(scope)
    const mode = sandboxMode(scope)
    const canAct = canAuthorize(scope)
    const approval = approvalPolicy(scope)
    const policy = readPolicy(file)
    const lines = []
    if (alias && sessions.get(scope.id).entry.revision !== currentRevision()) {
      lines.push(`SSH configuration changed for ${alias}. Remote operations are paused. Ask the user to verify the target and reconnect. Do not fall back to local commands.`)
    } else if (alias && canAct) {
      const hp = getHostPolicy(policy, alias)
      const gate = mode === 'danger-full-access'
        ? 'Use ssh_exec for remote work.'
        : 'Remote commands and transfers require approval under the current DSH approval policy; if the policy is "never" or no approval channel is available, they are rejected without a prompt. ssh_status and ssh_output are read-only.'
      const meta = [
        hp.note ? `Note: ${hp.note}.` : '',
        hp.defaultCwd ? `Default remote directory: ${hp.defaultCwd}.` : '',
      ].filter(Boolean).join(' ')
      lines.push(
        `Current SSH target is ${alias}.${meta ? ' ' + meta : ''} ${gate} ` +
        `Commands are non-interactive (default timeout 30s, max 600s; use stdin for multi-line scripts instead of complex shell quoting). ` +
        `Non-zero exitCode is not a tool error. Output over ~8 KiB/call or ~128 KiB/turn returns an outputId for ssh_output (pass the exact full ID). ` +
        `Use ssh_upload/ssh_download for remote files; standard shell and file tools remain local. ` +
        `Never fall back to local ssh or shell commands if the connection drops or a tool fails.`
      )
    } else if (alias && !canAct) {
      const blocked = approval === 'never'
        ? 'the session approval policy is "never", so approval-required remote actions are rejected without a prompt'
        : 'no approval channel is available'
      lines.push(
        `SSH host ${alias} is connected, but the current permission mode (${mode || 'restricted'}) does not permit remote execution without approval: ${blocked}. ` +
        `Read-only ssh_status and ssh_output are available. Do NOT retry remote actions or fall back to local ssh or shell commands; only the user can switch to a permission mode or approval policy that allows remote actions.`
      )
    } else if (!alias) {
      const row = sessions.get(scope?.id)
      const info = sessionRestoreInfo(row, sessionIdOf(scope))
      if (info?.lastAlias) {
        const autoAllowed = canAct && getHostPolicy(policy, info.lastAlias).autoConnect
        if (info.dropped) {
          lines.push(
            `Previous SSH connection to ${info.lastAlias} was lost. Do NOT fall back to local ssh or shell commands to reach this host. ` +
            (autoAllowed
              ? `Call ssh_connect with host "${info.lastAlias}" to reconnect if needed, or ask the user to reconnect.`
              : `Inform the user that the SSH connection dropped and ask them to reconnect in the SSH panel before running remote commands.`)
          )
        } else {
          lines.push(
            `This session previously used SSH host ${info.lastAlias}, which is not currently connected. Do NOT fall back to local ssh or shell commands to reach this host. ` +
            (autoAllowed
              ? `Call ssh_connect with host "${info.lastAlias}" if remote access is needed, or ask the user to restore the connection.`
              : `Ask the user to restore the SSH connection in the SSH panel if remote access is needed.`)
          )
        }
      }
    }
    const auto = canAct ? autoHostsWithMeta().filter(h => h.alias !== alias) : []
    if (auto.length) {
      const list = auto.map(h => h.note ? `${h.alias} (${h.note})` : h.alias).join(', ')
      lines.push(`SSH hosts enabled for autonomous on-demand connection via ssh_connect: ${list}.`)
    }
    return lines.join('\n')
  }})

  const action = (agent, kind, data, signal) => {
    if (agent?.id && agent?.session) {
      const existing = sessions.get(agent.id)
      if (existing) existing.session = agent.session
    }
    return dispatch(sessions, agent?.id, kind, data, signal, agent?.session)
  }
  action.manage = async (scope, kind, data, signal) => {
    if (typeof scope !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(scope)) throw Error('Invalid SSH management scope')
    if (kind === 'dispose') { await release(management, scope); return { disposed: true } }
    return dispatch(management, scope, kind, data, signal)
  }

  function touch(map, id, row) {
    if (map !== management || !row) return
    clearTimeout(row.timer)
    row.timer = setTimeout(() => { void release(map, id) }, idleMs)
    row.timer.unref?.()
  }

  async function dispatch(map, id, kind, data, signal, sessionRef) {
    signal?.throwIfAborted()
    if (!id || !data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid SSH request')
    let row = map.get(id)
    if (row && sessionRef) row.session = sessionRef
    if (kind !== 'status' && kind !== 'overview') touch(map, id, row)
    const overview = () => buildOverview(map === sessions ? id : data.agentId, map === management ? row : undefined)
    const status = () => {
      const restore = map === sessions ? sessionRestoreInfo(row, sessionIdOf(sessionRef || row?.session)) : null
      const cfgPath = activeConfigFile()
      const customCfg = !file && path.resolve(cfgPath) !== path.resolve(defaultConfigPath) ? path.resolve(cfgPath) : ''
      return {
        ...(row?.entry ? { ...describe(row.entry, currentRevision()), defaultCwd: getHostPolicy(readPolicy(file), row.entry.alias).defaultCwd } : {}),
        ...(row?.entry?.engine?.status() ?? {host:'', hosts:[]}),
        vault: trackedVault.available,
        ...(customCfg ? { configPath: customCfg } : {}),
        ...(row?.entry?.isolated ? {isolated: true} : {}),
        ...(row?.login ? {switching: row.login.alias} : {}),
        ...(restore ? {
          lastAlias: restore.lastAlias,
          dropped: restore.dropped,
          ...(restore.dropReason ? { dropReason: restore.dropReason } : {}),
          ...(restore.poolOnline ? { poolOnline: true } : {}),
        } : {}),
      }
    }
    switch (kind) {
      case 'switcher': {
        const { hosts, revision } = overview()
        return { revision, hosts: hosts.map(({ sessions, ...host }) => host) }
      }
      case 'config': {
        const cfgPath = activeConfigFile()
        return {
          ...readConfig(cfgPath),
          configPath: path.resolve(cfgPath),
          configDir: path.dirname(path.resolve(cfgPath)),
          defaultConfigPath: path.resolve(defaultConfigPath),
          isCustomConfig: !file && path.resolve(cfgPath) !== path.resolve(defaultConfigPath),
          canPickDir: canPickDir(),
        }
      }
      case 'preview': return previewConfig(data, activeConfigFile())
      case 'save': return saveConfig(data, activeConfigFile())
      case 'setConfigPath': {
        if (map !== management) throw Error('Unknown SSH action')
        if (file) throw Error('SSH config path is fixed in this environment')
        if (typeof data.path !== 'string') throw Error('Invalid SSH config path')
        saveGlobalPolicy({ sshConfigPath: data.path }, file)
        const cfgPath = activeConfigFile()
        let config = null
        try {
          config = {
            ...readConfig(cfgPath),
            configPath: path.resolve(cfgPath),
            configDir: path.dirname(path.resolve(cfgPath)),
            defaultConfigPath: path.resolve(defaultConfigPath),
            isCustomConfig: path.resolve(cfgPath) !== path.resolve(defaultConfigPath),
            canPickDir: canPickDir(),
          }
        } catch {}
        return { overview: overview(), config }
      }
      case 'pickConfigDir': {
        if (map !== management) throw Error('Unknown SSH action')
        const cap = dirPicker()?.capability?.()
        if (!cap || cap.kind !== 'native') return { unsupported: true }
        const picked = await cap.pick(signal)
        if (!picked) return { cancelled: true }
        return { path: picked }
      }
      case 'status': return status()
      case 'dismissRestore': {
        if (map !== sessions) throw Error('Unknown SSH action')
        const sid = sessionIdOf(sessionRef || row?.session)
        if (!row) {
          row = { agentId: id, ...(sid ? { session: sid } : {}) }
          map.set(id, row)
        }
        row.dismissedRestore = true
        if (row.entry && !active(row)) await unbind(row)
        forgetSessionHost(sid)
        return status()
      }
      case 'overview': {
        if (map !== management) throw Error('Unknown SSH action')
        return overview()
      }
      case 'globalPolicy': {
        if (map !== management) throw Error('Unknown SSH action')
        saveGlobalPolicy({ connectionMode: data.connectionMode, standbyIdleMin: data.standbyIdleMin }, file)
        refreshAllStandbyTimers()
        return overview()
      }
      case 'policy': {
        if (map !== management) throw Error('Unknown SSH action')
        saveHostPolicy({
          alias: data.alias,
          pinned: data.pinned,
          autoConnect: data.autoConnect,
          connectionMode: data.connectionMode,
          note: data.note,
          defaultCwd: data.defaultCwd,
        }, file)
        return overview()
      }
      case 'metricsConfig': {
        if (map !== management) throw Error('Unknown SSH action')
        saveMetricsConfig({ alias: data.alias, custom: data.custom, inherit: data.inherit === true }, file)
        return overview()
      }
      case 'disconnectSession': {
        if (map !== management) throw Error('Unknown SSH action')
        if (typeof data.agentId !== 'string' || !data.agentId) throw Error('Invalid SSH session')
        const target = sessions.get(data.agentId)
        if (target && (!data.alias || target.entry?.alias === data.alias || target.login?.alias === data.alias)) {
          forgetSessionHost(sessionIdOf(target.session))
          await release(sessions, data.agentId)
        }
        return overview()
      }
      case 'disconnectHost': {
        if (map !== management) throw Error('Unknown SSH action')
        if (typeof data.alias !== 'string' || !data.alias || data.alias.length > 255) throw Error('Invalid SSH alias')
        await disconnectHostAll(data.alias)
        return overview()
      }
      case 'listDir':
      case 'downloadFile':
      case 'uploadFile':
      case 'readFile':
      case 'mkdir':
      case 'renameFile':
      case 'removeFile': {
        if (map !== management) throw Error('Unknown SSH action')
        const session = data.sessionOnly ? sessions.get(data.agentId) : null
        if (data.sessionOnly && !active(session)) throw Error('SSH 会话已切换，请刷新后重试')
        const entry = requireEntry(data, session || row, data.sessionOnly === true)
        const { engine, alias, connectionId } = entry
        if (kind === 'listDir') {
          const dir = data.path || getHostPolicy(readPolicy(file), alias).defaultCwd || '.'
          return { ...await engine.listDir(dir, signal, data.offset), connectionId }
        }
        if (!data.connectionId) throw Error('请先刷新远程目录')
        switch (kind) {
          case 'downloadFile': return engine.downloadBytes(data.path, signal)
          case 'uploadFile':
            try { return await engine.uploadBytes(data.dir, data.name, data.base64, data.overwrite === true, signal) }
            catch (err) {
              if (err?.code === 'EEXIST' && !data.overwrite) return { exists: true }
              throw err
            }
          case 'readFile': return engine.readTextFile(data.path, signal)
          case 'mkdir': return engine.mkdir(data.dir, data.name, signal)
          case 'renameFile': return engine.renamePath(data.path, data.newName, signal)
          case 'removeFile': return engine.removePath(data.path, data.kind, signal)
        }
        break
      }
      case 'credential': {
        if (typeof data.alias !== 'string' || !data.alias || data.alias.length > 255) throw Error('Invalid SSH alias')
        const key = vaultKey(data.alias)
        try {
          const saved = trackedVault.available && await trackedVault.has(key)
          return { saved: !!saved, available: !!trackedVault.available }
        } catch { presence.delete(key); return { saved: false, available: false } }
      }
      case 'forget': {
        if (!trackedVault.available || typeof data.alias !== 'string' || !data.alias || data.alias.length > 255) throw Error('无法删除保存的 SSH 密码')
        if (row?.login && !row.login.done) throw Error('请先完成或取消认证')
        const removed = await trackedVault.remove(vaultKey(data.alias))
        return { removed: !!removed }
      }
      case 'connect': {
        const { alias, password, revision, save, force, standby } = data
        const cfgPath = activeConfigFile()
        const config = readConfig(cfgPath)
        if (revision !== undefined && config.revision !== revision) throw Error('SSH 配置已更改，请刷新后重试')
        if (!config.hosts.some(h => h.alias === alias)) throw Error('请选择已配置的 SSH 主机')
        if (password !== undefined) {
          if (typeof password !== 'string' || !password || password.length > 8192 || password.includes('\0') || !password.isWellFormed()) throw Error('无效的 SSH 密码')
          if (save === true && !trackedVault.available) throw Error('系统凭据管理器不可用')
        }
        if (!row) {
          row = map === sessions ? { agentId: id, ...(sessionRef ? { session: sessionRef } : {}) } : {}
          map.set(id, row)
          touch(map, id, row)
        } else {
          if (map === sessions && !row.agentId) row.agentId = id
          if (sessionRef) row.session = sessionRef
        }
        cancel(row)
        const policy = readPolicy(file)
        const isIsolated = map === sessions && resolveConnectionMode(policy, alias) === 'isolated'
        // Reuse an already-live pooled connection in shared mode when another session or
        // standby pool holds it for the same config revision (unless force reconnect or password verification).
        if (!isIsolated && !force && password === undefined && row.entry?.alias !== alias) {
          const pooled = reusableEntry(alias, config.revision)
          if (pooled) {
            if (map === management && standby === true) pooled.refs.add(standbyRow)
            row.dismissedRestore = false
            bind(row, pooled)
            if (map === sessions) rememberSessionHost(sessionIdOf(sessionRef || row.session), alias)
            return status()
          }
        }
        // Commit the candidate only after authentication and any vault write.
        // A late result from a cancelled/replaced request has no authority.
        const engine = make()
        const attempt = login(engine, alias, trackedVault, undefined, {
          password, save: save === true,
          sshConfigPath: cfgPath,
          unchanged() { return currentRevision() === config.revision },
          finish(success) {
            if (row.login !== attempt) return
            row.login = undefined
            if (!success) { retire(engine); return }
            const entry = isIsolated
              ? createIsolatedEntry(alias, engine, config.revision)
              : promotePoolEntry(alias, engine, config.revision)
            if (!isIsolated && map === management && standby === true) entry.refs.add(standbyRow)
            row.dismissedRestore = false
            bind(row, entry)
            if (map === sessions) rememberSessionHost(sessionIdOf(sessionRef || row.session), alias)
          },
        })
        row.login = Object.assign(attempt, { engine, isolated: isIsolated })
        const result = await attempt.start(signal)
        return result.challenge ? result : { ...result, ...status() }
      }
      case 'answer': {
        if (!row?.login?.answer) throw Error('SSH 验证已过期，请重新连接')
        const result = await row.login.answer(data, signal)
        return result.challenge ? result : { ...result, ...status() }
      }
      case 'cancel':
        if (row?.login && (!data.alias || row.login.alias === data.alias)) await cancel(row)
        return status()
      case 'disconnect': {
        if (data.alias && data.alias !== row?.entry?.engine?.status().host && data.alias !== row?.login?.alias) throw Error('SSH target changed')
        const stop = cancel(row)
        if (row?.entry && (!data.alias || data.alias === row.entry.engine.status().host)) {
          await unbind(row)
        }
        if (map === sessions) forgetSessionHost(sessionIdOf(sessionRef || row?.session))
        await stop
        return status()
      }
      case 'metrics': {
        if (map === sessions && !active(row)) throw Error('请先连接这台主机')
        return sampleMetrics(requireEntry(data, row, map === sessions), signal, true, data.refresh)
      }
      default: throw Error('Unknown SSH action')
    }
  }

  function formatStdinPreview(stdin, maxChars, singleLine = false) {
    if (typeof stdin !== 'string' || !stdin.length) return ''
    const bytes = Buffer.byteLength(stdin, 'utf8')
    const lines = Math.max(1, stdin.endsWith('\n') ? stdin.split('\n').length - 1 : stdin.split('\n').length)
    const raw = singleLine ? stdin.replace(/\s+/g, ' ').trim() : stdin
    const body = raw.length > maxChars ? raw.slice(0, maxChars) + '…' : raw
    return singleLine
      ? ` [stdin ${lines}L/${bytes}B: ${body}]`
      : `\n# stdin (${lines} lines, ${bytes} bytes)\n${body}`
  }

  async function ensureApproval(name, args, alias, { agent, signal, callId }) {
    const mode = sandboxMode(agent)
    if (mode === 'danger-full-access') return
    if (!mode) throw Error('SSH requires an authorized connection and permission.')
    const service = approvalService()
    if (!service) throw Error('SSH requires Full access or an available approval channel.')
    const reason = name === 'ssh_connect' ? `Connect SSH host ${alias}`
      : name === 'ssh_exec' ? `Execute SSH command on ${alias}: ${String(args.command || '').slice(0, 120)}${formatStdinPreview(args.stdin, 160, true)}`
      : name === 'ssh_upload' ? `Upload ${args.localPath} to ${alias}:${args.remotePath}`
      : `Download ${alias}:${args.remotePath} to ${args.localPath}`
    const outcome = await service.request({
      agent,
      toolName: name,
      ...(callId !== undefined ? { callId } : {}),
      reason,
      signal,
    })
    if (outcome === 'allowed-once') return
    if (outcome === 'cancelled') throw Error('SSH operation cancelled.')
    if (outcome === 'unavailable') throw Error('SSH approval is unavailable; no prompt was shown.')
    if (outcome === 'rejected') {
      throw Error(approvalPolicy(agent) === 'never'
        ? 'SSH action blocked: the session approval policy is "never", so approval-required remote actions are rejected without a prompt. ssh_status and ssh_output remain read-only.'
        : 'SSH operation was not approved by the user.')
    }
    throw Error('SSH operation was not approved.')
  }

  async function silentConnectForAgent(agent, alias, signal, callId) {
    const cfgPath = activeConfigFile()
    const config = readConfig(cfgPath)
    const policy = readPolicy(file)
    if (!config.hosts.some(h => h.alias === alias) || !getHostPolicy(policy, alias).autoConnect) {
      throw Error(`SSH host "${alias}" is not enabled for autonomous agent connection.`)
    }
    let row = sessions.get(agent.id)
    if (!row) {
      row = { agentId: agent.id, ...(agent?.session ? { session: agent.session } : {}) }
      sessions.set(agent.id, row)
    } else {
      row.agentId = agent.id
      if (agent?.session) row.session = agent.session
    }
    if (row.login) throw Error('An SSH login is already in progress for this session.')
    const isIsolated = resolveConnectionMode(policy, alias) === 'isolated'
    const controller = new AbortController()
    signal = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal
    const attempt = row.login = { alias, isolated: isIsolated, cancel: () => controller.abort() }
    const validate = () => {
      signal.throwIfAborted()
      const latest = readPolicy(file)
      if (sessions.get(agent.id) !== row || row.login !== attempt || !canAuthorize(agent) ||
          !getHostPolicy(latest, alias).autoConnect || currentRevision() !== config.revision ||
          resolveConnectionMode(latest, alias) !== resolveConnectionMode(policy, alias)) {
        throw Error('SSH target or permission changed.')
      }
    }
    let engine, triedVault = false
    try {
      await ensureApproval('ssh_connect', { host: alias }, alias, { agent, signal, callId })
      validate()
      const pooled = !isIsolated && reusableEntry(alias, config.revision)
      if (pooled) {
        row.dismissedRestore = false
        bind(row, pooled)
        rememberSessionHost(sessionIdOf(agent), alias)
        return { status: 'ok', text: 'Connected to ' + alias + ' (reused active SSH connection).' }
      }
      engine = attempt.engine = make()
      await engine.connect(alias, signal, {
        sshConfigPath: cfgPath,
        promptAuth: async req => {
          if (req.kind !== 'password' || req.alias !== alias || triedVault || !trackedVault.available || !req.fingerprint?.startsWith('SHA256:')) {
            return undefined
          }
          triedVault = true
          try {
            const raw = await trackedVault.read(vaultKey(alias))
            const saved = raw ? JSON.parse(raw) : null
            const target = formatCredentialHostKey(req)
            if (saved?.target === target && saved.fingerprint === req.fingerprint && typeof saved.value === 'string') {
              return saved.value
            }
          } catch {}
          return undefined
        },
      })
      validate()
      const entry = isIsolated
        ? createIsolatedEntry(alias, engine, config.revision)
        : promotePoolEntry(alias, engine, config.revision)
      row.dismissedRestore = false
      bind(row, entry)
      rememberSessionHost(sessionIdOf(agent), alias)
      return { status: 'ok', text: isIsolated ? `Connected to ${alias} (dedicated isolated SSH connection).` : `Connected to ${alias}.` }
    } catch (err) {
      await retire(engine)
      const hint = ['host_key_rejected', 'auth_failed'].includes(err?.code)
        ? ` Ask the user to connect to "${alias}" once manually in the SSH switcher to verify the host key or save credentials.`
        : ''
      throw Error(`${err?.message || 'SSH connection failed.'}${hint}`)
    } finally {
      if (row.login === attempt) row.login = undefined
    }
  }

  for (const [name, [description, properties, required]] of Object.entries(specs)) {
    const sftp = name === 'ssh_upload' || name === 'ssh_download'
    const readOnlyTool = name === 'ssh_status' || name === 'ssh_output'
    const terminal = name === 'ssh_exec' ? {
      presentCall: args => ({
        card: 'terminal',
        title: `SSH · ${args.host}`,
        description: `${args.command || ''}${formatStdinPreview(args.stdin, 400, false)}`,
        cwd: args.cwd,
      }),
      presentResult: (_, r) => ({card:'terminal', output:r.content.filter(c => c.type === 'text').map(c => c.text).join('\n'), exitCode:r.meta?.exitCode}),
    } : {}
    ctx.tools.register({
      name, description, parameters:{type:'object', properties, required, additionalProperties:false}, output, timeoutMs:615000, ...terminal,
      async execute(args, {agent, signal, callId}) {
        if (name === 'ssh_connect') {
          if (!agent?.id || !canAttempt(agent)) throw Error('SSH requires permission to connect.')
          if (typeof args?.host !== 'string' || !args.host) throw Error('Invalid SSH host')
          return silentConnectForAgent(agent, args.host, signal, callId)
        }
        const row = sessions.get(agent?.id)
        const alias = selected(agent)
        const mode = sandboxMode(agent)
        if (name === 'ssh_status') {
          if (!mode) throw Error('SSH status requires an active session.')
          if (!alias) {
            if (args?.metrics) throw Error('No SSH host is currently connected.')
            const restore = sessionRestoreInfo(row, sessionIdOf(agent))
            const canAct = canAuthorize(agent)
            const approval = approvalPolicy(agent)
            const diag = {
              connected: false,
              host: '',
              permissionMode: mode,
              canExecute: canAct,
              approvalPolicy: approval ?? null,
              ...(restore ? { lastAlias: restore.lastAlias, dropped: restore.dropped, ...(restore.dropReason ? { dropReason: restore.dropReason } : {}), ...(restore.poolOnline ? { poolOnline: true } : {}) } : {}),
              autoConnectHosts: canAct ? autoHostsWithMeta().map(h => ({ alias: h.alias, note: h.note, defaultCwd: h.defaultCwd })) : [],
            }
            return { text: JSON.stringify(diag), data: diag, status: 'ok' }
          }
          if (args?.host && args.host !== alias) throw Error('SSH target changed. Check current session target.')
          const state = args?.metrics
            ? await sampleMetrics(requireEntry({alias}, row, true), signal, false, false)
            : await action(agent, 'status', {alias}, signal)
          // Connection handles and configuration files belong to owner UI controls.
          const { connectionId, connectedConfigPath, configPath, ...snapshot } = state
          const data = args?.metrics ? snapshot : {
            ...snapshot,
            canExecute: canAuthorize(agent),
            approvalPolicy: approvalPolicy(agent) ?? null,
          }
          return { text: JSON.stringify(data), data, status: 'ok' }
        }
        if (!row || !alias || !mode) throw Error('SSH requires an authorized connection and full access.')
        if (!readOnlyTool && !canAttempt(agent)) throw Error('SSH requires Full access or an available approval channel.')
        if (name !== 'ssh_output' && args?.host !== alias) throw Error('SSH target changed. Check current session target.')
        if (args.timeout !== undefined && (!Number.isInteger(args.timeout) || args.timeout < 1 || args.timeout > 600)) throw Error('Invalid SSH timeout')
        const engine = row.entry?.engine
        if (!readOnlyTool) {
          requireEntry({alias}, row, true)
          await ensureApproval(name, args, alias, { agent, signal, callId })
        }
        const cwd = sftp ? await ctx.workingDirectory.ensure(agent, signal) : undefined
        if (selected(agent) !== alias || sessions.get(agent.id)?.entry?.engine !== engine || (!readOnlyTool && !canAuthorize(agent))) {
          throw Error('SSH target or permission changed.')
        }
        if (!readOnlyTool) requireEntry({alias}, row, true)
        let execArgs = args
        if (name === 'ssh_exec' && !args.cwd) {
          const defaultCwd = getHostPolicy(readPolicy(file), alias).defaultCwd
          if (defaultCwd) execArgs = { ...args, cwd: defaultCwd }
        }
        const result = await engine.run(name, execArgs, signal, cwd, agent.id)
        if (!['ok', 'nonzero'].includes(result.status)) throw Error(result.text)
        return result
      },
    }, {
      when: ({agent}) => {
        if (name === 'ssh_connect') return autoHostsWithMeta().length > 0 && canAuthorize(agent)
        const mode = sandboxMode(agent)
        if (!mode) return false
        if (name === 'ssh_status') {
          return !!(selected(agent) || (canAuthorize(agent) && autoHostsWithMeta().length > 0) || sessionRestoreInfo(sessions.get(agent?.id), sessionIdOf(agent)))
        }
        if (!selected(agent)) return false
        if (readOnlyTool) return true
        return canAuthorize(agent)
      },
    })
  }
  return action
}
