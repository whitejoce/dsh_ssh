import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { installDesk } from '../src/desk.mjs'

function fixture(){
  const tools={},events={}
  const ctx={
    systemPrompt:{context(c){ctx.prompt=c}},
    sandboxPolicy:{resolve:({session})=>({mode:session.mode})},
    workingDirectory:{ensure:async()=>tmpdir()},
    tools:{register(tool,opts){tools[tool.name]={...tool,...opts}}},
    effect(f){ctx.close=f()},on(k,f){events[k]=f},
  }
  return {ctx,events,tools}
}

test('session ownership, target pinning, per-turn budget, sandbox and teardown',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ssh-desk-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'config')
  writeFileSync(file,'Host dev\nHost prod\n')
  const {ctx,events,tools}=fixture()
  let resets=0,disposals=0
  function make(){
    let host=''
    const status=()=>({host,hosts:host?[{alias:host,status:'connected'}]:[]})
    return {status,connect(alias){host=alias;return status()},disconnect(){host='';return status()},
      resetTurnBudget(){resets++},dispose(){disposals++},metrics:async()=>({os:'Linux'}),
      run:async(name,args,signal,cwd)=>({status:'ok',text:cwd||host})}
  }
  const act=installDesk(ctx,make,file)
  const a={id:'a',session:{mode:'danger-full-access'}},b={id:'b',session:{mode:'danger-full-access'}}
  const exec=tools.ssh_exec
  assert.equal(exec.when({agent:a}),false)
  await assert.rejects(act(a,'connect',{alias:'other'}))
  await act(a,'connect',{alias:'dev'})
  assert.equal(exec.when({agent:a}),true)
  assert.equal(exec.when({agent:b}),false)
  assert.match(ctx.prompt.text({scope:a}),/dev/)
  assert.equal(ctx.prompt.text({scope:b}),'')
  assert.equal((await exec.execute({host:'dev',command:'pwd'},{agent:a})).text,'dev')
  assert.equal((await tools.ssh_upload.execute({host:'dev',localPath:'a',remotePath:'b'},{agent:a})).text,tmpdir())
  assert.deepEqual(JSON.parse((await tools.ssh_status.execute({host:'dev',metrics:true},{agent:a})).text),await act(a,'metrics',{}))
  await assert.rejects(exec.execute({host:'prod'},{agent:a}))
  a.session.mode='workspace-write'
  assert.equal(exec.when({agent:a}),false)
  await assert.rejects(exec.execute({host:'dev'},{agent:a}))
  a.session.mode='danger-full-access'
  for(const turn of [1,1,2]) events['agent/pre-step']({agent:a,turn},()=>{})
  assert.equal(resets,2)
  await act(a,'disconnect',{})
  await assert.rejects(exec.execute({host:'dev'},{agent:a}))
  await act(b,'connect',{alias:'prod'})
  events['agent/disposed']({agent:b})
  assert.equal(exec.when({agent:b}),false)
  await ctx.close()
  assert.equal(disposals,2)
})

test('same-alias reconnect cannot redirect an awaiting transfer', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ssh-desk-test-'))
  const file=join(dir,'config')
  writeFileSync(file,'Host dev\n')
  const {ctx,tools}=fixture()
  const gate=Promise.withResolvers()
  ctx.workingDirectory.ensure=()=>gate.promise
  const status=()=>({host:'dev',hosts:[{alias:'dev',status:'connected'}]})
  const act=installDesk(ctx,()=>({status,connect:status,dispose(){},run(){assert.fail('stale upload')}}),file)
  t.after(async()=>{await ctx.close();rmSync(dir,{recursive:true,force:true})})
  const agent={id:'transfer',session:{mode:'danger-full-access'}}
  await act(agent,'connect',{alias:'dev'})
  const pending=tools.ssh_upload.execute({host:'dev',localPath:'a',remotePath:'b'},{agent})
  await act(agent,'connect',{alias:'dev'})
  gate.resolve(tmpdir())
  await assert.rejects(pending,/target or permission changed/)
})

