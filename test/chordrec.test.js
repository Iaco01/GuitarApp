import test from 'node:test';
import assert from 'node:assert/strict';
import { identifyChord, analyzeTabMeasure, tabRecognizedVoices, tabStrokeCounts, strumDirection } from '../src/chordrec.js';
import { parseTabText, TAB_STANDARD_MIDI } from '../src/tab.js';
import { tabSystem, measures } from './fixtures/tab-fixtures.mjs';

// "x32010" (from the low E string) -> MIDI notes in standard tuning
const volist = (frets, tuning = TAB_STANDARD_MIDI) => frets.map((f, i) => (f === 'x' ? null : tuning[i] + f)).filter((m) => m !== null);
const name = (frets) => (identifyChord(volist(frets)) || {}).name;

test('open chords are named', () => {
  assert.equal(name(['x', 3, 2, 0, 1, 0]), 'C');
  assert.equal(name(['x', 0, 2, 2, 1, 0]), 'Am');
  assert.equal(name([0, 2, 2, 1, 0, 0]), 'E');
  assert.equal(name([3, 2, 0, 0, 0, 3]), 'G');
  assert.equal(name(['x', 'x', 0, 2, 3, 2]), 'D');
  assert.equal(name([0, 2, 2, 0, 0, 0]), 'Em');
  assert.equal(name([0, 2, 0, 1, 0, 0]), 'E7');
  assert.equal(name(['x', 0, 2, 0, 2, 0]), 'A7');
  assert.equal(name([0, 2, 2, 0, 3, 0]), 'Em7');
});

test('barre shapes (E and A form) high on the neck', () => {
  assert.equal(name([1, 3, 3, 2, 1, 1]), 'F');
  assert.equal(name([2, 4, 4, 2, 2, 2]), 'F#m');
  assert.equal(name([9, 11, 11, 9, 9, 9]), 'C#m');
  assert.equal(name(['x', 1, 3, 3, 3, 1]), 'Bb');
  assert.equal(name(['x', 2, 4, 4, 4, 2]), 'B');
  assert.equal(name(['x', 2, 4, 4, 3, 2]), 'Bm');
  assert.equal(name([5, 7, 7, 6, 5, 5]), 'A');
  assert.equal(name([7, 9, 9, 7, 7, 7]), 'Bm');
  assert.equal(name(['x', 4, 6, 6, 5, 4]), 'C#m');
});

test('power chords, sus, add9, 6, dim, aug and 7th chords', () => {
  assert.equal(name([5, 7, 7, 'x', 'x', 'x']), 'A5');
  assert.equal(name([3, 5, 5, 'x', 'x', 'x']), 'G5');
  assert.equal(name(['x', 'x', 0, 2, 3, 3]), 'Dsus4');
  assert.equal(name(['x', 0, 2, 2, 0, 0]), 'Asus2');
  assert.equal(name(['x', 3, 2, 0, 3, 0]), 'Cadd9');
  assert.equal(name(['x', 0, 2, 2, 2, 2]), 'A6');
  assert.equal(name(['x', 2, 3, 4, 3, 'x']), 'Bdim');
  assert.equal(name(['x', 3, 2, 1, 1, 0]), 'Caug');
  assert.equal(name([3, 2, 0, 0, 0, 1]), 'G7');
  assert.equal(name(['x', 3, 2, 0, 0, 0]), 'Cmaj7');
  assert.equal(name(['x', 'x', 0, 2, 3, 1]), 'Dm');
  assert.equal(name(['x', 'x', 0, 2, 1, 1]), 'Dm7');
});

test('slash chords keep the lowest note', () => {
  assert.equal(name([0, 3, 2, 0, 1, 0]), 'C/E');
  assert.equal(name([2, 0, 0, 2, 3, 2]), 'D/F#');
  assert.equal(name(['x', 2, 0, 0, 0, 3]), 'G/B');
  assert.equal(name([3, 'x', 0, 0, 0, 3]), 'G');
});

test('one note is not a chord; a cluster that no quality explains is named approximately (round 19)', () => {
  assert.equal(identifyChord([40]), null);
  assert.ok(identifyChord([40, 41, 42, 43]).approx);
  assert.ok(identifyChord([48, 49, 50]).approx);
  assert.equal(strumDirection(0, 4), 'D');
  assert.equal(strumDirection(0.125, 4), 'U');
  assert.equal(strumDirection(0.25, 4), 'D');
});

// ---- on tab text (invented) ----
const AM = ['0---0---0---', '1---1---1---', '2---2---2---', '2---2---2---', '0---0---0---', '------------'];
const SONG = (rows, chords) => parseTabText(['Invented TAB by Nobody', 'Standard Tuning (EADGBe)', '', '[Verse]', ...tabSystem(measures(rows), chords)].join('\n'));

test('columns with 3+ notes are chords: strokes of the same voice make one chord, the written name wins', () => {
  const s = SONG([AM], [{ name: 'Am', at: 1 }]);
  const m = s.tab.parts[0].sections[0].measures[0];
  const a = analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 });
  assert.equal(a.items.length, 3);
  assert.ok(a.items.every((it) => it.kind === 'chord' && it.chord.name === 'Am' && it.chord.written));
  assert.equal(a.runs.length, 1);
  assert.deepEqual(a.items.map((i) => i.first), [true, false, false]);
  assert.equal(a.runs[0].strokes.length, 3);
  assert.deepEqual(a.runs[0].frets, ['x', 0, 2, 2, 1, 0]);
});

test('without a written name the chord is identified from the pitch classes and marked as recognized', () => {
  const s = SONG([AM, ['3---3---', '0---0---', '0---0---', '0---0---', '2---2---', '3---3---'].map((r) => r.padEnd(12, '-'))], []);
  const ms = s.tab.parts[0].sections[0].measures;
  const names = ms.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }).runs.map((r) => r.name + (r.recognized ? '*' : '')));
  assert.deepEqual(names, [['Am*'], ['G*']]);
  assert.deepEqual(tabRecognizedVoices(s).map((v) => v.name), ['Am', 'G']);
  assert.deepEqual(tabStrokeCounts(s), { Am: 3, G: 2 });
  const v = tabRecognizedVoices(s)[0];
  assert.ok(v.shape && v.shape.frets.join() === 'x,0,2,2,1,0' && v.recognized);
});

test('two notes together are a dyad, a single note a note, three muted strings a dead strum; a new voice starts a new chord', () => {
  const rows = ['--3---1---------', '--3---1---------', '--0---2---------', '--0---2---------', '--2---3---------', '--3---x---------'];
  const s = SONG([rows.map((r, i) => (i < 5 ? r : r))], []);
  const m = s.tab.parts[0].sections[0].measures[0];
  const a = analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 });
  assert.equal(a.items[0].kind, 'chord');
  assert.equal(a.items[1].kind, 'chord');
  assert.equal(a.runs.length, 2);
  const d = SONG([['--3---------', '--3---------', '------------', '------------', '------------', '------------'].map((r) => r.padEnd(12, '-'))], []);
  const dm = d.tab.parts[0].sections[0].measures[0];
  const da = analyzeTabMeasure(dm, { tuningMidi: d.tab.tuning.midi, rowCount: 6 });
  assert.equal(da.items[0].kind, 'dyad');
  const x = SONG([['-x-3--------', '-x-3--------', '-x----------', '-x----------', '------------', '------------'].map((r) => r.padEnd(12, '-'))], []);
  const xa = analyzeTabMeasure(x.tab.parts[0].sections[0].measures[0], { tuningMidi: x.tab.tuning.midi, rowCount: 6 });
  assert.equal(xa.items[0].kind, 'muted');
});
