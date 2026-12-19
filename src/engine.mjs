import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isAbsolute } from 'node:path';
import { SSHRuntime } from './core/runtime.mjs';
import { OutputStore, stripAnsi } from './core/output.mjs';
import { Ssh2Transport, formatHostKeyFingerprint } from './core/transport.mjs';

const errors = {
  host_key_rejected: 'SSH host key verification failed. Check the trusted known_hosts entry.',
  auth_failed: 'SSH authentication failed. Check your credentials.',
  auth_cancelled: 'SSH authentication cancelled.',
  auth_timeout: 'SSH authentication timed out.',
  unsupported_match: 'SSH Match directives in config or included files are unsupported. Use plain Host blocks for passive resolution.',
  network: 'SSH connection failed. Check the host and port.',
  connect_failed: 'SSH connection failed.',
  timeout: 'SSH operation timed out.',
  aborted: 'SSH operation cancelled.',
  connection_lost: 'SSH connection lost. Check remote state before retrying.',
  denied: 'Connect and select this SSH host first.',
  error: 'SSH operation failed.',
};
const failure = status => ({ status, text: errors[status] ?? errors.error });
const nonempty = s => typeof s === 'string' && s.trim() && !s.includes('\0');
const positive = n => n === undefined || (Number.isSafeInteger(n) && n > 0);
const invalid = { status: 'error', text: 'Invalid SSH tool or arguments.' };
const MAX_BROWSER_FILE_BYTES = 8 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 256 * 1024; // 256 KiB read-only preview cap
const MAX_LIST_ENTRIES = 500;
const MAX_STDIN_BYTES = 512 * 1024; // 512 KiB stdin cap for ssh_exec
const TURN_OUTPUT_LIMIT_BYTES = 131072; // 128 KiB per session turn
const SMALL_OUTPUT_FLOOR_BYTES = 2048; // Always allow short outputs (<= 2 KiB) inline even after turn budget is hit

// Never return local output filenames, authentication errors, or stored commands.
// Filter entire key blocks before truncation or paging can split them.
const customSamplePrefix = '#dsh-ssh-metric\n';
const outputScope = new AsyncLocalStorage();

class SessionOutput extends OutputStore {
  process(text, options) {
    // UI samples never consume the model's output budget or create log files.
    if (options.command === cpuSample || options.command === linuxSample || options.command?.startsWith(customSamplePrefix)) {
      return { output: text.slice(0, 1024), truncated: text.length > 1024 };
    }
    const redacted = text.replace(/-----BEGIN [\w ]*PRIVATE KEY-----[\s\S]*?(?:-----END [\w ]*PRIVATE KEY-----|$)/g, '[private key redacted]');
    const cleaned = options.stripAnsi === false ? redacted : stripAnsi(redacted);
    const totalBytes = Buffer.byteLength(cleaned, 'utf8');
    const remaining = Math.max(0, this.turnLimitBytes - this.turnBytesUsed);
    if (totalBytes > 0 && totalBytes <= SMALL_OUTPUT_FLOOR_BYTES && remaining < totalBytes) {
      const lines = cleaned.endsWith('\n') ? cleaned.split('\n').length - 1 : cleaned.split('\n').length;
      return { output: cleaned, truncated: false, turnBudgetExhausted: false, bytes: totalBytes, lines: Math.max(lines, 1) };
    }
    return super.process(redacted, { ...options, command: '' });
  }
}

