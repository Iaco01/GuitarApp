import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RHYTHM_PRESETS, OWN_METERS, cellsPerBar, createOwnSong, barCells, setBarChord, joinBarChords, setBarCells, applyRhythmToSection, copyBarToNext, addBar, removeBar,
  moveBar, addSection, renameSection, removeSection, setOrder, setSectionTimes, saveRhythm, deleteRhythm, setMeter, setSub, buildOwnTimeline, buildOwnNotePlan,
  ownMatchRhythm, chordAtCell, ownLibraryMeta, setOwnSetting, addToPalette, ownTotalBars, ownRhythmById, ownDefaultRhythmId, cellLabel, ownNextCell, setBarRhythm,
} from '../src/own.js';
import { createSheet, addChord, removeChord, chordFromFrets, updateChord, addPart, renamePart, sheetParts } from '../src/sheet.js';
import { migrateSong, validateSong } from '../src/model.js';
import { buildExport, parseExport } from '../src/libio.js';

const f = (s) => s.split(' ').map((t) => (t === 'x' ? 'x' : Number(t)));
function sheetWith(n = 3) {
  let sh = createSheet({ title: 'Prova', capo: 2 });
  ['x 0 2 2 1 0', '1 3 3 2 1 1', 'x 3 2 0 1 0', '3 2 0 0 0 3'].slice(0, n).forEach((fr) => { sh = addChord(sh, chordFromFrets(f(fr))); });
  return sh;
}
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), get length() { return m.size; }, key: (i) => [...m.keys()][i] }; };

test('cellsPerBar and presets have the right length for every meter', () => {
  assert.equal(cellsPerBar('4/4', 8), 8);
  assert.equal(cellsPerBar('4/4', 16), 16);
  assert.equal(cellsPerBar('3/4', 8), 6);
  assert.equal(cellsPerBar('3/4', 16), 12);
  assert.equal(cellsPerBar('6/8', 8), 6);
  assert.equal(cellsPerBar('6/8', 16), 12);
  for (const m of OWN_METERS) {
    const list = RHYTHM_PRESETS[m];
    assert.ok(m === '4/4' ? list.length >= 8 && list.length <= 10 : list.length >= 4 && list.length <= 5);
    for (const p of list) {
      assert.equal(p.cells.length, cellsPerBar(m, 8), p.id);
      assert.ok(p.cells.every((v) => 'DU-x'.includes(v)) && p.name);
    }
    assert.equal(new Set(list.map((p) => p.id)).size, list.length);
  }
});

test('createOwnSong from a sheet of 3 chords: a Strofa of 4 bars, the fourth starts over from the first chord', () => {
  const sh = sheetWith(3);
  const s = createOwnSong({ title: 'Mio', sheet: sh });
  assert.equal(s.kind, 'own');
  assert.equal(s.own.palette.length, 3);
  assert.equal(s.own.sections.length, 1);
  assert.equal(s.own.sections[0].name, 'Strofa');
  const bars = s.own.sections[0].bars;
  assert.equal(bars.length, 4);
  assert.deepEqual(bars.map((b) => b.chords[0].chordId), [0, 1, 2, 0].map((i) => s.own.palette[i].id));
  assert.equal(bars[0].rhythmId, ownDefaultRhythmId('4/4'));
  assert.deepEqual(s.own.order, [{ sectionId: s.own.sections[0].id, times: 1 }]);
  assert.equal(s.own.capo, 2);
  assert.equal(validateSong(s).ok, true, validateSong(s).errors.join());
  assert.deepEqual(barCells(s, bars[0]), RHYTHM_PRESETS['4/4'][0].cells);
});

test('createOwnSong with no sheet uses ready chords; with an empty sheet the bars have no chord', () => {
  const a = createOwnSong({ title: 'Pronti' });
  assert.equal(a.own.palette.length, 4);
  assert.ok(a.own.sections[0].bars.every((b) => b.chords.length === 1));
  const b = createOwnSong({ sheet: createSheet(), meter: '3/4' });
  assert.equal(b.own.palette.length, 0);
  assert.ok(b.own.sections[0].bars.every((x) => x.chords.length === 0));
  assert.equal(b.own.sections[0].bars[0].rhythmId, '34-valzer');
  assert.deepEqual(b.timeSignature, [3, 4]);
});

