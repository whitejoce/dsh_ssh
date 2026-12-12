// node build-core.mjs [path to pi_ssh checkout with its dev dependencies installed]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.argv[2] || resolve(here, '../pi_ssh'));
const ts = createRequire(resolve(root, 'package.json'))('typescript');
const dest = new URL('./core/', import.meta.url);
const modules = ['output', 'config', 'sftp', 'transport', 'runtime'];

// Pi accepts the first match, which can mask a later revocation in any file.
// Apply this narrowly scoped fix to the local build only, until fixed upstream.
function checkRevocations(source) {
  const patches = [
    ['let mismatch:', 'let matched = false;\n\tlet mismatch:'],
    ['if (marker === "@cert-authority") continue;', 'if (marker && marker !== "@revoked") continue;'],
    // An unreadable trust file cannot be treated as an empty one.
    [/if \(!fs\.existsSync\(filePath\)\) continue;\n\t\tlet content: string;[\s\S]+?\n\t\t\}(?=\n\n\t\tconst lines)/, `let content: string;
		try {
			content = fs.readFileSync(filePath, "utf8");
		} catch (err) {
			if (err.code === "ENOENT") continue;
			throw err;
		}`],
    ['fs.appendFileSync(knownHostsFile, line, { encoding: "utf8", mode: 0o600 });', `if (!/^[a-z0-9_.:%-]+$/i.test(hostname)) throw new Error('Unsafe host name');
	const entry = fs.lstatSync(knownHostsFile, {throwIfNoEntry:false});
	if (entry && (!entry.isFile() || entry.nlink !== 1)) throw new Error('Unsafe known_hosts');
	const prefix = entry?.size && !fs.readFileSync(knownHostsFile, 'utf8').endsWith('\\n') ? '\\n' : '';
	fs.appendFileSync(knownHostsFile, prefix + line, { encoding: "utf8", mode: 0o600 });`],
    // Re-check after the asynchronous decision: another connection may have
    // stored a different key, revoked this key or cancelled the operation.
    [/if \(approved\) \{[\s\S]*?\n\t\t\t\}/, `if (approved && !signal?.aborted) {
				const targetFile = host.knownHostsFiles[0];
				const now = () => verifyKnownHostKey(host.hostname, host.port, keyBlob, host.knownHostsFiles).status;
				if (targetFile && now() === 'unknown') appendKnownHostKey(targetFile, host.hostname, host.port, keyBlob);
				return { accepted: now() === 'match' };
			}`],
    ['const credKey = formatCredentialHostKey(host);', 'const credKey = formatCredentialHostKey(host);\n\t\tlet verifiedFingerprint: string;'],
    ['verify(result.accepted);', 'if (result.accepted) verifiedFingerprint = formatHostKeyFingerprint(key);\n\t\t\t\t\t\t\tverify(result.accepted);'],
    ['void promptFn({\n\t\t\t\t\t\tkind: "password",', 'void promptFn({\n\t\t\t\t\t\tkind: "password", fingerprint: verifiedFingerprint,'],
    ['return { status: "match", keyType, fingerprint };', 'matched = true; continue;'],
    ['if (mismatch) {', 'if (matched) return { status: "match", keyType, fingerprint };\n\tif (mismatch) {'],
  ];
  return applyPatches(source, patches);
}

// OpenSSH Match may invoke a local command. Never silently continue with
// different Host defaults if a conditional stanza or Include cannot be read.
function passiveConfig(source) {
  return applyPatches(source, [
    [/if \(key === "match"\) \{\n[\s\S]+?\n\t\t\}/, 'if (key === "match") throw Object.assign(new Error("Unsupported SSH Match directive"), { reason: "unsupported_match" });'],
    ['} catch {\n\t\t\t\t\t// Ignore unreadable included files.', '} catch (err) { throw err;'],
    ['} catch {\n\t\t// Fall through with defaults.', '} catch (err) { throw err;'],
  ]);
}

function applyPatches(source, patches) {
  for (const [from, to] of patches) {
    if (source.split(from).length !== 2) throw new Error(`Review upstream SSH changes before building: ${String(from).slice(0,100)}`);
    source = source.replace(from, to);
  }
  return source;
}

const compiled = await Promise.all(modules.map(async name => {
  const fileName = resolve(root, 'extensions/ssh', `${name}.ts`);
  let source = (await readFile(fileName, 'utf8')).replaceAll('\r\n', '\n');
  if (name === 'config') source = passiveConfig(source);
  if (name === 'transport') source = checkRevocations(source);
  const result = ts.transpileModule(source, {
    fileName, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, newLine: ts.NewLineKind.LineFeed },
  });
  if (result.diagnostics?.length) throw new Error(result.diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'));
  const js = result.outputText.replace(/from "\.\/([\w-]+)\.js"/g, (_, dependency) => {
    if (!modules.includes(dependency)) throw new Error(`Unexpected dependency ${dependency}`);
    return `from "./${dependency}.mjs"`;
  });
  return [new URL(`${name}.mjs`, dest), `// Generated from pi_ssh/extensions/ssh/${name}.ts by build-core.mjs\n${js}`];
}));
await mkdir(dest, { recursive: true });
for (const [file, text] of compiled) await writeFile(file, text);
