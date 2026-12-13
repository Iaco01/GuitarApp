import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSheet, emptyChord, toggleDot, toggleOpen, setBarre, clearBarre, chordShape, chordMidi, chordNames,
  presetChords, strumPlan, addChord, moveChord, duplicateChord, removeChord, chordFromFrets, chordSuggestions, setChordName, chordLabel,
} from '../src/sheet.js';
import { migrateSong, validateSong } from '../src/model.js';

const fromFrets = (s) => chordFromFrets(s.split(' ').map((t) => (t === 'x' ? 'x' : Number(t))));

test('emptyChord has six open strings and no fingers', () => {
  const c = emptyChord();
  assert.deepEqual(c.frets, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(c.fingers, [null, null, null, null, null, null]);
  assert.equal(c.barre, null);
  assert.equal(c.nameAuto, true);
  assert.ok(c.id);
});

test('toggleDot puts a finger, cycles 1-2-3-4, then frees the cell', () => {
  let c = toggleDot(emptyChord(), 1, 3);
  assert.equal(c.frets[1], 3);
  assert.equal(c.fingers[1], 1);
  const seen = [];
  for (let i = 0; i < 3; i++) { c = toggleDot(c, 1, 3); seen.push(c.fingers[1]); }
  assert.deepEqual(seen, [2, 3, 4]);
  c = toggleDot(c, 1, 3);
  assert.equal(c.frets[1], 0);
  assert.equal(c.fingers[1], null);
});

test('toggleDot does not mutate its input', () => {
  const c = emptyChord();
  const before = JSON.stringify(c);
  toggleDot(c, 2, 2);
  assert.equal(JSON.stringify(c), before);
});

test('one note per string: a second finger moves the first', () => {
  let c = toggleDot(emptyChord(), 2, 2);
  c = toggleDot(c, 2, 5);
  assert.equal(c.frets[2], 5);
  assert.equal(c.fingers.filter(Boolean).length, 1);
});

test('the first finger proposed follows the shape (C: 3 2 . 1 .)', () => {
  let c = fromFrets('x 0 0 0 0 0');
  c = toggleDot(c, 4, 1); // B string, fret 1
  c = toggleDot(c, 2, 2);
  c = toggleDot(c, 1, 3);
  assert.deepEqual(c.fingers, [null, 3, 2, null, 1, null]);
});

test('barre plus two dots gives the Am shape at the 5th fret (review point 2)', () => {
  let c = setBarre(emptyChord(), 5, 0, 5);
  assert.deepEqual(c.frets, [5, 5, 5, 5, 5, 5]);
  c = toggleDot(c, 1, 7);
  c = toggleDot(c, 2, 7);
  assert.deepEqual(c.frets, [5, 7, 7, 5, 5, 5]);
  assert.deepEqual(c.barre, { fret: 5, from: 0, to: 5 });
  assert.equal(c.fingers[0], 1);
  assert.equal(c.fingers[3], 1);
  assert.ok(c.fingers[1] > 1 && c.fingers[2] > 1);
});

test('setBarre keeps higher notes already on those strings; needs at least two strings', () => {
  let c = toggleDot(emptyChord(), 2, 7);
  c = setBarre(c, 5, 0, 5);
  assert.equal(c.frets[2], 7);
  assert.equal(c.frets[0], 5);
  const one = setBarre(emptyChord(), 3, 2, 2);
  assert.equal(one.barre, null);
  assert.deepEqual(one.frets, [0, 0, 0, 0, 0, 0]);
  // from > to is accepted in either order
  assert.deepEqual(setBarre(emptyChord(), 1, 5, 0).barre, { fret: 1, from: 0, to: 5 });
});

test('clearBarre frees the barre strings; tapping inside the barre removes it', () => {
  let c = setBarre(emptyChord(), 5, 0, 5);
  c = toggleDot(c, 1, 7);
  const cleared = clearBarre(c);
  assert.equal(cleared.barre, null);
  assert.deepEqual(cleared.frets, [0, 7, 0, 0, 0, 0]);
  const tapped = toggleDot(c, 3, 5);
  assert.equal(tapped.barre, null);
});

test('a note that makes the barre impossible drops it', () => {
  let c = setBarre(emptyChord(), 5, 0, 5);
  c = toggleOpen(c, 2); // mute a string inside the barre
  assert.equal(c.frets[2], 'x');
  assert.equal(c.barre, null);
});

test('toggleOpen alternates open and muted; a finger turns into a mute', () => {
  let c = toggleOpen(emptyChord(), 0);
  assert.equal(c.frets[0], 'x');
  c = toggleOpen(c, 0);
  assert.equal(c.frets[0], 0);
  c = toggleDot(c, 1, 3);
  c = toggleOpen(c, 1);
  assert.equal(c.frets[1], 'x');
  assert.equal(c.fingers[1], null);
});

test('chordNames: the chord that sounds and the name of the shape', () => {
  const am = fromFrets('x 0 2 2 1 0');
  assert.deepEqual(chordNames(am, 0), { shape: 'Am', sounds: 'Am' });
  assert.deepEqual(chordNames(am, 2), { shape: 'Am', sounds: 'Bm' });
});

test('chordNames: muted, single and odd chords never throw and never give "?" for two notes', () => {
  const muted = fromFrets('x x x x x x');
  assert.deepEqual(chordNames(muted, 0), { shape: '?', sounds: '?' });
  assert.deepEqual(chordNames(muted, 3), { shape: '?', sounds: '?' });
  const one = fromFrets('x 3 x x x x');
  assert.equal(chordNames(one, 0).shape, 'Nota C');
  assert.equal(chordNames(one, 2).sounds, 'Nota D');
  assert.deepEqual(chordMidi(one, 0), [48]);
  const odd = fromFrets('1 1 1 1 1 1');
  assert.equal(typeof chordNames(odd, 0).shape, 'string');
  assert.deepEqual(chordMidi(muted, 0), []);
  assert.notEqual(chordNames(fromFrets('x 0 x x x 1'), 0).shape, '?');
});

test('the auto name is stored and follows the edits; a typed name sticks', () => {
  let c = fromFrets('x 0 2 2 1 0');
  assert.equal(c.name, 'Am');
  c = toggleDot(c, 4, 2); // changes the chord
  assert.notEqual(c.name, 'Am');
  c = setChordName(c, 'La minore');
  assert.equal(c.nameAuto, false);
  c = toggleDot(c, 5, 3);
  assert.equal(c.name, 'La minore');
  c = setChordName(c, '');
  assert.equal(c.nameAuto, true);
});

test('chordLabel: the main name is the chord that sounds, the shape is secondary (round 19)', () => {
  const am = fromFrets('x 0 2 2 1 0');
  assert.deepEqual(chordLabel(am, 0), { name: 'Am', shape: null, interval: null });
  assert.deepEqual(chordLabel(am, 2), { name: 'Bm', shape: 'Am', interval: null });
  const typed = setChordName(am, 'Am7');
  assert.deepEqual(chordLabel(typed, 2), { name: 'Bm7', shape: 'Am7', interval: null });
  assert.deepEqual(chordLabel(typed, 0), { name: 'Am7', shape: null, interval: null });
  assert.deepEqual(chordLabel(setChordName(am, 'La minore'), 2), { name: 'La minore', shape: null, interval: null }); // not a chord name: stays as typed
  assert.equal(chordLabel(chordFromFrets(['x', 'x', 'x', 'x', 'x', 'x']), 0).name, '?');
  assert.equal(chordLabel(fromFrets('0 2 x x x x'), 0).interval, 'quinta giusta');
});

test('names with the capo: the shapes of the user screenshot, at capo 0, 2, 5, 9 and 12', () => {
  const rows = [
    ['0 3 2 0 1 0', { 0: ['C/E', null], 2: ['D/F#', 'C/E'], 5: ['F/A', 'C/E'], 9: ['A/C#', 'C/E'], 12: ['C/E', 'C/E'] }],
    ['0 0 2 0 1 0', { 0: ['Am7/E', null], 2: ['Bm7/F#', 'Am7/E'], 5: ['Dm7/A', 'Am7/E'], 9: ['F#m7/C#', 'Am7/E'], 12: ['Am7/E', 'Am7/E'] }],
    ['0 0 3 2 1 0', { 0: ['Fmaj7/E', null], 2: ['Gmaj7/F#', 'Fmaj7/E'], 5: ['Bbmaj7/A', 'Fmaj7/E'], 9: ['Dmaj7/C#', 'Fmaj7/E'], 12: ['Fmaj7/E', 'Fmaj7/E'] }],
    ['0 2 0 0 1 0', { 0: ['Cmaj9/E', null], 9: ['Amaj9/C#', 'Cmaj9/E'] }],
  ];
  for (const [frets, perCapo] of rows) {
    const c = fromFrets(frets);
    for (const [capo, [name, shape]] of Object.entries(perCapo)) {
      const lab = chordLabel(c, Number(capo));
      assert.equal(lab.name, name, `${frets} capo ${capo}`);
      assert.equal(lab.shape, Number(capo) === 12 ? null : shape, `${frets} capo ${capo} shape`);
    }
  }
});

test('chordMidi: G shape, capo 0 and 2', () => {
  const g = fromFrets('3 2 0 0 0 3');
  assert.deepEqual(chordMidi(g, 0), [43, 47, 50, 55, 59, 67]);
  assert.deepEqual(chordMidi(g, 2), [45, 49, 52, 57, 61, 69]);
});

test('chordShape feeds the diagram renderer', () => {
  const f = setBarre(emptyChord(), 1, 0, 5);
  const sh = chordShape(f);
  assert.equal(sh.baseFret, 1);
  assert.deepEqual(sh.barres, [{ fret: 1, from: 0, to: 5 }]);
  assert.equal(sh.frets.length, 6);
  assert.equal(chordShape(fromFrets('5 7 7 5 5 5')).baseFret, 5);
  assert.deepEqual(chordShape(emptyChord()).barres, []);
});

test('presetChords: F has a barre on the first fret; unknown names give []', () => {
  const list = presetChords('F');
  assert.ok(list.length >= 1);
  assert.ok(list.some((p) => p.chord.barre && p.chord.barre.fret === 1));
  assert.ok(list.every((p) => p.name === 'F' && p.chord.frets.length === 6 && p.chord.id));
  assert.ok(presetChords('f').length >= 1, 'case-insensitive root');
  assert.ok(presetChords('am').length >= 1 && presetChords('am')[0].name === 'Am');
  assert.deepEqual(presetChords('Zzz'), []);
  assert.deepEqual(presetChords(''), []);
  // alternative positions come too
  assert.ok(presetChords('Am').length >= 2);
  // every shape carries fingers when the db has them
  assert.ok(presetChords('Am')[0].chord.fingers.some(Boolean));
});

test('presetChords of a shape sounds like the name (round trip through the recogniser)', () => {
  for (const q of ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'F', 'C7', 'G7', 'Bm']) {
    const first = presetChords(q)[0];
    assert.equal(chordNames(first.chord, 0).shape, q, q);
  }
});

