import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { isAbsolute } from 'node:path';
import { SSHRuntime } from './core/runtime.mjs';
import { OutputStore } from './core/output.mjs';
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

// Never return local output filenames, authentication errors, or stored commands.
// Filter entire key blocks before truncation or paging can split them.
const customSamplePrefix = '#dsh-ssh-metric\n';
class SessionOutput extends OutputStore {
  process(text, options) {
    // UI samples never consume the model's output budget or create log files.
    if (options.command === cpuSample || options.command === linuxSample || options.command?.startsWith(customSamplePrefix)) {
      return { output: text.slice(0, 1024), truncated: text.length > 1024 };
    }
    return super.process(text.replace(/-----BEGIN [\w ]*PRIVATE KEY-----[\s\S]*?(?:-----END [\w ]*PRIVATE KEY-----|$)/g, '[private key redacted]'), { ...options, command: '' });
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

function selection(alias, auth) {
  const fingerprints = new Map();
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
  }
  const runtime = new SessionRuntime({
    useSshG: false,
    maxConnectTransientRetries: 0,
    credentialCache: auth?.credentialCache,
    transportFactory: deps => new PinnedTransport(deps),
    pluginConfig: { hosts: Object.create(null), connectPolicy: 'authorized-only', strictHostKeyChecking: 'yes',
      defaultTimeoutSec: 30, connectTimeoutSec: 10, outputLimit: 8192, turnOutputLimit: 32768 },
    outputStore: new SessionOutput({ callLimitBytes: 8192, turnLimitBytes: 32768 }),
  });
  runtime.interactive = !!auth;
  if (auth?.passwordOnly) runtime.passwordOnly = alias;
  runtime.setDefaultHost(alias);
  return { alias, runtime, controller: new AbortController(), pending: new Set(), prefix: randomUUID() + ':' };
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

async function invoke(session, name, args, signal, cwd) {
  const { alias: host, runtime, prefix } = session;
  if (name === 'ssh_output') {
    const { outputId, offset, limit, tail } = args;
    if (!nonempty(outputId) || !outputId.startsWith(prefix) || ![offset, limit, tail].every(positive)) return invalid;
    const page = runtime.readStoredOutput(outputId.slice(prefix.length), { offset, limit, tail });
    return { text: page.content, status: 'ok', outputId };
  }
  const timeoutSec = args.timeout;
  if (timeoutSec !== undefined && !(Number.isFinite(timeoutSec) && timeoutSec >= 0.001 && timeoutSec <= 2147483)) return invalid;
  const request = { host, signal, timeoutSec };
  if (name === 'ssh_exec') {
    if (!nonempty(args.command) || (args.cwd !== undefined && !nonempty(args.cwd))) return invalid;
    const { status, exitCode, output } = await runtime.exec({ ...request, command: args.command, cwd: args.cwd });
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
  return { status: 'ok', text: `SFTP ${method}: ${result.filesTransferred} file(s), ${result.bytesTransferred} bytes.` };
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
    resetTurnBudget() { current?.runtime.resetTurnBudget(); },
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
    async run(name, args, signal, cwd) {
      const selected = current;
      if (!connected() || !args || (args.host !== undefined && args.host !== selected.alias)) return failure('denied');
      try { return await scoped(selected, signal, (_, s) => invoke(selected, name, args, s, cwd)); }
      catch { return failure(signal?.aborted || current !== selected ? 'aborted' : 'error'); }
    },
    async dispose() { disposed = true; await disconnect(); },
  };
}
