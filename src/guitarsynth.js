// Guitar timbres for the tab player (pure, runs in Node): classical (nylon), clean electric, crunch electric.
//
// The string is an extended Karplus-Strong waveguide (Jaffe & Smith): a delay line with a frequency dependent loss filter
// (a one-pole low-pass, so the high partials die first), allpass dispersion (a little stiffness: the partials come out slightly
// sharp), a fractional delay allpass solved so that the pitch is exact at the fundamental (the phase delay of every filter of
// the loop is counted), and an excitation that is not white noise: a short smooth pulse whose width follows the dynamics, with
// the comb of the pluck position, plus a touch of pick noise.
//   classical: "commuted" synthesis (Smith, Karjalainen): the response of the body (a sum of damped modes: air mode, top plate,
//     higher modes, a little noise) is convolved into the excitation, so the string rings through the body.
//   electric: no body; the output goes through the comb of the pickup position and a pickup resonance; the amp (a pre filter, a
//     soft saturation, the cabinet filters) and the room reverb are a bus shared by all the strings, described here as data
//     (INSTRUMENTS[x].bus) and built with Web Audio nodes in synthvoice.js; renderPlan() below mirrors that bus in plain
//     samples so that the sound can be measured in Node.

import { fftInPlace } from './analysis/fft.js';

export const INSTRUMENT_LIST = [
  { id: 'classic', label: 'Classica' },
  { id: 'clean', label: 'Elettrica pulita' },
  { id: 'crunch', label: 'Elettrica crunch' },
];
export const DEFAULT_INSTRUMENT = 'clean';

export const INSTRUMENTS = {
  classic: {
    t60: 2.6, t60Exp: 0.4, t60Min: 0.9, t60Max: 4.5, // seconds of the fundamental at 110 Hz, how it shortens with the pitch
    lossPole: 0.36, // the one-pole low-pass of the loop: higher = darker
    dispersion: 0.015,
    pluck: 0.16, // pluck position (fraction of the string)
    width: 0.0008, // seconds of the excitation pulse at a medium dynamic (a finger: wide, soft)
    pickNoise: 0.05,
    body: true,
    pickup: null,
    bus: { pre: null, drive: 0, cab: [{ type: 'highpass', f: 55, q: 0.7 }, { type: 'highshelf', f: 4500, gain: -4 }], reverb: { mix: 0.22, seconds: 0.7, damp: 0.5 }, level: 1.75 },
  },
  clean: {
    t60: 6.0, t60Exp: 0.4, t60Min: 2.0, t60Max: 9,
    lossPole: 0.28,
    dispersion: 0.05,
    pluck: 0.13,
    width: 0.00035,
    pickNoise: 0.1,
    body: false,
    pickup: { pos: 0.17, resF: 4200, resQ: 1.6 }, // between the neck and the middle pickup
    bus: {
      pre: { type: 'highpass', f: 70, q: 0.7 },
      drive: { pre: 1.5, k: 1.6, asym: 0.08 },
      cab: [{ type: 'highpass', f: 80, q: 0.7 }, { type: 'peaking', f: 2500, q: 1.1, gain: 4 }, { type: 'peaking', f: 180, q: 0.9, gain: 2 }, { type: 'lowpass', f: 5000, q: 0.7 }, { type: 'lowpass', f: 5600, q: 0.6 }],
      reverb: { mix: 0.16, seconds: 0.9, damp: 0.6 }, level: 0.9,
    },
  },
  crunch: {
    t60: 6.0, t60Exp: 0.4, t60Min: 2.0, t60Max: 9,
    lossPole: 0.28,
    dispersion: 0.05,
    pluck: 0.11,
    width: 0.0003,
    pickNoise: 0.12,
    body: false,
    pickup: { pos: 0.1, resF: 3600, resQ: 1.8 }, // bridge pickup
    bus: {
      pre: { type: 'highpass', f: 220, q: 0.8 },
      drive: { pre: 7, k: 2.4, asym: 0.22 },
      cab: [{ type: 'highpass', f: 90, q: 0.7 }, { type: 'peaking', f: 2500, q: 1.2, gain: 3 }, { type: 'peaking', f: 140, q: 1, gain: 3 }, { type: 'lowpass', f: 4200, q: 0.7 }, { type: 'lowpass', f: 4800, q: 0.6 }],
      reverb: { mix: 0.1, seconds: 0.6, damp: 0.7 }, level: 0.33,
    },
  },
};

