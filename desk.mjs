import { createEngine } from './engine.mjs'
import { login, vaultKey } from './auth.mjs'
import { vault as windowsVault } from './vault.mjs'
import { readConfig, previewConfig, saveConfig } from './config.mjs'
import { readPolicy, getHostPolicy, saveHostPolicy, saveMetricsConfig } from './policy.mjs'
import { formatCredentialHostKey } from './core/transport.mjs'

const str = description => ({type:'string',description})
const int = description => ({type:'integer',description})
const host = str('Exact current SSH alias from the session context. Switching machines requires user selection or ssh_connect for allowed hosts.')
const timeout = int('Maximum time in seconds, 1–600.')
const transfer = {host, localPath:str('Local file or directory, relative to the session directory or absolute.'), remotePath:str('Remote path.'), recursive:{type:'boolean'}, overwrite:{type:'boolean',description:'Allow replacement of existing files. Defaults to false.'}, timeout}
const specs = {
  ssh_connect:['Connect this session to an SSH host that the user enabled for autonomous agent access (reuses an active/standby pooled connection when available).', {host:str('Exact SSH alias listed as available for ssh_connect.')}, ['host']],
  ssh_exec:['Execute a command on the SSH host authorized for this session. If the connection drops, verify remote state before retrying.', {host,command:str('Remote shell command.'),cwd:str('Remote working directory.'),timeout}, ['host','command']],
  ssh_output:['Read a page of a truncated SSH command result from this connection.', {outputId:str('Full ID returned by ssh_exec.'),offset:int('First line, starting at 1.'),limit:int('Maximum lines.'),tail:int('Read the last N lines.')}, ['outputId']],
  ssh_upload:['Upload a file or directory over SFTP to the selected SSH host.',transfer,['host','localPath','remotePath']],
  ssh_download:['Download a file or directory over SFTP from the selected SSH host.',transfer,['host','remotePath','localPath']],
  ssh_status:['Read the current connection or sample Linux resource usage on the selected host.',{host,metrics:{type:'boolean',description:'Run read-only Linux resource checks.'}},['host']],
}
const connected = state => state?.hosts.find(h => h.alias === state.host && h.status === 'connected')?.alias
const output = {
  schema:{type:'object',properties:{text:{type:'string'},status:{type:'string'},exitCode:{type:'integer'},outputId:{type:'string'}},required:['text']},
  render(_,v){return [{type:'text',text:[v.text, v.exitCode != null ? `exit ${v.exitCode}` : '',v.outputId ? `outputId ${v.outputId}` : ''].filter(Boolean).join('\n') || v.status || 'OK'}]},
  presentationMeta(_,v){return v.exitCode == null ? {} : {exitCode:v.exitCode}},
}

