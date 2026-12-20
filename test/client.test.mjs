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
    if (name === 'react') return { createElement: stub, Component: class {}, Fragment: Symbol('Fragment') }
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
  assert.ok(entries.has('conversation.session.panel.section'))
  assert.ok(entries.has('sidebar.right.pane.tab'))
  for (const key of ['ssh_exec', 'ssh_upload', 'ssh_download', 'ssh_connect', 'ssh_status', 'ssh_output']) {
    assert.ok(toolViews.has(key), `missing tool.call.toolview registration for ${key}`)
  }
  for(const [,key] of source.matchAll(/\bt\('([\w]+)'\)/g)){
    for(const locale of ['en','zh']) assert.ok(dict[locale][key],`${locale}.${key}`)
  }
})

// Verify every directly destructured @deepseek-ai/dsh-client-ui-primitives symbol exists in the installed DSH package.
test('every ui-primitives import exists in the installed DSH frontend bundle', t => {
  const candidates = [
    process.env.DSH_INSTALL_DIR,
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules', '@deepseek-ai', 'dsh'),
  ].filter(Boolean)
  let primDir = ''
  for (const base of candidates) {
    const dir = path.join(base, 'node_modules', '@deepseek-ai', 'dsh-client-ui-primitives', 'lib', 'types', 'client')
    if (existsSync(path.join(dir, 'index.d.ts'))) { primDir = dir; break }
  }
  if (!primDir) { t.skip('Installed DSH ui-primitives type declarations not found'); return }
  const exported = new Set()
  const collectExports = dtsPath => {
    if (!existsSync(dtsPath)) return
    const text = readFileSync(dtsPath, 'utf8')
    for (const m of text.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const part of m[1].split(',')) {
        const clean = part.replace(/^type\s+/, '').trim()
        const name = clean.includes(' as ') ? clean.split(/\s+as\s+/)[1].trim() : clean
        if (name) exported.add(name)
      }
    }
    for (const m of text.matchAll(/export\s+(?:declare\s+)?(?:const|function|class)\s+([A-Za-z0-9_$]+)/g)) {
      exported.add(m[1])
    }
  }
  collectExports(path.join(primDir, 'index.d.ts'))
  collectExports(path.join(primDir, 'icons', 'index.d.ts'))
  assert.ok(exported.size > 0, 'Expected non-empty ui-primitives export set')

  const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
  const destruct = source.match(/const\s*\{([^{}]*)\}\s*=\s*ui;/)
  assert.ok(destruct, 'Expected destructuring from ui = require("@deepseek-ai/dsh-client-ui-primitives")')
  const symbols = destruct[1].split(',').map(s => s.trim().split(/\s*:\s*/)[0]).filter(Boolean)
  assert.ok(symbols.length > 0)
  const missing = symbols.filter(s => !exported.has(s))
  assert.deepEqual(missing, [], `Unexported ui-primitives symbols in installed DSH: ${missing.join(', ')}`)
})

// Isolate pure helpers from the single-file bundle, without opening a DSH window.
test('native terminal and clipboard command preserve the selected OpenSSH config path', () => {
  const source = readFileSync(new URL('../src/client.js',import.meta.url), 'utf8')
  const start = source.indexOf('function sshCommand(')
  const end = source.indexOf('function canOpenSshTerminal(', start)
  assert.ok(start >= 0 && end > start)
  const command = vm.runInNewContext('(' + source.slice(start, end) + ')')
  assert.equal(command('dev'), 'ssh dev')
  assert.equal(command('dev', '/home/test/my config'), "ssh -F '/home/test/my config' dev")
  assert.equal(command('dev', "C:\\User's SSH\\config"), "ssh -F 'C:\\User''s SSH\\config' dev")
  assert.equal(command('-X'), '')
})

test('status tool summary distinguishes a successful offline query from a live host', () => {
  const source = readFileSync(new URL('../src/client.js',import.meta.url), 'utf8')
  const start = source.indexOf('function parseToolArgs(')
  const end = source.indexOf('const SSH_RIGHT_KIND', start)
  const h = (type, props, ...children) => ({type,props,children})
  const view = vm.runInNewContext(source.slice(start, end) + '\nSshToolView', {
    h, Fragment:'fragment', IconGaugeOutlineRegular:'gauge', DisclosureRow:'row',
  })
  const summary = data => {
    const card = view({toolName:'ssh_status', phase:'result', t:k=>k,
      useDisclosure:()=>({expanded:false}), block:{kind:'tool-result',content:[{type:'text',text:JSON.stringify(data)}]}})
    return card.props.collapsedContent.children.find(child=>child?.props?.className==='sshTool-summary').props.title
  }
  assert.equal(summary({connected:false,host:''}), 'disconnected')
  assert.equal(summary({host:'box', hosts:[{alias:'box',status:'connected'}]}), 'connected')
})

test('remote file preview uses headerless DSH CodeBlock with language detection and bounded fallback', () => {
  const src = readFileSync(new URL('../src/client.js',import.meta.url),'utf8')
  const start = src.indexOf('class PreviewBoundary extends Component')
  const end = src.indexOf('function FileBrowser(', start)
  assert.ok(start >= 0 && end > start)
  const { FilePreview, PreviewBoundary } = vm.runInNewContext(
    src.slice(start,end) + '\n({ FilePreview, PreviewBoundary })', {
      Component:class {}, CodeBlock:'CodeBlock',
      languageForPath: name => name.endsWith('.sh') ? 'bash' : undefined,
      h:(type, props, child)=>({type, props, child}),
    })
  const preview = (text, name = 'run.sh', wrap = true) => FilePreview({text, name, wrap, t:key=>key})
  const block = preview('echo hi\n')
  assert.equal(block.type,'CodeBlock')
  assert.equal(block.props.code,'echo hi\n')
  assert.equal(block.props.lang,'bash')
  assert.equal(block.props.showHeader,false)
  assert.equal(block.props.lineNumbers,true)
  assert.equal(block.props.wrap,true)
  assert.equal(block.props.copyLabel,'toolCopy')
  assert.equal(block.props.copiedLabel,'copied')
  assert.equal(preview('').type,'small')
  for (const text of ['x'.repeat(4097),'x\n'.repeat(1500)]) {
    assert.equal(preview(text).type,'pre')
    assert.equal(preview(text).child,text)
  }
  const boundary = new PreviewBoundary()
  boundary.props = {text:'original',children:block}
  assert.equal(boundary.render(),block)
  boundary.state = PreviewBoundary.getDerivedStateFromError()
  assert.equal(boundary.render().child,'original')
})