test('the palette is a copy: changing or removing chords of the sheet afterwards changes nothing (review 2)', () => {
  let sh = sheetWith(3);
  const s = createOwnSong({ sheet: sh });
  const before = JSON.stringify(s.own.palette);
  const planBefore = buildOwnNotePlan(s, buildOwnTimeline(s)).map((n) => n.hz);
  sh = removeChord(sh, 0);
  sh = updateChord(sh, 0, chordFromFrets(f('0 0 0 0 0 0')));
  assert.equal(JSON.stringify(s.own.palette), before);
  assert.deepEqual(buildOwnNotePlan(s, buildOwnTimeline(s)).map((n) => n.hz), planBefore);
  s.own.palette[0].frets[1] = 5; // even a later change of the palette object is not shared with the sheet
  assert.notEqual(sh.sheet.chords[0].frets[1], 5);
});

test('bar operations: chord, halves, cells, rhythm to the section, copy, add, remove, move', () => {
  let s = createOwnSong({ sheet: sheetWith(3) });
  const [A, F, C] = s.own.palette.map((c) => c.id);
  s = setBarChord(s, 0, 0, F);
  assert.deepEqual(s.own.sections[0].bars[0].chords, [{ chordId: F, fromCell: 0 }]);
  s = setBarChord(s, 0, 0, C, 1);
  assert.deepEqual(s.own.sections[0].bars[0].chords, [{ chordId: F, fromCell: 0 }, { chordId: C, fromCell: 4 }]);
  assert.equal(chordAtCell(s.own.sections[0].bars[0], 3), F);
  assert.equal(chordAtCell(s.own.sections[0].bars[0], 4), C);
  s = joinBarChords(s, 0, 0);
  assert.deepEqual(s.own.sections[0].bars[0].chords, [{ chordId: F, fromCell: 0 }]);
  s = setBarChord(s, 0, 0, null);
  assert.deepEqual(s.own.sections[0].bars[0].chords, []);
  const cells = ['D', '-', '-', 'x', 'U', '-', 'D', 'U'];
  s = setBarCells(s, 0, 1, cells);
  assert.equal(s.own.sections[0].bars[1].rhythmId, undefined);
  assert.deepEqual(barCells(s, s.own.sections[0].bars[1]), cells);
  s = applyRhythmToSection(s, 0, cells);
  assert.ok(s.own.sections[0].bars.every((b) => JSON.stringify(barCells(s, b)) === JSON.stringify(cells)));
  s = applyRhythmToSection(s, 0, '44-ballata');
  assert.ok(s.own.sections[0].bars.every((b) => b.rhythmId === '44-ballata' && !b.cells));
  s = setBarChord(s, 0, 3, A);
  s = copyBarToNext(s, 0, 3); // last bar: a new one is added
  assert.equal(s.own.sections[0].bars.length, 5);
  assert.deepEqual(s.own.sections[0].bars[4].chords, [{ chordId: A, fromCell: 0 }]);
  s = addBar(s, 0);
  assert.equal(s.own.sections[0].bars[5].chords.length, 0);
  assert.equal(s.own.sections[0].bars[5].rhythmId, '44-ballata');
  s = moveBar(s, 0, 5, 0);
  assert.equal(s.own.sections[0].bars[0].chords.length, 0);
  s = removeBar(s, 0, 0);
  assert.equal(s.own.sections[0].bars.length, 5);
  let one = createOwnSong({ sheet: sheetWith(1) });
  one = removeBar(removeBar(removeBar(removeBar(one, 0, 0), 0, 0), 0, 0), 0, 0);
  assert.equal(one.own.sections[0].bars.length, 1, 'a section keeps one bar');
});

test('sections and order: x N, unrolled bars, a section cannot lose its place by mistake', () => {
  let s = createOwnSong({ sheet: sheetWith(4) });
  assert.equal(ownTotalBars(s), 4);
  s = setSectionTimes(s, 0, 2);
  assert.equal(ownTotalBars(s), 8);
  s = addSection(s, 'Ritornello');
  assert.equal(s.own.sections.length, 2);
  assert.equal(s.own.sections[1].name, 'Ritornello');
  assert.deepEqual(s.own.sections[1].bars.map((x) => x.chords.length), [1, 1, 1, 1], 'a new section starts with the chords of the palette');
  assert.deepEqual(s.own.order.map((e) => e.times), [2, 1]);
  assert.equal(ownTotalBars(s), 12);
  s = renameSection(s, 1, 'Coro');
  assert.equal(s.own.sections[1].name, 'Coro');
  s = setOrder(s, [{ sectionId: s.own.sections[1].id, times: 2 }, { sectionId: 'nope', times: 3 }, { sectionId: s.own.sections[0].id, times: 99 }]);
  assert.deepEqual(s.own.order.map((e) => e.times), [2, 16]);
  s = removeSection(s, 1);
  assert.equal(s.own.sections.length, 1);
  assert.ok(s.own.order.every((e) => e.sectionId === s.own.sections[0].id));
  assert.equal(removeSection(s, 0), s, 'the last section stays');
  assert.equal(setOrder(s, []).own.order.length, 1);
});