export const instrumentOf = (id) => INSTRUMENTS[id] || INSTRUMENTS[DEFAULT_INSTRUMENT];
export const isInstrument = (id) => Object.prototype.hasOwnProperty.call(INSTRUMENTS, id);

function gsRand(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296 * 2 - 1;
  };
}

// ---- phase delay of the filters of the loop (samples) ----
const onePolePhaseDelay = (a, w) => Math.atan2(a * Math.sin(w), 1 - a * Math.cos(w)) / w;
const onePoleMag = (a, w) => (1 - a) / Math.sqrt(1 + a * a - 2 * a * Math.cos(w));
function allpassPhaseDelay(c, w) {
  const phase = Math.atan2(-Math.sin(w), c + Math.cos(w)) - Math.atan2(-c * Math.sin(w), 1 + c * Math.cos(w));
  return -phase / w;
}

// ---- body of the classical guitar: damped modes (air, top plate, higher modes) and a little filtered noise ----
const bodyCache = new Map();
const BODY_MODES = [
  // Hz, decay time constant (s), amplitude
  [98, 0.13, 0.4], [104, 0.08, 0.25], [205, 0.09, 0.42], [221, 0.06, 0.2], [398, 0.06, 0.28], [552, 0.05, 0.24], [803, 0.04, 0.18], [1180, 0.03, 0.12], [1650, 0.022, 0.08], [2300, 0.015, 0.05],
];
export function bodyImpulse(sampleRate) {
  let h = bodyCache.get(sampleRate);
  if (h) return h;
  const len = Math.floor(0.3 * sampleRate);
  h = new Float32Array(len);
  const rnd = gsRand(7);
  for (const [f, tau, amp] of BODY_MODES) {
    const w = 2 * Math.PI * f / sampleRate;
    for (let i = 0; i < len; i++) h[i] += amp * 0.5 * Math.exp(-i / (tau * sampleRate)) * Math.sin(w * i);
  }
  let lp = 0;
  for (let i = 0; i < len; i++) {
    lp += 0.3 * (rnd() - lp);
    h[i] += 0.06 * lp * Math.exp(-i / (0.05 * sampleRate));
  }
  h[0] += 1.0; // the direct sound of the string
  let peak = 1e-9;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(h[i]));
  for (let i = 0; i < len; i++) h[i] /= peak;
  bodyCache.set(sampleRate, h);
  return h;
}

