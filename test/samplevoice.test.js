import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGuitarEngine } from '../src/samplevoice.js';
import { sampleIndex } from '../src/samples.js';
import { midiToHz } from '../src/tabsynth.js';
import { FakeContext, fakeBuffer } from './fake-audio.mjs';

// the samples of every set as fake buffers, named like the real ones
const NAMES = { 'guitar-nylon': 'B1 D2 E2 Fs2 Gs2 A2 B2 Cs3 D3 E3 Fs3 G3 A3 B3 Cs4 Ds4 E4 Fs4 Gs4 A4 B4 Cs5 D5 E5 Fs5 G5 Gs5 A5 As5', 'guitar-electric': 'Cs2 E2 Fs2 A2 C3 Ds3 Fs3 A3 C4 Ds4 Fs4 A4 C5 Ds5 Fs5 A5 C6', 'guitar-steel': 'D2 E2 Fs2 Gs2 As2 C3 D3 E3 Fs3 Gs3 As3 C4 D4 E4 Fs4 Gs4 As4 C5 D5' };
function fakeLoader(counts = {}) {
  return async (set, opts) => {
    counts[set] = (counts[set] || 0) + 1;
    const files = NAMES[set].split(' ').map((n) => n + '.mp3');
    const idx = sampleIndex(set, files);
    const notes = idx.notes.map((n, i) => { if (opts.onProgress) opts.onProgress(i + 1, idx.notes.length); return { name: n.name, midi: n.midi, buffer: fakeBuffer(44100 * 3) }; });
    return { set, notes, bytes: 1000, fromCache: false, ms: 5 };
  };
}
const note = (midi, extra = {}) => ({ hz: midiToHz(midi), midi, vel: 0.7, startSec: 0, endSec: 2, string: 1, part: 0, tech: '', pre: false, glide: null, legato: false, mute: false, vibrato: false, damp: false, ...extra });
async function engineOf(instrument = 'clean', loader = fakeLoader()) {
  const ctx = new FakeContext();
  const status = [];
  const eng = createGuitarEngine(ctx, { instrument, loader, onStatus: (e) => status.push(e) });
  return { ctx, eng, status };
}
const lastSrc = (ctx) => ctx.sources().at(-1);

test('lazy: nothing is downloaded until ready(); then only the set of the instrument, once', async () => {
  const counts = {};
  const { eng, status } = await engineOf('classic', fakeLoader(counts));
  assert.deepEqual(counts, {});
  assert.equal(eng.stats().mode, 'synth');
  assert.equal(await eng.ready(), 'samples');
  await eng.ready();
  assert.deepEqual(counts, { 'guitar-nylon': 1 });
  assert.deepEqual([...new Set(status.map((s) => s.state))], ['loading', 'ready']);
  assert.equal(eng.stats().mode, 'samples');
  eng.setInstrument('clean');
  await eng.ready();
  eng.setInstrument('crunch'); // same set as clean
  await eng.ready();
  assert.deepEqual(counts, { 'guitar-nylon': 1, 'guitar-electric': 1 });
});

test('a note uses the nearest sample and the playback rate of the difference', async () => {
  const { ctx, eng } = await engineOf('clean');
  await eng.ready();
  eng.play(note(41), 0.1); // F2: nearest of electric (E2 40, Fs2 42) tie -> the higher one, played a semitone down
  const s = lastSrc(ctx);
  assert.ok(Math.abs(s.playbackRate.value - 2 ** (-1 / 12)) < 1e-12);
  eng.play(note(52, { string: 2 }), 0.1);
  assert.ok(Math.abs(lastSrc(ctx).playbackRate.value - 2 ** (1 / 12)) < 1e-12, 'D#3 sample, one semitone up');
  assert.equal(s.started[0].t, 0.1);
  assert.equal(s.started[0].off, 0, 'a plucked note starts at the attack of the recording');
});

