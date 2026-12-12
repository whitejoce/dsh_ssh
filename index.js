import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { installDesk } from './src/desk.mjs'

// Use the running DSH installation's protocol and Cordis instance, including for linked bundles.
const load = createRequire(import.meta.url)
const { TypertRemoteService, Remote } = load(load.resolve('@deepseek-ai/dsh-typert-protocol', {
  paths: [process.env.DSH_INSTALL_DIR, process.argv[1] && dirname(process.argv[1]), dirname(process.execPath)].filter(Boolean),
}))
const initializers = []
export default class SSHDesk extends TypertRemoteService {
  static inject = ['tools','systemPrompt','workingDirectory','sandboxPolicy']
  constructor(ctx) {
    super(ctx, 'sshDesk')
    for (const init of initializers) init.call(this)
    this.dispatch = installDesk(ctx)
  }
  async call(agent, action, payload, signal) {
    if (this.ctx.invocation?.peer?.principal?.kind !== 'owner') throw Error('SSH controls require the DSH owner.')
    return this.dispatch(agent, action, payload, signal)
  }
  async manage(scope, action, payload, signal) {
    if (this.ctx.invocation?.peer?.principal?.kind !== 'owner') throw Error('SSH controls require the DSH owner.')
    return this.dispatch.manage(scope, action, payload, signal)
  }
}
// Plain JS equivalent of @Remote. Parameter names drive the Agent lookup and cancellation.
for (const name of ['call','manage']) {
  Remote(SSHDesk.prototype[name], {kind:'method',name,static:false,private:false,addInitializer:init=>initializers.push(init)})
}