// ---- biquads (RBJ). q of low/high-pass is linear here (Web Audio takes decibels: synthvoice converts) ----
export function biquadCoefs(sec, sr) {
  const w = 2 * Math.PI * Math.min(sec.f, sr * 0.45) / sr;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const q = sec.q || 0.7;
  const alpha = sw / (2 * q);
  let b0; let b1; let b2; let a0; let a1; let a2;
  if (sec.type === 'lowpass') {
    b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
  } else if (sec.type === 'highpass') {
    b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
  } else if (sec.type === 'peaking') {
    const A = 10 ** ((sec.gain || 0) / 40);
    b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A;
  } else { // highshelf, slope 1
    const A = 10 ** ((sec.gain || 0) / 40);
    const al = (sw / 2) * Math.sqrt(2);
    const t = 2 * Math.sqrt(A) * al;
    b0 = A * ((A + 1) + (A - 1) * cw + t); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - t);
    a0 = (A + 1) - (A - 1) * cw + t; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - t;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

export function biquadRun(x, sec, sr) {
  const c = biquadCoefs(sec, sr);
  const y = new Float32Array(x.length);
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

// ---- the string ----
// Dry sound of one note (the string, and the body or the pickup): Float32Array of seconds * sampleRate samples,
// peak 1 in its first 0.2 s, a short fade at the very end. vel 0..1.
export function renderString(hz, { instrument = DEFAULT_INSTRUMENT, vel = 0.8, sampleRate = 44100, seconds = 3, seed = 1 } = {}) {
  const P = instrumentOf(instrument);
  const sr = sampleRate;
  const total = Math.max(1, Math.floor(seconds * sr));
  const out = new Float32Array(total);
  const w0 = 2 * Math.PI * hz / sr;
  const rnd = gsRand(seed * 977 + Math.round(hz * 10));
  const t60 = Math.min(P.t60Max, Math.max(P.t60Min, P.t60 * (110 / hz) ** P.t60Exp));
  const a = P.lossPole;
  const dK = Math.min(0.3, P.dispersion * Math.min(1.5, Math.max(0.6, (220 / hz) ** 0.3)));
  const dispC = -dK;
  const dispSections = dK > 0.001 ? 2 : 0;
  // loop gain at the fundamental: 60 dB in t60 seconds
  const trips = hz * t60;
  const target = 10 ** (-3 / trips);
  const g = Math.min(0.99995, target / onePoleMag(a, w0));
  // delays: the integer line takes what the filters leave, the allpass the rest (solved at the fundamental)
  const T = sr / hz;
  const dFilters = onePolePhaseDelay(a, w0) + dispSections * allpassPhaseDelay(dispC, w0);
  const N = Math.max(2, Math.floor(T - dFilters - 0.7));
  const R = T - dFilters - N;
  let lo = -0.9;
  let hi = 0.9;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (allpassPhaseDelay(mid, w0) > R) lo = mid; else hi = mid;
  }
  const c = (lo + hi) / 2;

  // excitation: a smooth pulse (width follows the dynamics) with the comb of the pluck position, pick noise, the body
  const W = Math.max(4, Math.round(sr * P.width * (1.45 - 0.7 * Math.min(1, Math.max(0, vel)))));
  let lenX = W + 8;
  const pulse = new Float32Array(lenX);
  for (let i = 0; i < W; i++) pulse[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 1) / (W + 1));
  let x = pulse;
  if (P.body) {
    const h = bodyImpulse(sr);
    const conv = new Float32Array(W + h.length);
    for (let i = 0; i < W; i++) {
      const p = pulse[i];
      if (p === 0) continue;
      for (let j = 0; j < h.length; j++) conv[i + j] += p * h[j];
    }
    x = conv;
  }
  const k = Math.max(1, Math.round(P.pluck * T));
  const inj = new Float32Array(x.length + k);
  for (let i = 0; i < x.length; i++) { inj[i] += x[i]; inj[i + k] -= x[i]; }
  // pick noise: a few ms of noise with a differentiator, so it is bright and has no DC
  const nLen = Math.round(sr * 0.004);
  let prevN = 0;
  for (let i = 0; i < nLen && i < inj.length; i++) {
    const nz = rnd();
    inj[i] += P.pickNoise * 0.5 * (nz - prevN) * Math.exp(-i / (nLen * 0.35)) * (0.5 + vel);
    prevN = nz;
  }

  // the loop
  const ring = new Float32Array(N);
  let idx = 0;
  let lp = 0;
  let d1x = 0; let d1y = 0; let d2x = 0; let d2y = 0;
  let fx = 0; let fy = 0;
  const raw = new Float32Array(total);
  for (let n = 0; n < total; n++) {
    const y = ring[idx];
    lp = (1 - a) * y + a * lp;
    let v = lp;
    if (dispSections > 0) {
      let o = dispC * v + d1x - dispC * d1y; d1x = v; d1y = o; v = o;
      o = dispC * v + d2x - dispC * d2y; d2x = v; d2y = o; v = o;
    }
    const o = c * v + fx - c * fy;
    fx = v; fy = o;
    const w = o * g + (n < inj.length ? inj[n] : 0);
    ring[idx] = w;
    raw[n] = w; // the output is taken where the excitation enters: no latency of one period
    idx = idx + 1 === N ? 0 : idx + 1;
  }

  // the pickup of the electric guitar: the comb of its position, a resonance, a high-pass against the DC
  if (P.pickup) {
    const kq = P.pickup.pos * T;
    const ki = Math.floor(kq);
    const fr = kq - ki;
    for (let n = 0; n < total; n++) {
      const a0 = n - ki >= 0 ? raw[n - ki] : 0;
      const a1 = n - ki - 1 >= 0 ? raw[n - ki - 1] : 0;
      out[n] = raw[n] - (a0 * (1 - fr) + a1 * fr);
    }
    const res = biquadRun(out, { type: 'peaking', f: P.pickup.resF, q: P.pickup.resQ, gain: 5 }, sr);
    out.set(res);
  } else out.set(raw);
  const hp = biquadRun(out, { type: 'highpass', f: 35, q: 0.7 }, sr);
  out.set(hp);

  // level: peak 1 in the first 0.2 s; a fade at the end so that a note that runs out of buffer does not click
  let peak = 1e-9;
  const pk = Math.min(total, Math.floor(0.2 * sr));
  for (let i = 0; i < pk; i++) peak = Math.max(peak, Math.abs(out[i]));
  const fade = Math.min(total, Math.floor(0.12 * sr));
  for (let i = 0; i < total; i++) {
    let m = 1 / peak;
    const left = total - 1 - i;
    if (left < fade) m *= 0.5 - 0.5 * Math.cos(Math.PI * left / fade);
    out[i] *= m;
  }
  return out;
}

