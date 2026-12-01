// Round 19: the recogniser names 2 or more distinct notes, always. Hand-written voicings (frets from the low E string, standard
// tuning) with the name a guitarist would give them, then every shape of the dictionary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { identifyChord } from '../src/chordrec.js';
import { getChordShapes, canonicalQuality } from '../src/chords-db.js';
import { SHEET_TUNING } from '../src/model.js';

const midiOf = (frets, capo = 0) => frets.split(' ').map((f, i) => (f === 'x' ? null : SHEET_TUNING[i] + capo + Number(f))).filter((m) => m !== null);
const nameOf = (frets, capo = 0) => (identifyChord(midiOf(frets, capo)) || {}).name;

const VOICINGS = [
  // open and barre triads
  ['x 3 2 0 1 0', 'C'], ['3 2 0 0 0 3', 'G'], ['3 2 0 0 3 3', 'G'], ['x x 0 2 3 2', 'D'], ['0 2 2 1 0 0', 'E'], ['x 0 2 2 2 0', 'A'], ['1 3 3 2 1 1', 'F'],
  ['x 2 4 4 4 2', 'B'], ['x 0 2 2 1 0', 'Am'], ['0 2 2 0 0 0', 'Em'], ['x x 0 2 3 1', 'Dm'], ['x 2 4 4 3 2', 'Bm'], ['x 3 5 5 4 3', 'Cm'], ['1 3 3 1 1 1', 'Fm'],
  ['3 5 5 3 3 3', 'Gm'], ['x 1 3 3 2 1', 'Bbm'], ['2 4 4 2 2 2', 'F#m'], ['3 5 5 4 3 3', 'G'], ['x 1 3 3 3 1', 'Bb'], ['x 4 6 6 5 4', 'C#m'], ['x x 10 9 8 x', 'C'],
  ['x x 2 0 1 x', 'C/E'], ['x x 5 5 5 3', 'C/G'], ['5 7 7 6 5 5', 'A'], ['8 10 10 9 8 8', 'C'], ['x 3 2 0 1 x', 'C'],
  // augmented, diminished
  ['x 3 2 1 1 0', 'Caug'], ['0 3 2 1 1 0', 'Eaug'], ['x 2 3 4 3 x', 'Bdim'], ['x 3 4 5 4 x', 'Cdim'], ['x 3 4 2 4 x', 'Cdim7'], ['x 2 3 1 3 x', 'Bdim7'],
  ['x 2 3 2 3 x', 'Bm7b5'], ['x 0 1 0 1 x', 'Am7b5'], ['x x 0 1 1 1', 'Dm7b5'],
  // sus
  ['x 0 2 2 0 0', 'Asus2'], ['x x 0 2 3 0', 'Dsus2'], ['x 0 2 2 3 0', 'Asus4'], ['x x 0 2 3 3', 'Dsus4'], ['0 2 2 2 0 0', 'Esus4'], ['x 3 3 0 1 1', 'Csus4'],
  ['3 3 0 0 1 3', 'Gsus4'], ['3 0 0 0 3 3', 'Gsus2'], ['x 0 2 0 3 0', 'A7sus4'], ['0 2 0 2 0 0', 'E7sus4'], ['x x 0 2 1 3', 'D7sus4'], ['x 0 2 0 0 0', 'A7sus2'],
  ['x 3 3 3 3 3', 'C9sus4'], ['3 x 3 2 1 1', 'G9sus4'], ['x x 7 7 8 x', 'A7sus4'],
  // power chords and two notes
  ['0 2 2 x x x', 'E5'], ['x 0 2 2 x x', 'A5'], ['3 5 5 x x x', 'G5'], ['x x 0 2 3 x', 'D5'], ['x 3 5 5 x x', 'C5'], ['x 2 4 4 x x', 'B5'], ['5 7 7 x x x', 'A5'],
  ['x x 0 2 x x', 'D5'], ['x x x 2 1 x', 'A–C'], ['x x x x 0 1', 'B–F'], ['0 x x 2 x x', 'E–A'], ['x x x 2 0 x', 'A–B'], ['x 0 x x x 0', 'A5'],
  // sevenths
  ['x 3 2 3 1 0', 'C7'], ['x x 0 2 1 2', 'D7'], ['0 2 0 1 0 0', 'E7'], ['3 2 0 0 0 1', 'G7'], ['x 0 2 0 2 0', 'A7'], ['x 2 1 2 0 2', 'B7'], ['x 0 2 0 1 0', 'Am7'],
  ['0 2 2 0 3 0', 'Em7'], ['0 2 0 0 0 0', 'Em7'], ['x x 0 2 1 1', 'Dm7'], ['x 3 2 0 0 0', 'Cmaj7'], ['x x 0 2 2 2', 'Dmaj7'], ['0 2 1 1 0 0', 'Emaj7'],
  ['x x 3 2 1 0', 'Fmaj7'], ['3 2 0 0 0 2', 'Gmaj7'], ['x 0 2 1 2 0', 'Amaj7'], ['x 2 0 2 0 2', 'Bm7'], ['x 2 4 2 4 2', 'B7'], ['1 3 1 2 1 1', 'F7'], ['3 5 3 3 3 3', 'Gm7'],
  ['x 3 5 3 4 3', 'Cm7'], ['1 3 3 2 1 0', 'Fmaj7'], ['2 4 2 2 2 2', 'F#m7'], ['x 2 4 3 4 2', 'Bmaj7'], ['x x 0 2 0 2', 'D6'], ['0 2 0 0 0 2', 'Em9'],
  ['x 0 2 1 1 0', 'Am(maj7)'], ['0 2 1 0 0 0', 'Em(maj7)'], ['3 x 3 4 4 3', 'G7#5'], ['x 3 4 3 5 x', 'C7b5'],
  // sixths
  ['x 0 2 2 2 2', 'A6'], ['x 3 2 2 1 3', 'C6'], ['x 3 2 2 1 0', 'Am/C'], ['0 2 2 1 2 0', 'E6'], ['3 2 0 0 0 0', 'G6'], ['x 0 2 2 1 2', 'Am6'], ['0 2 2 0 2 0', 'Em6'], ['x 3 2 2 3 3', 'C6/9'],
  ['3 2 0 2 0 0', 'G6/9'], ['x 3 1 2 3 3', 'Cm6/9'], ['1 x 0 2 1 1', 'F6'],
  // add9, madd9, add11
  ['x 3 2 0 3 0', 'Cadd9'], ['3 2 0 2 0 3', 'Gadd9'], ['x 0 2 4 2 0', 'Aadd9'], ['0 2 4 1 0 0', 'Eadd9'], ['x 5 4 2 3 0', 'Dadd9'], ['x x 3 2 1 3', 'Fadd9'],
  ['x 0 2 4 1 0', 'Amadd9'], ['x 3 1 0 3 x', 'Cmadd9'], ['x 3 2 0 1 1', 'Cadd11'],
  // ninths, elevenths, thirteenths
  ['x 3 2 3 3 3', 'C9'], ['0 2 0 1 0 2', 'E9'], ['x 0 2 4 2 3', 'A9'], ['x 5 4 5 5 x', 'D9'], ['x 5 3 5 5 x', 'Dm9'], ['x 3 2 4 3 0', 'Cmaj9'], ['x 5 4 6 5 0', 'Dmaj9'],
  ['x 2 1 2 2 2', 'B9'], ['x 3 2 3 1 1', 'C11'], ['x 0 0 0 1 0', 'Am11'], ['x 3 2 3 5 5', 'C13'], ['3 x 3 4 5 5', 'G13'], ['0 x 0 1 2 0', 'E13'], ['x 3 2 4 5 5', 'Cmaj13'],
  ['0 2 0 0 2 2', 'Em13'],
  // altered dominants and colour
  ['x 3 2 3 2 3', 'C7b9'], ['0 2 0 1 0 1', 'E7b9'], ['x 0 2 3 2 3', 'A7b9'], ['x 0 2 0 2 1', 'A7b13'], ['x 7 6 7 8 x', 'E7#9'], ['x 3 2 3 4 x', 'C7#9'], ['3 2 3 3 x x', 'G7#9'], ['x 5 4 5 6 x', 'D7#9'],
  ['x 5 4 5 4 x', 'D7b9'], ['1 x 2 2 0 0', 'Fmaj7b5'],
  // slash chords and inversions
  ['0 3 2 0 1 0', 'C/E'], ['3 3 2 0 1 0', 'C/G'], ['2 0 0 2 3 2', 'D/F#'], ['x 2 0 0 0 3', 'G/B'], ['3 0 2 2 1 0', 'Am7/G'], ['x 4 2 2 2 0', 'A/C#'], ['x 3 3 2 1 1', 'F/C'],
  ['x 0 0 2 3 2', 'D/A'], ['x x 0 0 0 3', 'G/D'], ['0 3 2 0 0 0', 'Cmaj7/E'], ['3 0 2 0 1 0', 'Am7/G'], ['2 x 0 0 0 3', 'Gmaj7/F#'], ['x 0 3 2 1 1', 'F/A'], ['1 x 0 2 3 1', 'Dm/F'],
  ['x 5 3 3 3 x', 'Bb/D'], ['x 1 2 0 1 0', 'C7/Bb'], ['0 0 3 2 1 0', 'Fmaj7/E'], ['0 0 2 0 1 0', 'Am7/E'], ['0 2 0 0 1 0', 'Cmaj9/E'],
];

