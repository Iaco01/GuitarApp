// Round 16: the sound through the REAL engine of the app (src/samplevoice.js with the real recordings, on an OfflineAudioContext in
// Chromium): peak, level, clicks, timbre numbers and the demo WAVs in test-artifacts/round-16/. The chord and the riff are the same
// invented ones as in round 15 (demoTabText of tab-fixtures.mjs); the technique example is invented too (slide, hammer-on, pull-off,
// bend, vibrato, mutes). Run: node test/e2e/round16-sound.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTabText } from '../../src/tab.js';
import { buildTabTimeline } from '../../src/tabplay.js';
import { buildNotePlan } from '../../src/tabsynth.js';
import { spectralCentroid } from '../../src/guitarsynth.js';
import { demoTabText, tabSystem, measures } from '../fixtures/tab-fixtures.mjs';
import { serveDist } from './serve.mjs';
import { wavBytes } from './wav.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'test-artifacts', 'round-16');
mkdirSync(OUT, { recursive: true });
const SR = 44100;

// invented: slide into and out of notes, hammer-on, pull-off, bend, vibrato, dead notes
function techniqueTabText() {
  const m1 = ['--5h7--7p5------', '---------------', '--7/9----------', '--------7~~----', '------x-x------', '---------------'];
  const m2 = ['--8b-----------', '--------10-----', '--9\\7----------', '---------------', '---------0-----', '---------------'];
  return ['Technique demo TAB by Nobody', 'Standard Tuning (EADGBe)', '', '[Techniques]', ...tabSystem(measures([m1, m2]), [{ name: 'Am', at: 2 }])].join('\n');
}

const planOf = (text, bpm, secRef) => {
  const song = parseTabText(text);
  song.tab.bpm = bpm;
  const tl = buildTabTimeline(song, {});
  const ev = tl.events.filter((e) => e.sectionRef === secRef);
  const t0 = ev[0].startSec;
  return buildNotePlan(song, { ...tl, events: ev.map((e) => ({ ...e, startSec: e.startSec - t0 })) }, { guide: 0, human: true });
};
const JOBS = [
  ['chord', planOf(demoTabText(), 96, 0), 7],
  ['riff', planOf(demoTabText(), 96, 1), 7],
  ['techniques', planOf(techniqueTabText(), 80, 0), 9],
];
const INSTS = [['1-classic', 'classic'], ['2-steel', 'steel'], ['3-clean', 'clean'], ['4-crunch', 'crunch']];

const srv = await serveDist({ dir: ROOT });
const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log('page:', m.text()); });
await page.goto(srv.url + 'index.html');
const summary = {};
for (const [name, plan, secs] of JOBS) {
  for (const [k, inst] of INSTS) {
    const data = await page.evaluate(async ({ plan, inst, base, SR, secs }) => {
      const { createGuitarEngine } = await import(`${base}src/samplevoice.js`);
      const ctx = new OfflineAudioContext(1, SR * secs, SR);
      const eng = createGuitarEngine(ctx, { instrument: inst, loadOptions: { base: `${base}dist/samples/` } });
      const mode = await eng.ready();
      eng.setVolume(0.8);
      // like the player: the notes are handed over a little ahead of their time
      const STEP = 0.125;
      const rendering = ctx.startRendering();
      for (let t = 0; t < secs - 0.5; t += STEP) {
        const from = t;
        ctx.suspend(Math.max(0.0001, Math.floor(t / 128 * SR) * 128 / SR)).then(() => {
          for (const n of plan) if (n.startSec + 0.05 >= from && n.startSec + 0.05 < from + STEP) eng.play(n, 0.05 + n.startSec);
          ctx.resume();
        });
      }
      const buf = await rendering;
      return { mode, stats: eng.stats(), x: Array.from(buf.getChannelData(0)) };
    }, { plan, inst, base: srv.url, SR, secs });
    const x = Float32Array.from(data.x);
    let peak = 0; let e = 0; let step = 0;
    const n4 = Math.min(x.length, 4 * SR);
    for (let i = 0; i < x.length; i++) { peak = Math.max(peak, Math.abs(x[i])); if (i < n4) e += x[i] * x[i]; if (i) step = Math.max(step, Math.abs(x[i] - x[i - 1])); }
    summary[`${name}/${inst}`] = { mode: data.mode, played: data.stats.played, clamped: data.stats.clamped, peak: +peak.toFixed(3), rmsDb: +(10 * Math.log10(e / n4)).toFixed(1), centroidHz: Math.round(spectralCentroid(x, SR, 0.4, 1.0)), maxStep: +step.toFixed(3), endAbs: +Math.abs(x[x.length - 1]).toFixed(5) };
    writeFileSync(join(OUT, `${name}-${k}.wav`), wavBytes(x, SR));
  }
}
console.log(JSON.stringify(summary, null, 1));
await browser.close();
await srv.close();
