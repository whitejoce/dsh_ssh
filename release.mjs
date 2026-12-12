// Publish a separate module tree so a running DSH can load the new host and client together.
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises'
const root=new URL('./',import.meta.url)
const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'))
const out=new URL(`./dist/${pkg.version}/`,root)
const id='@local/dsh-ssh-hosts'
await mkdir(out,{recursive:true})
for(const path of pkg.files){
  const name=path==='locale/*.json'?'locale':path
  const source=new URL(name,root), dest=new URL(name,out)
  if(name==='client.js'||name==='cordis.patch.yml'){
    const body=(await readFile(source,'utf8')).replace(pkg.name,id).replace('local-ssh-desk','local-ssh-hosts').replace("const ns = 'sshDesk'", "const ns = 'sshDeskHosts'")
    await writeFile(dest,body)
  }else await cp(source,dest,{recursive:true})
}
delete pkg.scripts
await writeFile(new URL('package.json',out),JSON.stringify({...pkg,name:id},null,2)+'\n')
console.log(out.href)