test('chordSuggestions: common chords for an empty query, prefixes otherwise', () => {
  const none = chordSuggestions('');
  assert.ok(none.includes('Am') && none.includes('G') && none.length <= 16);
  const a = chordSuggestions('a');
  assert.ok(a.every((n) => n[0] === 'A') && a.includes('Am') && a.includes('A7'));
  assert.ok(chordSuggestions('f#').every((n) => n.startsWith('F#')));
  assert.deepEqual(chordSuggestions('zz'), []);
});

test('strumPlan: six notes, low to high, together (12-25 ms in all)', () => {
  const plan = strumPlan(chordMidi(fromFrets('3 2 0 0 0 3'), 0));
  assert.equal(plan.length, 6);
  for (let i = 1; i < 6; i++) assert.ok(plan[i].hz > plan[i - 1].hz);
  const spread = plan[5].startSec - plan[0].startSec;
  assert.ok(spread >= 0.012 - 1e-9 && spread <= 0.025 + 1e-9);
  plan.forEach((n, i) => {
    assert.ok(i === 0 || n.startSec > plan[i - 1].startSec);
    assert.ok(n.endSec > n.startSec);
    assert.ok(n.vel <= 0.8 && n.vel > 0.6);
    assert.equal(n.string, i);
  });
  assert.ok(Math.abs(plan[0].hz - 98) < 0.1);
  const one = strumPlan([{ string: 3, midi: 55 }], { durSec: 1.2 });
  assert.equal(one.length, 1);
  assert.equal(one[0].string, 3);
  assert.ok(Math.abs(one[0].endSec - 1.2) < 1e-9);
  assert.deepEqual(strumPlan([]), []);
});