test('installed DSH Cordis and Typert Gateway resolve the UI wire call',{skip:!process.env.DSH_INSTALL_DIR},async t=>{
  const req=createRequire(join(process.env.DSH_INSTALL_DIR,'package.json'))
  const {Context}=req('@deepseek-ai/cordis')
  const {TypertGatewayService}=req('@deepseek-ai/dsh-api-gateway')
  const {default:Desk}=await import('../index.js')
  const root=new Context()
  t.after(()=>root.fiber.dispose())
  const {ctx,tools}=fixture()
  const lookup={key:'agent',parameter:'agent',wire:'agentId',resolve:id=>({id,session:{}})}
  const services={...Object.fromEntries(Desk.inject.map(k=>[k,ctx[k]])),remoteAccess:{decide:()=>({kind:'deny'})},typert:{local:{get:()=>undefined,hasSeen:()=>false},lookups:{definitions:()=>[lookup],get:()=>lookup}}}
  for (const [name,service] of Object.entries(services)) root.provide(name,service)
  root.plugin(Desk)
  root.plugin(TypertGatewayService,{})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(Object.keys(tools).length,6)
  const peer={principal:{kind:'owner'},signal:new AbortController().signal}
  const request={peer,namespace:'sshDesk',method:'call',args:{agentId:'test',action:'status',payload:{}}}
  assert.deepEqual(await root.typertGateway.invoke(request),{host:'',hosts:[],vault:process.platform==='win32'})
  await assert.rejects(root.typertGateway.invoke({...request,args:{...request.args,action:'not-a-method'}}))
  await assert.rejects(root.typertGateway.invoke({...request,peer:{...peer,principal:{kind:'guest'}}}))
  const manage={...request,method:'manage',args:{scope:randomUUID(),action:'status',payload:{}}}
  assert.deepEqual(await root.typertGateway.invoke(manage),{host:'',hosts:[],vault:process.platform==='win32'})
  await assert.rejects(root.typertGateway.invoke({...manage,peer:{...peer,principal:{kind:'guest'}}}))
})

test('management lifetime and authorization are independent of sessions with identical ids',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ssh-desk-test-'))
  const file=join(dir,'config')
  writeFileSync(file,'Host dev\nHost prod\n')
  const {ctx,tools}=fixture()
  let disposed=0
  function make(){
    let host=''
    const status=()=>({host,hosts:host?[{alias:host,status:'connected'}]:[]})
    return {status,connect(alias){host=alias;return status()},dispose(){disposed++},metrics:()=>({os:'Linux'})}
  }
  const act=installDesk(ctx,make,file,undefined,30)
  t.after(async()=>{await ctx.close();rmSync(dir,{recursive:true,force:true})})
  const scope=randomUUID(),agent={id:scope,session:{mode:'danger-full-access'}}
  await assert.rejects(act.manage('not-random','status',{}))
  await act.manage(scope,'connect',{alias:'dev'})
  assert.equal(tools.ssh_exec.when({agent}),false)
  assert.equal(ctx.prompt.text({scope:agent}),'')
  assert.equal((await act.manage(randomUUID(),'status',{})).host,'')
  assert.equal((await act.manage(scope,'metrics',{})).os,'Linux')
  await act(agent,'connect',{alias:'prod'})
  await act.manage(scope,'dispose',{})
  assert.equal(disposed,1)
  await act.manage(scope,'connect',{alias:'dev'})
  await delay(70)
  assert.equal(disposed,2)
  assert.equal((await act.manage(scope,'status',{})).host,'')
  assert.equal((await act(agent,'status',{})).host,'prod')
})