test('at least 120 hand-written voicings get the name a guitarist would give', () => {
  assert.ok(VOICINGS.length >= 120, 'only ' + VOICINGS.length);
  const bad = [];
  for (const [frets, want] of VOICINGS) {
    const got = nameOf(frets);
    if (got !== want) bad.push(`${frets}: expected ${want}, got ${got}`);
  }
  assert.deepEqual(bad, []);
});

test('the same voicings under a capo name the notes that really sound', () => {
  // capo 9: C shape sounds A; the screenshot shapes
  assert.equal(nameOf('x 3 2 0 1 0', 9), 'A');
  assert.equal(nameOf('0 3 2 0 1 0', 9), 'A/C#');
  assert.equal(nameOf('0 0 2 0 1 0', 9), 'F#m7/C#');
  assert.equal(nameOf('0 0 3 2 1 0', 9), 'Dmaj7/C#');
  assert.equal(nameOf('x 0 2 2 1 0', 2), 'Bm');
  assert.equal(nameOf('x 0 2 2 2 0', 5), 'D');
  assert.equal(nameOf('x 0 2 2 1 0', 12), 'Am');
});

test('2 or more distinct notes are never unnamed; fewer than 2 are', () => {
  assert.equal(identifyChord([40]), null);
  assert.equal(identifyChord([40, 52, 64]), null); // one note in three octaves
  const rnd = (() => { let s = 12345; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; })();
  for (let n = 0; n < 4000; n++) {
    const count = 2 + Math.floor(rnd() * 5);
    const midi = Array.from({ length: count }, () => 40 + Math.floor(rnd() * 30));
    const distinct = new Set(midi.map((m) => m % 12)).size;
    const r = identifyChord(midi);
    if (distinct >= 2) assert.ok(r && typeof r.name === 'string' && r.name.length > 0 && !r.name.includes('?'), 'unnamed: ' + midi.join(','));
    else assert.equal(r, null);
  }
});