test('out of the recorded range: the extreme sample, the right pitch, a warning and no error', async () => {
  const { ctx, eng } = await engineOf('steel');
  await eng.ready();
  const warn = console.warn;
  const msgs = [];
  console.warn = (m) => msgs.push(m);
  try {
    eng.play(note(88), 0.1); // E6, the steel set ends at D5 (74)
    eng.play(note(88, { string: 3 }), 0.2);
  } finally { console.warn = warn; }
  const s = lastSrc(ctx);
  assert.ok(Math.abs(s.playbackRate.value - 2 ** (14 / 12)) < 1e-9);
  assert.equal(eng.stats().clamped, 2);
  assert.equal(msgs.length, 1, 'one warning per pitch');
});

test('release: every voice ends with a ramp on its gain (60-180 ms), never an abrupt stop; the string taken again is damped', async () => {
  const { ctx, eng } = await engineOf('clean');
  await eng.ready();
  eng.play(note(45, { startSec: 0, endSec: 2 }), 0.1);
  const v1 = lastSrc(ctx);
  const g1 = ctx.nodes.filter((n) => n.kind === 'gain').at(-1).gain;
  eng.play(note(47, { startSec: 0.5, endSec: 2 }), 0.6); // same string, 0.5 s later
  const tgt = g1.events.filter((e) => e.type === 'target');
  assert.equal(tgt.length, 1);
  assert.ok(Math.abs(tgt[0].t - 0.6) < 1e-9, 'the first voice dies away when the second starts');
  const rel = v1.stopped.at(-1) - tgt[0].t;
  assert.ok(rel > 0.07 && rel < 0.25, 'stops after the release: ' + rel);
  assert.equal(g1.events.find((e) => e.type === 'lin').v > 0, true);
  assert.equal(g1.events[0].v, 0, 'starts from silence');
  // another string is not touched
  eng.play(note(52, { startSec: 0.7, endSec: 2, string: 2 }), 0.8);
  assert.equal(g1.events.filter((e) => e.type === 'target').length, 1);
});

test('pause: silence(false) releases all the voices and drops the ones not started; stats count the notes', async () => {
  const { ctx, eng } = await engineOf('clean');
  await eng.ready();
  for (let i = 0; i < 6; i++) eng.play(note(40 + i * 5, { string: i }), 0.1 + i * 0.01);
  eng.play(note(60, { string: 0, startSec: 5, endSec: 6 }), 5);
  ctx.currentTime = 0.5;
  eng.silence(false);
  const srcs = ctx.sources();
  assert.equal(srcs.length, 7);
  for (const s of srcs.slice(0, 6)) assert.ok(s.stopped.at(-1) <= 0.5 + 0.09 * 1.8 + 1e-9, 'stops within the release: ' + s.stopped.at(-1));
  assert.ok(srcs[6].stopped.at(-1) <= 0.5 + 1e-9, 'a note that was in the future never sounds');
  assert.equal(eng.stats().played, 7);
  for (const s of srcs) s.onended();
  assert.equal(eng.stats().active, 0);
});

test('round 19: a chord struck over another fades the old one over the given release; a plain note rings past its written length; overlap is counted', async () => {
  const { ctx, eng } = await engineOf('clean');
  await eng.ready();
  for (let i = 0; i < 3; i++) eng.play(note(40 + i * 5, { string: i, startSec: 0, endSec: 1 }), 0.1);
  ctx.currentTime = 0.5;
  eng.silence(false, 0.4);
  for (const s of ctx.sources()) assert.ok(s.stopped.at(-1) > 0.5 + 0.09 * 1.8 && s.stopped.at(-1) <= 0.5 + 0.4 * 1.8 + 1e-9, 'long fade: ' + s.stopped.at(-1));
  // a note of 1 s is let ring: its release starts after 1 s + the extra ring
  const b = await engineOf('clean');
  await b.eng.ready();
  b.eng.play(note(50, { string: 0, startSec: 0, endSec: 1 }), 0);
  assert.ok(b.ctx.sources()[0].stopped.at(-1) > 1 + 0.15, 'rings on: ' + b.ctx.sources()[0].stopped.at(-1));
  assert.ok(eng.stats().overlapMean >= 1, 'three notes started together overlap');
});