test('saved rhythms are reused and found again; deleting one keeps the bars that used it', () => {
  let s = createOwnSong({ sheet: sheetWith(3) });
  const cells = ['D', '-', 'x', 'U', '-', '-', 'D', '-'];
  const r = saveRhythm(s, '  Mio  ', cells);
  s = r.song;
  assert.equal(s.own.rhythms.length, 1);
  assert.equal(s.own.rhythms[0].name, 'Mio');
  s = applyRhythmToSection(s, 0, r.id);
  assert.deepEqual(barCells(s, s.own.sections[0].bars[2]), cells);
  assert.equal(ownMatchRhythm(s, cells), r.id);
  assert.equal(ownMatchRhythm(s, RHYTHM_PRESETS['4/4'][0].cells), '44-pop');
  assert.equal(ownMatchRhythm(s, Array(8).fill('x')), null);
  assert.equal(saveRhythm(s, 'Mio', Array(8).fill('D')).song.own.rhythms.length, 1, 'same name replaces');
  s = deleteRhythm(s, r.id);
  assert.equal(s.own.rhythms.length, 0);
  assert.deepEqual(barCells(s, s.own.sections[0].bars[2]), cells);
});

test('setMeter 4/4 -> 3/4 adapts the cells (cut), 3/4 -> 4/4 pads with pauses; presets of the old meter become cells (review 1)', () => {
  let s = createOwnSong({ sheet: sheetWith(3) });
  s = setBarChord(s, 0, 0, s.own.palette[1].id, 1);
  s = setBarCells(s, 0, 1, ['D', 'U', 'D', 'U', 'D', 'U', 'D', 'U']);
  s = saveRhythm(s, 'Mio', ['D', 'U', 'D', 'U', 'D', 'U', 'D', 'U']).song;
  const r = setMeter(s, '3/4');
  assert.equal(r.adapted, true);
  const t = r.song;
  assert.equal(t.own.meter, '3/4');
  assert.deepEqual(t.timeSignature, [3, 4]);
  assert.deepEqual(barCells(t, t.own.sections[0].bars[1]), ['D', 'U', 'D', 'U', 'D', 'U']);
  assert.deepEqual(barCells(t, t.own.sections[0].bars[2]), RHYTHM_PRESETS['4/4'][0].cells.slice(0, 6));
  assert.equal(t.own.sections[0].bars[2].rhythmId, undefined);
  assert.equal(t.own.rhythms[0].cells.length, 6);
  assert.deepEqual(t.own.sections[0].bars[0].chords.map((c) => c.fromCell), [0, 3]);
  const back = setMeter(t, '4/4').song;
  assert.deepEqual(barCells(back, back.own.sections[0].bars[1]), ['D', 'U', 'D', 'U', 'D', 'U', '-', '-']);
  assert.equal(setMeter(s, '4/4').adapted, false);
  assert.equal(setMeter(s, '2/2').song, s);
  // 3/4 -> 6/8 keeps 6 cells
  assert.equal(barCells(setMeter(t, '6/8').song, t.own.sections[0].bars[1]).length, 6);
  assert.equal(validateSong(t).ok, true);
});

test('setSub widens to sixteenths and narrows back without losing the strokes', () => {
  let s = createOwnSong({ sheet: sheetWith(3) });
  s = setBarCells(s, 0, 0, ['D', '-', 'D', 'U', '-', 'U', 'D', 'U']);
  s = setBarChord(s, 0, 0, s.own.palette[1].id, 1);
  const w = setSub(s, 16);
  assert.equal(barCells(w, w.own.sections[0].bars[0]).length, 16);
  assert.equal(barCells(w, w.own.sections[0].bars[1]).length, 16, 'a preset is widened too');
  assert.deepEqual(w.own.sections[0].bars[0].chords.map((c) => c.fromCell), [0, 8]);
  const n = setSub(w, 8);
  assert.deepEqual(barCells(n, n.own.sections[0].bars[0]), ['D', '-', 'D', 'U', '-', 'U', 'D', 'U']);
  assert.equal(cellsPerBar('6/8', w.own.sub), 12);
  assert.equal(barCells(setSub(setMeter(s, '6/8').song, 16), s.own.sections[0].bars[1]).length, 12);
});

