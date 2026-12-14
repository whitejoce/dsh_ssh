// Generated from pi_ssh/extensions/ssh/runtime.ts by build-core.mjs
import path from "node:path";
import { expandHome, listConfiguredHosts, loadPluginConfig, resolveHostConfig, } from "./config.mjs";
import { OutputStore } from "./output.mjs";
import { DEFAULT_TRANSFER_TIMEOUT_SEC, } from "./sftp.mjs";
import { MemoryCredentialCache, PreExecChannelError, Ssh2Transport, SshConnectError, formatCredentialHostKey, } from "./transport.mjs";
function delayAbortable(ms, signal) {
    if (ms <= 0)
        return Promise.resolve();
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(new Error("aborted"));
            return;
        }
        const onAbort = () => {
            clearTimeout(timer);
            reject(new Error("aborted"));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}
export class SSHRuntime {
    pluginConfig;
    defaultHost;
    hosts = new Map();
    authorizedHosts = new Set();
    configAutoAuthorized = new Set();
    outputStore;
    credentialCache;
    stateListeners = new Set();
    cwd;
    homeDir;
    sshConfigPath;
    useSshG;
    connectRetryDelayMs;
    maxConnectTransientRetries;
    transportFactory;
    constructor(options = {}) {
        this.cwd = options.cwd;
        this.homeDir = options.homeDir;
        this.sshConfigPath = options.sshConfigPath;
        this.useSshG = options.useSshG;
        this.connectRetryDelayMs = options.connectRetryDelayMs ?? 250;
        this.maxConnectTransientRetries = options.maxConnectTransientRetries ?? 1;
        this.pluginConfig =
            options.pluginConfig ?? loadPluginConfig({ cwd: options.cwd, homeDir: options.homeDir });
        this.defaultHost = this.pluginConfig.defaultHost?.trim() || undefined;
        if (this.defaultHost) {
            this.authorizedHosts.add(this.defaultHost);
        }
        this.syncAutoAuthorizedFromConfig();
        this.outputStore =
            options.outputStore ??
                new OutputStore({
                    callLimitBytes: this.pluginConfig.outputLimit,
                    turnLimitBytes: this.pluginConfig.turnOutputLimit,
                });
        this.credentialCache = options.credentialCache ?? new MemoryCredentialCache();
        this.transportFactory =
            options.transportFactory ??
                ((deps) => new Ssh2Transport({
                    confirmHostKey: deps.confirmHostKey,
                    promptAuth: deps.promptAuth,
                    credentialCache: deps.credentialCache,
                    resolveJumpHost: deps.resolveJumpHost,
                }));
    }
    syncAutoAuthorizedFromConfig() {
        const nextAuto = new Set();
        for (const [alias, cfg] of Object.entries(this.pluginConfig.hosts)) {
            if (cfg?.autoAuthorize) {
                nextAuto.add(alias);
            }
        }
        for (const prev of this.configAutoAuthorized) {
            if (!nextAuto.has(prev) && prev !== this.defaultHost) {
                this.authorizedHosts.delete(prev);
            }
        }
        for (const alias of nextAuto) {
            this.authorizedHosts.add(alias);
        }
        this.configAutoAuthorized = nextAuto;
    }
    onStateChange(listener) {
        this.stateListeners.add(listener);
        return () => {
            this.stateListeners.delete(listener);
        };
    }
    emitStateChange() {
        for (const listener of this.stateListeners) {
            try {
                listener();
            }
            catch {
                // Isolate UI listener errors.
            }
        }
    }
    reloadConfig(cwd) {
        this.pluginConfig = loadPluginConfig({ cwd: cwd ?? this.cwd, homeDir: this.homeDir });
        this.outputStore.setLimits({
            callLimitBytes: this.pluginConfig.outputLimit,
            turnLimitBytes: this.pluginConfig.turnOutputLimit,
        });
        if (!this.defaultHost && this.pluginConfig.defaultHost?.trim()) {
            this.defaultHost = this.pluginConfig.defaultHost.trim();
            this.authorizedHosts.add(this.defaultHost);
        }
        this.syncAutoAuthorizedFromConfig();
        this.emitStateChange();
    }
    getConfig() {
        return this.pluginConfig;
    }
    getConnectPolicy() {
        return this.pluginConfig.connectPolicy;
    }
    getAuthorizedHosts() {
        return Array.from(this.authorizedHosts);
    }
    isHostAuthorized(alias) {
        const normalized = alias.trim();
        return Boolean(normalized && this.authorizedHosts.has(normalized));
    }
    authorizeHost(alias) {
        const normalized = alias.trim();
        if (!normalized)
            return;
        if (!this.authorizedHosts.has(normalized)) {
            this.authorizedHosts.add(normalized);
            this.emitStateChange();
        }
    }
    revokeHost(alias) {
        const normalized = alias.trim();
        if (!normalized)
            return;
        if (this.authorizedHosts.delete(normalized)) {
            this.emitStateChange();
        }
    }
    getDefaultHost() {
        return this.defaultHost;
    }
    setDefaultHost(alias) {
        const normalized = alias?.trim() || undefined;
        this.defaultHost = normalized;
        if (normalized) {
            this.authorizedHosts.add(normalized);
            if (!this.hosts.has(normalized)) {
                this.hosts.set(normalized, {
                    alias: normalized,
                    cwd: this.pluginConfig.hosts[normalized]?.cwd,
                    status: "idle",
                    lastUsed: Date.now(),
                    activeChannels: 0,
                });
            }
        }
        this.emitStateChange();
    }
    listConfiguredHosts() {
        return listConfiguredHosts(this.pluginConfig, {
            sshConfigPath: this.sshConfigPath,
            homeDir: this.homeDir,
        });
    }
    getHostState(alias) {
        const state = this.hosts.get(alias);
        if (!state)
            return undefined;
        return this.toSnapshot(state);
    }
    getAllHostStates() {
        return Array.from(this.hosts.values()).map((s) => this.toSnapshot(s));
    }
    toSnapshot(state) {
        return {
            alias: state.alias,
            hostname: state.config?.hostname,
            port: state.config?.port,
            username: state.config?.username,
            cwd: state.cwd ?? state.config?.cwd ?? this.pluginConfig.hosts[state.alias]?.cwd,
            status: state.status,
            lastUsed: state.lastUsed,
            lastError: state.lastError,
            activeChannels: state.activeChannels,
            requireApproval: state.config?.requireApproval ?? Boolean(this.pluginConfig.hosts[state.alias]?.requireApproval),
            authorized: this.authorizedHosts.has(state.alias),
            isDefault: state.alias === this.defaultHost,
        };
    }
    resetTurnBudget() {
        this.outputStore.resetTurn();
    }
    getOutputStats() {
        return this.outputStore.getStats();
    }
    readStoredOutput(outputId, options) {
        return this.outputStore.readPage(outputId, options);
    }
    async resolveHost(alias) {
        return resolveHostConfig(alias, this.pluginConfig, {
            sshConfigPath: this.sshConfigPath,
            homeDir: this.homeDir,
            useSshG: this.useSshG,
        });
    }
    getOrCreateState(alias) {
        let state = this.hosts.get(alias);
        if (!state) {
            state = {
                alias,
                cwd: this.pluginConfig.hosts[alias]?.cwd,
                status: "idle",
                lastUsed: Date.now(),
                activeChannels: 0,
            };
            this.hosts.set(alias, state);
        }
        return state;
    }
    resolveTargetHost(requestedHost) {
        const targetHost = requestedHost?.trim() || this.defaultHost;
        if (!targetHost) {
            const policy = this.pluginConfig.connectPolicy;
            if (policy !== "any") {
                const authorized = this.getAuthorizedHosts();
                const hint = authorized.length > 0
                    ? ` Authorized hosts in this session: ${authorized.join(", ")}. Pass host="..." or ask the user to run /ssh use <host>.`
                    : ` No SSH host is authorized in this session (connectPolicy="${policy}"). Ask the user to run /ssh use <host>.`;
                throw new Error(`No SSH host specified and no default host is active.${hint}`);
            }
            const configured = this.listConfiguredHosts().map((h) => h.alias);
            const hint = configured.length > 0
                ? ` Available hosts: ${configured.slice(0, 10).join(", ")}. Pass host="..." or run /ssh use <host>.`
                : ` Pass host="user@hostname" or configure hosts in ~/.ssh/config or ~/.pi/agent/ssh.json.`;
            throw new Error(`No SSH host specified and no default host is active.${hint}`);
        }
        return targetHost;
    }
    async ensureHostAuthorized(targetHost, confirmConnect) {
        const policy = this.pluginConfig.connectPolicy;
        if (policy === "any" || this.authorizedHosts.has(targetHost)) {
            return { allowed: true };
        }
        if (policy === "prompt") {
            if (!confirmConnect) {
                return {
                    allowed: false,
                    message: `SSH host "${targetHost}" is not authorized and connectPolicy="prompt" requires interactive confirmation, which is unavailable in non-interactive mode. Ask the user to run /ssh use ${targetHost}.`,
                };
            }
            const approved = await confirmConnect({ host: targetHost });
            if (approved) {
                this.authorizeHost(targetHost);
                return { allowed: true };
            }
            return {
                allowed: false,
                message: `Connection to SSH host "${targetHost}" was denied by user.`,
            };
        }
        return {
            allowed: false,
            message: `SSH host "${targetHost}" is not authorized in this session (connectPolicy="authorized-only"). Ask the user to run /ssh use ${targetHost} to authorize and connect it.`,
        };
    }
    resolveLocalPath(rawPath, localCwd) {
        const trimmed = rawPath.trim();
        if (!trimmed) {
            throw new Error("Local path cannot be empty.");
        }
        const expanded = expandHome(trimmed, this.homeDir);
        if (path.isAbsolute(expanded)) {
            return path.normalize(expanded);
        }
        const baseDir = localCwd ?? this.cwd ?? process.cwd();
        return path.resolve(baseDir, expanded);
    }
    async connect(alias, options = {}) {
        const resolvedAlias = alias.trim();
        const state = this.getOrCreateState(resolvedAlias);
        if (!options.forceReconnect && state.transport?.isConnected() && state.status === "connected") {
            state.lastUsed = Date.now();
            return this.toSnapshot(state);
        }
        if (!options.forceReconnect && state.connectPromise) {
            await state.connectPromise;
            return this.toSnapshot(state);
        }
        const connectWork = (async () => {
            if (state.transport) {
                state.unsubscribeDisconnect?.();
                state.unsubscribeDisconnect = undefined;
                try {
                    await state.transport.close();
                }
                catch {
                    // ignore
                }
                state.transport = undefined;
            }
            state.status = "connecting";
            state.lastError = undefined;
            this.emitStateChange();
            try {
                const resolved = await this.resolveHost(resolvedAlias);
                state.config = resolved;
                if (!state.cwd && resolved.cwd) {
                    state.cwd = resolved.cwd;
                }
                const maxAttempts = 1 + Math.max(0, this.maxConnectTransientRetries);
                let lastError;
                let connectedTransport;
                for (let attempt = 1; attempt <= maxAttempts; attempt++) {
                    const transport = this.transportFactory({
                        confirmHostKey: options.confirmHostKey,
                        promptAuth: options.promptAuth,
                        credentialCache: this.credentialCache,
                        resolveJumpHost: (jumpTarget) => this.resolveHost(jumpTarget),
                    });
                    try {
                        await transport.connect(resolved, {
                            timeoutMs: options.timeoutMs,
                            signal: options.signal,
                        });
                        connectedTransport = transport;
                        break;
                    }
                    catch (err) {
                        try {
                            await transport.close();
                        }
                        catch {
                            // ignore
                        }
                        lastError = err;
                        const canRetry = attempt < maxAttempts &&
                            err instanceof SshConnectError &&
                            err.retryable &&
                            !options.signal?.aborted;
                        if (!canRetry) {
                            throw err;
                        }
                        try {
                            await delayAbortable(this.connectRetryDelayMs * attempt, options.signal);
                        }
                        catch {
                            throw new SshConnectError(`SSH connect to ${resolved.alias} (${resolved.hostname}:${resolved.port}) aborted.`, { reason: "aborted", retryable: false });
                        }
                    }
                }
                if (!connectedTransport) {
                    throw lastError ?? new Error(`Failed to connect to ${resolvedAlias}`);
                }
                state.transport = connectedTransport;
                state.status = "connected";
                state.lastUsed = Date.now();
                state.lastError = undefined;
                state.unsubscribeDisconnect = connectedTransport.onDisconnect((reason) => {
                    if (state.transport === connectedTransport) {
                        state.status = "disconnected";
                        state.lastError = reason;
                        this.emitStateChange();
                    }
                });
                this.emitStateChange();
            }
            catch (err) {
                state.status = "error";
                state.lastError = err instanceof Error ? err.message : String(err);
                state.transport = undefined;
                this.emitStateChange();
                throw err;
            }
        })();
        state.connectPromise = connectWork;
        try {
            await connectWork;
        }
        finally {
            if (state.connectPromise === connectWork) {
                state.connectPromise = undefined;
            }
        }
        return this.toSnapshot(state);
    }
    buildConnectFailureExecResponse(targetHost, cwd, command, startedAt, err, signal) {
        const durationMs = Date.now() - startedAt;
        const emptyOut = this.outputStore.process("", { host: targetHost, command });
        if ((err instanceof SshConnectError && err.reason === "aborted") || signal?.aborted) {
            return {
                host: targetHost,
                cwd,
                status: "aborted",
                exitCode: null,
                durationMs,
                output: emptyOut,
                message: err instanceof Error ? err.message : "SSH connection aborted by caller.",
                connectReason: "aborted",
                ...(err instanceof SshConnectError && err.phase ? { connectPhase: err.phase } : {}),
                retryable: false,
            };
        }
        if (err instanceof SshConnectError) {
            return {
                host: targetHost,
                cwd,
                status: "connect_failed",
                exitCode: null,
                durationMs,
                output: emptyOut,
                message: err.message,
                connectReason: err.reason,
                ...(err.phase ? { connectPhase: err.phase } : {}),
                retryable: err.retryable,
            };
        }
        return {
            host: targetHost,
            cwd,
            status: "connect_failed",
            exitCode: null,
            durationMs,
            output: emptyOut,
            message: err instanceof Error ? err.message : String(err),
            connectReason: "unknown",
            retryable: false,
        };
    }
    async exec(request) {
        const startedAt = Date.now();
        const targetHost = this.resolveTargetHost(request.host);
        // Enforce session host authorization BEFORE resolving config, creating state, or connecting.
        const authCheck = await this.ensureHostAuthorized(targetHost, request.confirmConnect);
        if (!authCheck.allowed) {
            return {
                host: targetHost,
                cwd: request.cwd?.trim() || undefined,
                status: "denied",
                exitCode: null,
                durationMs: 0,
                output: this.outputStore.process("", { host: targetHost, command: request.command }),
                message: authCheck.message,
            };
        }
        const state = this.getOrCreateState(targetHost);
        const resolvedConfig = state.config ?? (await this.resolveHost(targetHost));
        state.config = resolvedConfig;
        const effectiveCwd = request.cwd?.trim() || state.cwd || resolvedConfig.cwd;
        // Enforce host-level approval policy in Runtime (never delegated to prompt only).
        if (resolvedConfig.requireApproval) {
            const approved = request.confirmApproval
                ? await request.confirmApproval({
                    host: targetHost,
                    command: request.command,
                    cwd: effectiveCwd,
                })
                : false;
            if (!approved) {
                return {
                    host: targetHost,
                    cwd: effectiveCwd,
                    status: "denied",
                    exitCode: null,
                    durationMs: 0,
                    output: this.outputStore.process("", { host: targetHost, command: request.command }),
                    message: request.confirmApproval
                        ? `Execution on "${targetHost}" was denied by user.`
                        : `Host "${targetHost}" requires interactive approval (requireApproval=true), which is unavailable in non-interactive mode.`,
                };
            }
        }
        const timeoutMs = request.timeoutSec !== undefined && request.timeoutSec > 0
            ? Math.round(request.timeoutSec * 1000)
            : this.pluginConfig.defaultTimeoutSec * 1000;
        const connectTimeoutMs = request.timeoutSec !== undefined && request.timeoutSec > 0
            ? Math.min(resolvedConfig.connectTimeoutMs, timeoutMs)
            : undefined;
        try {
            await this.connect(targetHost, {
                confirmHostKey: request.confirmHostKey,
                promptAuth: request.promptAuth,
                timeoutMs: connectTimeoutMs,
                signal: request.signal,
            });
        }
        catch (err) {
            return this.buildConnectFailureExecResponse(targetHost, effectiveCwd, request.command, startedAt, err, request.signal);
        }
        const runOnce = async () => {
            if (!state.transport || !state.transport.isConnected()) {
                throw new PreExecChannelError("SSH connection is not active.");
            }
            state.activeChannels += 1;
            state.lastUsed = Date.now();
            this.emitStateChange();
            try {
                return await state.transport.exec(request.command, {
                    cwd: effectiveCwd,
                    stdin: request.stdin,
                    timeoutMs,
                    signal: request.signal,
                    onData: request.onData,
                });
            }
            finally {
                state.activeChannels = Math.max(0, state.activeChannels - 1);
                state.lastUsed = Date.now();
                this.emitStateChange();
            }
        };
        let result;
        try {
            result = await runOnce();
        }
        catch (err) {
            // Safe single reconnect ONLY when channel failed before remote execution began.
            if (err instanceof PreExecChannelError && !request.signal?.aborted) {
                try {
                    await this.connect(targetHost, {
                        confirmHostKey: request.confirmHostKey,
                        promptAuth: request.promptAuth,
                        forceReconnect: true,
                        timeoutMs: connectTimeoutMs,
                        signal: request.signal,
                    });
                }
                catch (connectErr) {
                    return this.buildConnectFailureExecResponse(targetHost, effectiveCwd, request.command, startedAt, connectErr, request.signal);
                }
                result = await runOnce();
            }
            else {
                throw err;
            }
        }
        // Mid-execution connection drop: NEVER auto-retry because side effects are unknown!
        if (result.connectionLost) {
            state.status = "disconnected";
            state.lastError = "Connection dropped during command execution";
            this.emitStateChange();
        }
        const processed = this.outputStore.process(result.combined, {
            host: targetHost,
            command: request.command,
        });
        let status;
        let message;
        if (result.aborted) {
            status = "aborted";
            message = "Command aborted by caller.";
        }
        else if (result.timedOut) {
            status = "timeout";
            message = `Command timed out after ${Math.round(timeoutMs / 1000)}s.`;
        }
        else if (result.connectionLost) {
            status = "connection_lost";
            message =
                "SSH connection dropped while the command was running. Execution outcome is UNKNOWN — do not blindly re-run non-idempotent commands before verifying remote state.";
        }
        else if (result.exitCode === 0) {
            status = "ok";
        }
        else {
            status = "nonzero";
        }
        return {
            host: targetHost,
            cwd: effectiveCwd,
            status,
            exitCode: result.exitCode,
            signal: result.signal,
            durationMs: result.durationMs,
            output: processed,
            message,
        };
    }
    async upload(request) {
        return this.transfer("upload", request);
    }
    async download(request) {
        return this.transfer("download", request);
    }
    async transfer(direction, request) {
        const startedAt = Date.now();
        const targetHost = this.resolveTargetHost(request.host);
        const resolvedLocalPath = this.resolveLocalPath(request.localPath, request.localCwd);
        const remotePathInput = request.remotePath.trim();
        if (!remotePathInput) {
            throw new Error("Remote path cannot be empty.");
        }
        // Enforce session host authorization BEFORE resolving config, creating state, or connecting.
        const authCheck = await this.ensureHostAuthorized(targetHost, request.confirmConnect);
        if (!authCheck.allowed) {
            return {
                host: targetHost,
                direction,
                status: "denied",
                localPath: resolvedLocalPath,
                remotePath: remotePathInput,
                filesTransferred: 0,
                directoriesCreated: 0,
                bytesTransferred: 0,
                durationMs: 0,
                files: [],
                truncatedFiles: false,
                message: authCheck.message,
            };
        }
        const state = this.getOrCreateState(targetHost);
        const resolvedConfig = state.config ?? (await this.resolveHost(targetHost));
        state.config = resolvedConfig;
        const effectiveCwd = state.cwd || resolvedConfig.cwd;
        // Enforce host-level approval policy in Runtime for file transfers too.
        if (resolvedConfig.requireApproval) {
            const summary = direction === "upload"
                ? `sftp upload${request.recursive ? " (recursive)" : ""}: ${resolvedLocalPath} -> ${remotePathInput}`
                : `sftp download${request.recursive ? " (recursive)" : ""}: ${remotePathInput} -> ${resolvedLocalPath}`;
            const approved = request.confirmApproval
                ? await request.confirmApproval({
                    host: targetHost,
                    command: summary,
                    cwd: effectiveCwd,
                })
                : false;
            if (!approved) {
                return {
                    host: targetHost,
                    direction,
                    status: "denied",
                    localPath: resolvedLocalPath,
                    remotePath: remotePathInput,
                    filesTransferred: 0,
                    directoriesCreated: 0,
                    bytesTransferred: 0,
                    durationMs: 0,
                    files: [],
                    truncatedFiles: false,
                    message: request.confirmApproval
                        ? `SFTP ${direction} on "${targetHost}" was denied by user.`
                        : `Host "${targetHost}" requires interactive approval (requireApproval=true), which is unavailable in non-interactive mode.`,
                };
            }
        }
        const timeoutMs = request.timeoutSec !== undefined && request.timeoutSec > 0
            ? Math.round(request.timeoutSec * 1000)
            : DEFAULT_TRANSFER_TIMEOUT_SEC * 1000;
        const connectTimeoutMs = request.timeoutSec !== undefined && request.timeoutSec > 0
            ? Math.min(resolvedConfig.connectTimeoutMs, timeoutMs)
            : undefined;
        const makeConnectFailure = (err) => {
            const isAborted = (err instanceof SshConnectError && err.reason === "aborted") || Boolean(request.signal?.aborted);
            return {
                host: targetHost,
                direction,
                status: isAborted ? "aborted" : "connect_failed",
                localPath: resolvedLocalPath,
                remotePath: remotePathInput,
                filesTransferred: 0,
                directoriesCreated: 0,
                bytesTransferred: 0,
                durationMs: Date.now() - startedAt,
                files: [],
                truncatedFiles: false,
                message: err instanceof Error ? err.message : String(err),
                connectReason: err instanceof SshConnectError ? err.reason : isAborted ? "aborted" : "unknown",
                ...(err instanceof SshConnectError && err.phase ? { connectPhase: err.phase } : {}),
                retryable: err instanceof SshConnectError ? err.retryable : false,
            };
        };
        try {
            await this.connect(targetHost, {
                confirmHostKey: request.confirmHostKey,
                promptAuth: request.promptAuth,
                timeoutMs: connectTimeoutMs,
                signal: request.signal,
            });
        }
        catch (err) {
            return makeConnectFailure(err);
        }
        const runOnce = async () => {
            if (!state.transport || !state.transport.isConnected()) {
                throw new PreExecChannelError("SSH connection is not active.");
            }
            const transferMethod = direction === "upload" ? state.transport.upload?.bind(state.transport) : state.transport.download?.bind(state.transport);
            if (!transferMethod) {
                throw new Error(`SSH transport does not support SFTP ${direction}.`);
            }
            state.activeChannels += 1;
            state.lastUsed = Date.now();
            this.emitStateChange();
            try {
                if (direction === "upload") {
                    return await state.transport.upload(resolvedLocalPath, remotePathInput, {
                        recursive: request.recursive,
                        overwrite: request.overwrite,
                        remoteCwd: effectiveCwd,
                        timeoutMs,
                        signal: request.signal,
                        onProgress: request.onProgress,
                    });
                }
                return await state.transport.download(remotePathInput, resolvedLocalPath, {
                    recursive: request.recursive,
                    overwrite: request.overwrite,
                    remoteCwd: effectiveCwd,
                    timeoutMs,
                    signal: request.signal,
                    onProgress: request.onProgress,
                });
            }
            finally {
                state.activeChannels = Math.max(0, state.activeChannels - 1);
                state.lastUsed = Date.now();
                this.emitStateChange();
            }
        };
        let result;
        try {
            try {
                result = await runOnce();
            }
            catch (err) {
                if (err instanceof PreExecChannelError && !request.signal?.aborted) {
                    try {
                        await this.connect(targetHost, {
                            confirmHostKey: request.confirmHostKey,
                            promptAuth: request.promptAuth,
                            forceReconnect: true,
                            timeoutMs: connectTimeoutMs,
                            signal: request.signal,
                        });
                    }
                    catch (connectErr) {
                        return makeConnectFailure(connectErr);
                    }
                    result = await runOnce();
                }
                else {
                    throw err;
                }
            }
        }
        catch (err) {
            return {
                host: targetHost,
                direction,
                status: "error",
                localPath: resolvedLocalPath,
                remotePath: remotePathInput,
                filesTransferred: 0,
                directoriesCreated: 0,
                bytesTransferred: 0,
                durationMs: Date.now() - startedAt,
                files: [],
                truncatedFiles: false,
                message: err instanceof Error ? err.message : String(err),
            };
        }
        if (result.connectionLost) {
            state.status = "disconnected";
            state.lastError = `Connection dropped during SFTP ${direction}`;
            this.emitStateChange();
        }
        let status = "ok";
        let message;
        if (result.aborted) {
            status = "aborted";
            message = `SFTP ${direction} aborted by caller.`;
        }
        else if (result.timedOut) {
            status = "timeout";
            message = `SFTP ${direction} timed out after ${Math.round(timeoutMs / 1000)}s.`;
        }
        else if (result.connectionLost) {
            status = "connection_lost";
            message = `SSH connection dropped during SFTP ${direction}. Partial files may exist at destination — verify state before retrying.`;
        }
        return {
            host: targetHost,
            direction,
            status,
            localPath: result.localPath,
            remotePath: result.remotePath,
            filesTransferred: result.filesTransferred,
            directoriesCreated: result.directoriesCreated,
            bytesTransferred: result.bytesTransferred,
            durationMs: result.durationMs,
            files: result.files,
            truncatedFiles: result.truncatedFiles,
            message,
        };
    }
    async disconnect(alias) {
        const disconnected = [];
        const trimmedAlias = alias?.trim();
        const targets = trimmedAlias
            ? [trimmedAlias]
            : Array.from(new Set([...this.hosts.keys(), ...this.authorizedHosts]));
        for (const name of targets) {
            const wasAuthorized = this.authorizedHosts.delete(name);
            const state = this.hosts.get(name);
            if (!state) {
                if (wasAuthorized) {
                    disconnected.push(name);
                }
                continue;
            }
            const hadTransport = Boolean(state.transport);
            state.unsubscribeDisconnect?.();
            state.unsubscribeDisconnect = undefined;
            if (state.transport) {
                try {
                    await state.transport.close();
                }
                catch {
                    // ignore
                }
                state.transport = undefined;
            }
            if (state.config) {
                this.credentialCache.clearHost(formatCredentialHostKey(state.config));
            }
            if (hadTransport || wasAuthorized || state.status === "connected" || state.status === "connecting") {
                disconnected.push(name);
            }
            state.status = "disconnected";
            state.activeChannels = 0;
        }
        if (!trimmedAlias) {
            this.authorizedHosts.clear();
            this.credentialCache.clearAll();
        }
        this.emitStateChange();
        return disconnected;
    }
    async dispose() {
        await this.disconnect();
        this.authorizedHosts.clear();
        this.credentialCache.clearAll();
        this.outputStore.cleanup();
        this.hosts.clear();
        this.emitStateChange();
    }
}
