import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import ssh2 from 'ssh2'
import {installDesk} from '../src/desk.mjs'

test('owner UI flow on loopback SSH: trust, wrong password, retry, authorize tools, reconnect, forget, cancel', {timeout:20000},async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'ssh-login-'))
  assert.equal(path.dirname(home),os.tmpdir())
  t.mock.method(os,'homedir',()=>home)
  const dir=path.join(home,'.ssh'), file=path.join(dir,'config')
  await fs.mkdir(dir)
  const token=randomUUID()
  const key=ssh2.utils.generateKeyPairSync('ed25519')
  const server=new ssh2.Server({hostKeys:[key.private]},client=>{
    client.on('error',()=>{})
    client.on('authentication',auth=>{
      if(auth.method==='password' && auth.password===token) auth.accept()
      else auth.reject(['password'])
    })
  })
  const tools={},stored=new Map()
  const vault={available:true,read:async k=>stored.get(k),write:async(k,v)=>stored.set(k,v),remove:async k=>stored.delete(k)}
  const ctx={on(){},effect(fn){ctx.close=fn()},systemPrompt:{context(){}},tools:{register(tool,opt){tools[tool.name]=opt}},sandboxPolicy:{resolve:()=>({mode:'danger-full-access'})}}
  const action=installDesk(ctx,undefined,file,vault)
  t.after(async()=>{await ctx.close();server.close();await fs.rm(home,{recursive:true,force:true})})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const alias='loopback-test',agent={id:'a',session:{}}
  const cfg=`Host ${alias}\n HostName 127.0.0.1\n Port ${server.address().port}\n User test\n IdentitiesOnly yes\n`
  await fs.writeFile(file,cfg)
  const call=async (kind,data={alias})=>{
    const result=await action(agent,kind,data,new AbortController().signal)
    assert.ok(!JSON.stringify(result).includes(token))
    return result
  }
  const trust=await call('connect')
  assert.equal(trust.challenge.kind,'host-key')
  const first=await call('answer',{id:trust.challenge.id,value:'trust'})
  assert.equal(first.challenge.kind,'password')
  assert.equal(first.challenge.canSave,true)
  assert.equal(tools.ssh_exec.when({agent}),false)
  await assert.rejects(action({id:'b'},'answer',{id:first.challenge.id,value:'test'}))
  const retry=await call('answer',{id:first.challenge.id,value:'invalid',save:true})
  assert.equal(retry.challenge.retry,true)
  assert.equal(stored.size,0)
  const result=await call('answer',{id:retry.challenge.id,value:token,remember:true,save:true})
  assert.equal(result.host,alias)
  assert.equal(tools.ssh_exec.when({agent}),true)
  assert.equal(stored.size,1)
  await call('disconnect')
  assert.equal((await call('connect')).host,alias)
  // An in-flight switch suppresses tools without losing the original socket.
  const second='another-host'
  await fs.writeFile(file,cfg+cfg.replace(alias,second))
  const pending=await call('connect',{alias:second})
  assert.equal(pending.challenge.kind,'password')
  assert.equal(tools.ssh_exec.when({agent}),false)
  assert.equal((await call('status')).switching,second)
  await assert.rejects(call('metrics'))
  assert.equal((await call('cancel',{alias:second})).host,alias)
  assert.equal(tools.ssh_exec.when({agent}),true)
  await assert.rejects(call('connect',{alias:second,password:'invalid',save:true}),/密码验证失败/)
  assert.equal((await call('status')).host,alias)
  assert.equal(tools.ssh_exec.when({agent}),true)
  await fs.writeFile(file,cfg)
  await call('forget')
  await call('disconnect')
  assert.equal(stored.size,0)
  const fresh=await call('connect')
  assert.equal(fresh.challenge.kind,'password')
  await call('cancel')
  await assert.rejects(call('answer',{id:fresh.challenge.id,value:token}))
  assert.equal((await call('status')).host,'')
  assert.equal(await fs.readFile(file,'utf8'),cfg)
  assert.ok(!(await fs.readFile(path.join(dir,'known_hosts'),'utf8')).includes(token))
})

test('management checks revisions, forces supplied password over valid key/vault, saves only on success', {timeout:20000},async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'ssh-manage-'))
  assert.equal(path.dirname(home),os.tmpdir())
  t.mock.method(os,'homedir',()=>home)
  const dir=path.join(home,'.ssh'), file=path.join(dir,'config'), identity=path.join(dir,'key')
  await fs.mkdir(dir)
  const token=randomUUID(), key=ssh2.utils.generateKeyPairSync('ed25519')
  await fs.writeFile(identity,ssh2.utils.generateKeyPairSync('ed25519').private)
  const methods=[]
  const server=new ssh2.Server({hostKeys:[key.private]},client=>{
    client.on('error',()=>{})
    client.on('authentication',auth=>{
      methods.push(auth.method)
      if(auth.method==='publickey' || (auth.method==='password' && auth.password===token)) auth.accept()
      else auth.reject(['publickey','password'])
    })
  })
  const stored=new Map()
  const vault={available:true,read:async k=>stored.get(k),write:async(k,v)=>stored.set(k,v),remove:async k=>stored.delete(k)}
  const ctx={on(){},effect(fn){ctx.close=fn()},systemPrompt:{context(){}},tools:{register(){}}}
  const {manage}=installDesk(ctx,undefined,file,vault)
  t.after(async()=>{await ctx.close();server.close();await fs.rm(home,{recursive:true,force:true})})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const alias='loopback-test',scope=randomUUID()
  const cfg=`Host ${alias}\n HostName 127.0.0.1\n Port ${server.address().port}\n User test\n IdentityFile ${identity}\n IdentitiesOnly yes\n`
  await fs.writeFile(file,cfg)
  const call=async (kind,data={alias})=>{
    const result=await manage(scope,kind,data)
    assert.ok(!JSON.stringify(result).includes(token))
    return result
  }
  const {revision}=await call('config')
  const request={alias,password:token,save:true,revision}
  await assert.rejects(call('connect',{...request,revision:'stale'}),/配置已更改/)
  const trust=await call('connect',request)
  assert.equal(trust.challenge.kind,'host-key')
  await fs.writeFile(file,cfg+'# modified\n')
  await assert.rejects(call('answer',{id:trust.challenge.id,value:'trust'}),/配置已更改/)
  assert.ok(!methods.includes('password'))
  await fs.writeFile(file,cfg)
  assert.deepEqual(await call('credential'),{saved:false,available:true})
  assert.equal((await call('connect',request)).host,alias)
  assert.deepEqual(await call('credential'),{saved:true,available:true})
  const wrong=randomUUID()
  await assert.rejects(call('connect',{...request,password:wrong}),err=>!String(err).includes(wrong) && /密码验证失败/.test(err.message))
  assert.ok(JSON.parse([...stored.values()][0]).value===token)
  assert.equal(methods.filter(m=>m==='password').length,2)
  assert.ok(!methods.includes('publickey'))
  assert.equal((await call('status')).host,alias)
  await call('forget')
  assert.deepEqual(await call('credential'),{saved:false,available:true})
  await call('dispose')
})
