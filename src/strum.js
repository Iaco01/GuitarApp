// Strums (round 20, pure, runs in Node): the strings of a chord start "together". The total spread between the first and the
// last string is 12-25 ms, shorter at a high BPM and independent of the playback speed; a down strum goes from the bass to the
// treble, an up strum from the treble down, lighter and without the lowest string. Used by the tabs, the chord sheets and the
// songs of the user.

export const STRUM_SPREAD_MAX_SEC = 0.025;
export const STRUM_SPREAD_MIN_SEC = 0.012;
export const STRUM_MUTE_SEC = 0.05;
export const STRUM_UP_VEL = 0.7;
export const STRUM_ACCENT = 1.15;

// Total time between the first and the last string: 25 ms at 40 BPM and below, 12 ms at 200 BPM and above.
export function strumSpreadSec(bpm) {
  const b = Math.min(200, Math.max(40, Number(bpm) || 100));
  return STRUM_SPREAD_MAX_SEC - (STRUM_SPREAD_MAX_SEC - STRUM_SPREAD_MIN_SEC) * ((b - 40) / 160);
}

// Start offsets (s) of `count` strings in playing order: the first at 0, the last at the total spread (a little less for 2-3 strings).
export function strumOffsets(count, bpm) {
  if (count < 2) return count === 1 ? [0] : [];
  const total = strumSpreadSec(bpm) * Math.min(1, (count - 1) / 3);
  return Array.from({ length: count }, (_, k) => (total * k) / (count - 1));
}

function strumRand(seed) {
  let s = (Math.imul(seed | 0, 2654435761) >>> 0) || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 1013904223) >>> 0;
    return s / 4294967296 * 2 - 1;
  };
}

// The notes of one strum, in the format of samplevoice.play: { hz, vel, startSec, endSec, string, mute }.
// midiByString: 6 entries from the low E, null = string not played. dir: 'D' down, 'U' up. mute: all strings damped, short (the x).
// accent: strong beat (+15 %). seed: a tiny, always equal variation of the dynamics.
export function strumNotes(midiByString, { dir = 'D', startSec = 0, bpm = 100, vel = 0.8, accent = false, mute = false, durSec = 2.2, seed = 1 } = {}) {
  let strings = [];
  midiByString.forEach((m, i) => { if (m !== null && m !== undefined) strings.push({ string: i, midi: m }); });
  const up = dir === 'U';
  if (up) {
    strings = strings.slice(1).reverse(); // from the treble down, without the lowest string
  }
  const off = strumOffsets(strings.length, bpm);
  const rnd = strumRand(seed);
  const base = Math.min(1, vel * (accent ? STRUM_ACCENT : 1));
  return strings.map((s, k) => {
    let v = base * (up ? STRUM_UP_VEL : 1);
    if (mute) v *= 0.6;
    else v *= 1 - 0.08 * (k / Math.max(1, strings.length - 1)) - 0.03 * Math.abs(rnd());
    const first = k === 0 && !up;
    if (first) v = base; // the first note of a down strum carries the written dynamics
    const t = startSec + off[k];
    return { hz: 440 * 2 ** ((s.midi - 69) / 12), vel: Math.min(1, v), startSec: t, endSec: mute ? t + STRUM_MUTE_SEC : startSec + durSec, string: s.string, mute: !!mute, midi: s.midi };
  });
}