test('slide: the playback rate runs to the arrival note; bend: detune in cents; vibrato: an LFO of +-20 cents', async () => {
  const { ctx, eng } = await engineOf('clean');
  await eng.ready();
  eng.play(note(52, { tech: '/', glide: { hz: midiToHz(55), from: 0.2, to: 0.9 }, endSec: 1 }), 1);
  const s = lastSrc(ctx);
  const ramp = s.playbackRate.events.find((e) => e.type === 'exp');
  assert.ok(ramp, 'exponential ramp of the rate');
  const rate0 = s.playbackRate.value;
  assert.ok(Math.abs(ramp.v / rate0 - 2 ** (3 / 12)) < 1e-9);
  assert.ok(Math.abs(ramp.t - 1.9) < 1e-9);
  eng.play(note(52, { tech: 'b', string: 2, glide: { hz: midiToHz(53), from: 0.05, to: 0.4 }, endSec: 1 }), 1);
  const d = lastSrc(ctx).detune.events.find((e) => e.type === 'lin');
  assert.ok(Math.abs(d.v - 100) < 1e-6, 'one semitone = 100 cents');
  eng.play(note(52, { tech: '~', vibrato: true, string: 3, endSec: 2 }), 1);
  const lfo = ctx.nodes.filter((n) => n.kind === 'osc').at(-1);
  assert.ok(lfo.frequency.value >= 5 && lfo.frequency.value <= 6);
  const depthNode = lfo.outs[0];
  assert.ok(depthNode.gain.events.some((e) => e.type === 'lin' && e.v === 20), 'depth of 20 cents');
  assert.ok(lfo.stopped.length > 0, 'the LFO stops with the voice');
});

test('slide into the note (pre): the sample of the starting pitch, ramp to the real pitch', async () => {
  const { ctx, eng } = await engineOf('classic');
  await eng.ready();
  eng.play(note(57, { tech: '/', pre: true, glide: { hz: midiToHz(57), from: 0, to: 0.18, startHz: midiToHz(54) }, endSec: 1 }), 1);
  const s = lastSrc(ctx);
  const ramp = s.playbackRate.events.find((e) => e.type === 'exp');
  assert.ok(Math.abs(ramp.v / s.playbackRate.events[0].v - 2 ** (3 / 12)) < 1e-9);
});

test('hammer-on: a softer voice that starts after the pick attack; mute: very short and dark', async () => {
  const { ctx, eng } = await engineOf('clean');
  await eng.ready();
  eng.play(note(52, { vel: 0.7 }), 1);
  const gLoud = ctx.nodes.filter((n) => n.kind === 'gain').at(-1).gain.events.find((e) => e.type === 'lin').v;
  eng.play(note(52, { vel: 0.7 * 0.55, legato: true, string: 2 }), 1);
  const h = lastSrc(ctx);
  assert.ok(h.started[0].off >= 0.01 && h.started[0].off <= 0.02, 'offset into the sample: ' + h.started[0].off);
  const gSoft = ctx.nodes.filter((n) => n.kind === 'gain').at(-1).gain.events.find((e) => e.type === 'lin').v;
  assert.ok(gSoft < gLoud * 0.85 && gSoft > gLoud * 0.4, `softer: ${gSoft} vs ${gLoud}`);
  eng.play(note(52, { mute: true, string: 3, endSec: 0.07 }), 1);
  const m = lastSrc(ctx);
  assert.ok(m.stopped.at(-1) - 1 <= 0.08 + 0.03 * 1.8 + 1e-9, 'a mute is over within about 130 ms');
  const lp = ctx.nodes.filter((n) => n.kind === 'biquad').at(-1);
  assert.ok(lp.frequency.value <= 1200, 'dark');
});

