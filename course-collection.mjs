/** A bounded local collection of ordinary, editable WebSurf course documents. */
import {normalizeDocument, LIMITS} from './map-schema.mjs';
import {canonicalStringify, hashData} from './replay.mjs';

export const COLLECTION_FORMAT = 'websurf-course-collection';
export const COLLECTION_LIMITS = Object.freeze({courses: 64, bytes: 12_000_000, courseBytes: LIMITS.bytes});
export const COLLECTION_DATABASE = 'websurf-course-collection-v1';
const encoder = new TextEncoder();
const copy = value => structuredClone(value);
const validKey = key => typeof key === 'string' && /^course2-[a-f0-9]{16}$/.test(key);

export function prepareCollectionCourse(document) {
  const course = normalizeDocument(document), content = canonicalStringify(course), bytes = encoder.encode(content).length;
  if (bytes > COLLECTION_LIMITS.courseBytes) throw Error('Course exceeds the 750 KB portable size limit.');
  return {key: 'course2-' + hashData(content), course, bytes};
}

/** Validate the whole pack before opening a write transaction. */
export function parseCoursePack(input) {
  if (typeof input === 'string') {
    if (encoder.encode(input).length > COLLECTION_LIMITS.bytes + 100_000) throw Error('Collection file exceeds 12 MB.');
    try { input = JSON.parse(input); } catch { throw Error('The course file is not valid JSON.'); }
  }
  const documents = input?.format === COLLECTION_FORMAT
    ? (input.version === 1 && Array.isArray(input.courses) ? input.courses : null)
    : input?.stages ? [input] : null;
  if (!documents || !documents.length || documents.length > COLLECTION_LIMITS.courses) throw Error('Expected one course or a collection of 1–64 courses.');
  const prepared = documents.map((document, i) => {
    try { return prepareCollectionCourse(document); }
    catch (error) { throw Error('Course ' + (i + 1) + ': ' + error.message); }
  });
  if (prepared.reduce((sum, entry) => sum + entry.bytes, 0) > COLLECTION_LIMITS.bytes) throw Error('Collection exceeds its 12 MB budget.');
  return prepared;
}

function validateRecord(record) {
  if (!record || !validKey(record.key)) throw Error('A stored course has an invalid identity. Export your other courses before resetting browser storage.');
  const checked = prepareCollectionCourse(record.course);
  if (checked.key !== record.key || checked.bytes !== record.bytes) throw Error('A stored course failed its content check.');
  return {...checked, favorite: record.favorite === true, createdAt: String(record.createdAt || ''), updatedAt: String(record.updatedAt || '')};
}

function createCollection(backend, {persistent, warning = '', now = () => new Date().toISOString(), limits = COLLECTION_LIMITS} = {}) {
  let closed = false;
  const transact = (write, operation) => {
    if (closed) return Promise.reject(Error('Course collection is closed.'));
    return backend.transact(write, operation);
  };
  const savePrepared = prepared => transact(true, rows => {
    const byKey = new Map(rows.map(row => [row.key, row]));
    const stamp = now(), saved = []; let added = 0;
    for (const item of prepared) {
      const old = byKey.get(item.key);
      if (old && canonicalStringify(old.course) !== canonicalStringify(item.course)) throw Error('A course identity conflict was detected; the collection was not changed.');
      if (!old) added++;
      const record = {...item, favorite: old?.favorite === true, createdAt: old?.createdAt || stamp, updatedAt: old?.updatedAt || stamp};
      byKey.set(item.key, record); saved.push(copy(record));
    }
    const next = [...byKey.values()];
    if (next.length > limits.courses) throw Error('Collection is full. Export or remove a course before adding another.');
    if (next.reduce((sum, record) => sum + (Number.isFinite(record.bytes) ? record.bytes : limits.bytes), 0) > limits.bytes) throw Error('Collection storage budget reached. Export or remove courses first.');
    return {rows: next, value: {added, existing: prepared.length - added, saved}};
  });
  return Object.freeze({
    persistent, warning,
    async list() { return transact(false, rows => rows.map(validateRecord).sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.createdAt.localeCompare(a.createdAt) || a.course.name.localeCompare(b.course.name))); },
    async get(key) {
      if (!validKey(key)) throw Error('Invalid saved course key.');
      return transact(false, rows => { const row = rows.find(item => item.key === key); return row ? validateRecord(row) : null; });
    },
    async save(document) { const result = await savePrepared([prepareCollectionCourse(document)]); return {...result.saved[0], added: result.added === 1}; },
    async import(input) { return savePrepared(parseCoursePack(input)); },
    async favorite(key, value) {
      if (!validKey(key) || typeof value !== 'boolean') throw Error('Invalid favorite update.');
      return transact(true, rows => {
        const index = rows.findIndex(row => row.key === key); if (index < 0) throw Error('Saved course was not found.');
        rows[index] = {...validateRecord(rows[index]), favorite: value, updatedAt: now()};
        return {rows, value: copy(rows[index])};
      });
    },
    async remove(key) {
      if (!validKey(key)) throw Error('Invalid saved course key.');
      return transact(true, rows => ({rows: rows.filter(row => row.key !== key), value: rows.some(row => row.key === key)}));
    },
    async export(keys) {
      if (keys !== undefined && (!Array.isArray(keys) || keys.some(key => !validKey(key)))) throw Error('Invalid collection selection.');
      const selected = keys && new Set(keys);
      const records = await transact(false, rows => rows.filter(row => !selected || selected.has(row.key)).map(validateRecord));
      return JSON.stringify({format: COLLECTION_FORMAT, version: 1, exportedAt: now(), courses: records.map(row => row.course)}, null, 2);
    },
    close() { if (!closed) { closed = true; backend.close(); } },
  });
}

