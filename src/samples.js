// Recorded guitar samples (pure, runs in Node): the names of the files, the choice of the nearest sample for a pitch,
// the sound table (which set and which bus each instrument of the app uses) and the index of a set.

// Sets of samples: folder under samples/, with the nominal MIDI range found by the build (see sampleIndex()).
export const SAMPLE_SETS = ['guitar-nylon', 'guitar-electric', 'guitar-steel'];

// File name of a note: "E2", "Fs3" (s = sharp), "As4" -> { name, midi } or null.
const NOTE_RE = /^([A-G])(s?)(-?\d)$/;
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function sampleNoteMidi(name) {
  const m = NOTE_RE.exec(name);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] ? 1 : 0);
}

// Index of a set from the list of its files: { set, notes: [{ name, midi, file }] sorted by pitch }. Other files are ignored.
export function sampleIndex(set, fileNames) {
  const notes = [];
  for (const f of fileNames) {
    const m = /^(.+)\.mp3$/i.exec(f);
    if (!m) continue;
    const midi = sampleNoteMidi(m[1]);
    if (midi === null) continue;
    notes.push({ name: m[1], midi, file: f });
  }
  notes.sort((a, b) => a.midi - b.midi);
  return { set, notes };
}

// The sample to play for pitch `midi` (may be fractional): the nearest note of the set (a tie takes the higher sample, which is
// played slower), and the playback rate that gives the pitch. `clamped`: the pitch is out of the recorded range (the extreme
// sample is used and the rate still gives the right pitch). `notes`: [{ midi, ... }] sorted.
export function pickSample(notes, midi) {
  if (!notes || !notes.length) return null;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < notes.length; i++) {
    const d = Math.abs(notes[i].midi - midi);
    if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && notes[i].midi > notes[best].midi)) { best = i; bestD = d; }
  }
  const lo = notes[0].midi;
  const hi = notes[notes.length - 1].midi;
  const delta = midi - notes[best].midi;
  return { index: best, note: notes[best], delta, rate: 2 ** (delta / 12), clamped: midi < lo - 0.5 || midi > hi + 0.5 };
}

export const midiOfHz = (hz) => 69 + 12 * Math.log2(hz / 440);

// What each instrument of the app plays. `set`: folder of samples; `gain`: level that aligns the RMS of the instruments (measured on the
// real recordings, see docs/reports/round-16-impl.md); `bus`: { pre, drive, cab, reverb, level } as in guitarsynth.js INSTRUMENTS[x].bus.
// `amp`: the pickup of the electric goes through the amp chain of round 15 (crunch).
export const SAMPLE_SOUNDS = {
  classic: { set: 'guitar-nylon', gain: 0.9, bus: { pre: null, drive: 0, cab: [{ type: 'highpass', f: 50, q: 0.7 }], reverb: { mix: 0.16, seconds: 1, damp: 0.5 }, level: 1 } },
  steel: { set: 'guitar-steel', gain: 1.02, bus: { pre: null, drive: 0, cab: [{ type: 'highpass', f: 50, q: 0.7 }], reverb: { mix: 0.16, seconds: 1, damp: 0.5 }, level: 1 } },
  clean: { set: 'guitar-electric', gain: 1.4, bus: { pre: null, drive: 0, cab: [{ type: 'highpass', f: 60, q: 0.7 }], reverb: { mix: 0.22, seconds: 1.1, damp: 0.6 }, level: 1 } },
  crunch: {
    set: 'guitar-electric',
    gain: 1,
    bus: {
      pre: { type: 'highpass', f: 220, q: 0.8 },
      drive: { pre: 7, k: 2.4, asym: 0.22 },
      cab: [{ type: 'highpass', f: 90, q: 0.7 }, { type: 'peaking', f: 2500, q: 1.2, gain: 3 }, { type: 'peaking', f: 140, q: 1, gain: 3 }, { type: 'lowpass', f: 4200, q: 0.7 }, { type: 'lowpass', f: 4800, q: 0.6 }],
      reverb: { mix: 0.1, seconds: 0.6, damp: 0.7 },
      level: 0.19,
    },
  },
};
export const soundOf = (id) => SAMPLE_SOUNDS[id] || null;

// Release of a voice (seconds to about -40 dB) at the end of a note: short when the string is taken again or muted by the hand,
// longer when the note just rings out.
export const RELEASE_TAKEN_SEC = 0.07;
export const RELEASE_MUTE_SEC = 0.03;
export const RELEASE_OUT_SEC = 0.3; // round 19: was 0.18, a string left alone dies away slower
export const RING_EXTRA_SEC = 0.15; // round 19: a note keeps ringing a little after its written length (the next note on the string damps it)
export const RELEASE_CUT_SEC = 0.4; // a chord struck over another one: the old strings fade under the new ones instead of being cut
export const RELEASE_STOP_SEC = 0.09; // pause / stop
export const HAMMER_OFFSET_SEC = 0.015; // a hammer-on / pull-off starts after the pick attack of the sample

// Dynamics of a voice from the velocity (0..1): gain (a curve, a soft note is not too quiet) and the cutoff of the low-pass (Hz).
export function dynamicsOf(vel) {
  const v = Math.min(1, Math.max(0, vel));
  return { gain: 0.25 + 0.75 * v ** 0.8, cutoff: 3500 + 9500 * v };
}

// The sounds of the app, in the order of the buttons. The ids are the ones of guitarsynth.js (the synth is the fallback when the samples
// cannot be loaded), plus "steel", which falls back to the classical string.
export const SOUND_LIST = [
  { id: 'classic', label: 'Classica', short: 'Classica' },
  { id: 'steel', label: 'Acustica', short: 'Acustica' },
  { id: 'clean', label: 'Elettrica pulita', short: 'Elettrica' },
  { id: 'crunch', label: 'Elettrica crunch', short: 'Crunch' },
];
export const DEFAULT_SOUND = 'clean';
export const isSound = (id) => SOUND_LIST.some((s) => s.id === id);
export const synthFallbackOf = (id) => (id === 'steel' ? 'classic' : id);