// ---- amp and room (data -> samples; the Web Audio bus in synthvoice.js uses the same numbers) ----
// Transfer curve of the amp on [-1, 1]: input gain `pre`, then a soft saturation (tanh) with a little asymmetry, normalised to 1.
export function ampShape(x, d) {
  if (!d) return x;
  const v = Math.max(-1, Math.min(1, x * d.pre));
  const k = d.k;
  const b = d.asym;
  const y = Math.tanh(k * v + b) - Math.tanh(b);
  const n = Math.tanh(k + b) - Math.tanh(b);
  const m = Math.tanh(-k + b) - Math.tanh(b);
  return y >= 0 ? y / n : -y / m;
}

export function ampCurve(d, size = 4096) {
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = ampShape(x / (d ? d.pre : 1), d);
  }
  return curve;
}

// A short room: early reflections then a decaying noise that gets darker. Mono.
export function reverbImpulse(sampleRate, seconds = 0.8, damp = 0.5, seed = 5) {
  const len = Math.floor(seconds * sampleRate);
  const ir = new Float32Array(len);
  const rnd = gsRand(seed);
  let lp = 0;
  const tau = seconds / 6.9 * 0.9; // 60 dB at the end
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const a = 0.15 + 0.8 * damp * Math.min(1, t / seconds * 2);
    lp += (1 - a) * (rnd() - lp);
    ir[i] = lp * Math.exp(-t / tau) * Math.min(1, t / 0.008) * 0.35;
  }
  for (const [ms, amp] of [[7, 0.5], [13, -0.4], [19, 0.35], [29, -0.3], [41, 0.22]]) {
    const i = Math.floor(ms * sampleRate / 1000);
    if (i < len) ir[i] += amp;
  }
  let e = 1e-9;
  for (let i = 0; i < len; i++) e += ir[i] * ir[i];
  const scale = 0.5 / Math.sqrt(e); // the wet signal is about half as strong as the dry one at mix 1
  for (let i = 0; i < len; i++) ir[i] *= scale;
  return ir;
}

// FFT convolution of x with h (both Float32Array); the result has x.length samples.
export function convolve(x, h) {
  let n = 1;
  while (n < x.length + h.length) n <<= 1;
  const ar = new Float64Array(n); const ai = new Float64Array(n);
  const br = new Float64Array(n); const bi = new Float64Array(n);
  ar.set(x); br.set(h);
  fftInPlace(ar, ai); fftInPlace(br, bi);
  for (let i = 0; i < n; i++) {
    const r = ar[i] * br[i] - ai[i] * bi[i];
    const m = ar[i] * bi[i] + ai[i] * br[i];
    ar[i] = r; ai[i] = -m; // conjugate for the inverse through the forward transform
  }
  fftInPlace(ar, ai);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = ar[i] / n;
  return out;
}

function halfband() {
  const taps = 31;
  const h = new Float64Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const m = i - (taps - 1) / 2;
    const s = m === 0 ? 0.5 : Math.sin(Math.PI * m / 2) / (Math.PI * m);
    h[i] = s * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / taps));
    sum += h[i];
  }
  for (let i = 0; i < taps; i++) h[i] /= sum;
  return h;
}

