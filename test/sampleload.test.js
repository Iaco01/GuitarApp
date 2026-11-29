import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchCached, loadSampleSet, sampleBaseUrl, setMemoryBytes, SAMPLE_CACHE_NAME } from '../src/sampleload.js';
import { fakeBuffer } from './fake-audio.mjs';

// a fake network (files by URL) and a fake Cache Storage
function world(files) {
  const store = new Map();
  const net = { calls: [], down: false };
  const mkRes = (body) => ({ ok: true, clone() { return mkRes(body); }, async arrayBuffer() { return new Uint8Array(body).buffer; } });
  const fetchFn = async (url) => {
    net.calls.push(url);
    if (net.down || !files[url]) return { ok: false };
    return mkRes(files[url]);
  };
  const cacheStorage = {
    names: [],
    async open(name) {
      cacheStorage.names.push(name);
      return {
        async match(url) { return store.has(url) ? mkRes(store.get(url)) : undefined; },
        async put(url, res) { store.set(url, new Uint8Array(await res.arrayBuffer())); },
      };
    },
  };
  return { fetchFn, cacheStorage, net, store };
}

const BASE = 'http://x.test/samples/';
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));
const FILES = {
  [BASE + 'guitar-a/index.json']: enc({ set: 'guitar-a', notes: [{ name: 'E2', midi: 40, file: 'E2.mp3' }, { name: 'A2', midi: 45, file: 'A2.mp3' }, { name: 'D3', midi: 50, file: 'D3.mp3' }] }),
  [BASE + 'guitar-a/E2.mp3']: new Uint8Array([1, 2, 3, 4]),
  [BASE + 'guitar-a/A2.mp3']: new Uint8Array([5, 6, 7]),
  [BASE + 'guitar-a/D3.mp3']: new Uint8Array([8, 9]),
};
const ctx = { decodeAudioData: (bytes, ok) => { const b = fakeBuffer(bytes.byteLength * 1000); if (ok) ok(b); return Promise.resolve(b); } };

test('base url is the folder samples/ next to the page', () => {
  assert.equal(sampleBaseUrl({ href: 'https://u.github.io/guitarapp/' }), 'https://u.github.io/guitarapp/samples/');
  assert.equal(sampleBaseUrl({ href: 'https://u.github.io/guitarapp/index.html?x=1#y' }), 'https://u.github.io/guitarapp/samples/');
});

test('first load: network, progress, files put in the cache; second load: all from the cache, no network', async () => {
  const w = world(FILES);
  const prog = [];
  const first = await loadSampleSet(ctx, 'guitar-a', { base: BASE, fetchFn: w.fetchFn, cacheStorage: w.cacheStorage, onProgress: (d, t) => prog.push([d, t]) });
  assert.deepEqual(first.notes.map((n) => n.midi), [40, 45, 50]);
  assert.equal(first.fromCache, false);
  assert.equal(w.net.calls.length, 4);
  assert.deepEqual(prog.map((p) => p[0]).sort(), [1, 2, 3]);
  assert.ok(prog.every((p) => p[1] === 3));
  assert.equal(w.store.size, 4);
  assert.equal(w.cacheStorage.names[0], SAMPLE_CACHE_NAME);
  w.net.down = true; // offline
  const second = await loadSampleSet(ctx, 'guitar-a', { base: BASE, fetchFn: w.fetchFn, cacheStorage: w.cacheStorage });
  assert.equal(second.fromCache, true);
  assert.equal(w.net.calls.length, 4, 'no new request');
  assert.equal(second.notes.length, 3);
  assert.equal(second.notes[0].buffer.length, 4000);
  assert.equal(setMemoryBytes(second), (4 + 3 + 2) * 1000 * 4);
});

test('offline and not cached: the load fails (the app then plays the synth); a file that fails fails the set', async () => {
  const w = world(FILES);
  w.net.down = true;
  await assert.rejects(() => loadSampleSet(ctx, 'guitar-a', { base: BASE, fetchFn: w.fetchFn, cacheStorage: w.cacheStorage }));
  const files = { ...FILES };
  delete files[BASE + 'guitar-a/D3.mp3'];
  const w3 = world(files);
  await assert.rejects(() => loadSampleSet(ctx, 'guitar-a', { base: BASE, fetchFn: w3.fetchFn, cacheStorage: w3.cacheStorage }), /download/);
});

test('without Cache Storage it still loads from the network; a cache that throws is ignored', async () => {
  const w = world(FILES);
  const r = await loadSampleSet(ctx, 'guitar-a', { base: BASE, fetchFn: w.fetchFn, cacheStorage: null });
  assert.equal(r.notes.length, 3);
  const bad = { open: async () => { throw new Error('denied'); } };
  const r2 = await fetchCached(BASE + 'guitar-a/E2.mp3', { fetchFn: w.fetchFn, cacheStorage: bad });
  assert.equal(r2.fromCache, false);
  assert.equal(r2.bytes.byteLength, 4);
});