// Per-session OutputStore router so multiple DSH sessions sharing a pooled SSH
// transport never share output history or turn output budgets.
class ScopedOutputStore {
  constructor(options) {
    this.options = options;
    this.buckets = new Map();
  }
  bucket(key = outputScope.getStore() || 'default') {
    let entry = this.buckets.get(key);
    if (!entry) {
      entry = { store: new SessionOutput(this.options), prefix: randomUUID() + ':' };
      this.buckets.set(key, entry);
    }
    return entry;
  }
  prefixFor(key) {
    return this.bucket(key).prefix;
  }
  setLimits(limits) {
    this.options = { ...this.options, ...limits };
    for (const { store } of this.buckets.values()) store.setLimits(limits);
  }
  process(text, options) {
    return this.bucket().store.process(text, options);
  }
  readPage(id, options) {
    return this.bucket().store.readPage(id, options);
  }
  getRecord(id) {
    return this.bucket().store.getRecord(id);
  }
  getStats() {
    return this.bucket().store.getStats();
  }
  resetTurn(key) {
    if (key) {
      this.buckets.get(key)?.store.resetTurn();
      return;
    }
    const activeKey = outputScope.getStore();
    if (activeKey) {
      this.buckets.get(activeKey)?.store.resetTurn();
      return;
    }
    for (const { store } of this.buckets.values()) store.resetTurn();
  }
  release(key) {
    const entry = this.buckets.get(key);
    if (!entry) return;
    this.buckets.delete(key);
    entry.store.cleanup();
  }
  cleanup() {
    for (const { store } of this.buckets.values()) store.cleanup();
    this.buckets.clear();
  }
}

// Keep local config evaluation passive (no ssh -G / Match exec). Reject relative
// paths so the workspace cannot supply a key or establish host trust by name.
class SessionRuntime extends SSHRuntime {
  endpoints = new Map();
  async resolveHost(alias) {
    const config = await super.resolveHost(alias);
    if (!config.knownHostsFiles.every(file => isAbsolute(file))) throw new Error('Relative trust file');
    // Pin the login, destination, route, trust files and identity choices for this
    // selection. A config edit must not silently redirect an authorized command.
    const original = this.endpoints.get(alias);
    if (original && original !== JSON.stringify(config)) throw new Error('SSH endpoint changed');
    this.endpoints.set(alias, JSON.stringify(config));
    // A supplied password must actually authenticate the selected host. Keep
    // normal key/agent authentication available to intermediate jump hosts.
    if (alias === this.passwordOnly) return { ...config, identityFiles: [], identitiesOnly: true,
      strictHostKeyChecking: 'ask', kbdInteractiveAuthentication: false };
    return { ...config, identityFiles: config.identityFiles.filter(file => isAbsolute(file)),
      strictHostKeyChecking: this.interactive ? 'ask' : 'yes',
      passwordAuthentication: this.interactive && config.passwordAuthentication,
      kbdInteractiveAuthentication: this.interactive && config.kbdInteractiveAuthentication };
  }
}

function sftpCall(fn) {
  return new Promise((resolve, reject) => {
    fn((err, value) => (err ? reject(err) : resolve(value)));
  });
}

async function resolveRemoteTarget(sftp, rawPath) {
  const trimmed = typeof rawPath === 'string' ? rawPath : '';
  if (!trimmed || trimmed === '.' || trimmed === '~') {
    return sftpCall(cb => sftp.realpath('.', cb));
  }
  if (trimmed.startsWith('~/')) {
    const home = await sftpCall(cb => sftp.realpath('.', cb));
    const joined = path.posix.resolve(home, trimmed.slice(2));
    return sftpCall(cb => sftp.realpath(joined, cb)).catch(() => joined);
  }
  return sftpCall(cb => sftp.realpath(trimmed, cb));
}

// Resolve only the parent for mutations. REALPATH on the leaf follows links.
async function remoteEntry(sftp, raw) {
  if (!nonempty(raw) || raw.endsWith('/') || ['.', '..', '~'].includes(path.posix.basename(raw))) {
    throw new Error('Invalid remote entry.');
  }
  const parent = await resolveRemoteTarget(sftp, path.posix.dirname(raw));
  const full = path.posix.join(parent, path.posix.basename(raw));
  const attrs = await sftpCall(cb => sftp.lstat(full, cb));
  return { full, attrs };
}

function entryKind(attrs) {
  if (!attrs) return 'file';
  if (typeof attrs.isDirectory === 'function' ? attrs.isDirectory() : (attrs.mode & 0o170000) === 0o040000) return 'dir';
  if (typeof attrs.isSymbolicLink === 'function' ? attrs.isSymbolicLink() : (attrs.mode & 0o170000) === 0o120000) return 'link';
  return 'file';
}

