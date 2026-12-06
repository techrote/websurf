import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve('dist');
const manifest = JSON.parse(await readFile(path.join(root, 'build-manifest.json'), 'utf8'));
assert.ok(manifest.files['vendor/three.module.js']);
assert.ok(manifest.files['evaluator.html']);
assert.ok(manifest.files['start-websurf.cmd']);
assert.ok(manifest.files['000PLAY.bat']);
assert.ok(manifest.files['docs/PR-MERGEDOWN-2026-12-06.md']);
assert.ok(manifest.files['build-info.mjs']);
for(const file of ['webgpu-world.mjs','xenofx-webgpu.mjs','xenofx-webgl.mjs','xenofx-profile.mjs','xenoscape-catalogue.mjs','xenoscape-expeditions.mjs','xenoscape-authoring.mjs','xenofx-noixtur.mjs','vendor/XENOFIELD-THIRD-PARTY-NOTICES.md','docs/xenoscape-001/OWNER-EVALUATION.md'])assert.ok(manifest.files[file],file+' is packaged');
assert.equal(manifest.donor?.revision,'e6bdf5e741a69976be81066329cecda4cd6e20f6');
assert.equal(manifest.donor?.modified,false);
const { BUILD_INFO } = await import(pathToFileURL(path.join(root, 'build-info.mjs')).href);
const payload = Object.entries(manifest.files).filter(([file]) => file !== 'build-info.mjs').sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
assert.equal(createHash('sha256').update(JSON.stringify(payload)).digest('hex'), manifest.contentDigest, 'package content identity');
assert.deepEqual(BUILD_INFO, { format: 'websurf-build-info', version: 1, kind: 'package',
  commit: manifest.commit, contentDigest: manifest.contentDigest, sourceDirty: manifest.sourceDirty,
  packageVersion: manifest.packageVersion, physicsVersion: manifest.physicsVersion });
for (const [file, expected] of Object.entries(manifest.files)) {
  const bytes = await readFile(path.join(root, file));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, file + ' checksum');
  if (/\.(?:html|mjs|css)$/.test(file) && !file.startsWith('tools/')) {
    const source = bytes.toString();
    for (const match of source.matchAll(/(?:from\s*|import\s*\()\s*['"](\.\.?\/[^'"]+)['"]/g)) {
      await readFile(path.resolve(root, path.dirname(file), match[1]));
    }
    assert.ok(!/(?:from\s*|import\s*\()\s*['"]https?:/.test(source), file + ' is local');
    assert.ok(!/<(?:script|iframe)\b[^>]*src=["']https?:/i.test(source), file + ' has no remote executable content');
  }
}
for (const [runtime, command, args] of [
  ['Node', process.execPath, ['dist/tools/serve.mjs']],
  ['Python', 'python3', ['dist/tools/serve.py']]
]) {
  const server = spawn(command, args, {env: {...process.env, HOST: '127.0.0.1', PORT: '0'}, stdio: ['ignore', 'pipe', 'pipe']});
  try {
    const [chunk] = await once(server.stdout, 'data');
    const origin = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(origin, runtime + ' startup URL');
    const [page, module, three] = await Promise.all(['/evaluator.html', '/game.mjs', '/vendor/three.module.js'].map(p => fetch(origin + p)));
    assert.equal(page.status, 200); assert.equal(module.status, 200); assert.equal(three.status, 200);
    assert.match(module.headers.get('content-type'), /javascript/);
    assert.equal(module.headers.get('cache-control'), 'no-store');
    assert.equal(createHash('sha256').update(Buffer.from(await three.arrayBuffer())).digest('hex'), manifest.files['vendor/three.module.js']);
    console.log(runtime + ' offline package server PASS');
  } finally { server.kill(); }
}
console.log(`Bundle PASS: ${Object.keys(manifest.files).length} checksummed files, local module imports, both portable servers`);