test('shared connection pool reuses live engines across sessions, standby and management metrics',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ssh-pool-test-'))
  const file=join(dir,'config')
  writeFileSync(file,'Host dev\nHost prod\n')
  const {ctx,tools}=fixture()
  ctx.get=name=>name==='sessionTitle'?{get:s=>s?.title?{title:s.title}:undefined}:undefined
  let created=0, disposed=0, metricCalls=0, lastCustom
  function make(){
    created++
    let host=''
    const status=()=>({host,hosts:host?[{alias:host,status:'connected',activeChannels:1}]:[]})
    return {status,connect(alias){host=alias;return status()},disconnect(){host='';return status()},
      resetTurnBudget(){},dispose(){disposed++;host=''},
      metrics:async(_,custom)=>{metricCalls++;lastCustom=custom;return {os:'Linux',extras:custom?.map(c=>({key:c.key,label:c.label,value:'ok'}))}},
      run:async(_,args)=>({status:'ok',text:args.command||host})}
  }
  const act=installDesk(ctx,make,file)
  t.after(async()=>{await ctx.close();rmSync(dir,{recursive:true,force:true})})
  const scope=randomUUID()
  const a={id:'sess-a',session:{mode:'danger-full-access',title:'SSH机器连接确认'}}, b={id:'sess-b',session:{mode:'danger-full-access'}}

  // Standby connect survives management panel dispose and is reused by Session A and B.
  await act.manage(scope,'connect',{alias:'dev',standby:true})
  assert.equal(created,1)
  await act.manage(scope,'dispose',{})
  assert.equal(disposed,0)
  let ov=await act.manage(randomUUID(),'overview',{})
  assert.equal(ov.hosts.find(h=>h.alias==='dev').poolState,'standby')

  await act(a,'connect',{alias:'dev'})
  await act(b,'connect',{alias:'dev'})
  assert.equal(created,1)
  ov=await act.manage(randomUUID(),'overview',{})
  const devRow=ov.hosts.find(h=>h.alias==='dev')
  assert.equal(devRow.poolState,'active')
  assert.equal(devRow.sessions.length,2)
  assert.equal(devRow.sessions.find(s=>s.agentId==='sess-a').title,'SSH机器连接确认')

  // Save custom metrics JSON and sample via management reusing live session connection.
  await act.manage(randomUUID(),'metricsConfig',{custom:[{key:'gpu',label:'GPU',command:'echo 10%'}]})
  const m=await act.manage(randomUUID(),'metrics',{alias:'dev',agentId:'sess-a'})
  assert.equal(metricCalls,1)
  assert.equal(lastCustom[0].key,'gpu')
  assert.equal(m.extras[0].key,'gpu')

  // Disconnect single session unbinds only A; socket stays alive for B.
  ov=await act.manage(randomUUID(),'disconnectSession',{agentId:'sess-a',alias:'dev'})
  assert.equal(tools.ssh_exec.when({agent:a}),false)
  assert.equal(tools.ssh_exec.when({agent:b}),true)
  assert.equal(disposed,0)

  // Disconnect host closes underlying socket and unbinds remaining session B.
  ov=await act.manage(randomUUID(),'disconnectHost',{alias:'dev'})
  assert.equal(disposed,1)
  assert.equal(tools.ssh_exec.when({agent:b}),false)
  assert.equal(ov.hosts.find(h=>h.alias==='dev').poolState,'offline')
})

test('DSH sandboxPolicy + ctx.approval governs ssh_exec and autonomous ssh_connect',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ssh-approval-test-'))
  const file=join(dir,'config')
  writeFileSync(file,'Host auto-box\nHost manual-box\n')
  const {ctx,tools}=fixture()
  const approvalLog=[]
  let nextOutcome='allowed-once'
  ctx.get=name=>name==='approval'?{async request(req){approvalLog.push(req);return nextOutcome}}:undefined
  let created=0
  function make(){
    created++
    let host=''
    const status=()=>({host,hosts:host?[{alias:host,status:'connected'}]:[]})
    return {status,connect(alias){host=alias;return status()},disconnect(){host='';return status()},
      resetTurnBudget(){},dispose(){host=''},metrics:async()=>({os:'Linux'}),
      run:async(_,args)=>({status:'ok',text:`ran:${args.command}`})}
  }
  const act=installDesk(ctx,make,file)
  t.after(async()=>{await ctx.close();rmSync(dir,{recursive:true,force:true})})
  const agent={id:'agent-1',session:{mode:'workspace-write'}}

  // Before enabling autoConnect, ssh_connect is hidden and prompt leaks no hosts.
  assert.equal(tools.ssh_connect.when({agent}),false)
  assert.equal(ctx.prompt.text({scope:agent}),'')

  // Enable autoConnect only for auto-box.
  await act.manage(randomUUID(),'policy',{alias:'auto-box',autoConnect:true})
  assert.equal(tools.ssh_connect.when({agent}),true)
  assert.match(ctx.prompt.text({scope:agent}),/auto-box/)
  assert.doesNotMatch(ctx.prompt.text({scope:agent}),/manual-box/)

  // In workspace-write mode, ssh_connect asks ctx.approval.
  const connRes=await tools.ssh_connect.execute({host:'auto-box'},{agent,callId:'c1'})
  assert.match(connRes.text,/Connected to auto-box/)
  assert.equal(approvalLog.length,1)
  assert.equal(approvalLog[0].toolName,'ssh_connect')
  assert.equal(approvalLog[0].callId,'c1')

  // Rejecting manual-box fails fast before prompting the user for approval.
  await assert.rejects(tools.ssh_connect.execute({host:'manual-box'},{agent}),/not enabled/)

  // ssh_status is read-only and does not trigger approval.
  const stRes=await tools.ssh_status.execute({host:'auto-box'},{agent})
  assert.equal(JSON.parse(stRes.text).host,'auto-box')
  assert.equal(approvalLog.length,1)

  // ssh_exec in workspace-write asks ctx.approval; allow once succeeds, reject blocks.
  const execRes=await tools.ssh_exec.execute({host:'auto-box',command:'uname -a'},{agent,callId:'c2'})
  assert.equal(execRes.text,'ran:uname -a')
  assert.equal(approvalLog.at(-1).toolName,'ssh_exec')
  nextOutcome='rejected'
  await assert.rejects(tools.ssh_exec.execute({host:'auto-box',command:'rm -rf /'},{agent}),/not approved/)
  nextOutcome='unavailable'
  await assert.rejects(tools.ssh_exec.execute({host:'auto-box',command:'uptime'},{agent}),/approval is unavailable/)

  // Switching to danger-full-access skips approval prompt completely.
  agent.session.mode='danger-full-access'
  const countBefore=approvalLog.length
  const fullRes=await tools.ssh_exec.execute({host:'auto-box',command:'ls'},{agent})
  assert.equal(fullRes.text,'ran:ls')
  assert.equal(approvalLog.length,countBefore)
  assert.equal(created,1)
})