test('buildOwnTimeline: 120 BPM in 4/4 -> bars of 2 s, cells of 0.25 s; order x2 gives 8 bars; speed stretches', () => {
  let s = createOwnSong({ sheet: sheetWith(4) });
  s = setOwnSetting(s, 'bpm', 120);
  let t = buildOwnTimeline(s);
  assert.equal(t.bars.length, 4);
  assert.ok(Math.abs(t.bars[1].startSec - 2) < 1e-9 && Math.abs(t.bars[1].endSec - 4) < 1e-9);
  assert.equal(t.cells.length, 32);
  assert.ok(Math.abs(t.cells[1].timeSec - 0.25) < 1e-9);
  assert.equal(t.beats.length, 16);
  assert.ok(t.beats[0].isDownbeat && !t.beats[1].isDownbeat && t.beats[4].isDownbeat);
  assert.equal(t.totalSec, 8);
  s = setSectionTimes(s, 0, 2);
  t = buildOwnTimeline(s);
  assert.equal(t.bars.length, 8);
  assert.deepEqual(t.bars.map((b) => b.rep), [0, 0, 0, 0, 1, 1, 1, 1]);
  assert.ok(Math.abs(buildOwnTimeline(s, { speed: 0.5 }).totalSec - 32) < 1e-9);
  // 6/8 counts in two: the bar lasts 2 pulses
  const e = setMeter(s, '6/8').song;
  const te = buildOwnTimeline(e);
  assert.ok(Math.abs(te.bars[0].endSec - 1) < 1e-9);
  assert.equal(te.beats.filter((b) => b.isDownbeat).length, 8);
  assert.equal(te.beats.length, 16);
  const t3 = buildOwnTimeline(setMeter(s, '3/4').song);
  assert.equal(t3.beats.length / t3.bars.length, 3);
});

test('buildOwnNotePlan: a Pop bar strikes the chord on D and U cells, pauses make no notes, together, accents on the beats', () => {
  let s = createOwnSong({ sheet: sheetWith(4) });
  s = setOwnSetting(s, 'bpm', 100);
  const tl = buildOwnTimeline(s);
  const plan = buildOwnNotePlan(s, tl);
  const bar0 = plan.filter((n) => n.startSec < tl.bars[0].endSec);
  const strikes = [...new Set(bar0.map((n) => n.ci))];
  assert.equal(strikes.length, 6, 'D - D U - U D U has 6 strokes');
  for (const ci of strikes) {
    const g = bar0.filter((n) => n.ci === ci);
    const spread = Math.max(...g.map((n) => n.startSec)) - Math.min(...g.map((n) => n.startSec));
    assert.ok(spread >= 0.012 - 1e-9 && spread <= 0.025 + 1e-9 || g.length < 4, 'together ' + spread);
  }
  // first cell: accent, a down strum from the bass; capo 2 raises the pitch
  const first = bar0.filter((n) => n.ci === 0);
  assert.equal(first[0].string, 1);
  assert.ok(first[0].vel > 0.8);
  assert.ok(Math.abs(first[0].hz - 440 * 2 ** ((45 + 2 - 69) / 12)) < 1e-6, 'Am with x on the low string: A string + capo');
  // an up stroke comes from the treble and skips the lowest string, lighter
  const up = bar0.filter((n) => n.ci === 3);
  assert.ok(up[0].string > up[up.length - 1].string && up.every((n) => n.vel <= 0.8 * 0.7 + 1e-9));
  // a note ends when the next stroke starts: no overlap of two strokes
  for (const n of first) assert.ok(n.endSec <= tl.cells[2].timeSec + 1e-9);
  assert.ok(plan.every((n, i) => i === 0 || plan[i - 1].startSec <= n.startSec));
});

