// Web Audio side of the sampled guitar: the recordings of samples.js played with the nearest sample and a playback rate, a release
// envelope on every voice, dynamics (gain and a low-pass), the slides, hammer-ons, bends, vibrato and mutes of the note plan, into the
// bus of the instrument (the amp of the crunch, the room reverb), one volume and a limiter. While the samples are not there (loading,
// no network, no decoder) the notes go to the synth of round 15, which stays as the fallback.
//
// engine: { play(note, when), silence(futureOnly), setVolume(v), setInstrument(id), prewarm(plan), ready(), stats(), destroy() }.

import { createVoiceBus, createSynthEngine } from './synthvoice.js';
import { loadSampleSet, setMemoryBytes } from './sampleload.js';
import { pickSample, midiOfHz, soundOf, isSound, DEFAULT_SOUND, synthFallbackOf, dynamicsOf, RELEASE_TAKEN_SEC, RELEASE_MUTE_SEC, RELEASE_OUT_SEC, RELEASE_STOP_SEC, RING_EXTRA_SEC, HAMMER_OFFSET_SEC } from './samples.js';

const SM_MAX_VOICES = 40;
const SM_VOICE_LEVEL = 0.8; // a sample of velocity 1 before the bus
const SM_LOAD_TIMEOUT_MS = 25000;
const SM_BEND_TECH = 'b^r';
const SM_RETRY_MS = 10000;

// The decoded sets are shared by all the engines of the page (the player and "Prova suono"): one download, one copy in memory. An
// AudioBuffer works on any context. A failed load is forgotten, so that the next try goes to the network again.
const smShared = new Map();
function sharedLoad(ctx, set, opts) {
  let p = smShared.get(set);
  if (!p) {
    p = loadSampleSet(ctx, set, opts);
    smShared.set(set, p);
    p.catch(() => { if (smShared.get(set) === p) smShared.delete(set); });
  }
  return p;
}
export function forgetSharedSamples() { smShared.clear(); }

