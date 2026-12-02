import {readdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

/** Exact runtime content identity for renderer specimens, including dirty worktrees.
 * Documentation and generated evidence are excluded to avoid a self-hash cycle. */
export async function rendererEvidenceSource(testFile) {
  const files=(await readdir('.')).filter(name=>/\.(mjs|html|css|svg)$/.test(name)&&!name.endsWith('.test.mjs'));
  for(const name of await readdir('vendor'))if(/\.(js|txt|md)$/.test(name))files.push('vendor/'+name);
  files.sort((a,b)=>a<b?-1:a>b?1:0);
  const entries=await Promise.all(files.map(async file=>[file,createHash('sha256').update(await readFile(file)).digest('hex')]));
  let commit='unversioned',workingTreeDirty=true;try{commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();workingTreeDirty=Boolean(execFileSync('git',['status','--porcelain','--untracked-files=normal'],{encoding:'utf8'}).trim());}catch{}
  return {commit,workingTreeDirty,runtimeDigest:createHash('sha256').update(JSON.stringify(entries)).digest('hex'),files:Object.fromEntries(entries),testFile,testSha256:createHash('sha256').update(await readFile(testFile)).digest('hex')};
}
