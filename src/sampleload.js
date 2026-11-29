// Loads a set of guitar samples (samples/<set>/index.json and the mp3 files) with the network, keeps the files in the Cache Storage so that
// they work offline after the first use, and decodes them on an audio context. The browser pieces (fetch, caches) are parameters, so that
// the logic runs in Node with fakes.

export const SAMPLE_CACHE_NAME = 'guitarapp-samples-v1';
export const SAMPLE_LOAD_PARALLEL = 6;

// Absolute base URL of the folder samples/ next to the page.
export function sampleBaseUrl(loc = globalThis.location) {
  try {
    return new URL('samples/', loc && loc.href ? loc.href : 'http://localhost/').href;
  } catch {
    return 'samples/';
  }
}

// One file: from the cache if it is there, else from the network (and then put in the cache). { bytes: ArrayBuffer, fromCache }.
export async function fetchCached(url, { fetchFn = globalThis.fetch, cacheStorage = globalThis.caches, cacheName = SAMPLE_CACHE_NAME } = {}) {
  let cache = null;
  try {
    if (cacheStorage) cache = await cacheStorage.open(cacheName);
  } catch { cache = null; }
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit && hit.ok) return { bytes: await hit.arrayBuffer(), fromCache: true };
    } catch { /* go to the network */ }
  }
  if (typeof fetchFn !== 'function') throw new Error('rete non disponibile');
  const res = await fetchFn(url);
  if (!res || !res.ok) throw new Error('download non riuscito (' + url + ')');
  if (cache) {
    try { await cache.put(url, res.clone()); } catch { /* quota or not allowed: it just will not be offline */ }
  }
  return { bytes: await res.arrayBuffer(), fromCache: false };
}

// decodeAudioData in both forms (promise and old callbacks).
export function decodeBytes(ctx, bytes) {
  return new Promise((resolve, reject) => {
    try {
      const p = ctx.decodeAudioData(bytes, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    } catch (err) {
      reject(err);
    }
  });
}

// Loads the set: { set, notes: [{ name, midi, buffer }], bytes, fromCache (all the files), ms }. `onProgress(done, total)` after each file.
export async function loadSampleSet(ctx, set, { base = sampleBaseUrl(), fetchFn, cacheStorage, cacheName, onProgress = null, parallel = SAMPLE_LOAD_PARALLEL, now = () => Date.now() } = {}) {
  const t0 = now();
  const opts = { fetchFn, cacheStorage, cacheName };
  if (fetchFn === undefined) delete opts.fetchFn;
  if (cacheStorage === undefined) delete opts.cacheStorage;
  if (cacheName === undefined) delete opts.cacheName;
  const idxUrl = `${base}${set}/index.json`;
  const idxRes = await fetchCached(idxUrl, opts);
  const index = JSON.parse(new TextDecoder().decode(idxRes.bytes));
  const list = index.notes || [];
  if (!list.length) throw new Error('indice vuoto: ' + set);
  const out = new Array(list.length);
  let done = 0;
  let bytes = idxRes.bytes.byteLength;
  let cached = idxRes.fromCache;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      const n = list[i];
      const r = await fetchCached(`${base}${set}/${n.file}`, opts);
      bytes += r.bytes.byteLength;
      if (!r.fromCache) cached = false;
      out[i] = { name: n.name, midi: n.midi, buffer: await decodeBytes(ctx, r.bytes) };
      done++;
      if (onProgress) onProgress(done, list.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, list.length) }, worker));
  return { set, notes: out.sort((a, b) => a.midi - b.midi), bytes, fromCache: cached, ms: now() - t0 };
}

// Approximate size in memory of a loaded set (decoded floats), for the report and the log.
export function setMemoryBytes(loaded) {
  let total = 0;
  for (const n of loaded.notes) total += n.buffer.length * n.buffer.numberOfChannels * 4;
  return total;
}