test('x damps all strings and is short; a bar without chord makes 0 notes and does not break the plan (review 3)', () => {
  let s = createOwnSong({ sheet: sheetWith(3) });
  s = setBarCells(s, 0, 0, ['x', '-', '-', '-', '-', '-', '-', '-']);
  let plan = buildOwnNotePlan(s, buildOwnTimeline(s));
  const xs = plan.filter((n) => n.ci === 0);
  assert.ok(xs.length >= 5 && xs.every((n) => n.mute && n.endSec - n.startSec <= 0.06 + 1e-9));
  s = setBarChord(s, 0, 1, null);
  const tl = buildOwnTimeline(s);
  plan = buildOwnNotePlan(s, tl);
  assert.equal(plan.filter((n) => n.startSec >= tl.bars[1].startSec && n.startSec < tl.bars[1].endSec).length, 0);
  assert.ok(plan.length > 0);
  const empty = createOwnSong({ sheet: createSheet() });
  assert.deepEqual(buildOwnNotePlan(empty, buildOwnTimeline(empty)), []);
});

test('a split bar plays each chord in its half; a pause lets the chord ring (no note of its own)', () => {
  let s = createOwnSong({ sheet: sheetWith(3) });
  s = setBarChord(s, 0, 0, s.own.palette[0].id);
  s = setBarChord(s, 0, 0, s.own.palette[1].id, 1);
  s = setBarCells(s, 0, 0, ['D', '-', '-', '-', 'D', '-', '-', '-']);
  const tl = buildOwnTimeline(s);
  const plan = buildOwnNotePlan(s, tl);
  const a = plan.filter((n) => n.ci === 0);
  const b = plan.filter((n) => n.ci === 4);
  assert.ok(a.length === 5 && b.length === 6);
  assert.ok(a.every((n) => n.endSec <= tl.cells[4].timeSec + 1e-9), 'the first chord rings through the pauses up to the second');
  assert.equal(plan.filter((n) => n.ci === 1).length, 0);
});

test('extreme BPM: strums stay together and never overlap the next one', () => {
  for (const bpm of [30, 40, 220, 300]) {
    let s = createOwnSong({ sheet: sheetWith(4) });
    s = setOwnSetting(s, 'bpm', bpm);
    s = applyRhythmToSection(s, 0, '44-ottavi');
    for (const speed of [1, 0.5]) {
      const tl = buildOwnTimeline(s, { speed });
      const plan = buildOwnNotePlan(s, tl);
      const byCell = new Map();
      for (const n of plan) { if (!byCell.has(n.ci)) byCell.set(n.ci, []); byCell.get(n.ci).push(n); }
      for (const [ci, g] of byCell) {
        const spread = Math.max(...g.map((n) => n.startSec)) - Math.min(...g.map((n) => n.startSec));
        assert.ok(spread <= 0.025 + 1e-9, `bpm ${bpm} spread ${spread}`);
        const next = tl.cells[ci + 1];
        if (next && next.value !== '-') assert.ok(g.every((n) => n.endSec <= next.timeSec + 1e-9));
      }
    }
  }
  assert.equal(setOwnSetting(createOwnSong(), 'bpm', 5).own.bpm, 30);
  assert.equal(setOwnSetting(createOwnSong(), 'bpm', 999).own.bpm, 300);
});

test('own songs: migrateSong keeps kind own, validation, export and import keep the song', () => {
  let s = createOwnSong({ title: 'Mio brano', sheet: sheetWith(3) });
  s = saveRhythm(s, 'Mio', ['D', '-', '-', 'U', '-', '-', 'D', '-']).song;
  s = setSectionTimes(addSection(s, 'Ritornello'), 1, 2);
  const m = migrateSong(JSON.parse(JSON.stringify(s)));
  assert.equal(m.kind, 'own');
  assert.deepEqual(m.own, s.own);
  assert.equal(validateSong(m).ok, true);
  // a half written song loads
  const broken = migrateSong({ id: 'x', kind: 'own', title: 't', own: { meter: '9/9', sections: [{ bars: [{}] }] } });
  assert.equal(broken.own.meter, '4/4');
  assert.equal(validateSong(broken).ok, true, validateSong(broken).errors.join());
  assert.equal(buildOwnTimeline(broken).bars.length, 1);
  // export/import
  const st = mem();
  st.setItem('gapp.song.' + s.id, JSON.stringify(s));
  st.setItem('gapp.index.v1', JSON.stringify([{ id: s.id, title: s.title, kind: 'own', updatedAt: s.updatedAt }]));
  const exp = buildExport(st);
  const parsed = parseExport(JSON.stringify(exp));
  assert.equal(parsed.invalid.length, 0, JSON.stringify(parsed.invalid));
  assert.equal(parsed.songs.length, 1);
  assert.deepEqual(parsed.songs[0].own, s.own);
});