test('sheet operations: add, move, duplicate, remove keep ids unique and do not mutate', () => {
  let song = createSheet({ title: 'Prova' });
  const a = fromFrets('x 0 2 2 1 0');
  const b = fromFrets('x 3 2 0 1 0');
  const c = fromFrets('3 2 0 0 0 3');
  song = addChord(song, a);
  song = addChord(song, b);
  song = addChord(song, c);
  assert.deepEqual(song.sheet.chords.map((x) => x.name), ['Am', 'C', 'G']);
  const moved = moveChord(song, 0, 2);
  assert.deepEqual(moved.sheet.chords.map((x) => x.name), ['C', 'G', 'Am']);
  assert.deepEqual(song.sheet.chords.map((x) => x.name), ['Am', 'C', 'G']);
  assert.deepEqual(moveChord(song, 1, 1).sheet.chords.map((x) => x.name), ['Am', 'C', 'G']);
  assert.deepEqual(moveChord(song, 5, 0).sheet.chords.map((x) => x.name), ['Am', 'C', 'G']);
  const dup = duplicateChord(song, 1);
  assert.deepEqual(dup.sheet.chords.map((x) => x.name), ['Am', 'C', 'C', 'G']);
  assert.equal(new Set(dup.sheet.chords.map((x) => x.id)).size, 4);
  const ins = addChord(song, fromFrets('0 2 2 1 0 0'), 1);
  assert.deepEqual(ins.sheet.chords.map((x) => x.name), ['Am', 'E', 'C', 'G']);
  // adding the same object twice still gives distinct ids
  const twice = addChord(addChord(createSheet(), a), a);
  assert.equal(new Set(twice.sheet.chords.map((x) => x.id)).size, 2);
  const rem = removeChord(song, 1);
  assert.deepEqual(rem.sheet.chords.map((x) => x.name), ['Am', 'G']);
  assert.equal(song.sheet.chords.length, 3);
});