// The saturation at twice the sample rate (less aliasing), like the oversampled WaveShaper of the browser.
function saturate(x, d) {
  if (!d) return x;
  const h = halfband();
  const T = h.length;
  const half = (T - 1) / 2;
  const up = new Float32Array(x.length * 2);
  for (let i = 0; i < x.length; i++) up[2 * i] = x[i] * 2;
  const f1 = new Float32Array(up.length);
  for (let i = 0; i < up.length; i++) {
    let s = 0;
    for (let j = 0; j < T; j++) { const p = i + half - j; if (p >= 0 && p < up.length) s += h[j] * up[p]; }
    f1[i] = ampShape(s, d);
  }
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let s = 0;
    for (let j = 0; j < T; j++) { const p = 2 * i + half - j; if (p >= 0 && p < f1.length) s += h[j] * f1[p]; }
    out[i] = s;
  }
  return out;
}

const SOFT_KNEE = 0.7;
export function softLimit(v) {
  const a = Math.abs(v);
  return a < SOFT_KNEE ? v : Math.sign(v) * (SOFT_KNEE + (1 - SOFT_KNEE) * Math.tanh((a - SOFT_KNEE) / (1 - SOFT_KNEE)));
}

export const SYNTH_MASTER_GAIN = 0.7;
export const SYNTH_VOICE_LEVEL = 0.45; // a note of velocity 1 before the bus

// Envelope of a note as played by the engine: 1.5 ms attack, a release that starts at `dur`: a quick damp (tau 20 ms) when the
// next note takes the string, else the natural fade of a released string (tau 120 ms).
export function noteEnvelope(i, sr, dur, tau) {
  const t = i / sr;
  const att = Math.min(1, t / 0.0015);
  if (t <= dur) return att;
  return att * Math.exp(-(t - dur) / tau);
}

// Renders a note plan (see tabsynth.js buildNotePlan) through the whole chain to mono samples: the dry strings with their
// envelopes, the amp bus, the room, the master level and a soft limiter. `plan` notes: { startSec, endSec, hz, vel, damp, mute, legato }.
export function renderPlan(plan, { instrument = DEFAULT_INSTRUMENT, sampleRate = 44100, seconds = null, reverb = true, limit = true } = {}) {
  const P = instrumentOf(instrument);
  const sr = sampleRate;
  const end = plan.reduce((m, n) => Math.max(m, n.endSec), 0);
  const total = Math.floor((seconds || end + 1.2) * sr);
  let mix = new Float32Array(total);
  const cache = new Map();
  for (const n of plan) {
    const bucket = n.vel > 0.62 ? 2 : n.vel > 0.34 ? 1 : 0;
    const key = Math.round(1200 * Math.log2(n.hz) / 2) + '|' + bucket + '|' + (n.mute ? 1 : 0);
    let dry = cache.get(key);
    if (!dry) {
      dry = renderString(2 ** (Math.round(1200 * Math.log2(n.hz) / 2) * 2 / 1200), { instrument, vel: [0.3, 0.55, 0.85][bucket], sampleRate: sr, seconds: 3 });
      cache.set(key, dry);
    }
    const s0 = Math.floor(n.startSec * sr);
    const dur = Math.max(0.04, n.endSec - n.startSec);
    const peak = Math.min(1, n.vel * (n.mute ? 0.6 : 1)) * SYNTH_VOICE_LEVEL;
    const tau = n.mute ? 0.012 : n.damp ? 0.02 : 0.12;
    for (let i = 0; i < dry.length; i++) {
      const p = s0 + i;
      if (p >= total) break;
      const e = noteEnvelope(i, sr, dur, tau);
      if (e < 1e-5 && i / sr > dur) break;
      mix[p] += dry[i] * peak * e;
    }
  }
  const bus = P.bus;
  if (bus.pre) mix = biquadRun(mix, bus.pre, sr);
  if (bus.drive) mix = saturate(mix, bus.drive);
  for (const sec of bus.cab) mix = biquadRun(mix, sec, sr);
  let wet = null;
  if (reverb && bus.reverb) wet = convolve(mix, reverbImpulse(sr, bus.reverb.seconds, bus.reverb.damp));
  const out = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const v = (mix[i] * (1 - (bus.reverb ? bus.reverb.mix * 0.5 : 0)) + (wet ? wet[i] * bus.reverb.mix : 0)) * bus.level * SYNTH_MASTER_GAIN;
    out[i] = limit ? softLimit(v) : v;
  }
  return out;
}

