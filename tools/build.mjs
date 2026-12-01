import { readdir, mkdir, rm, copyFile, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/vendor', { recursive: true });
const files = (await readdir('.')).filter(f => /\.(html|css|mjs|svg)$/.test(f) && !f.endsWith('.test.mjs'));
for (const f of await readdir('vendor')) if (/\.(js|txt|md)$/.test(f)) files.push(`vendor/${f}`);
const checksums = {};
for (const f of files.sort()) {
  await copyFile(f, path.join('dist', f));
  checksums[f] = createHash('sha256').update(await readFile(f)).digest('hex');
}
let commit = 'unversioned';
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
await writeFile('dist/build-manifest.json', JSON.stringify({ name: 'WebSurf SURF-RENAISSANCE-001',
  commit, disposition: 'Draft/HOLD — owner desktop-browser acceptance pending',
  dependencies: { three: '0.170.0', runtimeNetwork: 'none' }, files: checksums }, null, 2) + '\n');
console.log(`Built ${files.length} static files. Serve dist/ over HTTP; no CDN or build tool is needed at runtime.`);
