// Round 15: the sound through the REAL engine of the app (src/synthvoice.js on an OfflineAudioContext in Chromium): peak, clicks,
// timbre numbers, and the demo WAVs "app-*" in test-artifacts/round-15/ (invented chord and riff, see tab-fixtures.mjs).
// Run: node test/e2e/round15-sound.mjs
import http from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTabText } from '../../src/tab.js';
import { buildTabTimeline } from '../../src/tabplay.js';
import { buildNotePlan } from '../../src/tabsynth.js';
import { spectralCentroid } from '../../src/guitarsynth.js';
import { demoTabText } from '../fixtures/tab-fixtures.mjs';
import { wavBytes } from './round15-demos.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'test-artifacts', 'round-15');
const server = http.createServer((req, res) => {
  const p = join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  try { res.writeHead(200, { 'content-type': extname(p) === '.js' ? 'text/javascript' : 'text/html' }); res.end(readFileSync(p)); } catch { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;

const song = parseTabText(demoTabText());
song.tab.bpm = 96;
const tl = buildTabTimeline(song, {});
const planFor = (secRef) => {
  const ev = tl.events.filter((e) => e.sectionRef === secRef);
  const t0 = ev[0].startSec;
  return buildNotePlan(song, { ...tl, events: ev.map((e) => ({ ...e, startSec: e.startSec - t0 })) }, { guide: 0, human: true });
};
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${port}/index.html`);
const SR = 44100;
const summary = {};
for (const [name, secRef] of [['chord', 0], ['riff', 1]]) {
  const plan = planFor(secRef);
  for (const [k, inst] of [['1-classic', 'classic'], ['2-clean', 'clean'], ['3-crunch', 'crunch']]) {
    const data = await page.evaluate(async ({ plan, inst, port, SR }) => {
      const { createSynthEngine } = await import(`http://localhost:${port}/src/synthvoice.js`);
      const ctx = new OfflineAudioContext(1, SR * 7, SR);
      const eng = createSynthEngine(ctx, { instrument: inst });
      eng.setVolume(0.8);
      // like the player: the notes are handed over a little ahead of their time (not all at once: the engine caps the voices)
      const STEP = 0.125;
      const rendering = ctx.startRendering();
      for (let t = 0; t < 6.5; t += STEP) {
        const from = t;
        ctx.suspend(Math.max(0.0001, Math.floor(t / 128 * SR) * 128 / SR)).then(() => {
          for (const n of plan) if (n.startSec + 0.05 >= from && n.startSec + 0.05 < from + STEP) eng.play(n, 0.05 + n.startSec);
          ctx.resume();
        });
      }
      const buf = await rendering;
      return Array.from(buf.getChannelData(0));
    }, { plan, inst, port, SR });
    const x = Float32Array.from(data);
    let peak = 0; let e = 0;
    for (let i = 0; i < x.length; i++) { peak = Math.max(peak, Math.abs(x[i])); if (i < 4 * SR) e += x[i] * x[i]; }
    let step = 0; for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
    summary[`${name}/${inst}`] = { peak: +peak.toFixed(3), rmsDb: +(10 * Math.log10(e / (4 * SR))).toFixed(1), centroidHz: Math.round(spectralCentroid(x, SR, 0.4, 1.0)), maxStep: +step.toFixed(3), endAbs: +Math.abs(x[x.length - 1]).toFixed(5) };
    writeFileSync(join(OUT, `${name}-${k}-app.wav`), wavBytes(x, SR));
  }
}
console.log(JSON.stringify(summary, null, 1));
await browser.close();
server.close();