test('createSheet and the song model', () => {
  const s = createSheet();
  assert.equal(s.kind, 'sheet');
  assert.equal(s.title, 'Nuova scheda');
  assert.equal(s.sheet.capo, 0);
  assert.deepEqual(s.sheet.chords, []);
  assert.deepEqual(s.sheet.tuning, [40, 45, 50, 55, 59, 64]);
  assert.equal(createSheet({ capo: 3 }).sheet.capo, 3);
  assert.equal(validateSong(s).ok, true);
  const m = migrateSong(addChord(s, fromFrets('x 0 2 2 1 0')));
  assert.equal(m.kind, 'sheet');
  assert.equal(m.sheet.chords.length, 1);
  assert.equal(validateSong(m).ok, true);
  // a broken sheet is rejected, a half written one is repaired
  assert.equal(validateSong({ ...s, sheet: { capo: 20, chords: [] } }).ok, false);
  assert.equal(validateSong({ ...s, sheet: null }).ok, false);
  const fixed = migrateSong({ ...s, sheet: { chords: [{ frets: [0, 2] }] } });
  assert.equal(fixed.sheet.chords[0].frets.length, 6);
  assert.equal(fixed.sheet.capo, 0);
  assert.equal(validateSong(fixed).ok, true);
});

test('fingers follow the shape while it grows, unless the player chose a number', () => {
  let c = emptyChord();
  c = toggleDot(c, 1, 3); // A3 first
  c = toggleDot(c, 2, 2);
  c = toggleDot(c, 4, 1);
  assert.deepEqual(c.fingers, [null, 3, 2, null, 1, null]);
  c = toggleDot(c, 4, 1); // the player cycles the number of the B string: 1 -> 2
  assert.equal(c.fingers[4], 2);
  c = toggleDot(c, 5, 3); // a new dot does not renumber the others any more
  assert.equal(c.fingers[1], 3);
  assert.equal(c.fingers[4], 2);
  // a ready chord keeps its own fingers
  const am = presetChords('Am')[0].chord;
  const before = am.fingers.slice();
  const more = toggleDot(am, 0, 3);
  assert.deepEqual(more.fingers.slice(1), before.slice(1));
});

