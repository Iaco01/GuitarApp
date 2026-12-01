import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveSong, getSong, listLibrary } from '../src/storage.js';
import { buildExport, parseExport, planImport, applyImport, filterLibrary } from '../src/libio.js';
import { createSheet, addChord, chordFromFrets, setSheetCapo, sheetLibraryMeta } from '../src/sheet.js';

function fakeStorage() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k) };
}

function threeChords(title = 'Giro in La') {
  let s = createSheet({ title, capo: 2 });
  s = addChord(s, chordFromFrets(['x', 0, 2, 2, 1, 0]));
  s = addChord(s, chordFromFrets([1, 3, 3, 2, 1, 1], { barre: { fret: 1, from: 0, to: 5 } }));
  s = addChord(s, chordFromFrets(['x', 3, 2, 0, 1, 0]));
  return s;
}

test('library entries of a sheet carry kind, chord count and capo', () => {
  const st = fakeStorage();
  saveSong(threeChords(), st);
  const [e] = listLibrary(st);
  assert.equal(e.kind, 'sheet');
  assert.equal(e.chordCount, 3);
  assert.equal(e.capo, 2);
  assert.equal(e.bars, 0);
  assert.deepEqual(sheetLibraryMeta(e), 'Scheda accordi · 3 accordi · capo 2°');
  assert.equal(sheetLibraryMeta({ kind: 'sheet', chordCount: 1, capo: 0 }), 'Scheda accordi · 1 accordo');
  assert.equal(sheetLibraryMeta({ kind: 'sheet', chordCount: 0, capo: 0 }), 'Scheda accordi · vuota');
});

test('the library index follows the chords of the sheet when it is saved again', () => {
  const st = fakeStorage();
  let s = saveSong(createSheet(), st);
  assert.equal(listLibrary(st)[0].chordCount, 0);
  s = saveSong(setSheetCapo(addChord(s, chordFromFrets([3, 2, 0, 0, 0, 3])), 5), st);
  const e = listLibrary(st)[0];
  assert.equal(e.chordCount, 1);
  assert.equal(e.capo, 5);
});

test('filterLibrary finds a sheet by its title', () => {
  const st = fakeStorage();
  saveSong(threeChords('Giro in La'), st);
  saveSong(createSheet({ title: 'Altra' }), st);
  const found = filterLibrary(listLibrary(st), 'giro');
  assert.equal(found.length, 1);
  assert.equal(found[0].title, 'Giro in La');
});

test('export, parse and import keep a sheet with three chords (and an empty one)', () => {
  const src = fakeStorage();
  const full = saveSong(threeChords(), src);
  const empty = saveSong(createSheet({ title: 'Vuota' }), src);
  const data = buildExport(src);
  const parsed = parseExport(JSON.stringify(data));
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.invalid.length, 0, JSON.stringify(parsed.invalid));
  assert.equal(parsed.songs.length, 2);
  const dst = fakeStorage();
  const plan = planImport(parsed, dst);
  assert.equal(plan.fresh.length, 2);
  const r = applyImport(plan, 'newer', parsed.settings, dst);
  assert.equal(r.added, 2);
  const back = getSong(full.id, dst);
  assert.equal(back.kind, 'sheet');
  assert.equal(back.sheet.chords.length, 3);
  assert.equal(back.sheet.capo, 2);
  assert.deepEqual(back.sheet.chords.map((c) => c.name), ['Am', 'F', 'C']);
  assert.deepEqual(back.sheet.chords[1].barre, { fret: 1, from: 0, to: 5 });
  assert.equal(getSong(empty.id, dst).sheet.chords.length, 0);
  assert.equal(listLibrary(dst).find((e) => e.id === full.id).chordCount, 3);
});

test('a damaged sheet in an export is repaired on import, never a crash', () => {
  const src = fakeStorage();
  saveSong(threeChords(), src);
  const data = buildExport(src);
  data.songs[0].sheet.capo = 40;
  data.songs[0].sheet.chords[0].frets = [0, 2];
  const parsed = parseExport(JSON.stringify(data));
  assert.equal(parsed.invalid.length, 0);
  assert.equal(parsed.songs[0].sheet.capo, 12);
  assert.equal(parsed.songs[0].sheet.chords[0].frets.length, 6);
});
