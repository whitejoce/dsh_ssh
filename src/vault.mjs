import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

const SERVICE = 'DSH-SSH/password/v1'
const MAX_BYTES = 2560 // CRED_MAX_CREDENTIAL_BLOB_SIZE (shared cap across platforms)
const MAX_READ_BYTES = 8192

// Fixed, data-free Windows program. The native side constructs the only target it can
// address. No enumeration, shell interpolation, text encodings or PS pipeline
// objects participate in the transfer of the credential blob.
const winProgram = String.raw`
$ErrorActionPreference = 'Stop'
try {
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
public static class DshSshPassword {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct Credential {
    public uint Flags, Type;
    public string TargetName, Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint BlobSize;
    public IntPtr Blob;
    public uint Persist, AttributeCount;
    public IntPtr Attributes, TargetAlias;
    public string UserName;
  }
  [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  static extern bool CredWriteW(ref Credential cred, uint flags);
  [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  static extern bool CredReadW(string target, uint type, uint flags, out IntPtr cred);
  [DllImport("advapi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  static extern bool CredDeleteW(string target, uint type, uint flags);
  [DllImport("advapi32.dll", ExactSpelling=true)]
  static extern void CredFree(IntPtr ptr);
  const uint Generic = 1, LocalMachine = 2;
  static int MissingOrError() { return Marshal.GetLastWin32Error() == 1168 ? 3 : 1; }
  public static int Run() {
    using (var input = new BinaryReader(Console.OpenStandardInput())) {
      byte op = input.ReadByte();
      byte[] digest = input.ReadBytes(32);
      if (digest.Length != 32) return 1;
      string target = "DSH-SSH/password/v1/" + BitConverter.ToString(digest).Replace("-", "").ToLowerInvariant();
      if (op == 1) {
        int size = input.ReadUInt16();
        if (size > 2560 || size % 2 != 0) return 1;
        byte[] data = input.ReadBytes(size);
        GCHandle pin = GCHandle.Alloc(data, GCHandleType.Pinned);
        try {
          if (data.Length != size) return 1;
          var c = new Credential { Type = Generic, TargetName = target, UserName = "DSH SSH",
            Persist = LocalMachine, BlobSize = (uint)size, Blob = pin.AddrOfPinnedObject() };
          return CredWriteW(ref c, 0) ? 0 : 1;
        } finally { Array.Clear(data, 0, data.Length); pin.Free(); }
      }
      if (op == 2) return CredDeleteW(target, Generic, 0) ? 0 : MissingOrError();
      if (op != 0 && op != 3) return 1;
      IntPtr ptr;
      if (!CredReadW(target, Generic, 0, out ptr)) return MissingOrError();
      try {
        var c = (Credential)Marshal.PtrToStructure(ptr, typeof(Credential));
        if (c.Type != Generic || c.TargetName != target || c.UserName != "DSH SSH" || c.BlobSize > 2560 || c.BlobSize % 2 != 0) return 1;
        if (op == 3) return 0; // Existence check only. Never copy the secret into JS.
        int size = (int)c.BlobSize;
        byte[] data = new byte[size];
        try {
          if (size > 0) Marshal.Copy(c.Blob, data, 0, size);
          using (var output = Console.OpenStandardOutput()) output.Write(data, 0, size);
        } finally {
          Array.Clear(data, 0, size);
          if (size > 0) Marshal.Copy(data, 0, c.Blob, size);
        }
        return 0;
      } finally { CredFree(ptr); }
    }
  }
}
'@
exit ([DshSshPassword]::Run())
} catch { exit 1 }
`
const winArgs = ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(winProgram, 'utf16le').toString('base64')]

function validateKey(key) {
  if (typeof key !== 'string' || !key || !key.isWellFormed()) throw TypeError('Invalid SSH vault key')
}

function validateSecret(secret) {
  if (typeof secret !== 'string' || secret.length * 2 > MAX_BYTES) throw TypeError('Invalid SSH password size')
}

function digestHex(key) {
  return createHash('sha256').update(key, 'utf8').digest('hex')
}

