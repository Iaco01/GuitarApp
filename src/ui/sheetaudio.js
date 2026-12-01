// Sound of the chord sheets: one AudioContext and one sampled-guitar engine for the sheet screen and the fretboard on top of it.
// The context is made at the first touch (browsers need a gesture); the samples of the chosen sound start downloading then, and
// until they are there the notes use the synth, so a tap is never mute. `onStatus` gets the engine status ({ state, ... }).

import { createGuitarEngine } from '../samplevoice.js';
import { isSound, DEFAULT_SOUND } from '../samples.js';

export function createSheetAudio({ instrument = DEFAULT_SOUND, onStatus = null } = {}) {
  let ctx = null;
  let engine = null;
  let inst = isSound(instrument) ? instrument : DEFAULT_SOUND;
  const plays = []; // read by the tests: what was played
  const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;

  function ensure() {
    if (!AC) return false;
    try {
      if (!ctx) {
        ctx = new AC();
        engine = createGuitarEngine(ctx, { instrument: inst, onStatus });
        engine.setVolume(0.9);
      }
      if (ctx.state !== 'running') ctx.resume();
      return true;
    } catch {
      return false;
    }
  }

  return {
    plays,
    // starts the download of the samples (call it on the first touch)
    warm() {
      if (ensure()) engine.ready().catch(() => {});
    },
    // plays a note plan (strumPlan); cut = silence what still rings (switching from chord to chord)
    play(notes, { cut = false, tag = '' } = {}) {
      if (!notes.length || !ensure()) return false;
      engine.ready().catch(() => {});
      if (cut) engine.silence(false);
      const t0 = ctx.currentTime + 0.02;
      for (const n of notes) engine.play(n, t0 + n.startSec);
      plays.push({ tag, notes: notes.length, hz: notes.map((n) => Math.round(n.hz * 10) / 10), mode: engine.stats().mode, at: Date.now() });
      if (plays.length > 200) plays.shift();
      return true;
    },
    setInstrument(id) {
      if (!isSound(id)) return;
      inst = id;
      if (engine) {
        engine.setInstrument(id);
        engine.ready().catch(() => {});
      }
    },
    stats() { return engine ? engine.stats() : { mode: 'idle', state: 'idle' }; },
    destroy() {
      try { if (engine) { engine.silence(false); engine.destroy(); } } catch { /* ignore */ }
      try { if (ctx) ctx.close(); } catch { /* ignore */ }
      ctx = null;
      engine = null;
    },
  };
}