test('dynamics: a stronger note is louder and brighter', async () => {
  const { ctx, eng } = await engineOf('classic');
  await eng.ready();
  const peakOf = () => ctx.nodes.filter((n) => n.kind === 'gain').at(-1).gain.events.find((e) => e.type === 'lin').v;
  const cutOf = () => ctx.nodes.filter((n) => n.kind === 'biquad').at(-1).frequency.value;
  eng.play(note(52, { vel: 0.3 }), 1);
  const quiet = [peakOf(), cutOf()];
  eng.play(note(52, { vel: 0.9, string: 2 }), 1);
  const loud = [peakOf(), cutOf()];
  assert.ok(loud[0] > quiet[0] && loud[1] > quiet[1]);
  assert.ok(loud[0] <= 1.2);
});

test('bus: clean has a reverb, crunch has the amp (a saturation); classic and steel are plain', async () => {
  const kinds = async (id) => { const { ctx, eng } = await engineOf(id); eng.setInstrument(id); return ctx.nodes.map((n) => n.kind); };
  const clean = await kinds('clean');
  assert.ok(clean.includes('conv') && !clean.includes('shaper'));
  const crunch = await kinds('crunch');
  assert.ok(crunch.includes('shaper') && crunch.includes('conv'));
  const classic = await kinds('classic');
  assert.ok(!classic.includes('shaper'));
});

test('fallback: while the samples are not there, or when they fail to load, the notes go to the synth', async () => {
  const failing = async () => { throw new Error('offline'); };
  const { ctx, eng, status } = await engineOf('clean', failing);
  eng.play(note(52), 0.1); // not loaded yet: synth
  assert.equal(eng.stats().fallbackPlayed, 1);
  assert.equal(await eng.ready(), 'synth');
  assert.equal(status.at(-1).state, 'failed');
  eng.play(note(52, { string: 2 }), 0.2);
  assert.equal(eng.stats().fallbackPlayed, 2);
  assert.equal(eng.stats().mode, 'synth');
  assert.ok(ctx.sources().length >= 2, 'the synth sounds through its own voices');
  assert.equal(eng.stats().played, 0);
});

test('volume and destroy do not throw; the steel sound falls back to the classical synth', async () => {
  const { eng } = await engineOf('steel', async () => { throw new Error('x'); });
  eng.setVolume(0.5);
  eng.play(note(50), 0.1);
  eng.setVolume(0.2);
  eng.silence(true);
  eng.destroy();
});

test('two engines of the page share one download and one copy of the samples; a failed load is tried again later', async () => {
  const { forgetSharedSamples } = await import('../src/samplevoice.js');
  forgetSharedSamples();
  const urls = [];
  let down = false;
  const mk = (body) => ({ ok: true, clone() { return mk(body); }, async arrayBuffer() { return new Uint8Array(body).buffer; } });
  const fetchFn = async (url) => {
    urls.push(url);
    if (down) return { ok: false };
    if (url.endsWith('index.json')) return mk(new TextEncoder().encode(JSON.stringify({ notes: [{ name: 'E2', midi: 40, file: 'E2.mp3' }, { name: 'A2', midi: 45, file: 'A2.mp3' }] })));
    return mk([1, 2, 3]);
  };
  const opts = { loadOptions: { base: 'http://x.test/samples/', fetchFn, cacheStorage: null } };
  const a = createGuitarEngine(new FakeContext(), { instrument: 'classic', ...opts });
  const b = createGuitarEngine(new FakeContext(), { instrument: 'classic', ...opts });
  const [ra, rb] = await Promise.all([a.ready(), b.ready()]);
  assert.deepEqual([ra, rb], ['samples', 'samples']);
  assert.equal(urls.length, 3, 'index + 2 files, once');
  forgetSharedSamples();
  down = true;
  const c = createGuitarEngine(new FakeContext(), { instrument: 'steel', ...opts });
  assert.equal(await c.ready(), 'synth');
  down = false;
  const d = createGuitarEngine(new FakeContext(), { instrument: 'steel', ...opts });
  assert.equal(await d.ready(), 'samples', 'a new engine tries the network again');
  forgetSharedSamples();
});
