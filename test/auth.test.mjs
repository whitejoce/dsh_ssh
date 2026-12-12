import test from 'node:test'
import assert from 'node:assert/strict'
import { login, vaultKey } from '../src/auth.mjs'
import { setTimeout as delay } from 'node:timers/promises'

const host={alias:'example',hostname:'host.test',username:'tester',port:22,fingerprint:'SHA256:test-only',attempt:1}
const target='tester@host.test:22'
function fakeVault(){
  const values=new Map()
  return {available:true,values,read:async key=>values.get(key),write:async (key,value)=>values.set(key,value),remove:async key=>values.delete(key)}
}
function setup(handler,store=fakeVault(),ttl){
  let cache
  const engine={async connect(alias,signal,auth){
    cache=auth.credentialCache
    await handler(auth,signal)
    signal.throwIfAborted()
    return {host:alias,hosts:[]}
  }}
  return {flow:login(engine,host.alias,store,ttl),cache:()=>cache,store}
}
const ask=(auth,overrides={})=>auth.promptAuth({...host,kind:'password',...overrides})
const submit=(flow,res,value,extra={})=>flow.answer({id:res.challenge.id,value,...extra})

test('one-shot session prompts, reject wrong IDs, retry, persist only the accepted password',async()=>{
  const {flow,cache,store}=setup(async auth=>{
    assert.ok(await auth.confirmHostKey({...host,keyType:'ssh-ed25519'}))
    assert.equal(await ask(auth),'wrong-test')
    const value=await ask(auth,{attempt:2})
    auth.credentialCache.setPassword(target,value)
  })
  const trust=await flow.start()
  assert.equal(trust.challenge.fingerprint,host.fingerprint)
  assert.throws(()=>flow.answer({id:'unknown',value:'trust'}))
  const first=await submit(flow,trust,'trust')
  assert.throws(()=>submit(flow,trust,'trust'))
  const retry=await submit(flow,first,'wrong-test',{save:true})
  assert.ok(retry.challenge.retry)
  assert.equal(store.values.size,0)
  const result=await submit(flow,retry,'accepted-test',{save:true,remember:true})
  assert.ok(!JSON.stringify([trust,first,retry,result]).includes('accepted-test'))
  assert.equal(cache().getPassword(target),'accepted-test')
  cache().clearAll()
  assert.equal(cache().getPassword(target),undefined)
  assert.equal(JSON.parse(await store.read(vaultKey(host.alias))).value,'accepted-test')
  const reuse=setup(async auth=>assert.equal(await ask(auth),'accepted-test'),store)
  assert.equal((await reuse.flow.start()).host,host.alias)
  for(const change of [{fingerprint:'SHA256:other'},{hostname:'other.test'},{username:'other'},{port:2222}]){
    const other=setup(async auth=>assert.equal(await ask(auth,change),'fresh-test'),store)
    const step=await other.flow.start()
    assert.equal(step.challenge.kind,'password')
    await submit(other.flow,step,'fresh-test')
  }
})

test('session-only passphrase, disposable keyboard challenge, opt-out password',async()=>{
  const {flow,cache,store}=setup(async auth=>{
    const pass=await ask(auth,{kind:'passphrase',keyPath:'key'})
    auth.credentialCache.setPassphrase('key',pass)
    assert.equal(await ask(auth,{kind:'keyboard-interactive',prompt:'OTP'}),'dummy-otp')
    auth.credentialCache.setPassword(target,await ask(auth))
  })
  const key=await flow.start()
  assert.equal(key.challenge.canSave,false)
  const otp=await submit(flow,key,'test-key',{remember:true,save:true})
  assert.equal(otp.challenge.canSave,false)
  const pw=await submit(flow,otp,'dummy-otp',{remember:true,save:true})
  await submit(flow,pw,'temporary',{remember:false})
  assert.equal(cache().getPassphrase('key'),'test-key')
  assert.equal(cache().getPassword(target),undefined)
  assert.equal(store.values.size,0)
})

test('abandoned, cancelled and stale responses cannot commit secrets',async()=>{
  for(const timeout of [false,true]){
    const {flow,store}=setup(async auth=>{await ask(auth)},fakeVault(),20)
    const pending=await flow.start()
    if(!timeout) flow.cancel()
    await delay(40)
    assert.ok(flow.done)
    assert.throws(()=>submit(flow,pending,'expired',{save:true}))
    assert.equal(store.values.size,0)
  }
})

test('vault failures do not expose values or invalidate successful SSH login',async()=>{
  const store=fakeVault()
  store.write=async()=>{throw Error('sensitive-error')}
  const {flow}=setup(async auth=>auth.credentialCache.setPassword(target,await ask(auth)),store)
  const result=await submit(flow,await flow.start(),'example-pw',{save:true})
  assert.ok(result.warning && result.host)
  assert.doesNotMatch(JSON.stringify(result),/sensitive-error|example-pw/)
})
