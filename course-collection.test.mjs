import test from 'node:test';
import assert from 'node:assert/strict';
import {getCourse} from './courses.mjs';
import {normalizeDocument} from './map-schema.mjs';
import {prepareCollectionCourse, parseCoursePack, createMemoryCourseCollection, openCourseCollection, COLLECTION_FORMAT} from './course-collection.mjs';
import {encodeCoursePayload, decodeCoursePayload, makeCourseLink, coursePayloadFromLocation, COURSE_LINK_LIMIT} from './course-sharing.mjs';

test('collection saves normal courses, deduplicates canonical content, and returns isolated copies', async () => {
  const collection = createMemoryCourseCollection(), document = getCourse(0);
  const first = await collection.save(document); assert.equal(first.added, true);
  document.name = 'Changed outside'; first.course.stages[0][0] += 100;
  const stored = await collection.get(first.key); assert.equal(stored.course.name, getCourse(0).name);
  assert.equal(stored.course.stages[0][0], getCourse(0).stages[0][0]);
  assert.equal((await collection.save(getCourse(0))).added, false); assert.equal((await collection.list()).length, 1);
  const reordered = Object.fromEntries(Object.entries(getCourse(0)).reverse());
  assert.equal(prepareCollectionCourse(reordered).key, first.key);
  await collection.favorite(first.key, true); assert.equal((await collection.list())[0].favorite, true);
  assert.equal(await collection.remove(first.key), true); assert.equal(await collection.get(first.key), null);
});

test('invalid batch and exhausted budget leave the existing collection intact', async () => {
  const collection = createMemoryCourseCollection({limits: {courses: 2, bytes: 1_000_000}, now: () => '2026-12-01T00:00:00Z'});
  await collection.save(getCourse(0)); const before = await collection.export();
  const invalid = getCourse(2); invalid.stages[0][7] = [999];
  await assert.rejects(collection.import({format: COLLECTION_FORMAT, version: 1, courses: [getCourse(1), invalid]}), /Course 2/);
  assert.equal(await collection.export(), before);
  await assert.rejects(collection.import({format: COLLECTION_FORMAT, version: 1, courses: [getCourse(1), getCourse(2)]}), /full/);
  assert.equal((await collection.list()).length, 1);
  await collection.save(getCourse(1)); assert.equal((await collection.list()).length, 2);
});

test('concurrent writes cannot exceed a collection budget or lose earlier updates', async () => {
  const collection = createMemoryCourseCollection({limits: {courses: 2, bytes: 1_000_000}});
  const outcomes = await Promise.allSettled([0, 1, 2].map(i => collection.save(getCourse(i))));
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 2);
  assert.equal((await collection.list()).length, 2);
});

test('course packs are portable and missing browser storage is clearly session-only', async () => {
  const source = createMemoryCourseCollection(); await source.save(getCourse(0)); await source.save(getCourse(9));
  const exported = await source.export(), target = await openCourseCollection({indexedDB: null});
  assert.equal(target.persistent, false); assert.match(target.warning, /session/);
  assert.equal((await target.import(exported)).added, 2);
  assert.equal((await target.import(exported)).added, 0);
  assert.deepEqual((await target.list()).map(row => row.key).sort(), (await source.list()).map(row => row.key).sort());
  assert.throws(() => parseCoursePack('nope'), /valid JSON/);
  await assert.rejects(openCourseCollection({indexedDB: null, fallback: false}), /unavailable/);
  target.close(); await assert.rejects(target.list(), /closed/);
});

test('portable byte limits count UTF-8 bytes rather than JavaScript characters', () => {
  const document = getCourse(0); document.notes = '🌊'.repeat(200_000);
  assert.throws(() => prepareCollectionCourse(document), /750 KB/);
});

test('compressed and plain course links roundtrip exactly through ordinary schema', async () => {
  const document = getCourse(9); document.name = 'Glass River 🌊';
  for (const compress of [false, true]) {
    const payload = await encodeCoursePayload(document, {compress});
    assert.ok(payload.length <= COURSE_LINK_LIMIT);
    assert.deepEqual(await decodeCoursePayload(payload), normalizeDocument(document));
  }
  const href = await makeCourseLink(document, 'https://example.test/websurf/course-collection.html?ignored=1');
  const url = new URL(href); assert.equal(url.pathname, '/websurf/index.html'); assert.equal(url.search, '');
  assert.deepEqual(await decodeCoursePayload(coursePayloadFromLocation(url)), normalizeDocument(document));
});

test('invalid and oversized links reject before altering any saved data', async () => {
  for (const payload of ['ws2.x.abc', 'ws2.u.a', 'ws2.g.YWJj', 'x'.repeat(COURSE_LINK_LIMIT + 1)]) await assert.rejects(decodeCoursePayload(payload));
  const expanded = new TextEncoder().encode(' '.repeat(800_000));
  const gzip = new Uint8Array(await new Response(new Blob([expanded]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  const payload = 'ws2.g.' + Buffer.from(gzip).toString('base64url');
  await assert.rejects(decodeCoursePayload(payload), /750 KB/);
});