function selection(alias, auth) {
  const fingerprints = new Map();
  let lastTransport;
  // All transports, including automatic stale-channel recovery, share the pins.
  // Validate the trust store again on every handshake, even for a pinned key.
  class PinnedTransport extends Ssh2Transport {
    async verifyHostKey(host, key, signal) {
      const fingerprint = formatHostKeyFingerprint(key);
      const endpoint = JSON.stringify([host.hostname, host.port]);
      const pin = fingerprints.get(endpoint);
      if (pin && pin !== fingerprint) return {accepted:false, reason:'SSH host key changed'};
      const result = await super.verifyHostKey(host, key, signal);
      if (result.accepted) fingerprints.set(endpoint, fingerprint);
      return result;
    }
    async withSftp(signal, fn) {
      if (!this.client || !this.connected) throw new Error(errors.connection_lost);
      signal?.throwIfAborted();
      const sftp = await this.openSftp(this.client);
      const onAbort = () => { try { sftp.end(); } catch {} };
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        return await fn(sftp);
      } finally {
        signal?.removeEventListener('abort', onAbort);
        try { sftp.end(); } catch {}
      }
    }
  }
  const outputStore = new ScopedOutputStore({ callLimitBytes: 8192, turnLimitBytes: TURN_OUTPUT_LIMIT_BYTES });
  const runtime = new SessionRuntime({
    useSshG: false,
    ...(auth?.sshConfigPath ? { sshConfigPath: auth.sshConfigPath } : {}),
    maxConnectTransientRetries: 0,
    credentialCache: auth?.credentialCache,
    transportFactory: deps => {
      lastTransport = new PinnedTransport(deps);
      return lastTransport;
    },
    pluginConfig: { hosts: Object.create(null), connectPolicy: 'authorized-only', strictHostKeyChecking: 'yes',
      defaultTimeoutSec: 30, connectTimeoutSec: 10, outputLimit: 8192, turnOutputLimit: TURN_OUTPUT_LIMIT_BYTES },
    outputStore,
  });
  runtime.interactive = !!auth;
  if (auth?.passwordOnly) runtime.passwordOnly = alias;
  runtime.setDefaultHost(alias);
  return {
    alias, runtime, outputStore,
    transport: () => lastTransport,
    controller: new AbortController(), pending: new Set(),
  };
}

async function scoped(session, signal, fn) {
  const life = session.controller.signal;
  const combined = signal ? AbortSignal.any([life, signal]) : life;
  combined.throwIfAborted();
  const work = fn(session.runtime, combined);
  session.pending.add(work);
  try {
    const result = await work;
    combined.throwIfAborted();
    return result;
  } finally { session.pending.delete(work); }
}

async function close(session) {
  if (!session) return;
  session.unwatch?.();
  session.controller.abort();
  await session.runtime.disconnect();
  await Promise.allSettled(session.pending);
  // A late handshake or output write may have finished after disconnect.
  await session.runtime.dispose();
}

const linuxSample = `export LC_ALL=C
[ "$(uname -s)" = Linux ] || exit 1
uname -srmo
awk '{print int($1)}' /proc/uptime
awk '{print $1,$2,$3}' /proc/loadavg
awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} END{print t-a,t}' /proc/meminfo
df -Pk / | awk 'NR==2{print $3,$2}'
awk '/^cpu /{print $2+$3+$4+$5+$6+$7+$8+$9,$5+$6;exit}' /proc/stat`;
const cpuSample = `LC_ALL=C awk '/^cpu /{print $2+$3+$4+$5+$6+$7+$8+$9,$5+$6;exit}' /proc/stat`;