// ---- measures used by the tests and the report ----
// Pitch (Hz) from the spectrum: a long Hann window, the peaks near the first partials, parabolic interpolation, the median of
// peak / partial number.
export function measurePitch(samples, sampleRate, hzGuess, { from = 0.05, len = 0.5 } = {}) {
  const n0 = Math.floor(from * sampleRate);
  const n = Math.floor(len * sampleRate);
  let size = 1;
  while (size < n * 4) size <<= 1;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < n && n0 + i < samples.length; i++) re[i] = samples[n0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fftInPlace(re, im);
  const mag = (k) => Math.hypot(re[k], im[k]);
  const binHz = sampleRate / size;
  const est = [];
  for (let p = 1; p <= 4; p++) {
    const f = hzGuess * p;
    if (f > sampleRate * 0.4) break;
    const lo = Math.floor(f * 0.97 / binHz);
    const hi = Math.ceil(f * 1.03 / binHz);
    let best = lo;
    for (let k = lo; k <= hi; k++) if (mag(k) > mag(best)) best = k;
    const a = Math.log(mag(best - 1) + 1e-12);
    const b = Math.log(mag(best) + 1e-12);
    const c = Math.log(mag(best + 1) + 1e-12);
    const shift = 0.5 * (a - c) / (a - 2 * b + c);
    est.push((best + shift) * binHz / p);
  }
  est.sort((x, y) => x - y);
  return est[Math.floor(est.length / 2)];
}

// Level (dB) of a partial around `hz` in the window starting at `at` seconds.
export function partialLevelDb(samples, sampleRate, hz, at, len = 0.12) {
  const n0 = Math.floor(at * sampleRate);
  const n = Math.floor(len * sampleRate);
  let size = 1;
  while (size < n * 2) size <<= 1;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < n && n0 + i < samples.length; i++) re[i] = samples[n0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fftInPlace(re, im);
  const binHz = sampleRate / size;
  const lo = Math.floor(hz * 0.98 / binHz);
  const hi = Math.ceil(hz * 1.02 / binHz);
  let m = 1e-12;
  for (let k = lo; k <= hi; k++) m = Math.max(m, Math.hypot(re[k], im[k]));
  return 20 * Math.log10(m);
}

// Time (s) to fall by 60 dB, extrapolated from the slope of the RMS envelope (dB) between `from` and `to` seconds.
export function measureT60(samples, sampleRate, from = 0.3, to = 1.6) {
  const win = Math.floor(0.05 * sampleRate);
  const pts = [];
  for (let t = from; t + 0.05 <= to; t += 0.05) {
    let s = 0;
    const n0 = Math.floor(t * sampleRate);
    for (let i = 0; i < win; i++) s += samples[n0 + i] ** 2;
    pts.push([t + 0.025, 10 * Math.log10(s / win + 1e-20)]);
  }
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p[0], 0) / n;
  const my = pts.reduce((a, p) => a + p[1], 0) / n;
  let num = 0; let den = 0;
  for (const [x, y] of pts) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
  const slope = num / den; // dB per second (negative)
  return slope < 0 ? -60 / slope : Infinity;
}

// Spectral centroid (Hz) of a window.
export function spectralCentroid(samples, sampleRate, from = 0.1, len = 0.5) {
  const n0 = Math.floor(from * sampleRate);
  const n = Math.floor(len * sampleRate);
  let size = 1;
  while (size < n) size <<= 1;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < n && n0 + i < samples.length; i++) re[i] = samples[n0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fftInPlace(re, im);
  let num = 0; let den = 0;
  for (let k = 1; k < size / 2; k++) {
    const m = Math.hypot(re[k], im[k]);
    num += m * k * sampleRate / size;
    den += m;
  }
  return num / den;
}
