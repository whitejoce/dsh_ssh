import { randomUUID } from 'node:crypto'
import { formatCredentialHostKey, MemoryCredentialCache } from './core/transport.mjs'

const display = value => String(value ?? '').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu,' ').slice(0,500)
// Store one password per explicitly selected alias. Check the endpoint AND verified
// key before reuse, so editing HostName, User or Port cannot redirect a password.
export const vaultKey = alias => JSON.stringify(['ssh', alias])

class LoginCache extends MemoryCredentialCache {
  choices = new Map()
  writes = []
  setPassword(key, value) {
    const choice = this.choices.get(key)
    if (choice?.supplied) this.verified = true
    if (choice?.remember) super.setPassword(key,value)
    if (choice?.save) this.writes.push({target:key, fingerprint:choice.fingerprint, value})
    this.choices.delete(key)
  }
  setPassphrase(path, value) {
    if (this.choices.get(path)?.remember) super.setPassphrase(path,value)
    this.choices.delete(path)
  }
  clearAll() {
    super.clearAll()
    this.choices.clear()
    this.writes.length = 0
  }
}

// One owner-only, session-local exchange. Each RPC settles with a single
// challenge or the final state. The handshake outlives individual RPC signals.
export function login(engine, alias, vault, ttl=120000, {password,save,unchanged,finish,sshConfigPath}={}) {
  const passwordOnly = password !== undefined
  let stale = false, success = false
  const controller = new AbortController()
  const cache = new LoginCache()
  let delivery = Promise.withResolvers(), question, timer, done=false, triedVault=false, warning=''
  function cancel() {
    if (done) return
    controller.abort()
    question?.resolve({})
    cache.clearAll()
  }
  function ask(request, extra) {
    if (controller.signal.aborted || request.signal?.aborted) throw Error('SSH authentication cancelled')
    if (question) throw Error('Another SSH prompt is pending')
    const id=randomUUID()
    const next=Promise.withResolvers()
    question={id,kind:request.kind,resolve:next.resolve}
    const abort=()=>next.resolve({})
    request.signal?.addEventListener('abort',abort,{once:true})
    timer=setTimeout(cancel,ttl)
    timer.unref?.()
    delivery.resolve({challenge:{id,kind:request.kind,target:display(request.username ? formatCredentialHostKey(request) : `${request.hostname}:${request.port}`),prompt:display(request.prompt),retry:request.attempt>1,canSave:false,...extra}})
    return next.promise.finally(()=>{
      clearTimeout(timer)
      request.signal?.removeEventListener('abort',abort)
      if(question?.id===id) question=undefined
    })
  }
  async function confirmHostKey(req) {
    const result=await ask({...req,kind:'host-key'}, {fingerprint:display(req.fingerprint),keyType:display(req.keyType)})
    return result.value==='trust' && !controller.signal.aborted && !req.signal?.aborted
  }
  async function promptAuth(req) {
    const target=formatCredentialHostKey(req)
    const canSave=!!(vault.available && req.kind==='password' && req.alias===alias && req.fingerprint?.startsWith('SHA256:'))
    if(passwordOnly && req.alias===alias){
      if(req.kind!=='password' || req.attempt!==1 || !password || !req.fingerprint?.startsWith('SHA256:') || controller.signal.aborted || req.signal?.aborted) return undefined
      if(unchanged && !unchanged()){ stale=true; return undefined }
      cache.choices.set(target,{supplied:true,save:canSave && save, fingerprint:req.fingerprint})
      const supplied=password
      password=undefined
      return supplied
    }
    if(canSave && !triedVault && req.attempt===1){
      triedVault=true
      try {
        const raw=await vault.read(vaultKey(alias))
        const saved=raw ? JSON.parse(raw) : null
        if(saved?.target===target && saved.fingerprint===req.fingerprint && typeof saved.value==='string' && !controller.signal.aborted && !req.signal?.aborted){
          cache.choices.set(target,{remember:true})
          return saved.value
        }
      } catch {warning='系统凭据读取失败，请手动输入密码。'}
    }
    const unavailable=!!warning
    warning=''
    const answer=await ask(req,{canSave,unavailable})
    if(controller.signal.aborted || req.signal?.aborted || typeof answer.value!=='string') return undefined
    if(req.kind==='password') cache.choices.set(target,{remember:answer.remember,save:canSave && answer.save,fingerprint:req.fingerprint})
    if(req.kind==='passphrase') cache.choices.set(req.keyPath,{remember:answer.remember})
    return answer.value
  }
  function wait(signal){
    const step=delivery.promise
    if(signal?.aborted) cancel()
    signal?.addEventListener('abort',cancel,{once:true})
    return step.finally(()=>signal?.removeEventListener('abort',cancel))
  }
  async function start(signal){
    const result=wait(signal)
    void (async()=>{
      try {
        const status=await engine.connect(alias,controller.signal,{confirmHostKey,promptAuth,credentialCache:cache,passwordOnly,...(sshConfigPath ? {sshConfigPath} : {})})
        controller.signal.throwIfAborted()
        if(unchanged && !unchanged()){ stale=true; throw Error('SSH configuration changed') }
        if(passwordOnly && !cache.verified) throw Error('Password not verified')
        // The transport commits credentials only after SSH authentication succeeds.
        for(const record of cache.writes.splice(0)){
          try { await vault.write(vaultKey(alias),JSON.stringify(record)); warning='' }
          catch {warning='已连接，但无法将密码保存到系统凭据管理器。'}
        }
        controller.signal.throwIfAborted()
        if(unchanged && !unchanged()){ stale=true; throw Error('SSH configuration changed') }
        success=true
        delivery.resolve({...status,vault:vault.available,...(warning ? {warning} : {})})
      } catch(err) {
        cache.clearAll()
        if(controller.signal.aborted) delivery.reject(Error('SSH 登录已取消或超时'))
        else if(stale) delivery.reject(Error('SSH 配置已更改，请刷新后重试'))
        else if(passwordOnly && !['host_key_rejected','network','timeout','unsupported_match'].includes(err?.code)) delivery.reject(Error('SSH 密码验证失败，请检查密码和服务器是否允许密码登录'))
        else delivery.reject(err)
      } finally {
        password=undefined
        done=true
        finish?.(success)
        finish=unchanged=undefined
        clearTimeout(timer)
        cache.choices.clear()
        question?.resolve({})
        question=undefined
      }
    })()
    return result
  }
  function answer(data,signal){
    if(!question || question.id!==data.id || done || controller.signal.aborted) throw Error('SSH 验证已过期，请重新连接')
    if(!(data.value===null && question.kind==='passphrase') && (typeof data.value!=='string' || data.value.length>8192 || data.value.includes('\0'))) throw Error('无效的 SSH 验证输入')
    const pending=question
    question=undefined
    delivery=Promise.withResolvers()
    const result=wait(signal)
    pending.resolve({value:data.value,remember:data.remember===true,save:data.save===true})
    return result
  }
  return {alias,start,answer,cancel,get done(){return done}}
}