export function createGuitarEngine(ctx, { instrument = DEFAULT_SOUND, onStatus = null, loader = null, loadOptions = {} } = {}) {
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
  const irCache = new Map();
  const load = loader || ((set, opts) => sharedLoad(ctx, set, opts));
  let current = isSound(instrument) ? instrument : DEFAULT_SOUND;
  let busIn = null;
  let busNodes = [];
  let voices = [];
  const lastOnString = new Map();
  let volume = 0.8;
  let synth = null;
  let activated = false;
  const sets = new Map(); // set name -> { state: 'loading' | 'ready' | 'failed', promise, data, info }
  const stat = { played: 0, fallbackPlayed: 0, clamped: 0, warned: new Set(), overlapSum: 0, onsets: 0 };

  function buildBus() {
    for (const n of busNodes) { try { n.disconnect(); } catch { /* ignore */ } }
    const made = createVoiceBus(ctx, soundOf(current).bus, master, irCache, current);
    busIn = made.input;
    busNodes = made.nodes;
  }
  buildBus();

  const emit = (e) => { if (onStatus) { try { onStatus({ instrument: current, ...e }); } catch { /* ignore */ } } };

  // starts (once) the download of the samples of the current instrument
  function ensureSet() {
    const name = soundOf(current).set;
    let s = sets.get(name);
    if (s) return s;
    s = { name, state: 'loading', data: null, info: null, promise: null };
    sets.set(name, s);
    emit({ state: 'loading', set: name, done: 0, total: 0 });
    s.promise = load(name, { ...loadOptions, onProgress: (done, total) => emit({ state: 'loading', set: name, done, total }) }).then((data) => {
      s.data = data;
      s.state = 'ready';
      s.info = { ms: data.ms, bytes: data.bytes, fromCache: data.fromCache, memoryBytes: setMemoryBytes(data) };
      emit({ state: 'ready', set: name, ...s.info });
      return 'samples';
    }, (err) => {
      s.state = 'failed';
      s.failedAt = Date.now();
      s.error = err && err.message ? err.message : String(err);
      emit({ state: 'failed', set: name, error: s.error });
      return 'synth';
    });
    return s;
  }
  const currentSet = () => {
    const s = sets.get(soundOf(current).set);
    return s && s.state === 'ready' ? s.data : null;
  };

  function fallback() {
    if (!synth) {
      synth = createSynthEngine(ctx, { instrument: synthFallbackOf(current) });
      synth.setVolume(volume);
    }
    return synth;
  }

  const dropVoice = (v) => {
    voices = voices.filter((x) => x !== v);
    if (lastOnString.get(v.key) === v) lastOnString.delete(v.key);
  };

  // The voice dies away from `at` in `rel` seconds (to about -40 dB): a ramp on its gain, then the source stops. A release that is
  // already going to start earlier is kept.
  function release(v, at, rel) {
    const t = Math.max(at, v.t0 + 0.003);
    if (v.releaseAt !== null && v.releaseAt <= t) return;
    try {
      const g = v.gain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(v.peak, t);
      g.setTargetAtTime(0, t, rel / 4.6);
      v.src.stop(t + rel * 1.8);
      if (v.lfo) v.lfo.stop(t + rel * 1.8);
    } catch { /* already stopped */ }
    v.releaseAt = t;
    v.rel = rel;
  }

  function warnRange(setName, midi) {
    stat.clamped++;
    const k = setName + '|' + Math.round(midi);
    if (stat.warned.has(k)) return;
    stat.warned.add(k);
    if (typeof console !== 'undefined' && console.warn) console.warn(`[guitar] nota fuori dai campioni (${setName}, MIDI ${midi.toFixed(1)}): uso il campione piu vicino`);
  }

  function playSample(data, note, when) {
    const snd = soundOf(current);
    const now = ctx.currentTime;
    const t0 = Math.max(when, now);
    const dur = Math.max(0.04, note.endSec - note.startSec);
    const g = note.glide || null;
    const startHz = g && g.startHz ? g.startHz : note.hz;
    const pick = pickSample(data.notes, midiOfHz(startHz));
    if (!pick) return;
    if (pick.clamped) warnRange(data.set, midiOfHz(startHz));
    const key = (note.part || 0) + '|' + note.string;
    // the string is taken again: the voice that still sounds on it is damped as this one starts
    const prev = lastOnString.get(key);
    if (prev && prev.t0 < t0) release(prev, t0, RELEASE_TAKEN_SEC);

    const dyn = dynamicsOf(note.vel);
    const src = ctx.createBufferSource();
    src.buffer = pick.note.buffer;
    src.playbackRate.value = pick.rate;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    const legato = !!note.legato;
    lp.frequency.value = Math.min(ctx.sampleRate * 0.45, note.mute ? 1100 : legato ? dyn.cutoff * 0.75 : dyn.cutoff);
    const gain = ctx.createGain();
    const peak = Math.min(1.2, dyn.gain * snd.gain * SM_VOICE_LEVEL * (note.mute ? 0.7 : 1));
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.002);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(busIn);
    // for the stats: how many earlier notes are still audible (not yet 40 dB down) when this one starts
    let audible = 0;
    for (const x of voices) if (x.releaseAt === null || t0 < x.releaseAt + (x.rel || 0)) audible++;
    stat.overlapSum += audible;
    stat.onsets++;
    const v = { src, gain, lp, peak, t0, key, lfo: null, releaseAt: null, rel: 0 };
    if (g && !note.mute) {
      const semis = 12 * Math.log2(g.hz / startHz);
      const a = t0 + g.from * dur;
      const b = t0 + Math.max(g.to, g.from + 0.02) * dur;
      if (SM_BEND_TECH.includes(note.tech || '?') && !note.pre) {
        // a bend (and its release): the pitch of the playing sample moves by cents
        src.detune.setValueAtTime(0, t0);
        src.detune.setValueAtTime(0, a);
        src.detune.linearRampToValueAtTime(semis * 100, b);
      } else {
        // a slide: the playback rate runs to the arrival note
        src.playbackRate.setValueAtTime(pick.rate, a);
        src.playbackRate.exponentialRampToValueAtTime(pick.rate * 2 ** (semis / 12), b);
      }
    }
    if (note.vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.setValueAtTime(0, t0);
      depth.gain.setValueAtTime(0, t0 + 0.2);
      depth.gain.linearRampToValueAtTime(20, t0 + 0.55);
      lfo.connect(depth);
      depth.connect(src.detune);
      lfo.start(t0);
      v.lfo = lfo;
    }
    if (note.palm) {
      // a palm mute: the note dies away quickly after the attack
      gain.gain.setTargetAtTime(peak * 0.15, t0 + 0.05, 0.05);
      v.peak = peak * 0.15;
    }
    // a plain note rings a little beyond its written length (a damped or muted one does not); a new note on the string damps it anyway
    const endAt = t0 + (note.mute ? Math.min(dur, 0.08) : note.damp ? dur : dur + RING_EXTRA_SEC);
    src.onended = () => { dropVoice(v); try { if (v.lfo) v.lfo.stop(); } catch { /* ignore */ } };
    // a hammer-on / pull-off starts after the pick attack of the recording
    src.start(t0, legato ? Math.min(HAMMER_OFFSET_SEC, Math.max(0, pick.note.buffer.duration - 0.05)) : 0);
    voices.push(v);
    lastOnString.set(key, v);
    release(v, endAt, note.mute ? RELEASE_MUTE_SEC : note.damp ? RELEASE_TAKEN_SEC : RELEASE_OUT_SEC);
    stat.played++;
    if (voices.length > SM_MAX_VOICES) {
      const old = voices.find((x) => x.t0 <= now && x.releaseAt === null) || voices[0];
      if (old) release(old, now, 0.05);
    }
  }

  return {
    get instrument() { return current; },
    // The note: { hz, vel, startSec, endSec, string, part, glide, legato, mute, damp, vibrato, tech, pre } at ctx time `when`.
    play(note, when) {
      const data = currentSet();
      if (!data) { stat.fallbackPlayed++; fallback().play(note, when); return; }
      playSample(data, note, when);
    },
    // Stops the notes: the ones not started yet (futureOnly) or all of them, with a short release (no click).
    silence(futureOnly, relSec = RELEASE_STOP_SEC) {
      const now = ctx.currentTime;
      for (const v of voices.slice()) {
        if (v.t0 > now) {
          try { v.src.stop(now); if (v.lfo) v.lfo.stop(now); } catch { /* ignore */ }
          dropVoice(v);
        } else if (!futureOnly) release(v, now, relSec);
      }
      if (synth) synth.silence(futureOnly);
    },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, v));
      master.gain.setTargetAtTime(volume * volume * 1.1, ctx.currentTime, 0.02);
      if (synth) synth.setVolume(volume);
    },
    // Another sound: the notes already sounding finish with the old bus, the next ones use the new (and its samples, loaded now).
    setInstrument(id) {
      const next = isSound(id) ? id : DEFAULT_SOUND;
      if (next === current) return;
      current = next;
      buildBus();
      if (synth) synth.setInstrument(synthFallbackOf(current));
      if (activated) ensureSet();
    },
    prewarm() {},
    // Starts the download of the samples (once per set) and resolves to 'samples' when they are there, or to 'synth' when they cannot be
    // loaded (the notes then use the synth) or are too slow.
    ready() {
      activated = true;
      const old = sets.get(soundOf(current).set);
      if (old && old.state === 'failed' && Date.now() - old.failedAt > SM_RETRY_MS) sets.delete(old.name); // it may work now: try again
      const s = ensureSet();
      if (s.state === 'ready') return Promise.resolve('samples');
      if (s.state === 'failed') return Promise.resolve('synth');
      return Promise.race([s.promise, new Promise((r) => setTimeout(() => r('synth'), SM_LOAD_TIMEOUT_MS))]);
    },
    stats() {
      const s = sets.get(soundOf(current).set);
      return { mode: s && s.state === 'ready' ? 'samples' : 'synth', state: s ? s.state : 'idle', set: soundOf(current).set, played: stat.played, fallbackPlayed: stat.fallbackPlayed, clamped: stat.clamped, active: voices.length, overlapMean: stat.onsets ? stat.overlapSum / stat.onsets : 0, info: s ? s.info : null };
    },
    destroy() {
      for (const v of voices.slice()) release(v, ctx.currentTime, 0.03);
      voices = [];
      if (synth) synth.destroy();
      try { master.disconnect(); limiter.disconnect(); for (const n of busNodes) n.disconnect(); } catch { /* ignore */ }
    },
  };
}