function runProcess(spawnImpl, bin, args, { stdinBuf, captureStdout = false, cwd, timeout = 20000, maxOut = MAX_READ_BYTES } = {}) {
  return new Promise((resolve, reject) => {
    const outBuf = captureStdout ? Buffer.alloc(maxOut) : null
    let length = 0
    let failed = false
    const child = spawnImpl(bin, args, {
      ...(cwd ? { cwd } : {}),
      windowsHide: true,
      shell: false,
      timeout,
      stdio: [stdinBuf ? 'pipe' : 'ignore', captureStdout ? 'pipe' : 'ignore', 'ignore'],
    })
    const fail = () => { failed = true }
    child.on('error', fail)
    child.stdin?.on('error', fail)
    child.stdout?.on('error', fail)
    child.stdout?.on('data', chunk => {
      if (!outBuf || length + chunk.length > maxOut) fail()
      else length += chunk.copy(outBuf, length)
      chunk.fill(0)
    })
    child.on('close', status => {
      if (failed) {
        outBuf?.fill(0)
        reject(Error('System credential store operation failed'))
        return
      }
      const stdout = outBuf ? Buffer.from(outBuf.subarray(0, length)) : null
      outBuf?.fill(0)
      resolve({ status, stdout })
    })
    if (stdinBuf) child.stdin.end(stdinBuf)
  })
}

function createWindowsVault({ spawnImpl, existsSyncImpl, env }) {
  const root = env?.SystemRoot
  const powershell = root && isAbsolute(root)
    ? join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : null
  const available = Boolean(powershell && existsSyncImpl(powershell))

  async function invoke(op, key, secret) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    if (op === 1) validateSecret(secret)
    const size = op === 1 ? secret.length * 2 : 0
    const packet = Buffer.alloc(35 + size)
    packet[0] = op
    createHash('sha256').update(key, 'utf8').digest().copy(packet, 1)
    packet.writeUInt16LE(size, 33)
    if (size) packet.write(secret, 35, size, 'utf16le')
    const data = Buffer.alloc(MAX_BYTES)
    try {
      const code = await new Promise((resolve, reject) => {
        let length = 0, failed = false
        const child = spawnImpl(powershell, winArgs, {
          cwd: join(root, 'System32'), windowsHide: true, shell: false, timeout: 20000,
          stdio: ['pipe', 'pipe', 'ignore'],
        })
        const fail = () => { failed = true }
        child.on('error', fail)
        child.stdin.on('error', fail)
        child.stdout.on('error', fail)
        child.stdout.on('data', chunk => {
          if (length + chunk.length > MAX_BYTES || op !== 0) fail()
          else length += chunk.copy(data, length)
          chunk.fill(0)
        })
        child.on('close', status => {
          if (failed || length % 2 || (status !== 0 && !(status === 3 && op !== 1 && !length))) reject(Error())
          else resolve(op === 2 || op === 3 ? status === 0 : status === 3 || op !== 0 ? undefined : data.toString('utf16le', 0, length))
        })
        child.stdin.end(packet)
      })
      return code
    } catch {
      throw Error('System credential store operation failed')
    } finally { packet.fill(0); data.fill(0) }
  }

  return Object.freeze({
    available,
    backend: 'windows-credman',
    has: key => invoke(3, key),
    read: key => invoke(0, key),
    write: (key, secret) => invoke(1, key, secret),
    remove: key => invoke(2, key),
  })
}

