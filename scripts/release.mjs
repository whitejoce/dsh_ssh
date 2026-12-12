// Publish a separate module tree so a running DSH can load the new host and client together.
import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises'
const root = new URL('../', import.meta.url)
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
const out = new URL(`./dist/${pkg.version}/`, root)
const id = '@local/dsh-ssh-hosts'
const rewrite = text => text
  .replace(pkg.name, id)
  .replace('local-ssh-desk', 'local-ssh-hosts')
  .replace("const ns = 'sshDesk'", "const ns = 'sshDeskHosts'")

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
for (const entry of pkg.files) {
  const name = entry === 'locale/*.json' ? 'locale' : entry
  const source = new URL(name, root), dest = new URL(name, out)
  if (name === 'cordis.patch.yml') {
    await writeFile(dest, rewrite(await readFile(source, 'utf8')))
  } else {
    await cp(source, dest, { recursive: true })
  }
}
const clientDest = new URL('src/client.js', out)
await writeFile(clientDest, rewrite(await readFile(clientDest, 'utf8')))
delete pkg.scripts
await writeFile(new URL('package.json', out), JSON.stringify({ ...pkg, name: id }, null, 2) + '\n')
console.log(out.href)
