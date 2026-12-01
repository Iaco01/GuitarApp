// Round 19: before/after of the "more natural, connected" sound, through the REAL engine of the app on an OfflineAudioContext in Chromium.
// The chord and the riff are the same invented ones as in rounds 15 and 16 (demoTabText of tab-fixtures.mjs); the third job is a sheet
// session: four chords struck one after the other the way the chord sheet does it (strumPlan + a cut of the previous chord at every tap).
// Measures: overlapMean (earlier notes still audible when a note starts: it must grow), tailKeptDb (level of the old chord in the 20 ms
// before the new attack, relative to the level before the tap: closer to 0 = no cut) and cutClick (largest second difference around the
// taps: it must not grow). WAVs and JSON in test-artifacts/round-19/.
// Run: node test/e2e/round19-sound.mjs before|after
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTabText } from '../../src/tab.js';
import { buildTabTimeline } from '../../src/tabplay.js';
import { buildNotePlan } from '../../src/tabsynth.js';
import { chordFromFrets, chordMidi, strumPlan } from '../../src/sheet.js';
import { demoTabText } from '../fixtures/tab-fixtures.mjs';
import { serveDist } from './serve.mjs';
import { wavBytes } from './wav.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'test-artifacts', 'round-19');
mkdirSync(OUT, { recursive: true });
const TAG = process.argv[2] === 'after' ? 'after' : 'before';
const SR = 44100;

const planOf = (text, bpm, secRef) => {
  const song = parseTabText(text);
  song.tab.bpm = bpm;
  const tl = buildTabTimeline(song, {});
  const ev = tl.events.filter((e) => e.sectionRef === secRef);
  const t0 = ev[0].startSec;
  return buildNotePlan(song, { ...tl, events: ev.map((e) => ({ ...e, startSec: e.startSec - t0 })) }, { guide: 0, human: true });
};
const f = (s) => s.split(' ').map((t) => (t === 'x' ? 'x' : Number(t)));
const SESSION = [['x 3 2 0 1 0', 0], ['x 0 2 2 1 0', 2.2], ['1 3 3 2 1 1', 4.4], ['3 2 0 0 0 3', 6.6]].map(([fr, at]) => ({ at, notes: chordMidi(chordFromFrets(f(fr)), 0).map((m, i) => ({ string: i, midi: m })) }));
const JOBS = [
  { name: 'chord', plan: planOf(demoTabText(), 96, 0), secs: 7 },
  { name: 'riff', plan: planOf(demoTabText(), 96, 1), secs: 7 },
  { name: 'changes', session: SESSION.map((c) => ({ at: c.at, plan: strumPlan(c.notes, { durSec: 2.5 }) })), secs: 10 },
];
const INSTS = [['classic', 'classic'], ['clean', 'clean']];

const srv = await serveDist({ dir: ROOT });
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(srv.url + 'index.html');
const summary = {};
for (const job of JOBS) {
  for (const [k, inst] of INSTS) {
    const data = await page.evaluate(async ({ job, inst, base, SR }) => {
      const { createGuitarEngine } = await import(`${base}src/samplevoice.js`);
      const ctx = new OfflineAudioContext(1, SR * job.secs, SR);
      const eng = createGuitarEngine(ctx, { instrument: inst, loadOptions: { base: `${base}dist/samples/` } });
      await eng.ready();
      eng.setVolume(0.8);
      const rendering = ctx.startRendering();
      const at = (t, fn) => ctx.suspend(Math.max(0.0001, Math.floor(t / 128 * SR) * 128 / SR)).then(() => { fn(); ctx.resume(); });
      if (job.session) {
        // like sheetaudio.play: the previous chord is cut when the next one is tapped, the notes start 20 ms later
        for (const c of job.session) at(c.at, () => { eng.silence(false, 0.4); for (const n of c.plan) eng.play(n, ctx.currentTime + 0.02 + n.startSec); });
      } else {
        const STEP = 0.125;
        for (let t = 0; t < job.secs - 0.5; t += STEP) {
          const from = t;
          at(t, () => { for (const n of job.plan) if (n.startSec + 0.05 >= from && n.startSec + 0.05 < from + STEP) eng.play(n, 0.05 + n.startSec); });
        }
      }
      const buf = await rendering;
      return { stats: eng.stats(), x: Array.from(buf.getChannelData(0)) };
    }, { job, inst, base: srv.url, SR });
    const x = Float32Array.from(data.x);
    const rms = (a, b) => { let e = 0; const i0 = Math.max(0, Math.floor(a * SR)); const i1 = Math.min(x.length, Math.floor(b * SR)); for (let i = i0; i < i1; i++) e += x[i] * x[i]; return Math.sqrt(e / Math.max(1, i1 - i0)); };
    let peak = 0;
    for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    const m = { overlapMean: +data.stats.overlapMean.toFixed(2), peak: +peak.toFixed(3) };
    if (job.session) {
      const kept = []; let click = 0;
      for (const c of job.session.slice(1)) {
        kept.push(20 * Math.log10((rms(c.at + 0.0, c.at + 0.02) + 1e-9) / (rms(c.at - 0.12, c.at - 0.02) + 1e-9)));
        const i0 = Math.floor((c.at - 0.01) * SR); const i1 = Math.floor((c.at + 0.02) * SR);
        for (let i = Math.max(2, i0); i < i1; i++) click = Math.max(click, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]));
      }
      m.tailKeptDb = +(kept.reduce((a, b) => a + b, 0) / kept.length).toFixed(1);
      m.cutClick = +click.toFixed(4);
    }
    summary[`${job.name}/${inst}`] = m;
    writeFileSync(join(OUT, `${TAG}-${job.name}-${k}.wav`), wavBytes(x, SR));
  }
}
writeFileSync(join(OUT, `${TAG}.json`), JSON.stringify(summary, null, 1));
console.log(TAG, JSON.stringify(summary, null, 1));
await browser.close();
await srv.close();
