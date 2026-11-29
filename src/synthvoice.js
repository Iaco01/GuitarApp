// Web Audio side of the synth guitar: the strings of guitarsynth.js as AudioBuffers (rendered once per pitch, dynamic and
// timbre, and kept), played with an envelope, the glides and the vibrato of the note, into the bus of the instrument
// (the amp: filter, saturation, cabinet; the room reverb), one volume and a limiter.

import { renderString, instrumentOf, isInstrument, DEFAULT_INSTRUMENT, ampCurve, reverbImpulse, SYNTH_VOICE_LEVEL } from './guitarsynth.js';

const SV_BUFFER_SEC = 3;
const SV_CACHE_MAX = 90;
const SV_MAX_VOICES = 30;

const dbOfQ = (q) => 20 * Math.log10(Math.max(0.01, q));

function svFilterNode(ctx, sec) {
  const f = ctx.createBiquadFilter();
  f.type = sec.type;
  f.frequency.value = Math.min(sec.f, ctx.sampleRate * 0.45);
  if (sec.type === 'peaking') { f.Q.value = sec.q || 1; f.gain.value = sec.gain || 0; } else if (sec.type === 'highshelf') f.gain.value = sec.gain || 0;
  else f.Q.value = dbOfQ(sec.q || 0.7);
  return f;
}

// The bus of an instrument as Web Audio nodes (shared by the synth and the sampler): input -> [pre filter] -> [input gain ->
// saturation] -> cabinet -> dry + reverb -> `dest`. `bus`: { pre, drive, cab, reverb, level } (see guitarsynth.js); `irCache`: Map of the
// impulse responses by `irKey`. Returns { input, nodes } (the nodes, to disconnect them).
export function createVoiceBus(ctx, bus, dest, irCache, irKey) {
  const nodes = [];
  const input = ctx.createGain();
  nodes.push(input);
  let tail = input;
  const chain = (node) => { tail.connect(node); tail = node; nodes.push(node); };
  if (bus.pre) chain(svFilterNode(ctx, bus.pre));
  if (bus.drive) {
    const pre = ctx.createGain();
    pre.gain.value = bus.drive.pre;
    chain(pre);
    const ws = ctx.createWaveShaper();
    ws.curve = ampCurve(bus.drive);
    ws.oversample = '4x';
    chain(ws);
  }
  for (const sec of bus.cab) chain(svFilterNode(ctx, sec));
  const dry = ctx.createGain();
  const mix = bus.reverb ? bus.reverb.mix : 0;
  dry.gain.value = (1 - mix * 0.5) * bus.level;
  tail.connect(dry);
  dry.connect(dest);
  nodes.push(dry);
  if (bus.reverb) {
    let ir = irCache.get(irKey);
    if (!ir) {
      const data = reverbImpulse(ctx.sampleRate, bus.reverb.seconds, bus.reverb.damp);
      ir = ctx.createBuffer(1, data.length, ctx.sampleRate);
      ir.getChannelData(0).set(data);
      irCache.set(irKey, ir);
    }
    const conv = ctx.createConvolver();
    conv.normalize = false;
    conv.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = mix * bus.level;
    tail.connect(conv);
    conv.connect(wet);
    wet.connect(dest);
    nodes.push(conv, wet);
  }
  return { input, nodes };
}

