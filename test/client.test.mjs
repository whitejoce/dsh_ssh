import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { webcrypto } from 'node:crypto'

// Exercise registration only. Actual rendering is owned by the live DSH client.
test('SSH sidebar selects the registered panel, composer switcher, and native tool views',()=>{
  let mod, dict
  const entries = new Map()
  const toolViews = new Set()
  const required = new Set()
  const source=readFileSync(new URL('../src/client.js',import.meta.url),'utf8')
  vm.runInNewContext(source,{window:{__ModuleLoader__:{load:m=>{mod=m}}},crypto:webcrypto,AbortController})
  const stub = () => null
  const primitives = new Proxy({}, { get: (_, prop) => (typeof prop === 'string' ? stub : undefined) })
  const plugin=mod.factory(name=>{
    required.add(name)
    assert.ok(['react','react-dom','@deepseek-ai/dsh-client-ui-primitives'].includes(name),`unexpected module ${name}`)
    if (name === 'react') return { createElement: stub, Fragment: Symbol('Fragment') }
    if (name === 'react-dom') return { createPortal: stub }
    return primitives
  })
  assert.ok(required.has('react') && required.has('react-dom') && required.has('@deepseek-ai/dsh-client-ui-primitives'))
  plugin.apply({
    effect:()=>{},locale:{register:(_,d)=>{dict=d},bind:()=>key=>dict.zh[key]},
    slots:{
      inject:(name,fn)=>fn(),
      register:(spec,view)=>{
        assert.equal(typeof view,'function')
        if (spec.name === 'tool.call.toolview') toolViews.add(spec.key)
        else entries.set(spec.name,spec)
      },
    },
  })
  assert.equal(entries.get('main').key,entries.get('sidebar.panellist').id)
  assert.equal(entries.get('sidebar.panellist').label(),'SSH 主机')
  for(const slot of ['conversation.input.left','conversation.hero.options']){
    const props=entries.get(slot).inject('session-1')
    assert.equal(props.deskId,'session-1')
    assert.equal(props.hero,slot.includes('hero'))
  }
  assert.ok(entries.has('conversation.input.dock'))
  assert.ok(entries.has('conversation.session.header.utilities'))
  assert.ok(entries.has('sidebar.right.pane.tab'))
  for (const key of ['ssh_exec', 'ssh_upload', 'ssh_download', 'ssh_connect', 'ssh_status', 'ssh_output']) {
    assert.ok(toolViews.has(key), `missing tool.call.toolview registration for ${key}`)
  }
  for(const [,key] of source.matchAll(/\bt\('([\w]+)'\)/g)){
    for(const locale of ['en','zh']) assert.ok(dict[locale][key],`${locale}.${key}`)
  }
})

// Verify every directly destructured @deepseek-ai/dsh-client-ui-primitives symbol exists in the installed DSH web bundle.
test('every ui-primitives import exists in the installed DSH frontend bundle', t => {
  const candidates = [
    process.env.DSH_INSTALL_DIR,
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules', '@deepseek-ai', 'dsh'),
  ].filter(Boolean)
  let assetsDir = ''
  for (const base of candidates) {
    const dir = path.join(base, 'node_modules', '@deepseek-ai', 'dsh-web-frontend', 'dist', 'assets')
    if (existsSync(dir)) { assetsDir = dir; break }
  }
  if (!assetsDir) { t.skip('Installed DSH web frontend assets not found'); return }
  const indexFile = readdirSync(assetsDir).find(f => /^index-.*\.js$/.test(f))
  if (!indexFile) { t.skip('DSH web frontend index bundle not found'); return }
  const bundle = readFileSync(path.join(assetsDir, indexFile), 'utf8')
  const match = bundle.match(/DK=Object\.freeze\(Object\.defineProperty\(\{([\s\S]*?)\},Symbol\.toStringTag/)
  if (!match) { t.skip('DSH ui-primitives export table not found in bundle'); return }
  const exported = new Set([...match[1].matchAll(/([A-Za-z0-9_$]+):/g)].map(m => m[1]))

  const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
  const destruct = source.match(/const\s*\{([^{}]*)\}\s*=\s*ui;/)
  assert.ok(destruct, 'Expected destructuring from ui = require("@deepseek-ai/dsh-client-ui-primitives")')
  const symbols = destruct[1].split(',').map(s => s.trim().split(/\s*:\s*/)[0]).filter(Boolean)
  assert.ok(symbols.length > 0)
  const missing = symbols.filter(s => !exported.has(s))
  assert.deepEqual(missing, [], `Unexported ui-primitives symbols in installed DSH: ${missing.join(', ')}`)
})
