/** Bounded, self-contained course links. Loading a link never writes browser storage. */
import {prepareCollectionCourse, COLLECTION_LIMITS} from './course-collection.mjs';
import {canonicalStringify} from './replay.mjs';

export const COURSE_LINK_LIMIT = 24_000;
const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', {fatal: true});
function base64url(bytes) {
  let binary = '';
  for (let start = 0; start < bytes.length; start += 8192) binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function unbase64url(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) throw Error('Course link has an invalid payload.');
  let binary;
  try { binary = atob(text.replaceAll('-', '+').replaceAll('_', '/')); } catch { throw Error('Course link has an invalid payload.'); }
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
async function collect(stream, limit) {
  const reader = stream.getReader(), chunks = []; let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw Error('Course link expands beyond the 750 KB course limit.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const result = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
  return result;
}

export async function encodeCoursePayload(document, {compress = true} = {}) {
  const {course} = prepareCollectionCourse(document), bytes = encoder.encode(canonicalStringify(course));
  let codec = 'u', packed = bytes;
  if (compress && typeof CompressionStream === 'function') {
    const compressed = await collect(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')), COLLECTION_LIMITS.courseBytes + 1024);
    if (compressed.length < bytes.length) { codec = 'g'; packed = compressed; }
  }
  const payload = 'ws2.' + codec + '.' + base64url(packed);
  if (payload.length > COURSE_LINK_LIMIT) throw Error('This course is too large for a share link. Export its JSON file instead.');
  return payload;
}

export async function decodeCoursePayload(payload) {
  if (typeof payload !== 'string' || payload.length > COURSE_LINK_LIMIT) throw Error('Course link exceeds the 24,000-character limit.');
  const match = /^ws2\.([ug])\.([A-Za-z0-9_-]+)$/.exec(payload);
  if (!match) throw Error('Unsupported course link format.');
  let bytes = unbase64url(match[2]);
  if (match[1] === 'g') {
    if (typeof DecompressionStream !== 'function') throw Error('This browser cannot open compressed course links. Ask for a course JSON file.');
    try { bytes = await collect(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')), COLLECTION_LIMITS.courseBytes); }
    catch (error) { throw Error('Could not decompress course link: ' + error.message); }
  }
  let document;
  try { document = JSON.parse(decoder.decode(bytes)); } catch { throw Error('Course link does not contain valid UTF-8 JSON.'); }
  return prepareCollectionCourse(document).course;
}

export async function makeCourseLink(document, base = globalThis.location?.href) {
  const url = new URL('index.html', base), payload = await encodeCoursePayload(document);
  // The fragment stays client-side and does not enter a static server's query log.
  url.hash = 'course=' + payload;
  if (url.href.length > COURSE_LINK_LIMIT + 512) throw Error('The resulting course link is too long. Export JSON instead.');
  return url.href;
}

export function coursePayloadFromLocation(location = globalThis.location) {
  if (!location) return null;
  const hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  return hash.get('course');
}