test('cell labels, tap cycle and bar rhythm', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellLabel('4/4', 8, i)), ['1', 'e', '2', 'e', '3', 'e', '4', 'e']);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => cellLabel('4/4', 16, i)), ['1', 'e', '&', 'a', '2']);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => cellLabel('6/8', 8, i)), ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(['-', 'D', 'U', 'x', '-'].map(ownNextCell), ['D', 'U', 'x', '-', 'D']);
  let s = createOwnSong({ sheet: sheetWith(3) });
  s = setBarCells(s, 0, 0, Array(8).fill('D'));
  const t = setBarRhythm(s, 0, 0, '44-folk');
  assert.equal(t.own.sections[0].bars[0].rhythmId, '44-folk');
  assert.equal(t.own.sections[0].bars[0].cells, undefined);
  assert.equal(setBarRhythm(s, 0, 0, 'nope'), s);
});

test('library line and palette additions', () => {
  assert.equal(ownLibraryMeta({ ownBpm: 92, ownMeter: '4/4', ownBars: 8 }), 'Brano proprio · 92 BPM · 4/4 · 8 battute');
  assert.equal(ownLibraryMeta({ ownBpm: 60, ownMeter: '6/8', ownBars: 1 }), 'Brano proprio · 60 BPM · 6/8 · 1 battuta');
  let s = createOwnSong({ sheet: sheetWith(2) });
  const r = addToPalette(s, chordFromFrets(f('x x 0 2 3 2')));
  assert.equal(r.song.own.palette.length, 3);
  assert.equal(r.song.own.palette[2].id, r.chordId);
  assert.equal(ownRhythmById(r.song, 'xx'), null);
});

test('createOwnSong from a sheet with parts: one section per part, a bar per chord, short parts repeat up to 4 bars (round 21)', () => {
  const named = (n, fr) => chordFromFrets(f(fr), { name: n });
  let sh = createSheet({ title: 'Parti' });
  sh = renamePart(sh, sheetParts(sh)[0].id, 'Strofa');
  for (const [n, fr] of [['Am', 'x 0 2 2 1 0'], ['F', '1 3 3 2 1 1'], ['C', 'x 3 2 0 1 0'], ['G', '3 2 0 0 0 3']]) sh = addChord(sh, named(n, fr));
  const r = addPart(sh, 'Ritornello');
  sh = r.song;
  sh = addChord(sh, named('C', 'x 3 2 0 1 0'), { partId: r.partId });
  sh = addChord(sh, named('G', '3 2 0 0 0 3'), { partId: r.partId });
  const s = createOwnSong({ sheet: sh });
  assert.deepEqual(s.own.sections.map((x) => x.name), ['Strofa', 'Ritornello']);
  assert.deepEqual(s.own.sections.map((x) => x.bars.length), [4, 4]);
  const names = (sec) => sec.bars.map((b) => s.own.palette.find((c) => c.id === b.chords[0].chordId).name);
  assert.deepEqual(names(s.own.sections[0]), ['Am', 'F', 'C', 'G']);
  assert.deepEqual(names(s.own.sections[1]), ['C', 'G', 'C', 'G']);
  assert.deepEqual(s.own.order, s.own.sections.map((x) => ({ sectionId: x.id, times: 1 })));
  assert.equal(s.own.palette.length, 6);
  assert.ok(s.own.sections.every((x) => x.bars.every((b) => b.rhythmId === ownDefaultRhythmId('4/4'))));
  assert.equal(validateSong(s).ok, true, validateSong(s).errors.join());
  assert.notEqual(s.own.palette[0], sh.sheet.chords[0]);
});

test('createOwnSong with parts: long parts get a bar per chord, empty parts are skipped, an unnamed part is Strofa', () => {
  let sh = createSheet();
  for (let i = 0; i < 6; i++) sh = addChord(sh, chordFromFrets(f('x 0 2 2 1 0')));
  const r = addPart(sh, 'Vuota');
  sh = addPart(r.song, 'Bridge').song;
  sh = addChord(sh, chordFromFrets(f('3 2 0 0 0 3')), { partId: sheetParts(sh)[2].id });
  const s = createOwnSong({ sheet: sh });
  assert.deepEqual(s.own.sections.map((x) => x.name), ['Strofa', 'Bridge']);
  assert.deepEqual(s.own.sections.map((x) => x.bars.length), [6, 4]);
  assert.equal(s.own.sections[1].bars.every((b) => b.chords.length === 1), true);
});
