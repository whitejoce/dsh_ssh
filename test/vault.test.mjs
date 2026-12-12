import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { vault } from '../src/vault.mjs'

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
