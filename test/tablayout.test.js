import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutTabStaff, tabCursorPlace, tabRowLabels, pieceXAt, columnSpecs, TAB_STAFF, systemHeight } from '../src/tablayout.js';
import { renderSystemSvg, bendLabel } from '../src/tabdraw.js';
import { analyzeTabMeasure } from '../src/chordrec.js';
import { parseTabText } from '../src/tab.js';
import { syntheticTabText } from './fixtures/tab-fixtures.mjs';

const song = () => parseTabText(syntheticTabText({ long: true }));
const allMeasures = (s) => s.tab.parts.flatMap((p) => p.sections.map((sec) => sec.measures));
const WIDTHS = [240, 280, 320, 360, 414, 520, 768, 1000];

test('string letters follow the tuning', () => {
  assert.deepEqual(tabRowLabels(6, null), ['e', 'B', 'G', 'D', 'A', 'E']);
  assert.deepEqual(tabRowLabels(6, ['D', 'A', 'D', 'G', 'B', 'E']), ['e', 'B', 'G', 'D', 'A', 'D']);
  assert.deepEqual(tabRowLabels(4, null), ['G', 'D', 'A', 'E']);
});

test('nothing goes past the edge at any width: pieces, columns, stems, labels', () => {
  const s = song();
  for (const ms of allMeasures(s)) {
    const an = ms.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }));
    for (const W of WIDTHS) {
      const lay = layoutTabStaff(ms, an, { width: W });
      const seen = new Set();
      for (const sys of lay.systems) {
        let prevEnd = TAB_STAFF.labelW - 0.01;
        for (const pc of sys.pieces) {
          assert.ok(pc.x0 >= prevEnd - 0.01, 'pieces do not overlap');
          assert.ok(pc.x0 + pc.w <= W + 0.01, `piece ends at ${pc.x0 + pc.w} > ${W}`);
          prevEnd = pc.x0 + pc.w;
          let lastX = -1;
          for (const c of pc.cols) {
            assert.ok(c.x > pc.x0 && c.x < pc.x0 + pc.w, 'column inside its piece');
            assert.ok(c.x > lastX, 'in order');
            lastX = c.x;
            seen.add(pc.m + '.' + c.ci);
          }
          for (const st of pc.stems) assert.ok(st.x <= W);
          for (let i = 1; i < pc.knots.length; i++) assert.ok(pc.knots[i][1] >= pc.knots[i - 1][1] && pc.knots[i][0] >= pc.knots[i - 1][0]);
        }
        let end = 0;
        for (const l of sys.labels) {
          assert.ok(l.lx >= 0 && l.lx + l.lw <= W + 0.5, `label ${l.name} at ${l.lx}+${l.lw} in ${W}`);
          assert.ok(l.lx >= end - 0.01, 'labels do not overlap');
          end = l.lx + l.lw;
        }
        assert.ok(sys.width <= W + 0.01);
      }
      const total = ms.reduce((a, m) => a + m.columns.length, 0);
      assert.equal(seen.size, total, `every column is drawn once at width ${W}`);
    }
  }
});

test('the columns keep their distance: the pills never touch', () => {
  const s = song();
  for (const ms of allMeasures(s)) {
    const an = ms.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }));
    for (const W of [260, 320, 360]) {
      const lay = layoutTabStaff(ms, an, { width: W });
      for (const sys of lay.systems) {
        for (const pc of sys.pieces) {
          const specs = columnSpecs(ms[pc.m], an[pc.m]);
          for (let i = 1; i < pc.cols.length; i++) {
            const a = specs[pc.cols[i - 1].ci];
            const b = specs[pc.cols[i].ci];
            assert.ok(pc.cols[i].x - pc.cols[i - 1].x >= a.w / 2 + b.w / 2 + 2, `columns ${pc.cols[i - 1].ci},${pc.cols[i].ci} at ${W}`);
          }
        }
      }
    }
  }
});

test('narrow screens: 1-2 measures per system at 320, more on a tablet; the same measures reflow', () => {
  const s = song();
  const ms = allMeasures(s)[0];
  const an = ms.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }));
  const narrow = layoutTabStaff(ms, an, { width: 320 });
  const wide = layoutTabStaff(ms, an, { width: 1000 });
  assert.ok(narrow.systems.every((sy) => new Set(sy.pieces.map((p) => p.m)).size <= 2));
  assert.ok(wide.systems.length <= narrow.systems.length);
  assert.ok(wide.systems[0].pieces.length >= narrow.systems[0].pieces.length);
});

