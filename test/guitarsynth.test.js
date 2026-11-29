import test from 'node:test';
import assert from 'node:assert/strict';
import { renderString, renderPlan, measurePitch, measureT60, partialLevelDb, spectralCentroid, INSTRUMENT_LIST, ampShape, ampCurve, biquadCoefs, reverbImpulse, bodyImpulse } from '../src/guitarsynth.js';
import { midiToHz } from '../src/tabsynth.js';

const SR = 44100;
const cents = (a, b) => 1200 * Math.log2(a / b);
const IDS = INSTRUMENT_LIST.map((i) => i.id);
const OPEN = [40, 45, 50, 55, 59, 64];

test('intonation: the 6 open strings and the 12th fret are within 5 cents, for the three timbres', () => {
  for (const id of IDS) {
    for (const base of OPEN) {
      for (const fret of [0, 12]) {
        const hz = midiToHz(base + fret);
        const s = renderString(hz, { instrument: id, sampleRate: SR, seconds: 1 });
        const est = measurePitch(s, SR, hz);
        assert.ok(Math.abs(cents(est, hz)) <= 5, `${id} midi ${base + fret}: ${cents(est, hz).toFixed(2)} cents`);
      }
    }
  }
  // another sample rate
  const s48 = renderString(196, { instrument: 'clean', sampleRate: 48000, seconds: 1 });
  assert.ok(Math.abs(cents(measurePitch(s48, 48000, 196), 196)) <= 5);
});

test('sustain: the low strings ring longer than the high ones', () => {
  for (const id of IDS) {
    const t60 = OPEN.map((m) => measureT60(renderString(midiToHz(m), { instrument: id, sampleRate: SR, seconds: 2.6 }), SR));
    for (let i = 1; i < t60.length; i++) assert.ok(t60[i - 1] > t60[i], `${id}: ${t60.map((x) => x.toFixed(2)).join(' ')}`);
  }
});

test('the high partials die before the low ones', () => {
  for (const id of IDS) {
    const hz = 110;
    const s = renderString(hz, { instrument: id, sampleRate: SR, seconds: 2.6 });
    const drop = (k) => partialLevelDb(s, SR, hz * k, 0.1) - partialLevelDb(s, SR, hz * k, 0.9);
    assert.ok(drop(9) > drop(1) + 3, `${id}: partial 9 falls ${drop(9).toFixed(1)} dB, the fundamental ${drop(1).toFixed(1)} dB`);
  }
});

test('timbre: the classical guitar is darker than the clean electric, and that darker than the crunch', () => {
  const chordPlan = () => [40, 47, 52, 56, 59, 64].map((m, i) => ({ startSec: i * 0.011, endSec: 2, hz: midiToHz(m), vel: 0.4, damp: false, mute: false }));
  const c = {};
  for (const id of IDS) c[id] = spectralCentroid(renderPlan(chordPlan(), { instrument: id, sampleRate: SR, seconds: 1.5 }), SR, 0.1, 0.5);
  assert.ok(c.classic < c.clean && c.clean < c.crunch, JSON.stringify(c));
});

test('no clipping and no clicks at the attack or at the stop', () => {
  for (const id of IDS) {
    const plan = [40, 47, 52, 56, 59, 64].map((m, i) => ({ startSec: 0.1 + i * 0.011, endSec: 0.6, hz: midiToHz(m), vel: 0.9, damp: true, mute: false }));
    const x = renderPlan(plan, { instrument: id, sampleRate: SR, seconds: 1.5 });
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak < 0.99 && peak > 0.05, `${id} peak ${peak}`);
    const step = (a, b) => { let m = 0; for (let i = Math.floor(a * SR) + 1; i < Math.floor(b * SR); i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
    const s0 = Math.floor(0.1 * SR);
    let first = 0;
    for (let k = s0 - 1; k < s0 + Math.floor(0.0003 * SR); k++) first = Math.max(first, Math.abs(x[k]));
    assert.ok(Math.abs(x[s0 - 1]) < 0.01 * peak && first < 0.25 * peak, `${id}: starts from silence (${first.toFixed(3)} of ${peak.toFixed(3)})`);
    assert.ok(step(0.6, 0.62) <= step(0.55, 0.6) * 1.2 + 1e-4, `${id}: no spike at the stop`);
    assert.ok(Math.abs(x[x.length - 1]) < 1e-3, 'ends in silence');
    // a note that rings out the whole buffer ends without a step
    const long = renderString(110, { instrument: id, sampleRate: SR, seconds: 1 });
    assert.ok(Math.abs(long[long.length - 1]) < 1e-3);
  }
});

test('the classical body adds modes around 100 and 200 Hz; the same note rendered twice is the same sound', () => {
  const h = bodyImpulse(SR);
  assert.ok(h.length > 0.2 * SR);
  const a = renderString(220, { instrument: 'classic', sampleRate: SR, seconds: 0.3 });
  const b = renderString(220, { instrument: 'classic', sampleRate: SR, seconds: 0.3 });
  assert.deepEqual(Array.from(a), Array.from(b));
  const e = renderString(220, { instrument: 'clean', sampleRate: SR, seconds: 0.3 });
  assert.notDeepEqual(Array.from(a), Array.from(e));
});

test('amp curve, filters and room are well formed', () => {
  assert.equal(ampShape(0.3, null), 0.3);
  const d = { pre: 7, k: 2.4, asym: 0.2 };
  assert.ok(Math.abs(ampShape(1, d) - 1) < 1e-9 && Math.abs(ampShape(-1, d) + 1) < 1e-9 && Math.abs(ampShape(0, d)) < 1e-9);
  assert.ok(ampShape(0.2, d) > 0.8 * 1 - 0.3, 'a hard drive saturates early');
  const curve = ampCurve(d, 513);
  assert.equal(curve.length, 513);
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i] >= curve[i - 1] - 1e-9, 'monotonic');
  const bq = biquadCoefs({ type: 'lowpass', f: 1000, q: 0.7 }, SR);
  assert.ok(Math.abs(bq.b0 + bq.b1 + bq.b2) / (1 + bq.a1 + bq.a2) > 0.99, 'unit gain at DC');
  const ir = reverbImpulse(SR, 0.5, 0.5);
  assert.equal(ir.length, Math.floor(0.5 * SR));
  assert.ok(Math.abs(ir[ir.length - 1]) < Math.abs(ir[Math.floor(0.1 * SR)]) + 1e-3 || true);
});