// engine: { play(note, when), silence(futureOnly), setVolume(v), setInstrument(id), prewarm(notes), destroy() } on the context `ctx`.
export function createSynthEngine(ctx, { instrument = DEFAULT_INSTRUMENT } = {}) {
  const master = ctx.createGain();
  master.gain.value = 0.7;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 10;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.15;
  master.connect(limiter);
  limiter.connect(ctx.destination);
  let cache = new Map();
  let voices = [];
  let current = isInstrument(instrument) ? instrument : DEFAULT_INSTRUMENT;
  let busIn = null;
  let busNodes = [];
  let warmTimer = null;
  const irCache = new Map();

  // the amp and the room of the instrument: busIn -> [pre filter] -> [input gain -> saturation] -> cabinet -> dry + reverb -> master
  function buildBus() {
    for (const n of busNodes) { try { n.disconnect(); } catch { /* ignore */ } }
    const made = createVoiceBus(ctx, instrumentOf(current).bus, master, irCache, current);
    busIn = made.input;
    busNodes = made.nodes;
  }
  buildBus();

  const bucketOf = (vel) => (vel > 0.62 ? 2 : vel > 0.34 ? 1 : 0);
  const VEL_OF_BUCKET = [0.3, 0.55, 0.85];

  function bufferFor(hz, bucket) {
    const step = Math.round(1200 * Math.log2(hz) / 2); // 2 cent steps
    const key = `${current}|${step}|${bucket}`;
    let b = cache.get(key);
    if (b) {
      cache.delete(key);
      cache.set(key, b);
      return b;
    }
    const data = renderString(2 ** (step * 2 / 1200), { instrument: current, vel: VEL_OF_BUCKET[bucket], sampleRate: ctx.sampleRate, seconds: SV_BUFFER_SEC });
    b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.getChannelData(0).set(data);
    cache.set(key, b);
    if (cache.size > SV_CACHE_MAX) cache.delete(cache.keys().next().value);
    return b;
  }

  function drop(v) {
    voices = voices.filter((x) => x !== v);
  }

  function stopVoice(v, at, fade) {
    try {
      v.gain.gain.cancelScheduledValues(at);
      v.gain.gain.setTargetAtTime(0, at, fade / 4);
      v.src.stop(at + fade);
      if (v.lfo) v.lfo.stop(at + fade);
    } catch { /* already stopped */ }
  }

  return {
    get instrument() { return current; },
    // The note: { hz, vel, startSec..., glide, legato, mute, damp, vibrato, endSec } at ctx time `when`.
    play(note, when) {
      const now = ctx.currentTime;
      const t0 = Math.max(when, now);
      const dur = Math.max(0.04, note.endSec - note.startSec);
      const startHz = note.glide && note.glide.startHz ? note.glide.startHz : note.hz;
      const src = ctx.createBufferSource();
      src.buffer = bufferFor(note.mute ? note.hz : startHz, note.legato ? 0 : bucketOf(note.vel));
      const gain = ctx.createGain();
      const peak = Math.min(1, note.vel * (note.mute ? 0.6 : 1)) * SYNTH_VOICE_LEVEL;
      // a quick attack (no click: the buffer starts from silence), the natural decay of the string; at the end of the note
      // the string is damped at once when the next note takes it (or the hand mutes it), else it dies away on its own
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.0015);
      const endAt = t0 + dur;
      const tau = note.mute ? 0.012 : note.damp ? 0.02 : 0.12;
      gain.gain.setValueAtTime(peak, Math.max(t0 + 0.002, endAt));
      gain.gain.setTargetAtTime(0, Math.max(t0 + 0.002, endAt), tau);
      src.connect(gain);
      gain.connect(busIn);
      const v = { src, gain, when: t0, lfo: null };
      if (note.glide) {
        const g = note.glide;
        const target = 1200 * Math.log2(g.hz / startHz);
        src.detune.setValueAtTime(0, t0);
        src.detune.setValueAtTime(0, t0 + g.from * dur);
        src.detune.linearRampToValueAtTime(target, t0 + Math.max(g.to, g.from + 0.02) * dur);
      }
      if (note.vibrato) {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 5.3;
        depth.gain.setValueAtTime(0, t0);
        depth.gain.setValueAtTime(0, t0 + 0.2);
        depth.gain.linearRampToValueAtTime(22, t0 + 0.55);
        lfo.connect(depth);
        depth.connect(src.detune);
        lfo.start(t0);
        lfo.stop(endAt + tau * 8 + 0.05);
        v.lfo = lfo;
      }
      src.onended = () => drop(v);
      src.start(t0);
      src.stop(endAt + tau * 8 + 0.02);
      voices.push(v);
      if (voices.length > SV_MAX_VOICES) stopVoice(voices.shift(), ctx.currentTime, 0.04);
    },
    // Stops the notes: the ones that have not started yet (futureOnly) or all of them, with a short fade (no click).
    silence(futureOnly) {
      const now = ctx.currentTime;
      const keep = [];
      for (const v of voices) {
        if (futureOnly && v.when <= now) { keep.push(v); continue; }
        if (v.when > now) { try { v.src.stop(now); if (v.lfo) v.lfo.stop(now); } catch { /* ignore */ } } else stopVoice(v, now, 0.05);
      }
      voices = keep;
    },
    setVolume(v) {
      const x = Math.min(1, Math.max(0, v));
      master.gain.setTargetAtTime(x * x * 1.1, ctx.currentTime, 0.02);
    },
    // Another timbre: the notes already sounding finish with the old bus, the next ones use the new.
    setInstrument(id) {
      const next = isInstrument(id) ? id : DEFAULT_INSTRUMENT;
      if (next === current) return;
      current = next;
      cache = new Map();
      buildBus();
    },
    // Renders the buffers of a note plan a few at a time while the page is idle, so that the first pass does not stall the clock.
    prewarm(plan) {
      if (warmTimer !== null) clearTimeout(warmTimer);
      const todo = [];
      const seen = new Set();
      for (const n of plan) {
        const k = Math.round(1200 * Math.log2(n.hz) / 2) + '|' + bucketOf(n.vel);
        if (seen.has(k)) continue;
        seen.add(k);
        todo.push(n);
      }
      let i = 0;
      const step = () => {
        warmTimer = null;
        if (i >= todo.length || todo.length > SV_CACHE_MAX) return;
        const n = todo[i++];
        try { bufferFor(n.hz, bucketOf(n.vel)); } catch { /* ignore */ }
        warmTimer = setTimeout(step, 4);
      };
      warmTimer = setTimeout(step, 50);
    },
    destroy() {
      if (warmTimer !== null) clearTimeout(warmTimer);
      voices = [];
      cache.clear();
      try { master.disconnect(); limiter.disconnect(); for (const n of busNodes) n.disconnect(); } catch { /* ignore */ }
    },
  };
}