test('legacy sheets: chords saved with absolute frets are converted once (round 19)', () => {
  const mk = (capo, frets, extra = {}) => ({ capo, chords: [{ id: 'a', name: '', nameAuto: true, frets, fingers: [null, null, null, null, null, null], barre: null }], ...extra });
  const conv = (sh) => migrateSong({ ...createSheet(), sheet: sh }).sheet;
  // capo 9: open strings with fingers at 10-12 cannot be a hand position: absolute
  assert.deepEqual(conv(mk(9, [0, 0, 11, 0, 10, 0])).chords[0].frets, [0, 0, 2, 0, 1, 0]);
  // a barre high up, no open string, at the 8th fret or beyond
  assert.deepEqual(conv(mk(9, ['x', 10, 12, 12, 12, 10])).chords[0].frets, ['x', 1, 3, 3, 3, 1]);
  // relative shapes stay as they are
  assert.deepEqual(conv(mk(9, [0, 3, 2, 0, 1, 0])).chords[0].frets, [0, 3, 2, 0, 1, 0]);
  assert.deepEqual(conv(mk(2, ['x', 0, 2, 2, 2, 0])).chords[0].frets, ['x', 0, 2, 2, 2, 0]); // A shape at capo 2: min 2, not above the capo
  assert.deepEqual(conv(mk(0, [0, 2, 2, 1, 0, 0])).chords[0].frets, [0, 2, 2, 1, 0, 0]);
  assert.deepEqual(conv(mk(2, ['x', 0, 3, 3, 3, 0])).chords[0].frets, ['x', 0, 3, 3, 3, 0]); // low capos are never converted
  // once flagged, a chord is not converted again
  const done = conv(mk(9, [0, 0, 11, 0, 10, 0]));
  assert.equal(done.fretBase, 'capo');
  assert.deepEqual(migrateSong({ ...createSheet(), sheet: done }).sheet.chords[0].frets, [0, 0, 2, 0, 1, 0]);
  assert.deepEqual(conv(mk(9, [0, 0, 11, 0, 10, 0], { fretBase: 'capo' })).chords[0].frets, [0, 0, 11, 0, 10, 0]);
  // a barre moves with its chord
  const b = conv({ ...mk(9, ['x', 10, 12, 12, 12, 10]), chords: [{ ...mk(9, ['x', 10, 12, 12, 12, 10]).chords[0], barre: { fret: 10, from: 1, to: 5 } }] }).chords[0];
  assert.equal(b.barre.fret, 1);
  assert.equal(createSheet().sheet.fretBase, 'capo');
});

