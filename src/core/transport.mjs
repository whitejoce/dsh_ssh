// Generated from pi_ssh/extensions/ssh/transport.ts by build-core.mjs
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { matchSshPattern } from "./config.mjs";
import { runSftpDownload, runSftpUpload, } from "./sftp.mjs";
export class SshConnectError extends Error {
    reason;
    retryable;
    phase;
    constructor(message, options) {
        super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
        this.name = "SshConnectError";
        this.reason = options.reason;
        this.retryable = options.retryable;
        this.phase = options.phase;
    }
}
export function formatCredentialHostKey(host) {
    return `${host.username}@${host.hostname}:${host.port}`;
}
/**
 * In-memory per-session credential cache (never persisted to disk).
 * Allows seamless reconnects within the same session without re-prompting.
 */
export class MemoryCredentialCache {
    passwords = new Map();
    passphrases = new Map();
    getPassword(hostKey) {
        return this.passwords.get(hostKey);
    }
    setPassword(hostKey, password) {
        this.passwords.set(hostKey, password);
    }
    deletePassword(hostKey) {
        this.passwords.delete(hostKey);
    }
    getPassphrase(keyPath) {
        return this.passphrases.get(path.resolve(keyPath));
    }
    setPassphrase(keyPath, passphrase) {
        this.passphrases.set(path.resolve(keyPath), passphrase);
    }
    deletePassphrase(keyPath) {
        this.passphrases.delete(path.resolve(keyPath));
    }
    clearHost(hostKey) {
        this.passwords.delete(hostKey);
    }
    clearAll() {
        this.passwords.clear();
        this.passphrases.clear();
    }
}
/**
 * Thrown when opening an SSH exec channel fails before the remote command begins running.
 * Safe for the runtime to reconnect once and retry channel creation.
 */
