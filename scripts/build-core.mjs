// node scripts/build-core.mjs [path to pi_ssh checkout with its dev dependencies installed]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.argv[2] || resolve(here, '../../pi_ssh'));
const ts = createRequire(resolve(root, 'package.json'))('typescript');
const dest = new URL('../src/core/', import.meta.url);
const modules = ['output', 'config', 'sftp', 'transport', 'runtime'];

const compiled = await Promise.all(modules.map(async name => {
  const fileName = resolve(root, 'extensions/ssh', `${name}.ts`);
  const source = (await readFile(fileName, 'utf8')).replaceAll('\r\n', '\n');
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
