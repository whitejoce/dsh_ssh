import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

const root = process.env.SystemRoot
const powershell = process.platform === 'win32' && root && isAbsolute(root)
  ? join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : null
const available = Boolean(powershell && existsSync(powershell))
const maxBytes = 2560 // CRED_MAX_CREDENTIAL_BLOB_SIZE

// Fixed, data-free program. The native side constructs the only target it can
// address. No enumeration, shell interpolation, text encodings or PS pipeline
// objects participate in the transfer of the credential blob.
const program = String.raw`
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
const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(program, 'utf16le').toString('base64')]

async function invoke(op, key, secret) {
  if (!available) throw Error('Windows Credential Manager unavailable')
  if (typeof key !== 'string' || !key || !key.isWellFormed()) throw TypeError('Invalid SSH vault key')
  if (op === 1 && (typeof secret !== 'string' || secret.length * 2 > maxBytes)) throw TypeError('Invalid SSH password size')
  const size = op === 1 ? secret.length * 2 : 0
  const packet = Buffer.alloc(35 + size)
  packet[0] = op
  createHash('sha256').update(key, 'utf8').digest().copy(packet, 1)
  packet.writeUInt16LE(size, 33)
  if (size) packet.write(secret, 35, size, 'utf16le')
  const data = Buffer.alloc(maxBytes)
  try {
    const code = await new Promise((resolve, reject) => {
      let length = 0, failed = false
      const child = spawn(powershell, args, {
        cwd: join(root, 'System32'), windowsHide: true, shell: false, timeout: 20000,
        stdio: ['pipe', 'pipe', 'ignore'],
      })
      const fail = () => { failed = true }
      child.on('error', fail)
      child.stdin.on('error', fail)
      child.stdout.on('error', fail)
      child.stdout.on('data', chunk => {
        if (length + chunk.length > maxBytes || op !== 0) fail()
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
    throw Error('Windows Credential Manager operation failed')
  } finally { packet.fill(0); data.fill(0) }
}

export const vault = Object.freeze({
  available,
  has: key => invoke(3, key),
  read: key => invoke(0, key),
  write: (key, secret) => invoke(1, key, secret),
  remove: key => invoke(2, key),
})