test('never approval policy hides write tools, fails closed, and keeps full access working',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ssh-never-test-'))
  const file=join(dir,'config')
  writeFileSync(file,'Host auto-box\n')
  const {ctx,tools}=fixture()
  const approvalLog=[]
  const service={
    config:{policy:'never'},
    overrideOf(session){return session?.approvalPolicy},
    async request(req){
      approvalLog.push(req)
      return (this.overrideOf(req.agent.session) ?? this.config.policy) === 'never' ? 'rejected' : 'allowed-once'
    },
  }
  ctx.get=name=>name==='approval'?service:undefined
  let created=0,runs=0
  function make(){
    created++
    let host=''
    const status=()=>({host,hosts:host?[{alias:host,status:'connected'}]:[]})
    return {status,connect(alias){host=alias;return status()},disconnect(){host='';return status()},
      resetTurnBudget(){},dispose(){host=''},metrics:async()=>({os:'Linux'}),
      run:async(_,args)=>{runs++;return {status:'ok',text:`ran:${args.command}`}}}
  }
  const act=installDesk(ctx,make,file)
  t.after(async()=>{await ctx.close();rmSync(dir,{recursive:true,force:true})})
  await act.manage(randomUUID(),'policy',{alias:'auto-box',autoConnect:true})
  const agent={id:'never-agent',session:{mode:'workspace-write'}}

  // Default policy is never (no session override): writes are not advertised.
  assert.equal(tools.ssh_connect.when({agent}),false)
  assert.equal(ctx.prompt.text({scope:agent}),'')
  await assert.rejects(tools.ssh_connect.execute({host:'auto-box'},{agent}),/approval policy is "never"/)
  assert.equal(approvalLog.length,1)
  assert.equal(created,0)

  // A user-selected connection still allows only read-only SSH tools.
  await act(agent,'connect',{alias:'auto-box'})
  assert.equal(created,1)
  assert.equal(tools.ssh_exec.when({agent}),false)
  assert.equal(tools.ssh_upload.when({agent}),false)
  assert.equal(tools.ssh_download.when({agent}),false)
  assert.equal(tools.ssh_status.when({agent}),true)
  assert.equal(tools.ssh_output.when({agent}),true)
  const prompt=ctx.prompt.text({scope:agent})
  assert.match(prompt,/approval policy is "never"/)
  assert.match(prompt,/Read-only ssh_status and ssh_output/)
  assert.doesNotMatch(prompt,/ask the user to enable approval/)
  const diag=JSON.parse((await tools.ssh_status.execute({host:'auto-box'},{agent})).text)
  assert.equal(diag.canExecute,false)
  assert.equal(diag.approvalPolicy,'never')
  await assert.rejects(tools.ssh_exec.execute({host:'auto-box',command:'uname -a'},{agent}),/approval policy is "never"/)
  assert.equal(approvalLog.length,2)
  assert.equal(runs,0)

  // A session override can opt into approval, overriding the never default.
  agent.session.approvalPolicy='ask'
  assert.equal(tools.ssh_exec.when({agent}),true)
  const askRes=await tools.ssh_exec.execute({host:'auto-box',command:'uname -a'},{agent})
  assert.equal(askRes.text,'ran:uname -a')
  assert.equal(approvalLog.length,3)
  assert.equal(runs,1)

  // Full access still bypasses approval under never.
  agent.session.approvalPolicy='never'
  agent.session.mode='danger-full-access'
  assert.equal(tools.ssh_exec.when({agent}),true)
  const fullRes=await tools.ssh_exec.execute({host:'auto-box',command:'ls'},{agent})
  assert.equal(fullRes.text,'ran:ls')
  assert.equal(approvalLog.length,3)
  assert.equal(runs,2)
})