export class PreExecChannelError extends Error {
    constructor(message, options) {
        super(message, options);
        this.name = "PreExecChannelError";
    }
}
export function shellQuotePosix(value) {
    return `'${value.replace(/'/g, `'\\''`)}'`;
}
/**
 * Wrap a command with an explicit `cd` prefix without changing command precedence or heredoc syntax.
 * If `cd` fails, exits immediately without executing the command.
 */
export function buildRemoteCommand(command, cwd) {
    if (!cwd || !cwd.trim())
        return command;
    const trimmed = cwd.trim();
    let cdTarget;
    if (trimmed === "~") {
        cdTarget = "~";
    }
    else if (trimmed.startsWith("~/")) {
        cdTarget = `~/${shellQuotePosix(trimmed.slice(2))}`;
    }
    else {
        cdTarget = shellQuotePosix(trimmed);
    }
    return `cd -- ${cdTarget} || exit $?\n${command}`;
}
export function parseHostKeyType(keyBlob) {
    if (keyBlob.length < 4)
        return "unknown";
    const len = keyBlob.readUInt32BE(0);
    if (len <= 0 || 4 + len > keyBlob.length)
        return "unknown";
    return keyBlob.subarray(4, 4 + len).toString("ascii");
}
export function formatHostKeyFingerprint(keyBlob) {
    const digest = crypto.createHash("sha256").update(keyBlob).digest("base64").replace(/=+$/, "");
    return `SHA256:${digest}`;
}
export function formatKnownHostsTarget(hostname, port) {
    return port === 22 ? hostname : `[${hostname}]:${port}`;
}
function matchHashedKnownHost(pattern, target) {
    // OpenSSH hashed host format: |1|<base64-salt>|<base64-hmac-sha1>
    if (!pattern.startsWith("|1|"))
        return false;
    const parts = pattern.split("|");
    if (parts.length !== 4)
        return false;
    const saltB64 = parts[2];
    const expectedHashB64 = parts[3];
    if (!saltB64 || !expectedHashB64)
        return false;
    try {
        const salt = Buffer.from(saltB64, "base64");
        const expected = Buffer.from(expectedHashB64, "base64");
        const actual = crypto.createHmac("sha1", salt).update(target, "utf8").digest();
        return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    }
    catch {
        return false;
    }
}
function knownHostPatternMatches(hostField, targets) {
    const patterns = hostField.split(",").filter(Boolean);
    let matched = false;
    for (const rawPattern of patterns) {
        if (rawPattern.startsWith("!")) {
            const negated = rawPattern.slice(1);
            if (targets.some((t) => matchSshPattern(negated, t))) {
                return false;
            }
            continue;
        }
        if (rawPattern.startsWith("|1|")) {
            if (targets.some((t) => matchHashedKnownHost(rawPattern, t))) {
                matched = true;
            }
        }
        else if (targets.some((t) => matchSshPattern(rawPattern, t))) {
            matched = true;
        }
    }
    return matched;
}
export function verifyKnownHostKey(hostname, port, keyBlob, knownHostsFiles) {
    const keyType = parseHostKeyType(keyBlob);
    const keyB64 = keyBlob.toString("base64");
    const fingerprint = formatHostKeyFingerprint(keyBlob);
    const targets = port === 22 ? [hostname, `[${hostname}]:22`] : [`[${hostname}]:${port}`];
    let matched = false;
    let mismatch = null;
    for (const filePath of knownHostsFiles) {
        let content;
        try {
            content = fs.readFileSync(filePath, "utf8");
        }
        catch (err) {
            if (err?.code === "ENOENT")
                continue;
            throw err;
        }
        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const trimmed = lines[i].trim();
            if (!trimmed || trimmed.startsWith("#"))
                continue;
            const fields = trimmed.split(/\s+/);
            let marker = null;
            let idx = 0;
            if (fields[0]?.startsWith("@")) {
                marker = fields[0];
                idx = 1;
            }
            const hostField = fields[idx];
            const entryKeyType = fields[idx + 1];
            const entryKeyB64 = fields[idx + 2];
            if (!hostField || !entryKeyType || !entryKeyB64)
                continue;
            if (marker && marker !== "@revoked")
                continue;
            if (!knownHostPatternMatches(hostField, targets))
                continue;
            if (marker === "@revoked") {
                if (entryKeyType === keyType && entryKeyB64 === keyB64) {
                    return { status: "revoked", keyType, fingerprint, file: filePath, line: i + 1 };
                }
                continue;
            }
            if (entryKeyType === keyType && entryKeyB64 === keyB64) {
                matched = true;
                continue;
            }
            if (!mismatch || entryKeyType === keyType) {
                mismatch = { file: filePath, line: i + 1, expectedKeyType: entryKeyType };
            }
        }
    }
    if (matched) {
        return { status: "match", keyType, fingerprint };
    }
    if (mismatch) {
        return {
            status: "mismatch",
            keyType,
            fingerprint,
            file: mismatch.file,
            line: mismatch.line,
            expectedKeyType: mismatch.expectedKeyType,
        };
    }
    return { status: "unknown", keyType, fingerprint };
}
export function appendKnownHostKey(knownHostsFile, hostname, port, keyBlob) {
    const keyType = parseHostKeyType(keyBlob);
    const keyB64 = keyBlob.toString("base64");
    const target = formatKnownHostsTarget(hostname, port);
    const line = `${target} ${keyType} ${keyB64}\n`;
    const dir = path.dirname(knownHostsFile);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    if (!/^[a-z0-9_.:%-]+$/i.test(hostname)) {
        throw new Error("Unsafe host name");
    }
    const entry = fs.lstatSync(knownHostsFile, { throwIfNoEntry: false });
    if (entry && (!entry.isFile() || entry.nlink !== 1)) {
        throw new Error("Unsafe known_hosts");
    }
    const prefix = entry?.size && !fs.readFileSync(knownHostsFile, "utf8").endsWith("\n") ? "\n" : "";
    fs.appendFileSync(knownHostsFile, prefix + line, { encoding: "utf8", mode: 0o600 });
}
function detectSshAgent() {
    if (process.env.SSH_AUTH_SOCK) {
        return process.env.SSH_AUTH_SOCK;
    }
    if (process.platform === "win32") {
        return "\\\\.\\pipe\\openssh-ssh-agent";
    }
    return undefined;
}
function probeSshAgent(agentPath) {
    if (agentPath === "pageant")
        return Promise.resolve(true);
    return new Promise((resolve) => {
        let settled = false;
        const finish = (ok) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            socket.destroy();
            resolve(ok);
        };
        const socket = net.connect(agentPath);
        const timer = setTimeout(() => finish(false), 200);
        socket.once("connect", () => finish(true));
        socket.once("error", () => finish(false));
    });
}
let ssh2ModulePromise = null;
async function loadSsh2() {
    if (!ssh2ModulePromise) {
        ssh2ModulePromise = (async () => {
            let raw;
            try {
                const require = createRequire(import.meta.url);
                raw = require("ssh2");
            }
            catch (reqErr) {
                const code = reqErr?.code;
                if (code === "ERR_REQUIRE_ESM") {
                    const specifier = "ssh2";
                    raw = await import(specifier);
                }
                else {
                    throw reqErr;
                }
            }
            const mod = raw;
            const resolved = mod?.Client && mod?.utils?.parseKey
                ? mod
                : mod?.default?.Client && mod?.default?.utils?.parseKey
                    ? mod.default
                    : undefined;
            if (!resolved) {
                throw new Error('Loaded "ssh2" module does not export Client and utils.parseKey.');
            }
            return resolved;
        })().catch((err) => {
            ssh2ModulePromise = null;
            throw new SshConnectError(`Failed to load "ssh2" dependency: ${err instanceof Error ? err.message : String(err)}. Ensure package dependencies are installed.`, { reason: "unknown", retryable: false, phase: "init", cause: err });
        });
    }
    return ssh2ModulePromise;
}
function isEncryptedKeyError(err) {
    return /encrypt|passphrase|cipher|bad decrypt/i.test(err.message);
}
function isValidPrivateKey(parsed) {
    if (parsed instanceof Error)
        return false;
    if (Array.isArray(parsed)) {
        return parsed.some((entry) => typeof entry?.isPrivateKey === "function" && entry.isPrivateKey());
    }
    return typeof parsed?.isPrivateKey === "function" && parsed.isPrivateKey();
}
function loadReadablePrivateKeys(identityFiles, ssh2Utils) {
    const unencrypted = [];
    const encrypted = [];
    const seen = new Set();
    for (const filePath of identityFiles) {
        const resolved = path.resolve(filePath);
        if (seen.has(resolved))
            continue;
        seen.add(resolved);
        try {
            if (!fs.existsSync(resolved))
                continue;
            if (!fs.statSync(resolved).isFile())
                continue;
            const buf = fs.readFileSync(resolved);
            if (buf.length === 0)
                continue;
            const parsed = ssh2Utils.parseKey(buf);
            if (parsed instanceof Error) {
                if (isEncryptedKeyError(parsed)) {
                    encrypted.push({ path: resolved, key: buf, encrypted: true });
                }
                continue;
            }
            if (isValidPrivateKey(parsed)) {
                unencrypted.push({ path: resolved, key: buf, encrypted: false });
            }
        }
        catch {
            // Skip unreadable keys.
        }
    }
    return { unencrypted, encrypted };
}
const MAX_INTERACTIVE_AUTH_ATTEMPTS = 3;
function isTransientNetworkError(err) {
    const code = err.code;
    if (code === "ECONNRESET" || code === "EPIPE" || code === "ECONNABORTED") {
        return true;
    }
    return (/\b(ECONNRESET|EPIPE|ECONNABORTED|socket hang up|read ECONNRESET)\b/i.test(err.message) ||
        /connection lost before handshake|lost before handshake|unexpected eof/i.test(err.message));
}
export class Ssh2Transport {
    client = null;
    jumpClients = [];
    connected = false;
    disconnectListeners = new Set();
    confirmHostKey;
    promptAuth;
    credentialCache;
    resolveJumpHost;
    constructor(options = {}) {
        this.confirmHostKey = options.confirmHostKey;
        this.promptAuth = options.promptAuth;
        this.credentialCache = options.credentialCache;
        this.resolveJumpHost = options.resolveJumpHost;
    }
    isConnected() {
        return this.connected && this.client !== null;
    }
    onDisconnect(listener) {
        this.disconnectListeners.add(listener);
        return () => {
            this.disconnectListeners.delete(listener);
        };
    }
    notifyDisconnect(reason) {
        const wasConnected = this.connected;
        this.connected = false;
        if (!wasConnected)
            return;
        for (const listener of this.disconnectListeners) {
            try {
                listener(reason);
            }
            catch {
                // Isolate listener failures.
            }
        }
    }
    async connect(host, options = {}) {
        await this.close();
        if (options.signal?.aborted) {
            throw new SshConnectError(`SSH connect to ${host.alias} (${host.hostname}:${host.port}) aborted.`, {
                reason: "aborted",
                retryable: false,
                phase: "init",
            });
        }
        let sock;
        const jumpClients = [];
        try {
            if (host.proxyJump && host.proxyJump.trim()) {
                const hops = host.proxyJump
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                if (hops.length > 0) {
                    if (!this.resolveJumpHost) {
                        throw new SshConnectError(`Host "${host.alias}" requires ProxyJump (${host.proxyJump}), but no jump host resolver is configured.`, { reason: "unknown", retryable: false, phase: "jump" });
                    }
                    let currentSock;
                    for (let i = 0; i < hops.length; i++) {
                        const hopConfig = await this.resolveJumpHost(hops[i]);
                        const jumpClient = await this.connectSingleClient(hopConfig, currentSock, options);
                        jumpClients.push(jumpClient);
                        const nextTarget = i + 1 < hops.length ? await this.resolveJumpHost(hops[i + 1]) : host;
                        currentSock = await new Promise((resolve, reject) => {
                            jumpClient.forwardOut("127.0.0.1", 0, nextTarget.hostname, nextTarget.port, (err, stream) => {
                                if (err) {
                                    reject(new SshConnectError(`ProxyJump forwardOut to ${nextTarget.hostname}:${nextTarget.port} failed: ${err.message}`, {
                                        reason: "network",
                                        retryable: isTransientNetworkError(err),
                                        phase: "jump",
                                        cause: err,
                                    }));
                                }
                                else {
                                    resolve(stream);
                                }
                            });
                        });
                    }
                    sock = currentSock;
                }
            }
            const client = await this.connectSingleClient(host, sock, options);
            this.client = client;
            this.jumpClients = jumpClients;
            this.connected = true;
            client.on("close", () => {
                this.client = null;
                this.cleanupJumpClients();
                this.notifyDisconnect("connection closed");
            });
            client.on("end", () => {
                this.notifyDisconnect("connection ended");
            });
            client.on("error", (err) => {
                this.notifyDisconnect(err.message);
            });
        }
        catch (err) {
            for (const jc of jumpClients) {
                try {
                    jc.end();
                }
                catch {
                    // ignore
                }
            }
            throw err;
        }
    }
    async connectSingleClient(host, sock, options = {}) {
        const { Client: Ssh2ClientCtor, utils: ssh2Utils } = await loadSsh2();
        const { unencrypted: unencryptedKeys, encrypted: encryptedKeys } = loadReadablePrivateKeys(host.identityFiles, ssh2Utils);
        const candidateAgent = host.identitiesOnly ? undefined : detectSshAgent();
        const agent = candidateAgent && (await probeSshAgent(candidateAgent)) ? candidateAgent : undefined;
        const credKey = formatCredentialHostKey(host);
        let verifiedFingerprint;
        const effectiveTimeoutMs = options.timeoutMs && options.timeoutMs > 0
            ? Math.min(host.connectTimeoutMs, options.timeoutMs)
            : host.connectTimeoutMs;
        return new Promise((resolve, reject) => {
            if (options.signal?.aborted) {
                reject(new SshConnectError(`SSH connect to ${host.alias} (${host.hostname}:${host.port}) aborted.`, {
                    reason: "aborted",
                    retryable: false,
                    phase: "init",
                }));
                return;
            }
            const client = new Ssh2ClientCtor();
            const promptAbort = new AbortController();
            let settled = false;
            let phase = sock ? "handshake" : "tcp";
            let hostKeyRejectReason = null;
            let userCancelledAuth = false;
            let waitingForInteractiveAuth = false;
            // Pausable handshake timeout so interactive prompts (host key / password / passphrase)
            // never trigger a false handshake timeout while waiting on the user.
            let remainingTimeoutMs = effectiveTimeoutMs;
            let timeoutStartedAt = 0;
            let handshakeTimer;
            const clearHandshakeTimer = () => {
                if (handshakeTimer) {
                    clearTimeout(handshakeTimer);
                    handshakeTimer = undefined;
                }
            };
            const startHandshakeTimer = () => {
                clearHandshakeTimer();
                if (settled || remainingTimeoutMs <= 0)
                    return;
                timeoutStartedAt = Date.now();
                handshakeTimer = setTimeout(() => {
                    const timeoutSecLabel = effectiveTimeoutMs >= 1000
                        ? `${Math.round((effectiveTimeoutMs / 1000) * 10) / 10}s`
                        : `${effectiveTimeoutMs}ms`;
                    finishReject(new SshConnectError(`SSH connect to ${host.alias} (${host.hostname}:${host.port}) timed out after ${timeoutSecLabel}.`, { reason: "timeout", retryable: false, phase }));
                }, remainingTimeoutMs);
            };
            const pauseHandshakeTimer = () => {
                if (!handshakeTimer)
                    return;
                const elapsed = Date.now() - timeoutStartedAt;
                remainingTimeoutMs = Math.max(Math.min(effectiveTimeoutMs, 5_000), remainingTimeoutMs - elapsed);
                clearHandshakeTimer();
            };
            const resumeHandshakeTimer = () => {
                if (settled)
                    return;
                remainingTimeoutMs = Math.max(Math.min(effectiveTimeoutMs, 5_000), remainingTimeoutMs);
                startHandshakeTimer();
            };
            const onExternalAbort = () => {
                finishReject(new SshConnectError(`SSH connect to ${host.alias} (${host.hostname}:${host.port}) aborted.`, {
                    reason: "aborted",
                    retryable: false,
                    phase,
                }));
            };
            options.signal?.addEventListener("abort", onExternalAbort, { once: true });
            const cleanupConnect = () => {
                clearHandshakeTimer();
                options.signal?.removeEventListener("abort", onExternalAbort);
                if (!promptAbort.signal.aborted) {
                    promptAbort.abort();
                }
            };
            const finishReject = (err) => {
                if (settled)
                    return;
                settled = true;
                cleanupConnect();
                // Keep a no-op error listener on the dying client so late ssh2 teardown
                // errors (e.g. "Connection lost before handshake" after ECONNRESET) never
                // escape as unhandled EventEmitter 'error' exceptions.
                try {
                    client.end();
                }
                catch {
                    // ignore
                }
                reject(err);
            };
            // Authentication state tracked across ssh2 authHandler callbacks.
            let agentTried = false;
            let unencryptedIdx = 0;
            let encryptedIdx = 0;
            let noneTried = false;
            let triedCachedPassword = false;
            let passwordAttempts = 0;
            let kbdAttempts = 0;
            let pendingPassword;
            let pendingPassphrase;
            const triedMethods = [];
            const skippedEncryptedKeys = [];
            let lastAuthsLeft = null;
            const finishResolve = () => {
                if (settled)
                    return;
                settled = true;
                cleanupConnect();
                if (pendingPassword && !pendingPassword.fromCache) {
                    this.credentialCache?.setPassword(credKey, pendingPassword.value);
                }
                if (pendingPassphrase && !pendingPassphrase.fromCache) {
                    this.credentialCache?.setPassphrase(pendingPassphrase.keyPath, pendingPassphrase.value);
                }
                resolve(client);
            };
            const formatAuthFailure = (baseMessage) => {
                const hints = [];
                if (triedMethods.length > 0) {
                    hints.push(`tried: ${Array.from(new Set(triedMethods)).join(", ")}`);
                }
                else {
                    hints.push("no usable SSH keys found");
                }
                if (!host.identitiesOnly && !agent) {
                    hints.push("ssh-agent unavailable");
                }
                if (skippedEncryptedKeys.length > 0) {
                    hints.push(`encrypted key(s) skipped: ${skippedEncryptedKeys.join(", ")}`);
                }
                if (lastAuthsLeft && lastAuthsLeft.length > 0) {
                    hints.push(`server accepts: ${lastAuthsLeft.join(", ")}`);
                }
                const serverAllowsInteractive = !lastAuthsLeft ||
                    lastAuthsLeft.includes("password") ||
                    lastAuthsLeft.includes("keyboard-interactive");
                if (!this.promptAuth && serverAllowsInteractive) {
                    hints.push("interactive password prompt unavailable in non-interactive mode");
                }
                return `SSH connect to ${host.alias} (${host.hostname}:${host.port}) failed: ${baseMessage} (${hints.join("; ")}).`;
            };
            const onConnectError = (err) => {
                if (settled)
                    return;
                if (hostKeyRejectReason) {
                    finishReject(new SshConnectError(hostKeyRejectReason, {
                        reason: "host_key_rejected",
                        retryable: false,
                        phase: "handshake",
                        cause: err,
                    }));
                    return;
                }
                if (userCancelledAuth) {
                    finishReject(new SshConnectError(`SSH authentication to ${host.alias} (${host.hostname}:${host.port}) cancelled by user.`, { reason: "auth_cancelled", retryable: false, phase: "auth", cause: err }));
                    return;
                }
                const errWithLevel = err;
                if (errWithLevel.level === "client-authentication") {
                    if (pendingPassword?.fromCache) {
                        this.credentialCache?.deletePassword(credKey);
                    }
                    finishReject(new SshConnectError(formatAuthFailure(err.message), {
                        reason: "auth_failed",
                        retryable: false,
                        phase: "auth",
                        cause: err,
                    }));
                    return;
                }
                const inferredPhase = errWithLevel.level === "client-socket"
                    ? "tcp"
                    : errWithLevel.level === "client-ssh" ||
                        errWithLevel.level === "protocol" ||
                        /handshake/i.test(err.message)
                        ? "handshake"
                        : phase;
                finishReject(new SshConnectError(`SSH connect to ${host.alias} (${host.hostname}:${host.port}) failed: ${err.message}`, {
                    reason: "network",
                    retryable: !waitingForInteractiveAuth && isTransientNetworkError(err),
                    phase: inferredPhase,
                    cause: err,
                }));
            };
            client.once("ready", () => {
                client.removeListener("error", onConnectError);
                finishResolve();
            });
            client.on("error", onConnectError);
            client.once("close", () => {
                if (!settled) {
                    if (userCancelledAuth) {
                        finishReject(new SshConnectError(`SSH authentication to ${host.alias} (${host.hostname}:${host.port}) cancelled by user.`, { reason: "auth_cancelled", retryable: false, phase: "auth" }));
                        return;
                    }
                    if (hostKeyRejectReason) {
                        finishReject(new SshConnectError(hostKeyRejectReason, {
                            reason: "host_key_rejected",
                            retryable: false,
                            phase: "handshake",
                        }));
                        return;
                    }
                    if (waitingForInteractiveAuth) {
                        finishReject(new SshConnectError(`SSH connection to ${host.alias} (${host.hostname}:${host.port}) closed by server while waiting for interactive authentication (e.g. sshd LoginGraceTime expired).`, { reason: "auth_timeout", retryable: false, phase: "auth" }));
                        return;
                    }
                    finishReject(new SshConnectError(`SSH connection to ${host.alias} (${host.hostname}:${host.port}) closed before ready.`, { reason: "closed_before_ready", retryable: true, phase }));
                }
            });
            const stopAuth = (next) => {
                // ssh2 expects boolean `false` at runtime to terminate auth attempts cleanly.
                next(false);
            };
            const promptEncryptedKey = async (keyEntry, next) => {
                const promptFn = this.promptAuth;
                if (!promptFn) {
                    skippedEncryptedKeys.push(path.basename(keyEntry.path));
                    return false;
                }
                for (let attempt = 1; attempt <= MAX_INTERACTIVE_AUTH_ATTEMPTS; attempt++) {
                    if (settled)
                        return true;
                    pauseHandshakeTimer();
                    waitingForInteractiveAuth = true;
                    let passphrase;
                    try {
                        passphrase = await promptFn({
                            kind: "passphrase",
                            alias: host.alias,
                            hostname: host.hostname,
                            port: host.port,
                            username: host.username,
                            prompt: `Passphrase for key ${path.basename(keyEntry.path)}`,
                            description: attempt > 1
                                ? `Incorrect passphrase for ${keyEntry.path}, please try again (Esc to skip key).`
                                : `Enter passphrase for encrypted key ${keyEntry.path} (Esc to skip key).`,
                            echo: false,
                            attempt,
                            keyPath: keyEntry.path,
                            signal: promptAbort.signal,
                        });
                    }
                    finally {
                        waitingForInteractiveAuth = false;
                        resumeHandshakeTimer();
                    }
                    if (settled)
                        return true;
                    if (passphrase === undefined) {
                        skippedEncryptedKeys.push(path.basename(keyEntry.path));
                        return false;
                    }
                    const parsed = ssh2Utils.parseKey(keyEntry.key, passphrase);
                    if (isValidPrivateKey(parsed)) {
                        pendingPassphrase = { keyPath: keyEntry.path, value: passphrase, fromCache: false };
                        triedMethods.push(`publickey (${path.basename(keyEntry.path)})`);
                        next({
                            type: "publickey",
                            username: host.username,
                            key: keyEntry.key,
                            passphrase,
                        });
                        return true;
                    }
                }
                skippedEncryptedKeys.push(path.basename(keyEntry.path));
                return false;
            };
            const authHandler = (authsLeft, partialSuccess, next) => {
                if (settled)
                    return;
                phase = "auth";
                if (Array.isArray(authsLeft)) {
                    lastAuthsLeft = authsLeft;
                }
                // If a previously attempted cached password was rejected by the server, evict it immediately.
                if (pendingPassword) {
                    if (pendingPassword.fromCache) {
                        this.credentialCache?.deletePassword(credKey);
                    }
                    pendingPassword = undefined;
                }
                if (pendingPassphrase && !partialSuccess) {
                    pendingPassphrase = undefined;
                }
                const serverAllows = (method) => !Array.isArray(authsLeft) || authsLeft.includes(method);
                // 1. SSH agent
                if (!agentTried && agent && serverAllows("publickey")) {
                    agentTried = true;
                    triedMethods.push("agent");
                    return next({
                        type: "agent",
                        username: host.username,
                        agent,
                    });
                }
                // 2. Unencrypted private keys
                if (unencryptedIdx < unencryptedKeys.length && serverAllows("publickey")) {
                    const k = unencryptedKeys[unencryptedIdx++];
                    triedMethods.push(`publickey (${path.basename(k.path)})`);
                    return next({
                        type: "publickey",
                        username: host.username,
                        key: k.key,
                    });
                }
                // 3. Probe `none` if we haven't queried server's allowed methods yet.
                if (!noneTried && !Array.isArray(authsLeft)) {
                    noneTried = true;
                    return next({
                        type: "none",
                        username: host.username,
                    });
                }
                // 4. Encrypted private keys (try cached passphrase first, then interactive prompt)
                if (encryptedIdx < encryptedKeys.length && serverAllows("publickey")) {
                    const k = encryptedKeys[encryptedIdx++];
                    const cachedPass = this.credentialCache?.getPassphrase(k.path);
                    if (cachedPass !== undefined) {
                        const parsed = ssh2Utils.parseKey(k.key, cachedPass);
                        if (isValidPrivateKey(parsed)) {
                            pendingPassphrase = { keyPath: k.path, value: cachedPass, fromCache: true };
                            triedMethods.push(`publickey (${path.basename(k.path)}, cached)`);
                            return next({
                                type: "publickey",
                                username: host.username,
                                key: k.key,
                                passphrase: cachedPass,
                            });
                        }
                        this.credentialCache?.deletePassphrase(k.path);
                    }
                    if (!this.promptAuth) {
                        skippedEncryptedKeys.push(path.basename(k.path));
                        // Continue checking remaining encrypted keys (some may have cached passphrases).
                        return authHandler(authsLeft, partialSuccess, next);
                    }
                    void promptEncryptedKey(k, next).then((sent) => {
                        if (!sent && !settled) {
                            // Re-enter auth flow to try remaining encrypted keys or password/kbd-interactive.
                            authHandler(authsLeft, partialSuccess, next);
                        }
                    });
                    return;
                }
                // 5a. Cached per-session password authentication (seamless reconnect without re-prompting)
                if (!triedCachedPassword && host.passwordAuthentication && serverAllows("password")) {
                    const cachedPw = this.credentialCache?.getPassword(credKey);
                    if (cachedPw !== undefined) {
                        triedCachedPassword = true;
                        pendingPassword = { value: cachedPw, fromCache: true };
                        triedMethods.push("password (cached)");
                        return next({
                            type: "password",
                            username: host.username,
                            password: cachedPw,
                        });
                    }
                }
                // 5b. Password authentication (interactive prompt)
                if (this.promptAuth &&
                    host.passwordAuthentication &&
                    serverAllows("password") &&
                    passwordAttempts < MAX_INTERACTIVE_AUTH_ATTEMPTS) {
                    passwordAttempts += 1;
                    const attempt = passwordAttempts;
                    const promptFn = this.promptAuth;
                    pauseHandshakeTimer();
                    waitingForInteractiveAuth = true;
                    void promptFn({
                        kind: "password",
                        fingerprint: verifiedFingerprint,
                        alias: host.alias,
                        hostname: host.hostname,
                        port: host.port,
                        username: host.username,
                        prompt: `Password for ${host.username}@${host.hostname}`,
                        description: attempt > 1
                            ? "Permission denied, please try again."
                            : `Authenticate to ${host.alias} (${host.hostname}:${host.port})`,
                        echo: false,
                        attempt,
                        signal: promptAbort.signal,
                    })
                        .then((password) => {
                        waitingForInteractiveAuth = false;
                        resumeHandshakeTimer();
                        if (settled)
                            return;
                        if (password === undefined) {
                            userCancelledAuth = true;
                            stopAuth(next);
                            return;
                        }
                        pendingPassword = { value: password, fromCache: false };
                        triedMethods.push("password");
                        next({
                            type: "password",
                            username: host.username,
                            password,
                        });
                    })
                        .catch(() => {
                        waitingForInteractiveAuth = false;
                        resumeHandshakeTimer();
                        if (settled)
                            return;
                        userCancelledAuth = true;
                        stopAuth(next);
                    });
                    return;
                }
                // 6. Keyboard-interactive authentication (PAM password / 2FA / OTP)
                // Avoid prompting 3 extra times if password auth already failed (unless partialSuccess requires a 2nd factor).
                if (this.promptAuth &&
                    host.kbdInteractiveAuthentication &&
                    serverAllows("keyboard-interactive") &&
                    (passwordAttempts === 0 || partialSuccess) &&
                    kbdAttempts < MAX_INTERACTIVE_AUTH_ATTEMPTS) {
                    kbdAttempts += 1;
                    const attempt = kbdAttempts;
                    const promptFn = this.promptAuth;
                    triedMethods.push("keyboard-interactive");
                    return next({
                        type: "keyboard-interactive",
                        username: host.username,
                        prompt: (name, instructions, _lang, prompts, finish) => {
                            if (settled)
                                return;
                            if (prompts.length === 0) {
                                finish([]);
                                return;
                            }
                            void (async () => {
                                const answers = [];
                                pauseHandshakeTimer();
                                waitingForInteractiveAuth = true;
                                try {
                                    for (const item of prompts) {
                                        if (settled)
                                            return;
                                        const descParts = [name?.trim(), instructions?.trim()].filter(Boolean);
                                        if (attempt > 1 && descParts.length === 0) {
                                            descParts.push("Authentication failed, please try again.");
                                        }
                                        const answer = await promptFn({
                                            kind: "keyboard-interactive",
                                            alias: host.alias,
                                            hostname: host.hostname,
                                            port: host.port,
                                            username: host.username,
                                            prompt: item.prompt.trim() || `Response for ${host.username}@${host.hostname}`,
                                            description: descParts.length > 0
                                                ? descParts.join("\n")
                                                : `Authenticate to ${host.alias} (${host.hostname}:${host.port})`,
                                            echo: Boolean(item.echo),
                                            attempt,
                                            signal: promptAbort.signal,
                                        });
                                        if (settled)
                                            return;
                                        if (answer === undefined) {
                                            userCancelledAuth = true;
                                            finish([]);
                                            client.end();
                                            return;
                                        }
                                        answers.push(answer);
                                    }
                                    finish(answers);
                                }
                                catch {
                                    if (!settled) {
                                        userCancelledAuth = true;
                                        finish([]);
                                        client.end();
                                    }
                                }
                                finally {
                                    waitingForInteractiveAuth = false;
                                    resumeHandshakeTimer();
                                }
                            })();
                        },
                    });
                }
                // 7. No remaining authentication methods.
                stopAuth(next);
            };
            const connectConfig = {
                host: host.hostname,
                port: host.port,
                username: host.username,
                sock,
                readyTimeout: 0,
                keepaliveInterval: 15_000,
                keepaliveCountMax: 3,
                authHandler,
                hostVerifier: (key, verify) => {
                    phase = "handshake";
                    pauseHandshakeTimer();
                    void this.verifyHostKey(host, key, promptAbort.signal)
                        .then((result) => {
                        resumeHandshakeTimer();
                        if (!result.accepted) {
                            hostKeyRejectReason = result.reason ?? "Host key verification failed.";
                        }
                        if (result.accepted) {
                            verifiedFingerprint = formatHostKeyFingerprint(key);
                        }
                        verify(result.accepted);
                    })
                        .catch((err) => {
                        resumeHandshakeTimer();
                        hostKeyRejectReason = err instanceof Error ? err.message : String(err);
                        verify(false);
                    });
                },
            };
            startHandshakeTimer();
            client.connect(connectConfig);
        });
    }
    async verifyHostKey(host, keyBlob, signal) {
        const check = verifyKnownHostKey(host.hostname, host.port, keyBlob, host.knownHostsFiles);
        if (check.status === "match") {
            return { accepted: true };
        }
        if (check.status === "revoked") {
            return {
                accepted: false,
                reason: `Host key for ${host.alias} (${host.hostname}:${host.port}) is REVOKED (${check.keyType} ${check.fingerprint}, see ${check.file}:${check.line}).`,
            };
        }
        if (check.status === "mismatch") {
            return {
                accepted: false,
                reason: `REMOTE HOST IDENTIFICATION HAS CHANGED for ${host.alias} (${host.hostname}:${host.port})! ` +
                    `Presented ${check.keyType} ${check.fingerprint}, does not match ${check.file}:${check.line} (${check.expectedKeyType}). ` +
                    `Refusing connection to protect against MITM.`,
            };
        }
        // Unknown host
        const mode = host.strictHostKeyChecking;
        if (mode === "no") {
            return { accepted: true };
        }
        if (mode === "accept-new") {
            const targetFile = host.knownHostsFiles[0];
            if (targetFile) {
                try {
                    appendKnownHostKey(targetFile, host.hostname, host.port, keyBlob);
                }
                catch {
                    // Still accept for this session if known_hosts is read-only.
                }
            }
            return { accepted: true };
        }
        if (mode === "ask" && this.confirmHostKey) {
            const approved = await this.confirmHostKey({
                alias: host.alias,
                hostname: host.hostname,
                port: host.port,
                keyType: check.keyType,
                fingerprint: check.fingerprint,
                signal,
            });
            if (approved && !signal?.aborted) {
                const targetFile = host.knownHostsFiles[0];
                const now = () => verifyKnownHostKey(host.hostname, host.port, keyBlob, host.knownHostsFiles).status;
                if (targetFile && now() === "unknown") {
                    appendKnownHostKey(targetFile, host.hostname, host.port, keyBlob);
                }
                return { accepted: now() === "match" };
            }
            return {
                accepted: false,
                reason: `Host key for ${host.alias} (${check.keyType} ${check.fingerprint}) was rejected by user.`,
            };
        }
        return {
            accepted: false,
            reason: `Unknown SSH host key for ${host.alias} (${host.hostname}:${host.port}): ${check.keyType} ${check.fingerprint}. ` +
                `Verify and add it with "ssh ${host.alias}" or set strictHostKeyChecking="accept-new" in ssh.json.`,
        };
    }
    async exec(command, options = {}) {
        if (!this.client || !this.connected) {
            throw new PreExecChannelError("SSH transport is not connected.");
        }
        const client = this.client;
        const remoteCmd = buildRemoteCommand(command, options.cwd);
        const startedAt = Date.now();
        return new Promise((resolve, reject) => {
            if (options.signal?.aborted) {
                resolve({
                    exitCode: null,
                    stdout: "",
                    stderr: "",
                    combined: "",
                    durationMs: 0,
                    timedOut: false,
                    aborted: true,
                    connectionLost: false,
                });
                return;
            }
            client.exec(remoteCmd, (err, stream) => {
                if (err) {
                    reject(new PreExecChannelError(`Failed to open SSH exec channel: ${err.message}`, { cause: err }));
                    return;
                }
                const stdoutChunks = [];
                const stderrChunks = [];
                const combinedChunks = [];
                let settled = false;
                let timedOut = false;
                let aborted = false;
                let sawExit = false;
                let exitCode = null;
                let exitSignal;
                const cleanupListeners = () => {
                    if (timer)
                        clearTimeout(timer);
                    options.signal?.removeEventListener("abort", onAbort);
                    client.removeListener("close", onClientClose);
                    client.removeListener("error", onClientError);
                };
                const finish = (connectionLost) => {
                    if (settled)
                        return;
                    settled = true;
                    cleanupListeners();
                    resolve({
                        exitCode,
                        signal: exitSignal,
                        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
                        stderr: Buffer.concat(stderrChunks).toString("utf8"),
                        combined: Buffer.concat(combinedChunks).toString("utf8"),
                        durationMs: Date.now() - startedAt,
                        timedOut,
                        aborted,
                        connectionLost,
                    });
                };
                const terminateStream = () => {
                    try {
                        stream.signal("INT");
                    }
                    catch {
                        // Ignore if server doesn't support signal.
                    }
                    try {
                        stream.close();
                    }
                    catch {
                        // Ignore close errors.
                    }
                };
                const timer = options.timeoutMs && options.timeoutMs > 0
                    ? setTimeout(() => {
                        timedOut = true;
                        terminateStream();
                        // Guarantee settlement even if remote ignores close.
                        setTimeout(() => finish(false), 1500).unref();
                    }, options.timeoutMs)
                    : undefined;
                const onAbort = () => {
                    aborted = true;
                    terminateStream();
                    setTimeout(() => finish(false), 1000).unref();
                };
                options.signal?.addEventListener("abort", onAbort, { once: true });
                const onClientClose = () => {
                    if (!sawExit && !timedOut && !aborted) {
                        finish(true);
                    }
                };
                const onClientError = () => {
                    if (!sawExit && !timedOut && !aborted) {
                        finish(true);
                    }
                };
                client.once("close", onClientClose);
                client.once("error", onClientError);
                stream.on("data", (data) => {
                    stdoutChunks.push(data);
                    combinedChunks.push(data);
                    options.onData?.(data.toString("utf8"));
                });
                stream.stderr.on("data", (data) => {
                    stderrChunks.push(data);
                    combinedChunks.push(data);
                    options.onData?.(data.toString("utf8"));
                });
                stream.on("exit", (code, signalName) => {
                    sawExit = true;
                    exitCode = code ?? null;
                    exitSignal = signalName || undefined;
                });
                stream.on("close", (code, signalName) => {
                    if (!sawExit) {
                        if (code !== undefined)
                            exitCode = code;
                        if (signalName)
                            exitSignal = signalName;
                    }
                    const lost = !sawExit && exitCode === null && !timedOut && !aborted && !this.connected;
                    finish(lost);
                });
                stream.on("error", () => {
                    finish(!sawExit && !timedOut && !aborted);
                });
                if (typeof options.stdin === "string") {
                    stream.end(options.stdin, "utf8");
                }
            });
        });
    }
    openSftp(client) {
        return new Promise((resolve, reject) => {
            client.sftp((err, sftp) => {
                if (err) {
                    reject(new PreExecChannelError(`Failed to open SFTP subsystem: ${err.message}`, { cause: err }));
                }
                else {
                    resolve(sftp);
                }
            });
        });
    }
    async upload(localPath, remotePath, options = {}) {
        if (!this.client || !this.connected) {
            throw new PreExecChannelError("SSH transport is not connected.");
        }
        const client = this.client;
        const sftp = await this.openSftp(client);
        try {
            return await runSftpUpload(client, sftp, localPath, remotePath, options);
        }
        finally {
            try {
                sftp.end();
            }
            catch {
                // ignore
            }
        }
    }
    async download(remotePath, localPath, options = {}) {
        if (!this.client || !this.connected) {
            throw new PreExecChannelError("SSH transport is not connected.");
        }
        const client = this.client;
        const sftp = await this.openSftp(client);
        try {
            return await runSftpDownload(client, sftp, remotePath, localPath, options);
        }
        finally {
            try {
                sftp.end();
            }
            catch {
                // ignore
            }
        }
    }
    cleanupJumpClients() {
        for (const jc of this.jumpClients) {
            try {
                jc.end();
            }
            catch {
                // ignore
            }
        }
        this.jumpClients = [];
    }
    async close() {
        this.connected = false;
        if (this.client) {
            const c = this.client;
            this.client = null;
            try {
                c.end();
            }
            catch {
                // ignore
            }
        }
        this.cleanupJumpClients();
    }
}
