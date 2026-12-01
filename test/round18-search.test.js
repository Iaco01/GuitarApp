// Round 18: the chord search of the sheet screen (A#, AM, sus, near names for an unknown one) and the barre rules of the sheet module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chordSuggestions, presetChords, nearbyChords, chordFromFrets, setBarre, emptyChord, toggleDot, chordShape } from '../src/sheet.js';
import { renderDiagramSvg } from '../src/diagram.js';

test('A# gives the same kind of variant chips as Bb', () => {
  assert.ok(presetChords('A#').length > 0);
  const sharp = chordSuggestions('A#');
  assert.ok(sharp.length >= 6 && sharp.every((n) => n.startsWith('A#')), sharp.join());
  assert.ok(sharp.includes('A#m'));
  assert.ok(chordSuggestions('a#').length > 0);
  assert.ok(chordSuggestions('Bb').length >= 6);
});
test('uppercase "AM" behaves like "Am" for the chips and the shapes', () => {
  assert.deepEqual(chordSuggestions('AM'), chordSuggestions('Am'));
  assert.deepEqual(presetChords('AM').map((p) => p.name), presetChords('Am').map((p) => p.name));
  assert.ok(chordSuggestions('am').includes('Am7'));
});
test('"sus" offers the common sus2 and sus4 chords', () => {
  const s = chordSuggestions('sus');
  assert.ok(s.includes('Dsus4') && s.includes('Asus4') && s.includes('Dsus2'));
  assert.ok(chordSuggestions('sus4').every((n) => n.endsWith('sus4')) && chordSuggestions('sus4').length > 3);
  assert.ok(chordSuggestions('Dsus').includes('Dsus4'));
});
test('nearbyChords always gives 3 names for an unknown query', () => {
  assert.equal(nearbyChords('zzz').length, 3);
  assert.equal(nearbyChords('').length, 3);
  assert.ok(nearbyChords('Hm').every((n) => presetChords(n).length > 0));
});

const barreOf = (fret, a, b) => setBarre(emptyChord(), fret, a, b);
test('a second barre replaces the first and keeps the old notes as single fingers', () => {
  const first = barreOf(2, 1, 4); // x 2 2 2 2 0 -> strings 1..4 at fret 2
  assert.deepEqual(first.barre, { fret: 2, from: 1, to: 4 });
  const second = setBarre(first, 3, 2, 5); // strings 2..5 at fret 3
  assert.deepEqual(second.barre, { fret: 3, from: 2, to: 5 });
  assert.equal(second.frets[1], 2, 'the old note outside the new barre stays as a finger');
  assert.ok(second.fingers[1] >= 1);
  // a bigger old barre: its notes higher than the new one stay
  const wide = barreOf(5, 0, 5);
  const high = setBarre(wide, 7, 3, 5);
  assert.deepEqual(high.barre, { fret: 7, from: 3, to: 5 });
  assert.deepEqual(high.frets.slice(0, 3), [5, 5, 5], 'the old notes outside the new barre are kept');
  assert.equal(high.fingers.slice(0, 3).every((n) => n >= 1), true);
});
test('a barre drawn in the diagram stays between the outer strings', () => {
  const c = chordFromFrets([1, 3, 3, 2, 1, 1], { barre: { fret: 1, from: 0, to: 5 } });
  const svg = renderDiagramSvg(chordShape(c), { size: 100 });
  const m = /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/.exec(svg);
  assert.ok(m, 'a barre rect');
  assert.ok(Number(m[1]) >= 24 - 0.01 && Number(m[1]) + Number(m[2]) <= 24 + 5 * 13 + 0.01, `x ${m[1]} w ${m[2]}`);
  assert.ok(toggleDot);
});