function numbers(line, count) {
  const values = line.trim().split(/\s+/);
  if (values.length !== count || !values.every(s => /^\d+(?:\.\d+)?$/.test(s) && Number.isFinite(+s))) throw new Error('Invalid sample');
  return values.map(Number);
}
function usage(line) {
  const [used, total] = numbers(line, 2);
  if (!total || used > total) throw new Error('Invalid usage');
  const scale = total < 1048576 ? 1024 : 1048576;
  return `${(used / scale).toFixed(1)} / ${(total / scale).toFixed(1)} ${scale === 1024 ? 'MiB' : 'GiB'} (${Math.round(100 * used / total)}%)`;
}
async function sample(runtime, signal, customMetrics = []) {
  const read = async command => {
    const res = await runtime.exec({ command, signal, timeoutSec: 5 });
    if (res.status !== 'ok' || res.output.truncated) throw new Error('Metrics unavailable');
    return res.output.output.trim();
  };
  const start = performance.now();
  const [total0, idle0] = numbers(await read(cpuSample), 2);
  const latency = `${Math.round(performance.now() - start)} ms`;
  // Separate CPU samples without occupying a remote shell between readings.
  await delay(250, undefined, { signal });
  const lines = (await read(linuxSample)).split(/\r?\n/);
  if (lines.length !== 6 || !/^Linux [\w .+()/-]{1,160}$/.test(lines[0])) throw new Error('Invalid OS');
  const [seconds] = numbers(lines[1], 1);
  const [total, idle] = numbers(lines[5], 2);
  const busy = 1 - (idle - idle0) / (total - total0);
  const extras = [];
  if (Array.isArray(customMetrics) && customMetrics.length) {
    const settled = await Promise.all(customMetrics.slice(0, 8).map(async item => {
      try {
        const res = await runtime.exec({ command: customSamplePrefix + item.command, signal, timeoutSec: 3 });
        if (res.status !== 'ok') return { key: item.key, label: item.label, value: '—' };
        const clean = res.output.output.trim().replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ').slice(0, 240);
        return { key: item.key, label: item.label, value: clean || '—' };
      } catch {
        return { key: item.key, label: item.label, value: '—' };
      }
    }));
    extras.push(...settled);
  }
  return {
    os: lines[0], uptime: `${Math.floor(seconds / 86400)}d ${Math.floor(seconds / 3600) % 24}h ${Math.floor(seconds / 60) % 60}m`,
    load: numbers(lines[2], 3).map(v => v.toFixed(2)).join(' '),
    cpu: busy >= 0 && busy <= 1 ? `${Math.round(100 * busy)}%` : '—',
    memory: usage(lines[3]), disk: usage(lines[4]), latency,
    ...(extras.length ? { extras } : {}),
  };
}

