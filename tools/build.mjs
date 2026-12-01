import { readdir, mkdir, rm, copyFile, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
const files = (await readdir('.')).filter(f => /\.(html|css|mjs|svg)$/.test(f) && !f.endsWith('.test.mjs'));
for (const f of await readdir('vendor')) if (/\.(js|txt|md)$/.test(f)) files.push(`vendor/${f}`);
files.push('tools/serve.mjs', 'tools/serve.py', 'start-websurf.cmd', 'start-websurf.sh',
  'README.md', 'docs/OWNER-EVALUATOR.md', 'docs/COURSE-FOUNDRY.md',
  'docs/QUALIFICATION-RENAISSANCE-001.md', 'docs/evidence/movement-contract.md',
  'docs/surf-renaissance-001/RUNS-REPLAY-AND-FEEDBACK.md');
files.push('docs/COURSE-COLLECTION.md', 'docs/laboratory-inspection.md');
files.push('docs/surf-renaissance-001/ATTEMPT-LIBRARY.md');
const checksums = {};
for (const f of files.sort()) {
  await mkdir(path.dirname(path.join('dist', f)), { recursive: true });
  await copyFile(f, path.join('dist', f));
  checksums[f] = createHash('sha256').update(await readFile(f)).digest('hex');
}
let commit = 'unversioned', sourceDirty = true;
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  sourceDirty = Boolean(execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' }).trim());
} catch {}
await writeFile('dist/build-manifest.json', JSON.stringify({ name: 'WebSurf SURF-RENAISSANCE-001',
  commit, sourceDirty, disposition: 'Draft/HOLD — owner desktop-browser acceptance pending',
  dependencies: { three: '0.170.0', runtimeNetwork: 'none' }, files: checksums }, null, 2) + '\n');
console.log(`Built ${files.length} files from ${commit}${sourceDirty ? ' (working-tree changes included; inspect checksums)' : ''}. No CDN or build tool is needed at runtime.`);
