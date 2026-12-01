import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strumNotes, strumSpreadSec, strumOffsets } from '../src/strum.js';

const G = [43, 47, 50, 55, 59, 67];

test('down strum: bass first, treble last, 12-25 ms in all', () => {
  const n = strumNotes(G, { dir: 'D', startSec: 1, bpm: 100, vel: 0.8 });
  assert.equal(n.length, 6);
  assert.equal(n[0].string, 0);
  assert.equal(n[5].string, 5);
  const spread = n[5].startSec - n[0].startSec;
  assert.ok(spread >= 0.012 && spread <= 0.025, 'spread ' + spread);
  assert.equal(n[0].startSec, 1);
  assert.equal(n[0].vel, 0.8);
  assert.ok(n.every((x, i) => i === 0 || x.startSec > n[i - 1].startSec));
});

test('up strum: treble first, lighter, without the lowest string', () => {
  const d = strumNotes(G, { dir: 'D', vel: 0.8 });
  const u = strumNotes(G, { dir: 'U', vel: 0.8 });
  assert.equal(u.length, 5);
  assert.equal(u[0].string, 5);
  assert.equal(u[u.length - 1].string, 1);
  assert.ok(!u.some((x) => x.string === 0));
  const maxD = Math.max(...d.map((x) => x.vel));
  assert.ok(u.every((x) => x.vel <= 0.7 * maxD + 1e-9));
  assert.ok(u[u.length - 1].startSec - u[0].startSec <= 0.025);
});

test('accent adds 15 %, mute is short and damped', () => {
  const a = strumNotes(G, { vel: 0.6 });
  const b = strumNotes(G, { vel: 0.6, accent: true });
  assert.ok(Math.abs(b[0].vel / a[0].vel - 1.15) < 1e-9);
  const m = strumNotes(G, { mute: true, startSec: 2 });
  assert.ok(m.length === 6 && m.every((x) => x.mute === true && x.endSec - x.startSec <= 0.06 + 1e-9));
  assert.ok(strumNotes(G, { mute: false }).every((x) => x.mute === false));
});

test('spread: shorter at high BPM, in range, same total for 4 strings, extremes', () => {
  assert.ok(strumSpreadSec(60) > strumSpreadSec(200));
  for (const bpm of [40, 60, 100, 220, 500]) {
    const s = strumSpreadSec(bpm);
    assert.ok(s >= 0.012 - 1e-12 && s <= 0.025 + 1e-12);
  }
  const four = strumNotes([null, 47, 50, 55, 59, null], { bpm: 120 });
  assert.equal(four.length, 4);
  const sp = four[3].startSec - four[0].startSec;
  assert.ok(sp >= 0.012 && sp <= 0.025);
  assert.deepEqual(strumOffsets(1, 90), [0]);
  assert.deepEqual(strumOffsets(0, 90), []);
});

test('unplayed strings are skipped, same seed gives the same strum', () => {
  const n = strumNotes([null, null, null, null, null, null]);
  assert.deepEqual(n, []);
  assert.deepEqual(strumNotes(G, { seed: 5 }), strumNotes(G, { seed: 5 }));
});