async function invoke(session, name, args, signal, cwd, sessionKey) {
  const { alias: host, runtime, outputStore } = session;
  const scopeKey = sessionKey || 'default';
  const prefix = outputStore.prefixFor(scopeKey);
  return outputScope.run(scopeKey, async () => {
    if (name === 'ssh_output') {
      const { outputId, offset, limit, tail } = args;
      if (!nonempty(outputId)) {
        return { status: 'error', text: 'Invalid outputId: expected a non-empty string returned by ssh_exec.' };
      }
      if (!outputId.startsWith(prefix)) {
        if (outputId === prefix.slice(0, -1)) {
          return { status: 'error', text: `Invalid outputId "${outputId}": missing ":out_NNN" suffix. Pass the exact outputId returned by ssh_exec (e.g. "${prefix}out_001").` };
        }
        return { status: 'error', text: 'Unknown or expired outputId for this session. Pass the exact outputId returned by ssh_exec on this connection.' };
      }
      if (![offset, limit, tail].every(positive)) {
        return { status: 'error', text: 'Invalid ssh_output pagination arguments: offset, limit, and tail must be positive integers.' };
      }
      let page;
      try {
        page = runtime.readStoredOutput(outputId.slice(prefix.length), { offset, limit, tail });
      } catch {
        return { status: 'error', text: 'Stored output record not found or expired for this outputId.' };
      }
      const nextOffset = page.hasMore ? (page.endLine > 0 ? page.endLine + 1 : 1) : undefined;
      return {
        text: page.content,
        status: 'ok',
        outputId,
        startLine: page.startLine,
        endLine: page.endLine,
        totalLines: page.totalLines,
        hasMore: page.hasMore,
        truncated: page.truncated,
        ...(nextOffset !== undefined ? { nextOffset } : {}),
      };
    }
    const timeoutSec = args.timeout;
    if (timeoutSec !== undefined && (!Number.isInteger(timeoutSec) || timeoutSec < 1 || timeoutSec > 600)) {
      return { status: 'error', text: 'Invalid SSH timeout: expected an integer between 1 and 600 seconds.' };
    }
    const request = { host, signal, timeoutSec };
    if (name === 'ssh_exec') {
      if (!nonempty(args.command) || (args.cwd !== undefined && !nonempty(args.cwd))) return invalid;
      if (args.stdin !== undefined && (typeof args.stdin !== 'string' || Buffer.byteLength(args.stdin, 'utf8') > MAX_STDIN_BYTES)) {
        return { status: 'error', text: `Invalid ssh_exec stdin: expected a string up to ${MAX_STDIN_BYTES} bytes.` };
      }
      const { status, exitCode, output } = await runtime.exec({ ...request, command: args.command, cwd: args.cwd, stdin: args.stdin });
      if (status !== 'ok' && status !== 'nonzero') return failure(status);
      const result = { status, text: output.output };
      if (Number.isInteger(exitCode)) result.exitCode = exitCode;
      if (output.outputId) {
        result.outputId = prefix + output.outputId;
        result.text = result.text.replace(`full output: ${output.outputId}]`, `full output: ${result.outputId}]`);
      }
      return result;
    }
    if (name !== 'ssh_upload' && name !== 'ssh_download') return invalid;
    const { localPath, remotePath, overwrite = false, recursive = false } = args;
    if (!nonempty(localPath) || !nonempty(remotePath) || typeof overwrite !== 'boolean' || typeof recursive !== 'boolean' ||
        (!isAbsolute(localPath) && (!nonempty(cwd) || !isAbsolute(cwd)))) return invalid;
    const method = name === 'ssh_upload' ? 'upload' : 'download';
    const result = await runtime[method]({ ...request, localPath, remotePath, localCwd: cwd, overwrite, recursive });
    if (result.status !== 'ok') return failure(result.status);
    return {
      status: 'ok',
      text: `SFTP ${method}: ${result.filesTransferred} file(s), ${result.bytesTransferred} bytes.`,
      filesTransferred: result.filesTransferred,
      bytesTransferred: result.bytesTransferred,
    };
  });
}