test('the dyads carry their interval; clusters are named as the nearest chord with the extra notes', () => {
  assert.equal(identifyChord(midiOf('0 2 x x x x')).interval, 'quinta giusta');
  assert.equal(identifyChord(midiOf('x x x 2 1 x')).interval, 'terza minore');
  assert.equal(identifyChord(midiOf('x x x x 0 1')).interval, 'quarta aumentata');
  const cluster = identifyChord([48, 49, 50]);
  assert.ok(cluster.approx && cluster.name.startsWith('C'));
});

// Intervals of the dictionary qualities, to compare the notes of a name without relying on the recogniser's own table.
const DB_IV = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], add9: [0, 2, 4, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9],
  9: [0, 4, 7, 10, 2], m9: [0, 3, 7, 10, 2], m7b5: [0, 3, 6, 10], dim: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8], 5: [0, 7] };
const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

test('every shape of the dictionary gets back the name it is filed under (or an equivalent one)', () => {
  let shapes = 0;
  const odd = [];
  for (const root of ROOTS) {
    for (const q of Object.keys(DB_IV)) {
      assert.notEqual(canonicalQuality(q), null, q);
      const name = root + q;
      for (const shape of getChordShapes(name)) {
        shapes++;
        const midi = shape.frets.map((f, i) => (f === 'x' ? null : SHEET_TUNING[i] + f)).filter((m) => m !== null);
        const r = identifyChord(midi);
        assert.ok(r, name + ' ' + shape.frets.join(' '));
        if (r.name === name) continue;
        // an equivalent name: the very same notes under another root (a symmetrical chord) or a dyad of a bare shape
        const want = new Set(DB_IV[q].map((i) => (PC[root] + i) % 12));
        const have = new Set(midi.map((m) => m % 12));
        const fifthless = [...have].every((p) => want.has(p));
        odd.push(`${name} ${shape.frets.join(' ')} -> ${r.name}${fifthless ? ' (same notes)' : ''}`);
      }
    }
  }
  assert.ok(shapes > 300, 'shapes: ' + shapes);
  assert.deepEqual(odd, []);
});

test('the slash shapes of the dictionary keep their bass', () => {
  for (const [name, want] of [['D/F#', 'D/F#'], ['G/B', 'G/B'], ['C/G', 'C/G'], ['C/E', 'C/E'], ['Am/G', 'Am7/G'], ['A/C#', 'A/C#'], ['F/C', 'F/C'], ['D/A', 'D/A'], ['G/D', 'G/D']]) {
    const s = getChordShapes(name)[0];
    const midi = s.frets.map((f, i) => (f === 'x' ? null : SHEET_TUNING[i] + f)).filter((m) => m !== null);
    assert.equal(identifyChord(midi).name, want, name);
  }
});