export function installDesk(ctx, make = createEngine, file, vault = windowsVault, idleMs = 600000) {
  // Only the sessions map authorizes agent tools. Pooled engines are shared across
  // sessions and management views for reuse without granting agent permissions.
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
  const hasApproval = () => typeof approver()?.request === 'function'
  const canAuthorize = agent => {
    const mode = sandboxMode(agent)
    return mode === 'danger-full-access' || (!!mode && hasApproval())
  }
  const active = row => !row?.login && connected(row?.entry?.engine?.status())
  const selected = agent => active(sessions.get(agent?.id))

  function autoHosts() {
    try {
      const config = readConfig(file)
      const policy = readPolicy(file)
      return config.hosts.filter(h => getHostPolicy(policy, h.alias).autoConnect).map(h => h.alias)
    } catch { return [] }
  }

  function retire(engine) {
    if (!engine) return
    const work = Promise.resolve().then(() => engine.dispose()).catch(() => {}).finally(() => closing.delete(work))
    closing.add(work)
    return work
  }

  function unbind(row) {
    const entry = row?.entry
    if (!entry) return
    row.entry = undefined
    entry.refs.delete(row)
    if (entry.refs.size === 0) {
      if (pool.get(entry.alias) === entry) pool.delete(entry.alias)
      return retire(entry.engine)
    }
  }

  function bind(row, entry) {
    if (row.entry === entry) return
    const prev = unbind(row)
    row.entry = entry
    entry.refs.add(row)
    return prev
  }

  function promotePoolEntry(alias, engine, revision) {
    const existing = pool.get(alias)
    const entry = { alias, engine, revision, refs: new Set() }
    pool.set(alias, entry)
    if (existing && existing !== entry) {
      // Detach existing pool slot; old refs keep their old entry until released or replaced.
      if (existing.refs.size === 0) retire(existing.engine)
    }
    return entry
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
      if (row.entry?.alias === alias) waits.push(unbind(row))
    }
    const entry = pool.get(alias)
    if (entry) {
      entry.refs.delete(standbyRow)
      pool.delete(alias)
      for (const r of [...entry.refs]) { r.entry = undefined; entry.refs.delete(r) }
      waits.push(retire(entry.engine))
    }
    await Promise.all(waits)
  }

  function reusableEntry(alias, revision) {
    const entry = pool.get(alias)
    if (!entry || entry.revision !== revision) return null
    return connected(entry.engine.status()) === alias ? entry : null
  }

  function findLiveEngine(alias, preferredAgentId, manageRow) {
    if (manageRow && active(manageRow) === alias) return manageRow.entry.engine
    if (preferredAgentId) {
      const sRow = sessions.get(preferredAgentId)
      if (sRow && active(sRow) === alias) return sRow.entry.engine
    }
    const pooled = pool.get(alias)
    if (pooled && connected(pooled.engine.status()) === alias) return pooled.engine
    for (const sRow of sessions.values()) {
      if (active(sRow) === alias) return sRow.entry.engine
    }
    return null
  }

  function buildOverview() {
    let config = { hosts: [], revision: '', text: '' }
    try { config = readConfig(file) } catch {}
    const policy = readPolicy(file)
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
      let title = ''
      try { title = (row.session && ctx.get?.('sessionTitle')?.get?.(row.session)?.title) || '' } catch {}
      const summary = { agentId, title, alias, status, activeChannels, lastError }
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
      const isLive = hasConnectedSession || pHost?.status === 'connected'
      const hasError = !isLive && (pHost?.status === 'error' || boundSessions.some(s => s.status === 'error'))
      const poolState = hasConnecting ? 'connecting'
        : hasConnectedSession ? 'active'
        : isLive ? 'standby'
        : hasError ? 'error'
        : 'offline'
      const activeChannels = Math.max(pHost?.activeChannels || 0, ...boundSessions.map(s => s.activeChannels || 0), 0)
      const lastError = pHost?.lastError || boundSessions.find(s => s.lastError)?.lastError || ''
      const hostPolicy = getHostPolicy(policy, alias)
      return {
        alias,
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
        autoConnect: hostPolicy.autoConnect,
        sessions: boundSessions,
      }
    })
    return {
      revision: config.revision,
      vault: !!trackedVault.available,
      hosts: hostRows,
      sessions: allSessions,
      metricsConfig: policy.metrics,
      policyFile: policy.file,
    }
  }

  ctx.on('agent/disposed', ({agent}) => { void release(sessions, agent.id) })
  ctx.effect(() => () => {
    const poolEngines = [...pool.values()].map(e => retire(e.engine))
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
    if (row && row.turn !== turn) { row.turn = turn; row.entry?.engine?.resetTurnBudget() }
    return next()
  })
  ctx.systemPrompt.context({name:'ssh-target', order:880, interpolate:false, text:({scope}) => {
    const alias = selected(scope)
    const mode = sandboxMode(scope)
    const canAct = canAuthorize(scope)
    const lines = []
    if (alias && canAct) {
      const gate = mode === 'danger-full-access'
        ? 'Use ssh_exec for remote work.'
        : 'Remote commands and transfers require user approval via DSH in the current permission mode; ssh_status is read-only.'
      lines.push(`Current SSH target is ${alias}. ${gate} Standard shell and file tools remain local.`)
    }
    const auto = canAct ? autoHosts().filter(h => h !== alias) : []
    if (auto.length) {
      lines.push(`SSH hosts enabled for autonomous on-demand connection via ssh_connect: ${auto.join(', ')}.`)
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
    const status = () => ({
      ...(row?.entry?.engine?.status() ?? {host:'', hosts:[]}),
      vault: trackedVault.available,
      ...(row?.login ? {switching: row.login.alias} : {}),
    })
    switch (kind) {
      case 'config': return readConfig(file)
      case 'preview': return previewConfig(data, file)
      case 'save': return saveConfig(data, file)
      case 'status': return status()
      case 'overview': {
        if (map !== management) throw Error('Unknown SSH action')
        return buildOverview()
      }
      case 'policy': {
        if (map !== management) throw Error('Unknown SSH action')
        saveHostPolicy({ alias: data.alias, autoConnect: data.autoConnect }, file)
        return buildOverview()
      }
      case 'metricsConfig': {
        if (map !== management) throw Error('Unknown SSH action')
        saveMetricsConfig({ custom: data.custom }, file)
        return buildOverview()
      }
      case 'disconnectSession': {
        if (map !== management) throw Error('Unknown SSH action')
        if (typeof data.agentId !== 'string' || !data.agentId) throw Error('Invalid SSH session')
        const target = sessions.get(data.agentId)
        if (target && (!data.alias || target.entry?.alias === data.alias || target.login?.alias === data.alias)) {
          await release(sessions, data.agentId)
        }
        return buildOverview()
      }
      case 'disconnectHost': {
        if (map !== management) throw Error('Unknown SSH action')
        if (typeof data.alias !== 'string' || !data.alias || data.alias.length > 255) throw Error('Invalid SSH alias')
        await disconnectHostAll(data.alias)
        return buildOverview()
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
        const config = readConfig(file)
        if (revision !== undefined && config.revision !== revision) throw Error('SSH 配置已更改，请刷新后重试')
        if (!config.hosts.some(h => h.alias === alias)) throw Error('请选择已配置的 SSH 主机')
        if (password !== undefined) {
          if (typeof password !== 'string' || !password || password.length > 8192 || password.includes('\0') || !password.isWellFormed()) throw Error('无效的 SSH 密码')
          if (save === true && !trackedVault.available) throw Error('Windows 凭据管理器不可用')
        }
        if (!row) { row = sessionRef ? { session: sessionRef } : {}; map.set(id, row); touch(map, id, row) }
        else if (sessionRef) row.session = sessionRef
        cancel(row)
        // Reuse an already-live pooled connection when another session or standby pool
        // holds it for the same config revision (unless force reconnect or password verification).
        if (!force && password === undefined && row.entry?.alias !== alias) {
          const pooled = reusableEntry(alias, config.revision)
          if (pooled) {
            if (map === management && standby === true) pooled.refs.add(standbyRow)
            await bind(row, pooled)
            return status()
          }
        }
        // Commit the candidate only after authentication and any vault write.
        // A late result from a cancelled/replaced request has no authority.
        const engine = make()
        const attempt = login(engine, alias, trackedVault, undefined, {
          password, save: save === true,
          unchanged() { try { return readConfig(file).revision === config.revision } catch { return false } },
          finish(success) {
            if (row.login !== attempt) return
            row.login = undefined
            if (!success) { retire(engine); return }
            const entry = promotePoolEntry(alias, engine, config.revision)
            if (map === management && standby === true) entry.refs.add(standbyRow)
            bind(row, entry)
          },
        })
        row.login = Object.assign(attempt, { engine })
        return attempt.start(signal)
      }
      case 'answer': {
        if (!row?.login) throw Error('SSH 验证已过期，请重新连接')
        return row.login.answer(data, signal)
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
        await stop
        return status()
      }
      case 'metrics': {
        const custom = readPolicy(file).metrics.custom
        if (map === management) {
          const targetAlias = data.alias || active(row)
          if (!targetAlias) throw Error('请先连接这台主机')
          const liveEngine = findLiveEngine(targetAlias, data.agentId, row)
          if (!liveEngine) throw Error('请先连接这台主机')
          return liveEngine.metrics(signal, custom)
        }
        const current = active(row)
        if (!current || (data.alias && data.alias !== current)) throw Error('请先连接这台主机')
        return row.entry.engine.metrics(signal, custom)
      }
      default: throw Error('Unknown SSH action')
    }
  }

  async function ensureApproval(name, args, alias, { agent, signal, callId }) {
    const mode = sandboxMode(agent)
    if (mode === 'danger-full-access') return
    if (!mode) throw Error('SSH requires an authorized connection and permission.')
    const service = approver()
    if (typeof service?.request !== 'function') throw Error('SSH requires Full access or user approval.')
    const reason = name === 'ssh_connect' ? `Connect SSH host ${alias}`
      : name === 'ssh_exec' ? `Execute SSH command on ${alias}: ${String(args.command || '').slice(0, 120)}`
      : name === 'ssh_upload' ? `Upload ${args.localPath} to ${alias}:${args.remotePath}`
      : `Download ${alias}:${args.remotePath} to ${args.localPath}`
    const outcome = await service.request({
      agent,
      toolName: name,
      ...(callId !== undefined ? { callId } : {}),
      reason,
      signal,
    })
    if (outcome !== 'allowed-once') {
      throw Error(outcome === 'cancelled' ? 'SSH operation cancelled.' : 'SSH operation was not approved.')
    }
  }

  async function silentConnectForAgent(agent, alias, signal) {
    const config = readConfig(file)
    const policy = readPolicy(file)
    if (!config.hosts.some(h => h.alias === alias) || !getHostPolicy(policy, alias).autoConnect) {
      throw Error(`SSH host "${alias}" is not enabled for autonomous agent connection.`)
    }
    let row = sessions.get(agent.id)
    if (!row) { row = agent?.session ? { session: agent.session } : {}; sessions.set(agent.id, row) }
    else if (agent?.session) row.session = agent.session
    if (row.login) throw Error('An interactive SSH login is already in progress for this session.')
    const pooled = reusableEntry(alias, config.revision)
    if (pooled) {
      await bind(row, pooled)
      return { status: 'ok', text: `Connected to ${alias} (reused active SSH connection).` }
    }
    const engine = make()
    let triedVault = false
    try {
      await engine.connect(alias, signal, {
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
      signal?.throwIfAborted()
      const entry = promotePoolEntry(alias, engine, config.revision)
      await bind(row, entry)
      return { status: 'ok', text: `Connected to ${alias}.` }
    } catch (err) {
      await retire(engine)
      const hint = ['host_key_rejected', 'auth_failed'].includes(err?.code)
        ? ` Ask the user to connect to "${alias}" once manually in the SSH switcher to verify the host key or save credentials.`
        : ''
      throw Error(`${err?.message || 'SSH connection failed.'}${hint}`)
    }
  }

  for (const [name, [description, properties, required]] of Object.entries(specs)) {
    const sftp = name === 'ssh_upload' || name === 'ssh_download'
    const readOnlyTool = name === 'ssh_status' || name === 'ssh_output'
    const terminal = name === 'ssh_exec' ? {
      presentCall: args => ({card:'terminal', title:`SSH · ${args.host}`, description:args.command, cwd:args.cwd}),
      presentResult: (_, r) => ({card:'terminal', output:r.content.filter(c => c.type === 'text').map(c => c.text).join('\n'), exitCode:r.meta?.exitCode}),
    } : {}
    ctx.tools.register({
      name, description, parameters:{type:'object', properties, required, additionalProperties:false}, output, timeoutMs:615000, ...terminal,
      async execute(args, {agent, signal, callId}) {
        if (name === 'ssh_connect') {
          if (!agent?.id || !canAuthorize(agent)) throw Error('SSH requires permission to connect.')
          if (typeof args?.host !== 'string' || !args.host) throw Error('Invalid SSH host')
          const cfg = readConfig(file), pol = readPolicy(file)
          if (!cfg.hosts.some(h => h.alias === args.host) || !getHostPolicy(pol, args.host).autoConnect) {
            throw Error(`SSH host "${args.host}" is not enabled for autonomous agent connection.`)
          }
          await ensureApproval(name, args, args.host, { agent, signal, callId })
          return silentConnectForAgent(agent, args.host, signal)
        }
        const row = sessions.get(agent?.id)
        const alias = selected(agent)
        const mode = sandboxMode(agent)
        if (!row || !alias || !mode) throw Error('SSH requires an authorized connection and full access.')
        if (!readOnlyTool && mode !== 'danger-full-access' && !hasApproval()) throw Error('SSH requires an authorized connection and full access.')
        if (name !== 'ssh_output' && args?.host !== alias) throw Error('SSH target changed. Check current session target.')
        if (args.timeout !== undefined && (!Number.isInteger(args.timeout) || args.timeout < 1 || args.timeout > 600)) throw Error('Invalid SSH timeout')
        if (name === 'ssh_status') {
          const state = await action(agent, args.metrics ? 'metrics' : 'status', {alias}, signal)
          return { text: JSON.stringify(state), status: 'ok' }
        }
        const engine = row.entry?.engine
        if (!readOnlyTool) await ensureApproval(name, args, alias, { agent, signal, callId })
        const cwd = sftp ? await ctx.workingDirectory.ensure(agent, signal) : undefined
        if (selected(agent) !== alias || sessions.get(agent.id)?.entry?.engine !== engine || !canAuthorize(agent)) {
          throw Error('SSH target or permission changed.')
        }
        const result = await engine.run(name, args, signal, cwd)
        if (!['ok', 'nonzero'].includes(result.status)) throw Error(result.text)
        return result
      },
    }, {
      when: ({agent}) => {
        if (name === 'ssh_connect') return autoHosts().length > 0 && canAuthorize(agent)
        if (!selected(agent)) return false
        const mode = sandboxMode(agent)
        if (mode === 'danger-full-access') return true
        if (!mode) return false
        return readOnlyTool ? hasApproval() : hasApproval()
      },
    })
  }
  return action
}