export function createEngine() {
  let current, disposed = false;
  function status() {
    if (!current) return { host: '', hosts: [] };
    const { alias, runtime } = current;
    const state = runtime.getHostState(alias);
    return { host: alias, hosts: [{ alias, status: state.status, activeChannels: state.activeChannels,
      lastError: state.lastError ? errors.connection_lost : '' }] };
  }
  function connected() {
    return current && current.runtime.getHostState(current.alias)?.status === 'connected';
  }
  async function disconnect(alias) {
    if (alias && alias !== current?.alias) throw new Error(errors.denied);
    const previous = current;
    current = undefined;
    await close(previous);
    return status();
  }
  return {
    status, disconnect,
    endpoint() {
      if (!current) return;
      const { hostname, port, username } = current.runtime.getHostState(current.alias);
      return { hostname, port, username };
    },
    resetTurnBudget(sessionKey) { current?.outputStore.resetTurn(sessionKey); },
    releaseSession(sessionKey) { if (sessionKey) current?.outputStore.release(sessionKey); },
    async connect(alias, signal, auth) {
      if (disposed) throw new Error('SSH session disposed.');
      if (typeof alias !== 'string' || !/^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,254}$/u.test(alias)) throw new Error('Invalid SSH alias.');
      signal?.throwIfAborted();
      const previous = current;
      const next = current = selection(alias, auth);
      try {
        await close(previous);
        await scoped(next, signal, (rt, s) => rt.connect(alias, {
          signal: s, timeoutMs: 10000,
          confirmHostKey: auth?.confirmHostKey && (async info => auth.confirmHostKey(info)),
          promptAuth: auth?.promptAuth && (async request => {
            try { return await auth.promptAuth(request); } catch { return undefined; }
          }),
        }));
        if (next !== current || !connected()) throw new Error();
        // One silent attempt per explicit selection. Never replay a command or
        // retain the initiating request's prompt handlers on a reconnect.
        next.unwatch = next.runtime.onStateChange(() => {
          if (next !== current || next.runtime.getHostState(alias)?.status !== 'disconnected') return;
          next.unwatch();
          void scoped(next, undefined, async (rt, s) => {
            await delay(300, undefined, {signal:s});
            if (current !== next || rt.getHostState(alias)?.status !== 'disconnected') return;
            await rt.connect(alias, { signal:s, timeoutMs:10000 });
          }).catch(() => {}); // Runtime publishes a sanitized error state.
        });
        return status();
      } catch (err) {
        if (next === current) { current = undefined; await close(next); }
        const code = signal?.aborted ? 'aborted' : Object.hasOwn(errors, err?.reason) ? err.reason : 'connect_failed';
        throw Object.assign(new Error(errors[code]), { code });
      }
    },
    async metrics(signal, customMetrics) {
      if (!connected()) throw new Error(errors.denied);
      try { return await scoped(current, signal, (rt, s) => sample(rt, s, customMetrics)); }
      catch { throw new Error(signal?.aborted ? errors.aborted : 'Linux metrics unavailable.'); }
    },
    async listDir(remotePath, signal, offset = 0) {
      if (!connected()) throw new Error(errors.denied);
      const transport = current.transport();
      if (!transport?.withSftp) throw new Error('SFTP unavailable.');
      return scoped(current, signal, (_, s) => transport.withSftp(s, async sftp => {
        const absPath = await resolveRemoteTarget(sftp, remotePath);
        const list = await sftpCall(cb => sftp.readdir(absPath, cb));
        const entries = (list || [])
          .filter(item => item?.filename && item.filename !== '.' && item.filename !== '..')
          .map(item => ({
            name: item.filename,
            kind: entryKind(item.attrs),
            size: Number(item.attrs?.size || 0),
            mtime: Number(item.attrs?.mtime || 0) * 1000,
          }))
          .sort((a, b) => {
            if (a.kind === 'dir' && b.kind !== 'dir') return -1;
            if (a.kind !== 'dir' && b.kind === 'dir') return 1;
            return a.name.localeCompare(b.name);
          });
        if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid directory offset.');
        const truncated = entries.length > offset + MAX_LIST_ENTRIES;
        const parent = absPath === '/' ? '' : path.posix.dirname(absPath);
        return { path: absPath, parent, truncated, offset, total: entries.length, entries: entries.slice(offset, offset + MAX_LIST_ENTRIES) };
      }));
    },
    async downloadBytes(remotePath, signal) {
      if (!connected()) throw new Error(errors.denied);
      if (!nonempty(remotePath)) throw new Error('Invalid remote path.');
      const transport = current.transport();
      if (!transport?.withSftp) throw new Error('SFTP unavailable.');
      return scoped(current, signal, (_, s) => transport.withSftp(s, async sftp => {
        const absPath = await resolveRemoteTarget(sftp, remotePath);
        const stats = await sftpCall(cb => sftp.stat(absPath, cb));
        if (entryKind(stats) === 'dir') throw new Error('Cannot download a directory directly.');
        const size = Number(stats?.size || 0);
        if (size > MAX_BROWSER_FILE_BYTES) throw new Error(`File exceeds ${MAX_BROWSER_FILE_BYTES / (1024 * 1024)} MiB browser download limit.`);
        const chunks = [];
        let total = 0;
        await new Promise((resolve, reject) => {
          const stream = sftp.createReadStream(absPath);
          const onAbort = () => { stream.destroy(new Error(errors.aborted)); };
          s.addEventListener('abort', onAbort, { once: true });
          stream.on('data', chunk => {
            total += chunk.length;
            if (total > MAX_BROWSER_FILE_BYTES) {
              stream.destroy(new Error(`File exceeds ${MAX_BROWSER_FILE_BYTES / (1024 * 1024)} MiB browser download limit.`));
              return;
            }
            chunks.push(chunk);
          });
          stream.on('error', err => { s.removeEventListener('abort', onAbort); reject(err); });
          stream.on('end', () => { s.removeEventListener('abort', onAbort); resolve(); });
        });
        const buf = Buffer.concat(chunks);
        return { path: absPath, name: path.posix.basename(absPath), size: buf.length, base64: buf.toString('base64') };
      }));
    },
    async uploadBytes(remoteDir, fileName, base64, overwrite = false, signal) {
      if (!connected()) throw new Error(errors.denied);
      if (!nonempty(fileName) || fileName === '.' || fileName === '..' || /[/\\\0]/.test(fileName)) {
        throw new Error('Invalid file name.');
      }
      if (typeof base64 !== 'string') throw new Error('Invalid file content.');
      const buf = Buffer.from(base64, 'base64');
      if (buf.length > MAX_BROWSER_FILE_BYTES) {
        throw new Error(`File exceeds ${MAX_BROWSER_FILE_BYTES / (1024 * 1024)} MiB browser upload limit.`);
      }
      const transport = current.transport();
      if (!transport?.withSftp) throw new Error('SFTP unavailable.');
      return scoped(current, signal, (_, s) => transport.withSftp(s, async sftp => {
        const baseDir = await resolveRemoteTarget(sftp, remoteDir || '.');
        const targetPath = path.posix.join(baseDir, fileName);
        const stat = () => sftpCall(cb => sftp.lstat(targetPath, cb)).catch(err => {
          if (err?.code === 2 || err?.code === 'ENOENT') return null;
          throw err;
        });
        const original = await stat();
        if (original && !original.isFile()) throw new Error('Only regular files may be replaced.');
        if (original && !overwrite) throw Object.assign(new Error('Remote file already exists.'), { code: 'EEXIST' });
        // Exclusive creation protects new files. Never truncate the destination of a replacement.
        const writePath = original ? path.posix.join(baseDir, '.dsh-upload-' + randomUUID()) : targetPath;
        let opened = false;
        try {
          s.throwIfAborted();
          const handle = await sftpCall(cb => sftp.open(writePath, 'wx', 0o600, cb));
          opened = true;
          try {
            for (let start = 0; start < buf.length; start += 256 * 1024) {
              s.throwIfAborted();
              const length = Math.min(256 * 1024, buf.length - start);
              await sftpCall(cb => sftp.write(handle, buf, start, length, start, cb));
            }
          } finally {
            await sftpCall(cb => sftp.close(handle, cb));
          }
          s.throwIfAborted();
          if (original) {
            const latest = await stat();
            if (!latest?.isFile() || latest.size !== original.size || latest.mtime !== original.mtime) {
              throw new Error('Remote file changed. Refresh before replacing.');
            }
            await sftpCall(cb => sftp.chmod(writePath, original.mode & 0o777, cb));
            s.throwIfAborted();
            await sftpCall(cb => sftp.ext_openssh_rename(writePath, targetPath, cb));
          }
        } catch (err) {
          if (opened && original) await sftpCall(cb => sftp.unlink(writePath, cb)).catch(() => {});
          throw err;
        }
        return { path: targetPath, size: buf.length };
      }));
    },
    async readTextFile(remotePath, signal) {
      if (!connected()) throw new Error(errors.denied);
      if (!nonempty(remotePath)) throw new Error('Invalid remote path.');
      const transport = current.transport();
      if (!transport?.withSftp) throw new Error('SFTP unavailable.');
      return scoped(current, signal, (_, s) => transport.withSftp(s, async sftp => {
        const absPath = await resolveRemoteTarget(sftp, remotePath);
        const stats = await sftpCall(cb => sftp.stat(absPath, cb));
        if (entryKind(stats) === 'dir') throw new Error('Cannot preview a directory.');
        const size = Number(stats?.size || 0);
        const chunks = [];
        let total = 0;
        let truncated = false;
        await new Promise((resolve, reject) => {
          const stream = sftp.createReadStream(absPath, { start: 0, end: MAX_PREVIEW_BYTES });
          const onAbort = () => { stream.destroy(new Error(errors.aborted)); };
          s.addEventListener('abort', onAbort, { once: true });
          stream.on('data', chunk => {
            if (total >= MAX_PREVIEW_BYTES) { truncated = true; return; }
            const remaining = MAX_PREVIEW_BYTES - total;
            if (chunk.length > remaining) {
              chunks.push(chunk.subarray(0, remaining));
              total += remaining;
              truncated = true;
              stream.destroy();
            } else {
              chunks.push(chunk);
              total += chunk.length;
            }
          });
          stream.on('error', err => {
            s.removeEventListener('abort', onAbort);
            if (truncated) resolve();
            else reject(err);
          });
          stream.on('end', () => { s.removeEventListener('abort', onAbort); resolve(); });
          stream.on('close', () => { s.removeEventListener('abort', onAbort); resolve(); });
        });
        const buf = Buffer.concat(chunks);
        if (buf.includes(0)) throw new Error('Binary file cannot be previewed as text.');
        const text = buf.toString('utf8');
        return {
          path: absPath,
          name: path.posix.basename(absPath),
          size,
          truncated: truncated || size > MAX_PREVIEW_BYTES,
          text,
        };
      }));
    },
    async mkdir(remoteDir, name, signal) {
      if (!connected()) throw new Error(errors.denied);
      if (!nonempty(name) || name.trim() === '.' || name.trim() === '..' || /[/\\\0]/.test(name)) {
        throw new Error('Invalid directory name.');
      }
      const transport = current.transport();
      if (!transport?.withSftp) throw new Error('SFTP unavailable.');
      return scoped(current, signal, (_, s) => transport.withSftp(s, async sftp => {
        const baseDir = await resolveRemoteTarget(sftp, remoteDir || '.');
        const targetPath = path.posix.join(baseDir, name.trim());
        await sftpCall(cb => sftp.mkdir(targetPath, cb));
        return { path: targetPath };
      }));
    },
    async renamePath(remotePath, newName, signal) {
      if (!connected()) throw new Error(errors.denied);
      if (!nonempty(remotePath) || !nonempty(newName) || newName.trim() === '.' || newName.trim() === '..' || /[/\\\0]/.test(newName)) {
        throw new Error('Invalid file or directory name.');
      }
      const transport = current.transport();
      if (!transport?.withSftp) throw new Error('SFTP unavailable.');
      return scoped(current, signal, (_, s) => transport.withSftp(s, async sftp => {
        const { full: absPath } = await remoteEntry(sftp, remotePath);
        const parentDir = path.posix.dirname(absPath);
        const targetPath = path.posix.join(parentDir, newName.trim());
        if (targetPath === absPath) return { path: targetPath };
        await sftpCall(cb => sftp.rename(absPath, targetPath, cb));
        return { path: targetPath };
      }));
    },
    async removePath(remotePath, kind, signal) {
      if (!connected()) throw new Error(errors.denied);
      if (!nonempty(remotePath)) throw new Error('Invalid remote path.');
      const transport = current.transport();
      if (!transport?.withSftp) throw new Error('SFTP unavailable.');
      return scoped(current, signal, (_, s) => transport.withSftp(s, async sftp => {
        const { full: absPath, attrs } = await remoteEntry(sftp, remotePath);
        if (entryKind(attrs) !== kind) throw new Error('Remote entry changed. Refresh the directory.');
        if (kind === 'dir') await sftpCall(cb => sftp.rmdir(absPath, cb));
        else await sftpCall(cb => sftp.unlink(absPath, cb));
        return { removed: absPath };
      }));
    },
    async run(name, args, signal, cwd, sessionKey) {
      const selected = current;
      if (!connected() || !args || (args.host !== undefined && args.host !== selected.alias)) return failure('denied');
      try { return await scoped(selected, signal, (_, s) => invoke(selected, name, args, s, cwd, sessionKey)); }
      catch { return failure(signal?.aborted || current !== selected ? 'aborted' : 'error'); }
    },
    async dispose() { disposed = true; await disconnect(); },
  };
}
