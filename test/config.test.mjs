import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readConfig, previewConfig, saveConfig } from '../src/config.mjs'

function fixture(t, initial) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ssh-config-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'config')
  if (initial !== undefined) fs.writeFileSync(file, initial)
  const read = () => readConfig(file)
  const preview = (alias, fields, revision = read().revision) => previewConfig({ revision, alias, fields }, file).text
  const save = (text, revision = read().revision) => saveConfig({ revision, text }, file)
  return { root, file, read, preview, save }
}

test('preserves BOM, CRLF, case, spacing, comments, complex directives and missing final newline', t => {
  const initial = '\uFEFF# staging\r\nHoSt = "work" # notes\r\n\thostNAME  =  internal # route\r\n\tPORT 22   # port\r\n\tIdentityFile "~/dev key"\r\n\tCompression yes\r\nMatch exec "existing"\r\n  User me'
  const { root, file, read, preview, save } = fixture(t, initial)
  const { revision, hosts } = read()
  assert.deepEqual(hosts, [{ alias: 'work', fields: { HostName: 'internal', Port: '22', IdentityFile: '~/dev key' }, editable: true, line: 2, source: file }])
  const text = preview('work', { Host: 'dev', Port: '', HostName: 'new', User: 'ubuntu' })
  assert.equal(text, initial.replace('"work" # notes', '"dev" # notes\r\n\tUser ubuntu').replace('internal', 'new').replace('PORT 22   ', ''))
  assert.equal(read().text, initial)
  const result = save(text, revision)
  assert.deepEqual(result, read())
  assert.notEqual(result.revision, revision)
  const dir = path.join(root, '.dsh-ssh-backups')
  const files = fs.readdirSync(dir)
  assert.equal(files.length, 1)
  assert.equal(fs.readFileSync(path.join(dir, files[0]), 'utf8'), initial)
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600)
})

test('creates a config, quotes paths and handles omitted/empty fields', t => {
  const { read, preview, save } = fixture(t)
  assert.deepEqual(read().hosts, [])
  const text = preview('', { ProxyJump: 'admin@bastion:2200', IdentityFile: 'C:/my keys/id', Host: 'build', User: '', Port: '22' })
  assert.equal(text, 'Host build\n    Port 22\n    IdentityFile "C:/my keys/id"\n    ProxyJump admin@bastion:2200\n')
  save(text)
  assert.equal(save(preview('build', { Host: 'build', IdentityFile: '' })).text, text.replace('    IdentityFile "C:/my keys/id"\n', ''))
  assert.deepEqual(save(read().text), read())
})

test('new hosts precede wildcard defaults, shared and duplicate blocks are locked', t => {
  const original = 'Host *\n  User all\nHost a b\n  Port 21\nHost c\nHost C\nHost multi\n IdentityFile a\n IdentityFile b\n'
  const { read, preview, save } = fixture(t, original)
  assert.equal(read().hosts.length, 5)
  for (const h of read().hosts) {
    assert.equal(h.editable, false)
    assert.throws(() => preview(h.alias, { Host: h.alias, User: 'tom' }), /read-only/)
  }
  assert.throws(() => preview('', { Host: 'A' }), /Duplicate/)
  assert.equal(save(preview('', { Host: 'dev', User: 'bob' })).text, 'Host dev\n    User bob\n\n' + original)
})

test('globbed, nested and cyclic Includes are read-only and covered by the revision', t => {
  const { root, read, preview, save } = fixture(t, 'Include conf.d/*.conf\nHost dev\n')
  fs.mkdirSync(path.join(root, 'conf.d'))
  const child = path.join(root, 'conf.d', 'one.conf')
  fs.writeFileSync(child, 'Include config "extra hosts"\nHost remote\n User tom\n')
  fs.writeFileSync(path.join(root, 'extra hosts'), 'Host two\n')
  const { hosts, revision } = read()
  assert.deepEqual(hosts.map(h => [h.alias, h.editable]), [['dev', true], ['remote', false], ['two', false]])
  assert.equal(hosts[1].source, child)
  assert.throws(() => preview('remote', { Host: 'renamed' }), /read-only/)
  const text = preview('dev', { Host: 'dev', Port: '2022' })
  fs.appendFileSync(child, '# external change')
  assert.throws(() => save(text, revision), /conflict/)
  assert.throws(() => preview('dev', { Host: 'dev' }, revision), /conflict/)
})

test('fails closed on stale revisions, including a newly created empty file', t => {
  const { file, read, preview, save } = fixture(t)
  const { revision } = read()
  const text = preview('', { Host: 'x' })
  fs.writeFileSync(file, '')
  assert.throws(() => save(text, revision), /conflict/)
  assert.equal(read().text, '')
  const next = read().revision
  fs.writeFileSync(file, '# external')
  assert.throws(() => save(text, next), /conflict/)
  assert.equal(read().text, '# external')
})

test('rejects injected directives, unsupported options, malformed fields and raw text tampering', t => {
  const initial = 'Host dev\n  HostName old\n  User old\n  LocalCommand existing\n'
  const { preview, read, save } = fixture(t, initial)
  for (const patch of [{ Host: '-oX' }, { Host: '*' }, { Host: 'bad:alias' }, { User: 'eve\nMatch exec true' }, { Port: '65536' }, { Port: '0' }, { HostName: '$(true)' }, { ProxyJump: '-oX' }, { IdentityFile: '"\rInclude /x' }, { Foo: 'bar' }]) {
    assert.throws(() => preview('dev', { Host: 'dev', ...patch }))
  }
  const good = preview('dev', { Host: 'dev', User: 'new' })
  for (const extra of ['Match exec true', 'Include /tmp/x', 'ProxyCommand bad', 'LocalCommand bad', 'Host evil', 'User second', '\0']) {
    assert.throws(() => save(good + extra + '\n'))
  }
  assert.throws(() => save(good.replace('existing', 'changed')))
  assert.throws(() => save(good.replace('HostName old', 'HostName bad;echo')))
  assert.equal(read().text, initial)
})

test('leaves files untouched when another writer holds the lock or the backup dir is a link', t => {
  const initial = 'Host dev\n'
  const { root, preview, save, read } = fixture(t, initial)
  const dir = path.join(root, '.dsh-ssh-backups')
  const target = path.join(root, 'other')
  fs.mkdirSync(target)
  fs.symlinkSync(target, dir, 'junction')
  const text = preview('dev', { Host: 'test' })
  assert.throws(() => save(text), /Unsafe/)
  assert.deepEqual(fs.readdirSync(target), [])
  fs.unlinkSync(dir)
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'write.lock'), '')
  assert.throws(() => save(text), /EEXIST/)
  assert.equal(read().text, initial)
})

test('rejects hard links and invalid UTF-8 before replacing files', t => {
  const { root, file, read } = fixture(t, Buffer.from([0xff]))
  assert.throws(read)
  fs.writeFileSync(file, 'Host unchanged\n')
  fs.linkSync(file, path.join(root, 'alias'))
  assert.throws(read, /regular/)
})
