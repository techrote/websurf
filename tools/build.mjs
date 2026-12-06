import { readdir, mkdir, rm, copyFile, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { PHYSICS_VERSION } from '../simulation.mjs';
import { XENO_DONOR_REVISION } from '../xenofx-cache.mjs';

let commit = 'unversioned', sourceTree = null, sourceDirty = true;
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  sourceTree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {encoding:'utf8'}).trim();
  sourceDirty = Boolean(execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' }).trim());
} catch {}
const packageVersion = JSON.parse(await readFile('package.json', 'utf8')).version;

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
const files = (await readdir('.')).filter(f => /\.(html|css|mjs|svg)$/.test(f) && !f.endsWith('.test.mjs'));
for (const f of await readdir('vendor')) if (/\.(js|txt|md)$/.test(f)) files.push(`vendor/${f}`);
files.push('tools/serve.mjs', 'tools/serve.py', '000PLAY.bat', 'start-websurf.cmd', 'start-websurf.sh',
  'README.md', 'docs/OWNER-EVALUATOR.md', 'docs/PR-MERGEDOWN-2026-12-06.md', 'docs/COURSE-FOUNDRY.md',
  'docs/QUALIFICATION-RENAISSANCE-001.md', 'docs/evidence/movement-contract.md',
  'docs/surf-renaissance-001/RUNS-REPLAY-AND-FEEDBACK.md');
files.push('docs/COURSE-COLLECTION.md', 'docs/laboratory-inspection.md','docs/COURSE-FLOW-001.md');
files.push('docs/surf-renaissance-001/ATTEMPT-LIBRARY.md');
files.push('docs/movement-v4-boundaries.md', 'docs/generated-line-research.md',
  'docs/examples/generated-river-1.json', 'docs/examples/generated-glass-flow.json',
  'docs/examples/generated-relay-42.json');
files.push('docs/kinematic-motion-research.md', 'docs/static-motion-research.md',
  'docs/evidence/kinematic-matrix-v4.json', 'docs/evidence/kinematic-matrix-v4.csv',
  'docs/evidence/kinematic-budget-reproduction-v4.json', 'docs/evidence/motion-sampling-profile.json',
  'docs/evidence/static-motion-differential.json', 'docs/evidence/static-motion-cost.json');
files.push('docs/locale-runtime-audit.md', 'docs/evidence/locale-trigger-audit.json', 'docs/evidence/locale-identity-audit.json');
files.push('docs/terminal-broadphase-research.md', 'docs/evidence/terminal-broadphase-differential.json', 'docs/evidence/terminal-broadphase-browser.json');
files.push('docs/evidence/trigger-order-v3.json', 'docs/evidence/trigger-order-v4.json',
  'docs/evidence/movement-v3-v4-comparison.json', 'docs/evidence/movement-cost-v3-v4.json',
  'docs/evidence/generated-course-witnesses.json');
async function includeDirectory(directory) {
  for(const entry of await readdir(directory,{withFileTypes:true})) {
    const file=directory+'/'+entry.name;
    if(entry.isDirectory())await includeDirectory(file);else if(entry.isFile())files.push(file);
  }
}
await includeDirectory('docs/xenoscape-001');
await includeDirectory('docs/xenoscape-002');
await includeDirectory('docs/xenoscape-003');
await includeDirectory('docs/xenoscape-004');
await includeDirectory('docs/xenoscape-005');
for(const entry of await readdir('docs/evidence',{withFileTypes:true}))if(entry.name.startsWith('xenoscape')) {
  if(entry.isDirectory())await includeDirectory('docs/evidence/'+entry.name);else if(entry.isFile())files.push('docs/evidence/'+entry.name);
}
const checksums = {};
for (const f of [...new Set(files)].sort()) {
  if (f === 'build-info.mjs') continue;
  await mkdir(path.dirname(path.join('dist', f)), { recursive: true });
  await copyFile(f, path.join('dist', f));
  checksums[f] = createHash('sha256').update(await readFile(f)).digest('hex');
}
// Hash the complete payload before adding its generated identity module. This
// avoids a self-hash cycle and distinguishes dirty packages of the same commit.
const contentDigest = createHash('sha256').update(JSON.stringify(Object.entries(checksums).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))).digest('hex');
const buildInfo = { format: 'websurf-build-info', version: 1, kind: 'package',
  commit, contentDigest, sourceDirty, packageVersion, physicsVersion: PHYSICS_VERSION };
const buildSource = 'export const BUILD_INFO = Object.freeze(' + JSON.stringify(buildInfo, null, 2) + ');\n';
await writeFile('dist/build-info.mjs', buildSource);
checksums['build-info.mjs'] = createHash('sha256').update(buildSource).digest('hex');
await writeFile('dist/build-manifest.json', JSON.stringify({ name: 'WebSurf FOREGROUND-COHERENCE-012',
  commit, sourceTree, sourceDirty, contentDigest, packageVersion, physicsVersion: PHYSICS_VERSION,
  acceptedBaseline:'6aa5e558c07c9994f69af96a522671935afeaf0c',donor:{repository:'https://github.com/techrote/XenoField',revision:XENO_DONOR_REVISION,generation:'V4.4b',modified:false},
  disposition: 'Owner-authorized mainline mergedown; physical desktop-browser assessment pending',
  dependencies: { three: '0.170.0', runtimeNetwork: 'none' },renderers:['Three.js WebGL','WebSurf native WebGPU experimental'],files: checksums }, null, 2) + '\n');
console.log(`Built ${files.length} files from ${commit}${sourceDirty ? ' (working-tree changes included; inspect checksums)' : ''}. No CDN or build tool is needed at runtime.`);
