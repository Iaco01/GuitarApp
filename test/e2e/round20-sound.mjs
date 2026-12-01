// Round 20: before/after of the "together" strums, through the real engine of the app on an OfflineAudioContext in Chromium.
// A G chord struck down, down-up, up-down-up (eight strokes at 100 BPM), with the classic and the clean guitar. "before" reproduces
// the plans of round 19 (strings 11 ms apart one after the other, an up stroke as a mirrored arpeggio); "after" uses src/strum.js.
// WAVs and JSON in test-artifacts/round-20/. Run: node test/e2e/round20-sound.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strumNotes } from '../../src/strum.js';
import { serveDist } from './serve.mjs';
import { wavBytes } from './wav.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'test-artifacts', 'round-20');
mkdirSync(OUT, { recursive: true });
const SR = 44100;
const G = [43, 47, 50, 55, 59, 67];
const BPM = 100;
const EIGHTH = 60 / BPM / 2;
const PATTERN = ['D', 'D', 'U', 'U', 'D', 'U', 'D', 'U'];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function before() {
  const out = [];
  PATTERN.forEach((dir, i) => {
    const t0 = 0.1 + i * EIGHTH;
    const strings = dir === 'D' ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0];
    strings.forEach((s, k) => out.push({ hz: hz(G[s]), vel: dir === 'D' ? 0.8 : 0.6, startSec: t0 + k * (dir === 'D' ? 0.011 : 0.008), endSec: t0 + 2.2, string: s, mute: false }));
  });
  return out;
}
function after() {
  return PATTERN.flatMap((dir, i) => strumNotes(G, { dir, startSec: 0.1 + i * EIGHTH, bpm: BPM, vel: 0.8, accent: i % 2 === 0, seed: i + 1 }));
}
const JOBS = [{ tag: 'before', plan: before() }, { tag: 'after', plan: after() }];
const srv = await serveDist({ dir: ROOT });
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(srv.url + 'index.html');
const summary = {};
for (const job of JOBS) {
  for (const inst of ['classic', 'clean']) {
    const data = await page.evaluate(async ({ plan, inst, base, SR }) => {
      const { createGuitarEngine } = await import(`${base}src/samplevoice.js`);
      const ctx = new OfflineAudioContext(1, SR * 6, SR);
      const eng = createGuitarEngine(ctx, { instrument: inst, loadOptions: { base: `${base}dist/samples/` } });
      await eng.ready();
      eng.setVolume(0.8);
      const rendering = ctx.startRendering();
      const STEP = 0.125;
      const at = (t, fn) => ctx.suspend(Math.max(0.0001, Math.floor(t / 128 * SR) * 128 / SR)).then(() => { fn(); ctx.resume(); });
      for (let t = 0; t < 5.5; t += STEP) {
        const from = t;
        at(t, () => { for (const n of plan) if (n.startSec + 0.05 >= from && n.startSec + 0.05 < from + STEP) eng.play(n, 0.05 + n.startSec); });
      }
      const buf = await rendering;
      return Array.from(buf.getChannelData(0));
    }, { plan: job.plan, inst, base: srv.url, SR });
    const x = Float32Array.from(data);
    let peak = 0;
    for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    summary[`${job.tag}/${inst}`] = { peak: +peak.toFixed(3) };
    writeFileSync(join(OUT, `${job.tag}-G-${inst}.wav`), wavBytes(x, SR));
  }
}
writeFileSync(join(OUT, 'sound.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
await browser.close();
await srv.close();