/** Explicit session-only fallback. There is no silent change of persistence after a failed write. */
export function createMemoryCourseCollection(options = {}) {
  let rows = [], chain = Promise.resolve();
  const backend = {
    transact(write, operation) {
      const pending = chain.then(() => {
        const result = operation(copy(rows));
        if (write) { rows = copy(result.rows); return copy(result.value); }
        return copy(result);
      });
      chain = pending.catch(() => {}); return pending;
    },
    close() {},
  };
  return createCollection(backend, {...options, persistent: false, warning: options.warning || 'Browser storage is unavailable. This collection lasts only for this page session; export courses to keep them.'});
}

function indexedBackend(database) {
  let disconnected = false;
  database.onversionchange = () => { disconnected = true; database.close(); };
  return {
    transact(write, operation) {
      return new Promise((resolve, reject) => {
        if (disconnected) { reject(Error('Course storage changed in another tab. Reload this page.')); return; }
        let transaction, value, failure;
        try { transaction = database.transaction('courses', write ? 'readwrite' : 'readonly'); }
        catch (error) { reject(error); return; }
        transaction.oncomplete = () => resolve(value);
        transaction.onabort = () => reject(failure || transaction.error || Error('Course save was interrupted; no collection changes were committed.'));
        transaction.onerror = () => { /* Abort owns rejection, including quota failures. */ };
        const objectStore = transaction.objectStore('courses'), request = objectStore.getAll();
        request.onsuccess = () => {
          try {
            const result = operation(request.result);
            if (write) {
              const nextKeys = new Set(result.rows.map(row => row.key));
              for (const row of request.result) if (!nextKeys.has(row.key)) objectStore.delete(row.key);
              for (const row of result.rows) objectStore.put(row);
              value = result.value;
            } else value = result;
          } catch (error) { failure = error; transaction.abort(); }
        };
      });
    },
    close() { disconnected = true; database.close(); },
  };
}

export async function openCourseCollection({indexedDB = globalThis.indexedDB, name = COLLECTION_DATABASE, fallback = true, ...options} = {}) {
  try {
    if (!indexedDB?.open) throw Error('IndexedDB is unavailable.');
    const database = await new Promise((resolve, reject) => {
      let request, settled = false;
      try { request = indexedDB.open(name, 1); } catch (error) { reject(error); return; }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('courses')) request.result.createObjectStore('courses', {keyPath: 'key'});
      };
      request.onerror = () => { settled = true; reject(request.error || Error('Course storage could not open.')); };
      request.onblocked = () => { settled = true; reject(Error('Another tab is blocking course storage. Close older WebSurf tabs and retry.')); };
      request.onsuccess = () => { if (settled) request.result.close(); else { settled = true; resolve(request.result); } };
    });
    return createCollection(indexedBackend(database), {...options, persistent: true});
  } catch (error) {
    if (!fallback) throw error;
    return createMemoryCourseCollection({...options, warning: error.message + ' This collection lasts only for this page session; export courses to keep them.'});
  }
}