// ---- round 21: parts ----
import {
  addPart, renamePart, removePart, movePart, duplicatePart, moveChordToPart, copyChordToPart, partOfChord, sheetParts, addChordWithId,
} from '../src/sheet.js';

const named = (n) => chordFromFrets([0, 0, 0, 0, 0, 0], { name: n });
function partsInvariant(song) {
  const { chords, parts } = song.sheet;
  assert.ok(parts.length >= 1);
  const ids = parts.flatMap((p) => p.chordIds);
  assert.equal(ids.length, new Set(ids).size, 'a chord in two parts');
  assert.deepEqual(ids, chords.map((c) => c.id), 'flat order differs from the parts');
  assert.equal(new Set(parts.map((p) => p.id)).size, parts.length);
  assert.equal(new Set(chords.map((c) => c.id)).size, chords.length);
}

test('migration: an old sheet gets one unnamed part with all its chords in order', () => {
  const old = createSheet();
  delete old.sheet.parts;
  old.sheet.chords = ['A', 'B', 'C'].map((n) => ({ ...named(n), id: 'id-' + n }));
  const m = migrateSong(old);
  assert.equal(m.sheet.parts.length, 1);
  assert.equal(m.sheet.parts[0].name, '');
  assert.deepEqual(m.sheet.parts[0].chordIds, ['id-A', 'id-B', 'id-C']);
  assert.equal(validateSong(m).ok, true);
  assert.equal(sheetParts(old).length, 1); // the helper also reads a sheet that was never migrated
});

test('migration repairs broken parts: unknown ids dropped, duplicates removed, orphans go to the last part', () => {
  const s = createSheet();
  s.sheet.chords = ['A', 'B', 'C'].map((n) => ({ ...named(n), id: 'id-' + n }));
  s.sheet.parts = [{ id: 'p1', name: ' Strofa ', chordIds: ['id-B', 'zzz', 'id-B'] }, { id: 'p1', name: 5, chordIds: ['id-A'] }];
  const m = migrateSong(s);
  partsInvariant(m);
  assert.equal(m.sheet.parts[0].name, 'Strofa');
  assert.equal(m.sheet.parts.length, 2);
  assert.deepEqual(m.sheet.chords.map((c) => c.id), ['id-B', 'id-A', 'id-C']);
  assert.equal(partOfChord(m, 'id-C').id, m.sheet.parts[1].id);
});

test('addPart / renamePart / movePart / removePart / duplicatePart', () => {
  let s = addChord(createSheet(), named('Am'));
  const first = sheetParts(s)[0].id;
  let r = addPart(s, 'Ritornello');
  s = r.song;
  partsInvariant(s);
  assert.equal(s.sheet.parts.length, 2);
  assert.equal(s.sheet.parts[1].id, r.partId);
  s = addChordWithId(s, named('C'), { partId: r.partId }).song;
  s = addChordWithId(s, named('G'), { partId: r.partId }).song;
  partsInvariant(s);
  assert.deepEqual(s.sheet.chords.map((c) => c.name), ['Am', 'C', 'G']);
  s = renamePart(s, first, '  Strofa  ');
  assert.equal(s.sheet.parts[0].name, 'Strofa');
  s = movePart(s, 1, 0);
  assert.deepEqual(s.sheet.chords.map((c) => c.name), ['C', 'G', 'Am']);
  partsInvariant(s);
  const d = duplicatePart(s, r.partId);
  assert.equal(d.song.sheet.parts.length, 3);
  assert.equal(d.song.sheet.parts[1].id, d.partId);
  assert.deepEqual(d.song.sheet.chords.map((c) => c.name), ['C', 'G', 'C', 'G', 'Am']);
  partsInvariant(d.song);
  const ids = d.song.sheet.chords.map((c) => c.id);
  assert.equal(new Set(ids).size, 5);
  const gone = removePart(d.song, r.partId);
  assert.deepEqual(gone.sheet.chords.map((c) => c.name), ['C', 'G', 'Am']);
  partsInvariant(gone);
});

