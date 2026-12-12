import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { webcrypto } from 'node:crypto'

// Exercise registration only. Actual rendering is owned by the live DSH client.
test('SSH sidebar selects the registered panel and both composer placements use a session-scoped switcher',()=>{
  let mod, dict
  const entries = new Map()
  const required = new Set()
  const source=readFileSync(new URL('./client.js',import.meta.url),'utf8')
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
    slots:{inject:(name,fn)=>fn(),register:(spec,view)=>{assert.equal(typeof view,'function');entries.set(spec.name,spec)}},
  })
  assert.equal(entries.get('main').key,entries.get('sidebar.panellist').id)
  assert.equal(entries.get('sidebar.panellist').label(),'SSH 主机')
  for(const slot of ['conversation.input.left','conversation.hero.options']){
    const props=entries.get(slot).inject('session-1')
    assert.equal(props.deskId,'session-1')
    assert.equal(props.hero,slot.includes('hero'))
  }
  assert.ok(entries.has('conversation.input.dock'))
  for(const [,key] of source.matchAll(/\bt\('([\w]+)'\)/g)){
    for(const locale of ['en','zh']) assert.ok(dict[locale][key],`${locale}.${key}`)
  }
})
