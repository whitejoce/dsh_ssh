import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createEngine } from '../src/engine.mjs';
import { Ssh2Transport, MemoryCredentialCache, formatHostKeyFingerprint } from '../src/core/transport.mjs';
import { setTimeout as wait } from 'node:timers/promises';
import { connect as tcpConnect } from 'node:net';

const { Server, utils } = createRequire(import.meta.url)('ssh2');

async function fixture(t, mode = 'publickey') {
  const home = await mkdtemp(join(os.tmpdir(), 'dsh-ssh-test-'));
  assert.equal(join(os.tmpdir(), home.split(/[\\/]/).at(-1)), home);
  t.mock.method(os, 'homedir', () => home);
  const keys = utils.generateKeyPairSync('ed25519');
  const peers = [], attempts = [];
  const server = new Server({ hostKeys: [keys.private] }, client => {
    peers.push(client);
    client.on('error', () => {}); // rejected keys intentionally close the handshake
    client.on('tcpip', (accept,reject,info) => {
      if (info.destIP !== '127.0.0.1' || info.destPort !== server.address().port) return reject();
      const stream=accept(), socket=tcpConnect(info.destPort,info.destIP);
      socket.on('error',()=>stream.destroy()); stream.on('error',()=>socket.destroy());
      socket.pipe(stream).pipe(socket);
    });
    client.on('authentication', ctx => {
      attempts.push(ctx.method);
      if (ctx.method !== mode) return ctx.reject([mode]);
      if (mode==='password') return ctx.password==='test-only' ? ctx.accept() : ctx.reject([mode]);
      if (mode==='keyboard-interactive') return ctx.prompt([{prompt:'Test token',echo:false}],answers=>answers[0]==='fixture' ? ctx.accept() : ctx.reject([mode]));
      ctx.accept();
    });
    client.on('ready', () => client.on('session', accept => {
      accept().on('sftp', open => memoryFile(open())).on('exec', (open, reject, { command }) => {
        const channel = open();
        if (command === 'cat') {
          const chunks = [];
          channel.on('data', chunk => chunks.push(chunk));
          channel.on('end', () => {
            channel.write(Buffer.concat(chunks));
            channel.exit(0);
            channel.end();
          });
          return;
        }
        const result = command.includes('/proc/uptime') ? 'Linux 6.6 x86_64 GNU/Linux\n90060\n1.1 0.3 0.4\n524288 1048576\n1024 4096\n200 100\n'
          : command.includes('/proc/stat') ? '100 25\n'
          : command === 'long' ? 'line\n'.repeat(3000) + 'end\n'
          : command === 'secret' ? keys.private
          : 'hello';
        channel.write(result);
        channel.exit(command === 'fail' ? 7 : 0);
        channel.end();
      });
    }));
  });
  // Share one in-memory file across independent channels of the test server.
  let data;
  function memoryFile(s) {
    const info = (id, name) => {
      if (name === '/') return s.attrs(id, {mode:0o40700,size:0});
      if (!data || name !== '/sample') return s.status(id, 2);
      s.attrs(id, {mode:0o100600,size:data.length});
    };
    s.on('STAT',info).on('LSTAT',info).on('FSTAT',id=>info(id,'/sample'));
    s.on('REALPATH', (id, p) => {
      const target = p === '/sample' ? '/sample' : '/';
      s.name(id,[{filename:target,longname:target,attrs:{mode:target==='/'?0o40700:0o100600}}]);
    });
    let dirListed = false;
    s.on('OPENDIR', (id, p) => {
      if (p !== '/') return s.status(id, 2);
      dirListed = false;
      s.handle(id, Buffer.from([2]));
    });
    s.on('READDIR', id => {
      if (dirListed) return s.status(id, 1);
      dirListed = true;
      const items = data ? [{ filename: 'sample', longname: '-rw------- 1 t t 0 sample', attrs: { mode: 0o100600, size: data.length, mtime: 1700000000 } }] : [];
      s.name(id, items);
    });
    s.on('OPEN',(id,name,flags)=>{
      if (name!=='/sample') return s.status(id,2);
      if (flags & utils.sftp.OPEN_MODE.WRITE) data=Buffer.alloc(0);
      s.handle(id,Buffer.from([1]));
    });
    s.on('WRITE',(id,_,pos,bytes)=>{data=Buffer.concat([data.subarray(0,pos),bytes]);s.status(id,0)});
    s.on('READ',(id,_,pos,len)=>pos>=data.length?s.status(id,1):s.data(id,data.subarray(pos,pos+len)));
    for (const op of ['CLOSE','SETSTAT','FSETSTAT']) s.on(op,id=>s.status(id,0));
  }
  const engine = createEngine();
  t.after(async () => {
    await engine.dispose();
    server.close();
    await rm(home, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  const dir = join(home, '.ssh');
  await mkdir(dir);
  await writeFile(join(dir, 'id_ed25519'), utils.generateKeyPairSync('ed25519').private, { mode: 0o600 });
  await writeFile(join(dir, 'config'), `Host local second\n HostName 127.0.0.1\n Port ${port}\n User tester\n IdentitiesOnly yes\n StrictHostKeyChecking no\n`);
  await mkdir(join(home, '.pi', 'agent'), { recursive: true });
  await writeFile(join(home, '.pi', 'agent', 'ssh.json'), '{"defaultHost":"forbidden","hosts":{"local":{"hostname":"invalid"}}}');
  const trust = join(dir, 'known_hosts');
  const line = `[127.0.0.1]:${port} ${keys.public.trim()}\n`;
  await writeFile(trust, line);
  return { engine, home, line, trust, peers, attempts, port, server, config:join(dir,'config'), fingerprint:formatHostKeyFingerprint(utils.parseKey(keys.public).getPublicSSH()) };
}

async function until(check) {
  for (let i=0;i<100;i++) { if(check()) return; await wait(30); }
  assert.fail('Timed out waiting for SSH event');
}

test('password request binds the accepted fingerprint, session cache reconnects once without prompting', async t => {
  const {engine,peers,port,fingerprint,trust}=await fixture(t,'password');
  const credentialCache = new MemoryCredentialCache(), prompts=[], approvals=[];
  const key=`tester@127.0.0.1:${port}`;
  await writeFile(trust,'# test without final newline');
  await engine.connect('local',undefined,{credentialCache,
    async confirmHostKey(info){approvals.push(info);return true},
    async promptAuth(request){prompts.push(request);return 'test-only'},
  });
  assert.equal(approvals[0].fingerprint,fingerprint);
  assert.match(await readFile(trust,'utf8'),/newline\n\[127\.0\.0\.1\]:/);
  assert.equal(prompts[0].kind,'password');
  assert.equal(prompts[0].fingerprint,fingerprint);
  assert.equal(prompts[0].echo,false);
  assert.equal(credentialCache.getPassword(key),'test-only');
  peers[0].end();
  await until(()=>peers.length===2 && engine.status().hosts[0].status==='connected');
  assert.equal((await engine.run('ssh_exec',{command:'ok'})).text,'hello');
  assert.equal(prompts.length,1);
  assert.equal(approvals.length,1);
  peers[1].end();
  await until(()=>engine.status().hosts[0].status==='disconnected');
  await wait(450);
  assert.equal(peers.length,2);
  await engine.disconnect();
  assert.equal(credentialCache.getPassword(key),undefined);
});

test('password is opt-in; cancellation aborts an outstanding challenge', {timeout:5000}, async t=>{
  const {engine,attempts,config}=await fixture(t,'password');
  await assert.rejects(engine.connect('local'));
  assert.ok(!attempts.includes('password'));
  const ac=new AbortController();
  let prompt;
  const task=engine.connect('local',ac.signal,{promptAuth:async info=>{prompt=info;await once(info.signal,'abort')}});
  await until(()=>prompt);
  ac.abort();
  await assert.rejects(task,/cancelled/);
  assert.equal(prompt.signal.aborted,true);
  assert.equal(engine.status().host,'');
  await writeFile(config,(await readFile(config,'utf8'))+' PasswordAuthentication no\n');
  let count=0;
  await assert.rejects(engine.connect('local',undefined,{promptAuth:async()=>{count++;return 'test-only'}}));
  assert.equal(count,0);
});

test('unknown host refusal, revoked keys, other key types and trust write failures block authentication', async t=>{
  const {engine,trust,line,attempts}=await fixture(t,'password');
  let approvals=0;
  const auth={confirmHostKey:async()=>{approvals++;return true},promptAuth:async()=> 'test-only'};
  for (const text of [line.replace(/ssh-ed25519 .*/,'ssh-rsa AAAA'),line+'@revoked '+line]) {
    await writeFile(trust,text);
    await assert.rejects(engine.connect('local',undefined,auth),/verification failed/);
  }
  assert.equal(approvals,0);
  await writeFile(trust,'');
  await assert.rejects(engine.connect('local',undefined,{confirmHostKey:async()=>false}),/verification failed/);
  assert.equal(await readFile(trust,'utf8'),'');
  await assert.rejects(engine.connect('local',undefined,{...auth,confirmHostKey:async()=>{
    await rm(trust);await mkdir(trust);return true;
  }}),/verification failed/);
  assert.deepEqual(attempts,[]);
});

test('encrypted key passphrase prompt and cache',async t=>{
  const {engine,home}=await fixture(t);
  const path=join(home,'.ssh','id_ed25519');
  await writeFile(path,utils.generateKeyPairSync('ed25519',{passphrase:'fixture',cipher:'aes256-ctr'}).private);
  const credentialCache=new MemoryCredentialCache();
  let request;
  await engine.connect('local',undefined,{credentialCache,promptAuth:async info=>{request=info;return 'fixture'}});
  assert.equal(request.kind,'passphrase');assert.equal(request.keyPath,path);
  assert.equal(credentialCache.getPassphrase(path),'fixture');
  await engine.disconnect();
  assert.equal(credentialCache.getPassphrase(path),undefined);
});

test('keyboard challenge is never replayed and disconnect cancels scheduled recovery',async t=>{
  const {engine,peers}=await fixture(t,'keyboard-interactive');
  const prompts=[];
  await engine.connect('local',undefined,{promptAuth:async info=>{prompts.push(info);return 'fixture'}});
  assert.equal(prompts[0].kind,'keyboard-interactive');assert.equal(prompts[0].prompt,'Test token');
  peers[0].end();
  await until(()=>engine.status().hosts[0].status==='disconnected');
  await engine.disconnect();
  await wait(450);
  assert.equal(peers.length,1);assert.equal(prompts.length,1);
});

test('changed endpoint cannot receive credentials after an unexpected drop',async t=>{
  const {engine,config,peers}=await fixture(t,'password');
  await engine.connect('local',undefined,{promptAuth:async()=> 'test-only'});
  await writeFile(config,(await readFile(config,'utf8')).replace('tester','another'));
  peers[0].end();
  await until(()=>engine.status().hosts[0].status==='error');
  assert.equal(peers.length,1);
});

test('replacing both the server key and trust file cannot redirect session credentials', {timeout:5000}, async t=>{
  const {engine,server,port,trust,peers}=await fixture(t,'password');
  await engine.connect('local',undefined,{promptAuth:async()=> 'test-only'});
  const replacement=utils.generateKeyPairSync('ed25519');
  await writeFile(trust,`[127.0.0.1]:${port} ${replacement.public.trim()}\n`);
  let reached=false, authAttempt=false;
  const other=new Server({hostKeys:[replacement.private]},client=>{
    reached=true;
    client.on('error',()=>{});
    client.on('authentication',ctx=>{authAttempt=true;ctx.reject(['password'])});
  });
  t.after(()=>other.close());
  server.close();
  other.listen(port,'127.0.0.1');
  await once(other,'listening');
  peers[0].end();
  await until(()=>engine.status().hosts[0].status==='error');
  assert.ok(reached);assert.equal(authAttempt,false);
});

test('proxy jump and target each require confirmation on first use', {timeout:5000}, async t=>{
  const {engine,config,trust,port,peers}=await fixture(t,'password');
  await writeFile(config,`Host local\n ProxyJump jump\n UserKnownHostsFile ${trust}\nHost jump\n UserKnownHostsFile ${trust}.jump\nHost *\n HostName 127.0.0.1\n Port ${port}\n User tester\n IdentitiesOnly yes\n`);
  await writeFile(trust,'');
  const approvals=[];
  await engine.connect('local',undefined,{confirmHostKey:async info=>{approvals.push(info.alias);return true},promptAuth:async()=> 'test-only'});
  assert.deepEqual(approvals,['jump','local']);assert.equal(peers.length,2);
});

test('only selected host; isolated output and no command, key or log metadata', async t => {
  const { engine } = await fixture(t);
  assert.deepEqual(engine.status(), { host: '', hosts: [] });
  assert.equal((await engine.run('ssh_exec', { command: 'x' })).status, 'denied');
  await assert.rejects(engine.connect('-bad'));
  await assert.rejects(engine.metrics());
  const status = await engine.connect('local');
  assert.deepEqual(status, { host: 'local', hosts: [{ alias: 'local', status: 'connected', activeChannels: 0, lastError: '' }] });
  for (const name of ['ssh_exec', 'ssh_upload', 'ssh_download', 'ssh_output']) {
    assert.equal((await engine.run(name, { host: 'second' })).status, 'denied');
  }
  assert.deepEqual(await engine.run('ssh_exec', { command: 'fail' }), { status: 'nonzero', exitCode: 7, text: 'hello' });
  assert.match((await engine.run('ssh_exec', { command: 'secret' })).text, /^\[private key redacted\]\s*$/);
  const result = await engine.run('ssh_exec', { command: 'long' });
  assert.ok(result.outputId && result.text.includes(result.outputId));
  assert.ok(result.text.length < 8192);
  const full = await engine.run('ssh_output', { outputId: result.outputId, limit: 3000 });
  assert.ok(Buffer.byteLength(full.text) <= 8192);
  const page = await engine.run('ssh_output', { outputId: result.outputId, tail: 1 });
  assert.deepEqual(page, { text: 'end', status: 'ok', outputId: result.outputId, startLine: 3001, endLine: 3001, totalLines: 3001, hasMore: false, truncated: false });
  await engine.connect('second');
  assert.equal((await engine.run('ssh_output', { outputId: result.outputId })).status, 'error');
  assert.equal((await engine.run('ssh_exec', { command: 'x', host: 'local' })).status, 'denied');
  assert.equal((await engine.run('ssh_exec', { command: 'x' }, AbortSignal.abort())).status, 'aborted');
  await engine.disconnect();
  assert.deepEqual(engine.status(), { host: '', hosts: [] });
  await engine.dispose();
  await assert.rejects(engine.connect('local'));
});

test('included aliases use strict checks, and conditional matching fails closed', async t => {
  const { engine, home, trust } = await fixture(t);
  const config = join(home, '.ssh', 'config');
  const included = join(home, '.ssh', 'host.conf');
  const content = await readFile(config, 'utf8');
  await writeFile(included, content);
  await writeFile(config, 'Include *.conf\n');
  await engine.connect('local');
  await engine.disconnect('local');
  await writeFile(trust, '');
  await assert.rejects(engine.connect('local'), /host key verification failed/);
  await writeFile(included, content + '\nMatch all\n Port 22\n');
  await assert.rejects(engine.connect('local'), /SSH Match/);
});

test('unknown, changed and subsequently revoked keys fail closed despite insecure SSH config', async t => {
  const { engine, line, trust } = await fixture(t);
  for (const content of ['', line.replace(/ssh-ed25519 .*/, 'ssh-ed25519 AAAA'), line + '@revoked ' + line]) {
    await writeFile(trust, content);
    await assert.rejects(engine.connect('local'), /host key verification failed/);
    assert.equal(engine.status().host, '');
    assert.equal(await readFile(trust, 'utf8'), content);
  }
});

test('metrics use formatted Linux samples; over-budget output recovers after reset', async t => {
  const { engine } = await fixture(t);
  await engine.connect('local');
  for (let i = 0; i < 17; i++) await engine.run('ssh_exec', { command: 'long' });
  const over = await engine.run('ssh_exec', { command: 'long' });
  assert.match(over.text, /turn output budget reached/);
  // Short outputs (<= 2 KiB) still pass inline even after turn budget is exhausted.
  assert.equal((await engine.run('ssh_exec', { command: 'x' })).text, 'hello');
  // Missing :out_NNN suffix produces an actionable error message.
  const barePrefix = over.outputId.split(':')[0];
  const badOut = await engine.run('ssh_output', { outputId: barePrefix, limit: 5 });
  assert.equal(badOut.status, 'error');
  assert.match(badOut.text, /missing ":out_NNN" suffix/);
  const { latency, ...sample } = await engine.metrics();
  assert.match(latency, /^\d+ ms$/);
  assert.deepEqual(sample, { os: 'Linux 6.6 x86_64 GNU/Linux', uptime: '1d 1h 1m', load: '1.10 0.30 0.40', cpu: '25%', memory: '0.5 / 1.0 GiB (50%)', disk: '1.0 / 4.0 MiB (25%)' });
  engine.resetTurnBudget();
  assert.equal((await engine.run('ssh_exec', { command: 'x' })).text, 'hello');
  // ssh_exec supports stdin piping without shell quoting, and rejects invalid timeouts.
  const stdinRes = await engine.run('ssh_exec', { command: 'cat', stdin: 'line1\n"quoted"\n$var\n' });
  assert.equal(stdinRes.status, 'ok');
  assert.equal(stdinRes.text, 'line1\n"quoted"\n$var\n');
  assert.equal((await engine.run('ssh_exec', { command: 'x', timeout: 0.5 })).status, 'error');
  assert.equal((await engine.run('ssh_exec', { command: 'x', timeout: 601 })).status, 'error');
  // ssh_output returns structured pagination metadata (startLine, endLine, totalLines, hasMore, nextOffset).
  const page1 = await engine.run('ssh_output', { outputId: over.outputId, offset: 1, limit: 10 });
  assert.equal(page1.status, 'ok');
  assert.equal(page1.startLine, 1);
  assert.equal(page1.endLine, 10);
  assert.equal(page1.totalLines, 3001);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.nextOffset, 11);
  const tailPage = await engine.run('ssh_output', { outputId: over.outputId, tail: 5 });
  assert.equal(tailPage.status, 'ok');
  assert.equal(tailPage.startLine, 2997);
  assert.equal(tailPage.endLine, 3001);
  assert.equal(tailPage.hasMore, false);
  assert.equal(tailPage.nextOffset, undefined);
});

test('binary SFTP round trip and overwrite protection on the loopback SSH server', {timeout:15000}, async t => {
  const { engine, home } = await fixture(t);
  await engine.connect('local');
  const data = Buffer.from([0,1,2,255,10,200]);
  await writeFile(join(home,'source'),data);
  const transfer=(name,localPath)=>engine.run(name,{host:'local',localPath,remotePath:'/sample',timeout:3},undefined,home);
  assert.equal((await transfer('ssh_upload','source')).status,'ok');
  assert.notEqual((await transfer('ssh_upload','source')).status,'ok');
  assert.equal((await transfer('ssh_download','copy')).status,'ok');
  assert.deepEqual(await readFile(join(home,'copy')),data);
  assert.notEqual((await transfer('ssh_download','copy')).status,'ok');
});

test('SFTP passes local cwd, path order, overwrite, timeout and cancellation to transport', async t => {
  const { engine, home } = await fixture(t);
  await engine.connect('local');
  for (const method of ['upload', 'download']) {
    const mock = t.mock.method(Ssh2Transport.prototype, method, async () => ({ filesTransferred: 1, bytesTransferred: 15, files: [] }));
    const result = await engine.run(`ssh_${method}`, { localPath: 'x', remotePath: '/example', timeout: 3 }, undefined, home);
    assert.equal(result.status, 'ok');
    const [a, b, options] = mock.mock.calls[0].arguments;
    const paths = [join(home, 'x'), '/example'];
    assert.deepEqual([a, b], method === 'upload' ? paths : paths.reverse());
    assert.equal(options.overwrite, false);
    assert.equal(options.timeoutMs, 3000);
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test('per-session output budgets and outputIds are isolated on a shared engine', async t => {
  const { engine } = await fixture(t);
  await engine.connect('local');
  // Exhaust session A turn output budget (128 KiB).
  let outA;
  for (let i = 0; i < 18; i++) outA = await engine.run('ssh_exec', { command: 'long' }, undefined, undefined, 'sess-A');
  assert.match(outA.text, /turn output budget reached/);
  assert.ok(outA.outputId);
  // Session B on the same engine still has full fresh budget and cannot read session A's outputId.
  const outB = await engine.run('ssh_exec', { command: 'x' }, undefined, undefined, 'sess-B');
  assert.equal(outB.text, 'hello');
  const cross = await engine.run('ssh_output', { outputId: outA.outputId, limit: 5 }, undefined, undefined, 'sess-B');
  assert.equal(cross.status, 'error');
  // Session A can read its own outputId, and resetting B does not reset A.
  const own = await engine.run('ssh_output', { outputId: outA.outputId, limit: 5 }, undefined, undefined, 'sess-A');
  assert.equal(own.status, 'ok');
  engine.resetTurnBudget('sess-B');
  assert.match((await engine.run('ssh_exec', { command: 'long' }, undefined, undefined, 'sess-A')).text, /turn output budget reached/);
  engine.resetTurnBudget('sess-A');
  assert.equal((await engine.run('ssh_exec', { command: 'x' }, undefined, undefined, 'sess-A')).text, 'hello');
  engine.releaseSession('sess-A');
});

test('SFTP browser listDir, uploadBytes and downloadBytes round trip on loopback server', {timeout:15000}, async t => {
  const { engine } = await fixture(t);
  await engine.connect('local');
  const payload = Buffer.from('hello-dsh-sftp');
  const up = await engine.uploadBytes('/', 'sample', payload.toString('base64'), false);
  assert.equal(up.path, '/sample');
  assert.equal(up.size, payload.length);
  await assert.rejects(engine.uploadBytes('/', 'sample', payload.toString('base64'), false), /exists/);
  const dl = await engine.downloadBytes('/sample');
  assert.equal(dl.name, 'sample');
  assert.equal(Buffer.from(dl.base64, 'base64').toString('utf8'), 'hello-dsh-sftp');
  const listed = await engine.listDir('/');
  assert.equal(listed.path, '/');
  assert.ok(listed.entries.some(e => e.name === 'sample' && e.kind === 'file'));
});

test('browser mutations resolve the parent only and paginate directory entries', async t => {
  const { engine } = await fixture(t)
  await engine.connect('local')
  const actions = []
  const sftp = {
    end() {},
    realpath(p, cb) { cb(null, p === '/data/link' ? '/real-file' : p) },
    lstat(p, cb) { cb(null, {mode:0o120777}) },
    unlink(p, cb) { actions.push(['remove', p]); cb() },
    rename(p, dest, cb) { actions.push(['rename', p, dest]); cb() },
    readdir(p, cb) { cb(null, Array.from({length:502}, (_, i) => ({filename:'file-' + (1000+i)}))) },
  }
  t.mock.method(Ssh2Transport.prototype, 'openSftp', async () => sftp)
  await engine.renamePath('/data/link', 'renamed')
  await engine.removePath('/data/link', 'link')
  await assert.rejects(engine.removePath('/data/link', 'file'), /changed/)
  await assert.rejects(engine.renamePath('/data/link', ' .. '), /Invalid/)
  assert.deepEqual(actions, [['rename','/data/link','/data/renamed'], ['remove','/data/link']])
  const page = await engine.listDir('/data')
  assert.equal(page.total, 502)
  assert.equal(page.truncated, true)
  assert.equal(page.entries.length, 500)
  const next = await engine.listDir('/data', undefined, 500)
  assert.equal(next.truncated, false)
  assert.deepEqual(next.entries.map(e => e.name), ['file-1500','file-1501'])
})

test('failed browser replacement preserves original, removes temporary file and requires atomic rename', async t => {
  const { engine } = await fixture(t)
  await engine.connect('local')
  const files = new Map([['/data/sample','original']])
  let fail = true
  const sftp = {
    end() {},
    realpath(p, cb) { cb(null, p) },
    lstat(p, cb) { cb(null, {isFile:()=>true, mode:0o100640, size:files.get(p).length, mtime:1}) },
    open(p, flag, mode, cb) {
      assert.equal(flag,'wx')
      assert.notEqual(p, '/data/sample')
      files.set(p,'')
      cb(null,p)
    },
    write(p, buf, off, len, pos, cb) {
      files.set(p,buf.toString())
      cb(fail ? Error('write failed') : null)
    },
    close(p, cb) { cb() },
    chmod(p, mode, cb) { assert.equal(mode,0o640); cb() },
    unlink(p, cb) { files.delete(p); cb() },
    ext_openssh_rename(p, target, cb) { cb(Error('unsupported')) },
  }
  t.mock.method(Ssh2Transport.prototype, 'openSftp', async () => sftp)
  const upload = () => engine.uploadBytes('/data','sample',Buffer.from('replacement').toString('base64'),true)
  await assert.rejects(upload(), /write failed/)
  assert.deepEqual([...files], [['/data/sample','original']])
  fail = false
  await assert.rejects(upload(), /unsupported/)
  assert.deepEqual([...files], [['/data/sample','original']])
  sftp.ext_openssh_rename = (p, target, cb) => { files.set(target, files.get(p)); files.delete(p); cb() }
  await upload()
  assert.deepEqual([...files], [['/data/sample','replacement']])
})
