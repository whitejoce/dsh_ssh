import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { randomUUID, randomBytes } from 'node:crypto'
import { vault, createVault } from '../src/vault.mjs'

function mockChild(handler) {
  return (bin, args) => {
    const child = new EventEmitter()
    child.stdin = new EventEmitter()
    child.stdout = new EventEmitter()
    const chunks = []
    child.stdin.end = buf => {
      if (buf) chunks.push(Buffer.from(buf))
      queueMicrotask(() => {
        const res = handler(bin, args, Buffer.concat(chunks))
        if (res.stdout) child.stdout.emit('data', Buffer.from(res.stdout))
        child.emit('close', res.status ?? 0)
      })
    }
    if (!args.includes('-i') && args[0] !== 'store') {
      queueMicrotask(() => {
        const res = handler(bin, args, Buffer.alloc(0))
        if (res.stdout) child.stdout.emit('data', Buffer.from(res.stdout))
        child.emit('close', res.status ?? 0)
      })
    }
    return child
  }
}

test('SSH vault round trip, replacement and deletion of a unique disposable credential', {skip: !vault.available}, async () => {
  const key = `dsh-ssh-test/${randomUUID()}/临时`
  const fake = `测试 🔑\n'$()\r\n${randomBytes(32).toString('hex')} `
  // Never expose a returned value in assertion diagnostics.
  assert.ok((await vault.read(key)) === undefined)
  try {
    assert.equal(await vault.has(key),false)
    await vault.write(key, fake)
    assert.equal(await vault.has(key),true)
    assert.ok((await vault.read(key)) === fake, 'password round trip failed')
    await vault.write(key, fake + '2')
    assert.ok((await vault.read(key)) === fake + '2', 'password replacement failed')
  } finally {
    assert.equal(await vault.remove(key),true)
  }
  assert.ok((await vault.read(key)) === undefined, 'credential still present')
  assert.equal(await vault.remove(key),false)
})

test('SSH vault rejects invalid targets and oversize blobs', {skip: !vault.available}, async () => {
  await assert.rejects(vault.read(''), TypeError)
  await assert.rejects(vault.remove(null), TypeError)
  await assert.rejects(vault.write(randomUUID(), 'x'.repeat(1281)), TypeError)
})

test('macOS Keychain backend uses stdin batch mode without leaking secrets in argv', async () => {
  const store = new Map()
  const seenArgv = []
  const macVault = createVault({
    platform: 'darwin',
    existsSyncImpl: p => p === '/usr/bin/security',
    spawnImpl: mockChild((bin, args, stdinBuf) => {
      assert.equal(bin, '/usr/bin/security')
      seenArgv.push(args.join(' '))
      if (args[0] === '-i') {
        const line = stdinBuf.toString('utf8').trim()
        const m = line.match(/^add-generic-password -U -s (\S+) -a (\S+) -l "DSH SSH" -w (\S+)$/)
        assert.ok(m, 'expected valid security -i batch command')
        store.set(`${m[1]}:${m[2]}`, m[3])
        return { status: 0 }
      }
      const s = args[args.indexOf('-s') + 1]
      const a = args[args.indexOf('-a') + 1]
      const k = `${s}:${a}`
      if (args[0] === 'find-generic-password') {
        if (!store.has(k)) return { status: 44 }
        return args.includes('-w') ? { status: 0, stdout: `${store.get(k)}\n` } : { status: 0 }
      }
      if (args[0] === 'delete-generic-password') {
        if (!store.has(k)) return { status: 44 }
        store.delete(k)
        return { status: 0 }
      }
      return { status: 1 }
    }),
  })
  assert.equal(macVault.available, true)
  assert.equal(macVault.backend, 'macos-keychain')
  const secret = '测试 🔑\n\'$()\r\nsecret-value '
  assert.equal(await macVault.has('dev'), false)
  assert.equal(await macVault.read('dev'), undefined)
  await macVault.write('dev', secret)
  assert.equal(await macVault.has('dev'), true)
  assert.equal(await macVault.read('dev'), secret)
  // Secret must never appear in any process argv.
  assert.ok(seenArgv.every(a => !a.includes('secret-value')))
  assert.equal(await macVault.remove('dev'), true)
  assert.equal(await macVault.remove('dev'), false)
  await assert.rejects(macVault.write('dev', 'x'.repeat(1281)), TypeError)
})

test('Linux secret-tool backend uses stdin, degrades without D-Bus, and round-trips secrets', async () => {
  const headless = createVault({
    platform: 'linux',
    existsSyncImpl: p => p === '/usr/bin/secret-tool',
    env: {},
  })
  assert.equal(headless.available, false)

  const store = new Map()
  const seenArgv = []
  const linuxVault = createVault({
    platform: 'linux',
    existsSyncImpl: p => p === '/usr/bin/secret-tool',
    env: { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus' },
    spawnImpl: mockChild((bin, args, stdinBuf) => {
      assert.equal(bin, '/usr/bin/secret-tool')
      seenArgv.push(args.join(' '))
      const s = args[args.indexOf('service') + 1]
      const a = args[args.indexOf('account') + 1]
      const k = `${s}:${a}`
      if (args[0] === 'store') {
        store.set(k, stdinBuf.toString('utf8'))
        return { status: 0 }
      }
      if (args[0] === 'search') {
        return store.has(k) ? { status: 0, stdout: `attribute.service = ${s}\nattribute.account = ${a}\n` } : { status: 0, stdout: '' }
      }
      if (args[0] === 'lookup') {
        return store.has(k) ? { status: 0, stdout: store.get(k) } : { status: 1, stdout: '' }
      }
      if (args[0] === 'clear') {
        store.delete(k)
        return { status: 0 }
      }
      return { status: 1 }
    }),
  })
  assert.equal(linuxVault.available, true)
  assert.equal(linuxVault.backend, 'linux-secret-tool')
  const secret = 'linux-🔑\nline2'
  assert.equal(await linuxVault.has('prod'), false)
  assert.equal(await linuxVault.read('prod'), undefined)
  await linuxVault.write('prod', secret)
  assert.equal(await linuxVault.has('prod'), true)
  assert.equal(await linuxVault.read('prod'), secret)
  assert.ok(seenArgv.every(a => !a.includes('linux-')))
  assert.equal(await linuxVault.remove('prod'), true)
  assert.equal(await linuxVault.remove('prod'), false)
  await assert.rejects(linuxVault.read(''), TypeError)
})
