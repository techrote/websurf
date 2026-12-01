import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';
import path from 'node:path';

const pages = (await readdir('.')).filter(file => file.endsWith('.html'));
const modules = (await readdir('.')).filter(file => file.endsWith('.mjs') && !file.endsWith('.test.mjs'));
for (const file of [...pages, ...modules]) {
  const source = await readFile(file, 'utf8');
  for (const match of source.matchAll(/(?:from\s*|import\s*\()\s*['"]([^'"]+)['"]/g)) {
    const spec = match[1];
    assert.ok(!/^https?:/.test(spec), file + ' must not import a remote runtime dependency');
    if (spec.startsWith('./')) await readFile(path.resolve(path.dirname(file), spec));
  }
  for (const match of source.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)=["']([^"']+)["']/g)) {
    const spec = match[1];
    if (!/^(?:https?:|data:|#)/.test(spec)) await readFile(path.resolve(path.dirname(file), spec));
  }
  assert.ok(!/document\.write\(/.test(source), file + ' avoids document replacement');
}
for (const file of modules.filter(file => !['game.mjs', 'workshop.mjs', 'lab.mjs', 'evaluator.mjs', 'replay-theatre.mjs', 'collection.mjs'].includes(file))) await import('./' + file);
console.log('Local application module graph PASS: ' + pages.length + ' pages, ' + modules.length + ' modules; no CDN imports');