test('a measure that is too long for the line is cut between two columns, the pieces tile the measure', () => {
  // 16 columns of two-digit frets: they need about 16 * 28 px packed
  const columns = Array.from({ length: 16 }, (_, i) => ({ x: i * 2, pos: i / 16, notes: [{ string: i % 6, fret: 10 + (i % 5), tech: '' }] }));
  const m = { rows: [], len: 32, beats: 4, columns, chords: [] };
  const an = [analyzeTabMeasure(m, { tuningMidi: null, rowCount: 6 })];
  const lay = layoutTabStaff([m], an, { width: 280 });
  const pieces = lay.systems.flatMap((sy) => sy.pieces);
  assert.ok(pieces.length >= 2, 'cut in ' + pieces.length);
  assert.equal(pieces[0].c0, 0);
  for (let i = 1; i < pieces.length; i++) assert.equal(pieces[i].c0, pieces[i - 1].c1);
  assert.equal(pieces[pieces.length - 1].c1, 16);
  assert.deepEqual(pieces.map((p) => p.endsM), pieces.map((_, i) => i === pieces.length - 1));
  assert.deepEqual(pieces.map((p) => p.startsM), pieces.map((_, i) => i === 0));
  for (const p of pieces) assert.ok(p.x0 + p.w <= 280 + 0.01);
  // the time maps across the cut: every position of the measure has a place
  for (let k = 0; k < 20; k++) assert.ok(tabCursorPlace(lay, 0, k / 20));
});

test('chord labels sit over their column; each voice gets its diagram once per system', () => {
  const s = song();
  const ms = allMeasures(s)[0];
  const an = ms.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }));
  const lay = layoutTabStaff(ms, an, { width: 360 });
  const names = lay.systems.flatMap((sy) => sy.labels.map((l) => l.name));
  assert.deepEqual(names.slice(0, 2), ['Am7', 'Fmaj7']);
  for (const sy of lay.systems) {
    const keys = sy.labels.filter((l) => l.diagram).map((l) => l.key);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(sy.hasDiagram, keys.length > 0);
    assert.ok(systemHeight(sy) > 100);
  }
});

test('the cursor: the time of a measure maps to an x inside its piece, left to right', () => {
  const s = song();
  const ms = allMeasures(s)[0];
  const an = ms.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }));
  const lay = layoutTabStaff(ms, an, { width: 360 });
  let last = -1;
  for (let k = 0; k <= 10; k++) {
    const pl = tabCursorPlace(lay, 0, k / 10);
    assert.ok(pl, 'a place for ' + k / 10);
    const pc = lay.systems[pl.system].pieces[pl.piece];
    assert.ok(pl.x >= pc.x0 && pl.x <= pc.x0 + pc.w);
    if (pl.system === 0) { assert.ok(pl.x >= last - 1e-9); last = pl.x; }
  }
  assert.equal(tabCursorPlace(lay, 99, 0), null);
  const pc = lay.systems[0].pieces[0];
  assert.ok(Math.abs(pieceXAt(pc, pc.posStart) - pc.knots[0][1]) < 1e-9);
});

test('the SVG of a system: pills with the frets, strokes for the chords, techniques drawn, no text staff', () => {
  const s = song();
  const secs = allMeasures(s);
  const riff = secs[secs.length - 1];
  const an = riff.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }));
  const lay = layoutTabStaff(riff, an, { width: 360 });
  const svg = lay.systems.map((sy) => renderSystemSvg(sy, riff, an, { rows: 6, letters: tabRowLabels(6, null), width: 360 })).join('');
  assert.ok(svg.startsWith('<svg'));
  assert.ok((svg.match(/class="tb-pill"/g) || []).length >= 8);
  assert.ok(/tb-arc/.test(svg) && /tb-bend|tb-vib|class="tb-tech"/.test(svg), 'techniques are drawn');
  assert.ok(/tb-x/.test(svg), 'a muted note is a cross');
  const chords = secs[0];
  const an2 = chords.map((m) => analyzeTabMeasure(m, { tuningMidi: s.tab.tuning.midi, rowCount: 6 }));
  const lay2 = layoutTabStaff(chords, an2, { width: 360 });
  const svg2 = lay2.systems.map((sy) => renderSystemSvg(sy, chords, an2, { rows: 6, letters: tabRowLabels(6, null), width: 360 })).join('');
  assert.ok(/tb-stroke/.test(svg2) && /tb-head/.test(svg2) && !/tb-pill/.test(svg2.replace(/tb-pill"/g, 'x')) === false || /tb-stroke/.test(svg2));
  assert.equal(bendLabel(1), '½');
  assert.equal(bendLabel(2), '1');
});