test('isolated vs shared connection modes, host note/defaultCwd, and per-session output isolation',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ssh-iso-test-'))
  const file=join(dir,'config')
  writeFileSync(file,'Host iso-box\nHost shared-box\n')
  const {ctx,tools}=fixture()
  let created=0
  const calls=[]
  function make(){
    const id=++created
    let host=''
    const status=()=>({host,hosts:host?[{alias:host,status:'connected',activeChannels:0}]:[]})
    return {
      id, status,
      connect(alias){host=alias;return status()},
      disconnect(){host='';return status()},
      resetTurnBudget(sessionKey){calls.push({id,reset:sessionKey})},
      releaseSession(sessionKey){calls.push({id,release:sessionKey})},
      dispose(){host=''},
      metrics:async()=>({os:'Linux'}),
      run:async(_,args,__,___,sessionKey)=>{calls.push({id,args,sessionKey});return {status:'ok',text:`ok:${args.cwd||''}`}},
    }
  }
  const act=installDesk(ctx,make,file)
  t.after(async()=>{await ctx.close();rmSync(dir,{recursive:true,force:true})})

  const scope=randomUUID()
  // Set per-host isolated mode + note + defaultCwd on iso-box.
  let ov=await act.manage(scope,'policy',{alias:'iso-box',autoConnect:true,connectionMode:'isolated',note:'GPU build node',defaultCwd:'/srv/work'})
  assert.equal(ov.connectionMode,'shared')
  assert.equal(ov.standbyIdleMin,15)
  const isoRow=ov.hosts.find(h=>h.alias==='iso-box')
  assert.equal(isoRow.connectionMode,'isolated')
  assert.equal(isoRow.effectiveConnectionMode,'isolated')
  assert.equal(isoRow.note,'GPU build node')
  assert.equal(isoRow.defaultCwd,'/srv/work')

  const a={id:'a1',session:{mode:'danger-full-access'}}
  const b={id:'b2',session:{mode:'danger-full-access'}}
  assert.match(ctx.prompt.text({scope:a}),/iso-box \(GPU build node\)/)

  // Two sessions connecting to iso-box each get their own dedicated engine (no reuse).
  await act(a,'connect',{alias:'iso-box'})
  await act(b,'connect',{alias:'iso-box'})
  assert.equal((await act(a,'status',{})).isolated,true)
  assert.equal((await act(b,'status',{})).isolated,true)
  assert.equal(created,2)

  // ssh_exec automatically uses defaultCwd and passes agent.id for output isolation.
  assert.match(ctx.prompt.text({scope:a}),/Default remote directory: \/srv\/work/)
  const execRes=await tools.ssh_exec.execute({host:'iso-box',command:'pwd'},{agent:a})
  assert.equal(execRes.text,'ok:/srv/work')
  assert.equal(calls.at(-1).sessionKey,'a1')

  // Global mode switch to isolated makes shared-box (inherit) isolated too.
  ov=await act.manage(scope,'globalPolicy',{connectionMode:'isolated',standbyIdleMin:5})
  assert.equal(ov.connectionMode,'isolated')
  assert.equal(ov.standbyIdleMin,5)
  assert.equal(ov.hosts.find(h=>h.alias==='shared-box').effectiveConnectionMode,'isolated')
  await act(a,'connect',{alias:'shared-box'})
  await act(b,'connect',{alias:'shared-box'})
  assert.equal(created,4)
})

