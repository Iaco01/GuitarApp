// Round 15: renders the demo samples of the three guitar timbres (and the round 14 string as "before") to WAV files in
// test-artifacts/round-15/ and prints the numbers of the sound check. The riff and the chords are invented (tab-fixtures.mjs).
// Run: node test/e2e/round15-demos.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTabText } from '../../src/tab.js';
import { buildTabTimeline } from '../../src/tabplay.js';
import { buildNotePlan, renderPluck } from '../../src/tabsynth.js';
import { renderPlan, spectralCentroid } from '../../src/guitarsynth.js';
import { demoTabText } from '../fixtures/tab-fixtures.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'test-artifacts', 'round-15');
mkdirSync(OUT, { recursive: true });
const SR = 44100;

export function wavBytes(x, sr) {
  const n = x.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  return b;
}

const song = parseTabText(demoTabText());
song.tab.bpm = 96;
const tl = buildTabTimeline(song, {});
console.log('sections', song.tab.parts[0].sections.map((s) => s.label + ':' + s.measures.length));
const planFor = (secRef, human) => {
  const t = { ...tl, events: tl.events.filter((e) => e.sectionRef === secRef) };
  const t0 = t.events[0].startSec;
  const shifted = { ...t, events: t.events.map((e) => ({ ...e, startSec: e.startSec - t0 })) };
  return buildNotePlan(song, shifted, { guide: 0, human });
};
const results = {};
for (const [name, secRef] of [['chord', 0], ['riff', 1]]) {
  const planH = planFor(secRef, true);
  // before: the round 14 string, a plain plan, mixed with the old envelope
  const planOld = planFor(secRef, false);
  const end = planOld.reduce((m, n) => Math.max(m, n.endSec), 0) + 1.2;
  const old = new Float32Array(Math.floor(end * SR));
  for (const n of planOld) {
    const s = renderPluck(n.hz, { sampleRate: SR, seconds: 2.5 });
    const s0 = Math.floor(n.startSec * SR);
    const dur = n.endSec - n.startSec;
    for (let i = 0; i < s.length && s0 + i < old.length; i++) {
      const t = i / SR;
      const env = t < dur - 0.09 ? 1 : Math.max(0, (dur - t) / 0.09);
      old[s0 + i] += s[i] * env * n.vel * 0.5;
    }
  }
  writeFileSync(join(OUT, `${name}-0-before-round14.wav`), wavBytes(old, SR));
  for (const [k, inst] of [['1-classic', 'classic'], ['2-clean', 'clean'], ['3-crunch', 'crunch']]) {
    const x = renderPlan(planH, { instrument: inst, sampleRate: SR });
    let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
    writeFileSync(join(OUT, `${name}-${k}.wav`), wavBytes(x, SR));
    let e = 0; const n2 = Math.min(x.length, 4 * SR); for (let i = 0; i < n2; i++) e += x[i] * x[i];
    results[`${name}/${inst}`] = { peak: +peak.toFixed(3), rmsDb: +(10 * Math.log10(e / n2)).toFixed(1), centroid: Math.round(spectralCentroid(x, SR, 0.1, 0.5)), seconds: +(x.length / SR).toFixed(1) };
  }
}
console.log(JSON.stringify(results, null, 1));