test('removing the only part empties it and keeps one part', () => {
  let s = addChord(createSheet(), named('Am'));
  s = removePart(s, sheetParts(s)[0].id);
  assert.equal(s.sheet.chords.length, 0);
  assert.equal(s.sheet.parts.length, 1);
  assert.equal(s.sheet.parts[0].name, '');
});

test('moveChordToPart / copyChordToPart / addChord with partId and index', () => {
  let s = createSheet();
  for (const n of ['Am', 'F']) s = addChord(s, named(n));
  const r = addPart(s, 'Ritornello');
  s = r.song;
  s = addChord(s, named('C'), { partId: r.partId });
  const am = s.sheet.chords[0].id;
  const moved = moveChordToPart(s, am, r.partId, 0);
  partsInvariant(moved);
  assert.deepEqual(moved.sheet.chords.map((c) => c.name), ['F', 'Am', 'C']);
  assert.equal(partOfChord(moved, am).id, r.partId);
  const copied = copyChordToPart(s, am, r.partId);
  partsInvariant(copied);
  assert.deepEqual(copied.sheet.chords.map((c) => c.name), ['Am', 'F', 'C', 'Am']);
  assert.equal(new Set(copied.sheet.chords.map((c) => c.id)).size, 4);
  assert.deepEqual(addChord(s, named('G'), { partId: sheetParts(s)[0].id, index: 1 }).sheet.chords.map((c) => c.name), ['Am', 'G', 'F', 'C']);
  assert.equal(moveChordToPart(s, 'nope', r.partId), s);
  assert.equal(moveChordToPart(s, am, 'nope'), s);
});

test('old operations keep parts consistent (index based)', () => {
  let s = createSheet();
  for (const n of ['A', 'B', 'C']) s = addChord(s, named(n));
  s = duplicateChord(s, 1);
  partsInvariant(s);
  s = moveChord(s, 0, 2);
  partsInvariant(s);
  s = removeChord(s, 0);
  partsInvariant(s);
  assert.equal(s.sheet.chords.length, 3);
});

test('property: 200 random operations never orphan or duplicate a chord (fixed seed)', () => {
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  let s = createSheet();
  for (let i = 0; i < 200; i++) {
    const parts = sheetParts(s);
    const chords = s.sheet.chords;
    const part = parts[rnd(parts.length)];
    const chord = chords.length ? chords[rnd(chords.length)] : null;
    switch (rnd(11)) {
      case 0: s = addPart(s, 'P' + i).song; break;
      case 1: s = addChord(s, named('X' + i), { partId: part.id, index: rnd(part.chordIds.length + 1) }); break;
      case 2: if (chord) s = moveChordToPart(s, chord.id, part.id, rnd(part.chordIds.length + 1)); break;
      case 3: if (chord) s = copyChordToPart(s, chord.id, part.id); break;
      case 4: s = removePart(s, part.id); break;
      case 5: s = duplicatePart(s, part.id).song; break;
      case 6: s = movePart(s, rnd(parts.length), rnd(parts.length)); break;
      case 7: if (chords.length) s = removeChord(s, rnd(chords.length)); break;
      case 8: if (chords.length) s = moveChord(s, rnd(chords.length), rnd(chords.length)); break;
      case 9: if (chords.length) s = duplicateChord(s, rnd(chords.length)); break;
      default: s = renamePart(s, part.id, 'N' + i);
    }
    partsInvariant(s);
  }
  partsInvariant(migrateSong(JSON.parse(JSON.stringify(s))));
});