test('disconnect awareness prevents local fallback and persisted bindings offer session restore', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ssh-restore-test-'))
  const file = join(dir, 'config')
  writeFileSync(file, 'Host prod-box\n')
  const { ctx } = fixture()
  let engineState = 'connected'
  let lastError = ''
  function make() {
    let host = ''
    const status = () => ({ host, hosts: host ? [{ alias: host, status: engineState, activeChannels: 0, lastError }] : [] })
    return {
      status,
      connect(alias) { host = alias; engineState = 'connected'; lastError = ''; return status() },
      disconnect() { host = ''; return status() },
      resetTurnBudget() {},
      releaseSession() {},
      dispose() { host = '' },
      metrics: async () => ({ os: 'Linux' }),
      run: async () => ({ status: 'ok', text: 'ok' }),
    }
  }
  const act = installDesk(ctx, make, file)
  t.after(async () => { await ctx.close(); rmSync(dir, { recursive: true, force: true }) })

  const agent1 = { id: 'agent-1', session: 'session-abc' }
  await act(agent1, 'connect', { alias: 'prod-box' })
  assert.equal((await act(agent1, 'status', {})).dropped, undefined)

  // Simulate mid-session unexpected drop: status reports dropped=true and prompt warns against local fallback.
  engineState = 'disconnected'
  lastError = 'SSH connection lost. Check remote state before retrying.'
  const dropStatus = await act(agent1, 'status', {})
  assert.equal(dropStatus.dropped, true)
  assert.equal(dropStatus.lastAlias, 'prod-box')
  assert.match(dropStatus.dropReason, /connection lost/i)
  const dropPrompt = ctx.prompt.text({ scope: agent1 })
  assert.match(dropPrompt, /Previous SSH connection to prod-box was lost/)
  assert.match(dropPrompt, /Do NOT fall back to local ssh or shell commands/)

  // Simulate DSH restart: fresh installDesk instance sees persisted session binding for session-abc.
  const { ctx: ctx2 } = fixture()
  const act2 = installDesk(ctx2, make, file)
  t.after(async () => { await ctx2.close() })
  const agent2 = { id: 'agent-2', session: 'session-abc' }
  const restoreStatus = await act2(agent2, 'status', {})
  assert.equal(restoreStatus.dropped, false)
  assert.equal(restoreStatus.lastAlias, 'prod-box')
  const restorePrompt = ctx2.prompt.text({ scope: agent2 })
  assert.match(restorePrompt, /previously used SSH host prod-box/)
  assert.match(restorePrompt, /Do NOT fall back to local ssh or shell commands/)

  // Dismissing restore clears the persisted binding and removes both status and prompt hint.
  const afterDismiss = await act2(agent2, 'dismissRestore', {})
  assert.equal(afterDismiss.lastAlias, undefined)
  assert.equal(ctx2.prompt.text({ scope: agent2 }), '')
})

test('read-only tools work without approval service, disconnected ssh_status diagnoses state, and schemas enforce bounds', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ssh-ro-test-'))
  const file = join(dir, 'config')
  writeFileSync(file, 'Host ro-box\nHost hidden-box\n')
  const { ctx, tools } = fixture() // Note: no ctx.approval service registered
  function make() {
    let host = ''
    const status = () => ({ host, hosts: host ? [{ alias: host, status: 'connected', activeChannels: 0 }] : [] })
    return {
      status,
      connect(alias) { host = alias; return status() },
      disconnect() { host = ''; return status() },
      resetTurnBudget() {},
      releaseSession() {},
      dispose() { host = '' },
      metrics: async () => ({ os: 'Linux' }),
      run: async (name) => name === 'ssh_output'
        ? { status: 'ok', text: 'abc', outputId: '00000000-0000-4000-8000-000000000000:out_001', startLine: 1, endLine: 10, totalLines: 25, hasMore: true, nextOffset: 11, truncated: false }
        : { status: 'ok', text: 'ok' },
    }
  }
  const act = installDesk(ctx, make, file)
  t.after(async () => { await ctx.close(); rmSync(dir, { recursive: true, force: true }) })

  // Enable autoConnect only on ro-box (hidden-box must never leak in ssh_status).
  await act.manage(randomUUID(), 'policy', { alias: 'ro-box', autoConnect: true, note: 'staging' })

  const restricted = { id: 'ro-1', session: { mode: 'workspace-write' } }
  const full = { id: 'ro-2', session: { mode: 'danger-full-access' } }

  // Disconnected ssh_status is available when autoConnect hosts exist and only lists authorized hosts.
  assert.equal(tools.ssh_status.when({ agent: full }), true)
  const diag = await tools.ssh_status.execute({}, { agent: full })
  assert.equal(diag.data.connected, false)
  assert.deepEqual(diag.data.autoConnectHosts.map(h => h.alias), ['ro-box'])

  // Connect restricted agent (non-full-access, no approval service): read-only tools stay usable, exec stays blocked.
  await act(restricted, 'connect', { alias: 'ro-box' })
  assert.equal(tools.ssh_exec.when({ agent: restricted }), false)
  assert.equal(tools.ssh_status.when({ agent: restricted }), true)
  assert.equal(tools.ssh_output.when({ agent: restricted }), true)
  const roStatus = await tools.ssh_status.execute({}, { agent: restricted })
  assert.equal(roStatus.data.host, 'ro-box')
  const roOut = await tools.ssh_output.execute({ outputId: '00000000-0000-4000-8000-000000000000:out_001' }, { agent: restricted })
  assert.equal(roOut.hasMore, true)
  assert.equal(roOut.nextOffset, 11)
  const rendered = tools.ssh_output.output.render({}, roOut)[0].text
  assert.match(rendered, /lines 1-10\/25 \(hasMore=true, nextOffset=11\)/)

  // Restricted connected prompt explains permission limitation instead of staying silent.
  assert.match(ctx.prompt.text({ scope: restricted }), /does not permit remote execution without approval/)

  // Schema bounds & pattern checks.
  assert.equal(tools.ssh_exec.parameters.properties.timeout.minimum, 1)
  assert.equal(tools.ssh_exec.parameters.properties.timeout.maximum, 600)
  assert.equal(tools.ssh_exec.parameters.properties.timeout.default, 30)
  assert.ok(tools.ssh_exec.parameters.properties.stdin)
  assert.ok(tools.ssh_output.parameters.properties.outputId.pattern)
  assert.equal(tools.ssh_upload.parameters.properties.recursive.default, false)

  // presentCall includes stdin preview for ssh_exec terminal cards.
  const card = tools.ssh_exec.presentCall({ host: 'ro-box', command: 'bash -s', stdin: 'echo hi\nwhoami\n' })
  assert.match(card.description, /bash -s/)
  assert.match(card.description, /# stdin \(2 lines,/)
  assert.match(card.description, /echo hi/)
})

function reviewFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-ssh-regression-'))
  const file = join(dir, 'config')
  const configure = host => writeFileSync(file, 'Host box\n HostName ' + host + '\nHost spare\n')
  configure('before.example')
  const agent = {id:'session-test', session:{id:'session-test', mode:'danger-full-access'}}
  const scope = randomUUID()
  const {ctx, tools} = fixture()
  const engines = []
  let gate
  const install = () => installDesk(ctx, () => {
    let host = ''
    const engine = {
      disposed: 0, samples: [], writes: 0,
      status: () => ({host, hosts:[{alias:host, status:'connected'}]}),
      async connect(alias) { host = alias; if (gate) { gate.started.resolve(); await gate.finish.promise } },
      endpoint: () => ({hostname:'before.example', port:22, username:'tester'}),
      dispose() { this.disposed++ },
      listDir: path => ({path, entries:[]}),
      removePath() { this.writes++ },
      metrics(_, items) { this.samples.push(items); return {cpu:'30%'} },
    }
    engines.push(engine)
    return engine
  }, file, {available:false})
  const act = install()
  const manage = (action, payload={}) => act.manage(scope, action, payload)
  t.after(async () => { await ctx.close(); rmSync(dir, {recursive:true,force:true}) })
  return {act, agent, manage, ctx, tools, engines, install, configure,
    pause: () => gate = {started:Promise.withResolvers(), finish:Promise.withResolvers()}}
}

test('DSH Session objects support overview navigation and restoration across instances', async t => {
  const {agent, act, manage, ctx, install} = reviewFixture(t)
  await act(agent, 'connect', {alias:'box'})
  assert.equal((await manage('overview')).sessions[0].sessionId, agent.session.id)
  await ctx.close()
  const restored = install()
  assert.equal((await restored(agent, 'status', {})).lastAlias, 'box')
  assert.equal((await restored(agent, 'dismissRestore', {})).lastAlias, undefined)
})

test('management refuses outdated configuration and stale browser identities', async t => {
  const {act, agent, manage, configure, engines, tools} = reviewFixture(t)
  const first = await act(agent, 'connect', {alias:'box'})
  const binding = {alias:'box', connectionId:first.connectionId}
  assert.ok(binding.connectionId)
  assert.equal((await manage('listDir', binding)).connectionId, first.connectionId)
  configure('after.example')
  const host = (await manage('overview')).hosts[0]
  assert.equal(host.configChanged, true)
  assert.equal(host.endpoint.hostname, 'before.example')
  assert.equal(host.fields.HostName, 'after.example')
  await assert.rejects(manage('listDir', binding), /配置已更改/)
  await assert.rejects(tools.ssh_exec.execute({host:'box',command:'pwd'}, {agent}), /配置已更改/)
  await act(agent, 'connect', {alias:'box',force:true})
  await assert.rejects(manage('removeFile', binding), /连接已切换/)
  await assert.rejects(manage('removeFile', {alias:'box'}), /刷新/)
  assert.equal(engines[1].writes, 0)
})