function createMacosVault({ spawnImpl, existsSyncImpl }) {
  const security = '/usr/bin/security'
  const available = Boolean(existsSyncImpl(security))
  const ERR_ITEM_NOT_FOUND = 44

  async function has(key) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    const digest = digestHex(key)
    // Omit -w so Keychain only checks metadata existence without reading the secret.
    const { status } = await runProcess(spawnImpl, security, ['find-generic-password', '-s', SERVICE, '-a', digest])
    if (status === 0) return true
    if (status === ERR_ITEM_NOT_FOUND) return false
    throw Error('System credential store operation failed')
  }

  async function read(key) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    const digest = digestHex(key)
    const { status, stdout } = await runProcess(spawnImpl, security, ['find-generic-password', '-s', SERVICE, '-a', digest, '-w'], { captureStdout: true })
    try {
      if (status === ERR_ITEM_NOT_FOUND) return undefined
      if (status !== 0) throw Error('System credential store operation failed')
      const raw = stdout.toString('utf8').replace(/[\r\n]+$/, '')
      if (!raw) return ''
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 !== 0) {
        throw Error('System credential store operation failed')
      }
      const decoded = Buffer.from(raw, 'base64')
      try { return decoded.toString('utf8') } finally { decoded.fill(0) }
    } finally { stdout?.fill(0) }
  }

  async function write(key, secret) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    validateSecret(secret)
    const digest = digestHex(key)
    // Use interactive mode (-i) via stdin so the secret never appears in argv / ps.
    const b64 = Buffer.from(secret, 'utf8').toString('base64')
    const cmdBuf = Buffer.from(`add-generic-password -U -s ${SERVICE} -a ${digest} -l "DSH SSH" -w ${b64}\n`, 'utf8')
    try {
      const { status } = await runProcess(spawnImpl, security, ['-i'], { stdinBuf: cmdBuf })
      if (status !== 0) throw Error('System credential store operation failed')
    } finally { cmdBuf.fill(0) }
  }

  async function remove(key) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    const digest = digestHex(key)
    const { status } = await runProcess(spawnImpl, security, ['delete-generic-password', '-s', SERVICE, '-a', digest])
    if (status === 0) return true
    if (status === ERR_ITEM_NOT_FOUND) return false
    throw Error('System credential store operation failed')
  }

  return Object.freeze({ available, backend: 'macos-keychain', has, read, write, remove })
}

function createLinuxVault({ spawnImpl, existsSyncImpl, env }) {
  const candidates = ['/usr/bin/secret-tool', '/usr/local/bin/secret-tool']
  const secretTool = candidates.find(p => existsSyncImpl(p)) || null
  // Secret Service requires an active D-Bus user session; headless Linux/WSL degrades cleanly.
  const available = Boolean(secretTool && env?.DBUS_SESSION_BUS_ADDRESS)

  async function has(key) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    const digest = digestHex(key)
    const { status, stdout } = await runProcess(spawnImpl, secretTool, ['search', 'service', SERVICE, 'account', digest], { captureStdout: true })
    try {
      const out = stdout ? stdout.toString('utf8') : ''
      if (status === 0) return out.includes(`attribute.account = ${digest}`)
      if (status === 1 && !out.trim()) return false
      throw Error('System credential store operation failed')
    } finally { stdout?.fill(0) }
  }

  async function read(key) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    const digest = digestHex(key)
    const { status, stdout } = await runProcess(spawnImpl, secretTool, ['lookup', 'service', SERVICE, 'account', digest], { captureStdout: true })
    try {
      if (status === 0) return stdout.toString('utf8')
      if (status === 1 && stdout.length === 0) return undefined
      throw Error('System credential store operation failed')
    } finally { stdout?.fill(0) }
  }

  async function write(key, secret) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    validateSecret(secret)
    const digest = digestHex(key)
    const stdinBuf = Buffer.from(secret, 'utf8')
    try {
      const { status } = await runProcess(spawnImpl, secretTool, ['store', '--label=DSH SSH', 'service', SERVICE, 'account', digest], { stdinBuf })
      if (status !== 0) throw Error('System credential store operation failed')
    } finally { stdinBuf.fill(0) }
  }

  async function remove(key) {
    if (!available) throw Error('System credential store unavailable')
    validateKey(key)
    const existed = await has(key)
    if (!existed) return false
    const digest = digestHex(key)
    const { status } = await runProcess(spawnImpl, secretTool, ['clear', 'service', SERVICE, 'account', digest])
    if (status !== 0) throw Error('System credential store operation failed')
    return true
  }

  return Object.freeze({ available, backend: 'linux-secret-tool', has, read, write, remove })
}

export function createVault({ platform = process.platform, spawnImpl = spawn, existsSyncImpl = existsSync, env = process.env } = {}) {
  if (platform === 'win32') return createWindowsVault({ spawnImpl, existsSyncImpl, env })
  if (platform === 'darwin') return createMacosVault({ spawnImpl, existsSyncImpl })
  if (platform === 'linux') return createLinuxVault({ spawnImpl, existsSyncImpl, env })
  const unavailable = async () => { throw Error('System credential store unavailable') }
  return Object.freeze({ available: false, backend: 'none', has: unavailable, read: unavailable, write: unavailable, remove: unavailable })
}

export const vault = createVault()