test('an automatic login cannot overwrite a manual disconnect or switch', async t => {
  const {act, agent, manage, tools, pause, engines} = reviewFixture(t)
  await manage('policy', {alias:'box',autoConnect:true})
  const gate = pause()
  const pending = tools.ssh_connect.execute({host:'box'}, {agent})
  await gate.started.promise
  await act(agent, 'disconnect', {})
  gate.finish.resolve()
  await assert.rejects(pending)
  assert.equal((await act(agent, 'status', {})).host, '')
  assert.equal(engines[0].disposed, 1)
  const approval = Promise.withResolvers()
  agent.session.mode = 'workspace-write'
  const ctx = reviewFixture(t)
  ctx.ctx.approval = {request: () => approval.promise}
  await ctx.manage('policy', {alias:'box',autoConnect:true})
  const awaiting = ctx.tools.ssh_connect.execute({host:'box'}, {agent})
  await ctx.act(agent, 'connect', {alias:'spare'})
  approval.resolve('allowed-once')
  await assert.rejects(awaiting)
  assert.equal((await ctx.act(agent, 'status', {})).host, 'spare')
})

test('pool replacements release standby refs and dispose every engine once', async t => {
  const {act, agent, manage, engines, ctx} = reviewFixture(t)
  await manage('connect', {alias:'box', standby:true})
  await manage('dispose')
  await manage('connect', {alias:'box', standby:true, force:true})
  await act(agent, 'connect', {alias:'box'})
  await ctx.close()
  assert.deepEqual(engines.map(x => x.disposed), [1,1])
})

test('metrics inherit global JSON, support host overrides and do not run custom commands for Agent status', async t => {
  const {act, agent, manage, tools, engines} = reviewFixture(t)
  const metric = key => [{key, label:key, command:'echo sample'}]
  await manage('metricsConfig', {custom:metric('global')})
  await manage('metricsConfig', {alias:'box', custom:metric('local')})
  await manage('policy', {alias:'box', pinned:true, note:'dev', defaultCwd:'/work'})
  await act(agent, 'connect', {alias:'box'})
  const host = (await act(agent, 'switcher', {})).hosts[0]
  assert.ok(host.pinned && host.lastUsed && host.connected)
  assert.equal((await manage('listDir', {alias:'box'})).path, '/work')
  await Promise.all([act(agent, 'metrics', {}), manage('metrics', {alias:'box'})])
  await tools.ssh_status.execute({metrics:true}, {agent})
  assert.deepEqual(engines[0].samples, [metric('local'), []])
  await manage('metricsConfig', {alias:'box', custom:[]})
  await act(agent, 'metrics', {refresh:true})
  assert.deepEqual(engines[0].samples.at(-1), [])
  await manage('metricsConfig', {alias:'box', inherit:true})
  await act(agent, 'metrics', {})
  assert.deepEqual(engines[0].samples.at(-1), metric('global'))
  await act(agent, 'connect', {alias:'spare'})
  await act(agent, 'metrics', {})
  assert.deepEqual(engines[1].samples, [metric('global')])
})

test('a session file view never falls back to a standby connection after switching', async t => {
  const {act, agent, manage} = reviewFixture(t)
  await manage('connect', {alias:'box',standby:true})
  const first = await act(agent, 'connect', {alias:'box'})
  const binding = {alias:'box', connectionId:first.connectionId, agentId:agent.id, sessionOnly:true}
  await manage('listDir', binding)
  await act(agent, 'connect', {alias:'spare'})
  await assert.rejects(manage('listDir', binding))
  assert.equal((await manage('listDir', {alias:'box'})).connectionId, first.connectionId)
})

test('interactive login cannot commit when the configuration changes during authentication', async t => {
  const {act, agent, configure, pause, engines} = reviewFixture(t)
  const gate = pause()
  const pending = act(agent, 'connect', {alias:'box'})
  await gate.started.promise
  configure('different.example')
  gate.finish.resolve()
  await assert.rejects(pending, /配置已更改/)
  assert.equal((await act(agent, 'status', {})).host, '')
  assert.equal(engines[0].disposed, 1)
})
