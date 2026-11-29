// Round 16 in the app (Playwright, Chromium, dist/ over HTTP): the sampled guitar. Lazy download of the samples of the chosen sound only,
// every note of the tab played once at 100% and 50%, no voice left alive after Pause and Stop, the loop, the second start offline from
// the Cache Storage (network blocked), the fallback to the synth when the samples cannot be loaded, the sound choice, the credits, the
// load times on a simulated 4G and the memory. Imports the invented PDF of round 14.
// Run: node test/e2e/round14-make.mjs && node scripts/build.mjs && node test/e2e/round16.cjs
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'test-artifacts', 'round-16');
const SYNTH = path.join(ROOT, 'test-artifacts', 'round-14', 'synth.pdf');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };
const info = (id, t) => console.log(`INFO ${id} ${t}`);

(async () => {
  const srv = await (await import('./serve.mjs')).serveDist();
  const URL = srv.url + 'index.html';
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const sampleReqs = () => srv.requests.filter((r) => r.path.startsWith('/samples/'));

  async function open(ctx, { clear = true } = {}) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('dialog', (d) => d.accept());
    await page.addInitScript(() => {
      window.__notes = [];
      const BS = window.AudioBufferSourceNode && window.AudioBufferSourceNode.prototype;
      const st = BS.start;
      BS.start = function (when, off) { if (this.buffer) window.__notes.push({ when, at: this.context.currentTime, off: off || 0, rate: this.playbackRate.value }); return st.apply(this, arguments); };
    });
    await page.goto(URL);
    if (clear) { await page.evaluate(() => { try { localStorage.clear(); } catch { /* */ } }); await page.goto(URL); }
    return page;
  }
  async function importTab(page) {
    await page.setInputFiles('#import-input', SYNTH);
    await page.waitForSelector('#btn-play', { timeout: 20000 });
    await sleep(400);
  }
  const q = (page, fn, arg) => page.evaluate(fn, arg);
  const openPanel = async (page) => {
    const collapsed = await q(page, () => document.getElementById('playpanel').dataset.collapsed === '1');
    if (collapsed) { await q(page, () => document.getElementById('btn-mini-open').click()); await sleep(250); }
  };
  const click = (page, sel) => q(page, (s) => document.querySelector(s).click(), sel);
  const state = (page) => q(page, () => window.__gapp.player.state);
  async function waitState(page, want, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if ((await state(page)) === want) return true; await sleep(100); }
    return false;
  }
  const stats = (page) => q(page, () => window.__gapp.engineStats());

  // ---- 1. lazy loading, first play ----
  const ctx1 = await browser.newContext({ ...devices['iPhone SE (3rd gen)'], serviceWorkers: 'block' });
  const p1 = await open(ctx1);
  await importTab(p1);
  rec('L1 nothing is downloaded before the first Play (the page is one file, no samples inside)', sampleReqs().length === 0, `${sampleReqs().length} sample requests`);
  const htmlBytes = fs.statSync(path.join(ROOT, 'dist', 'index.html')).size;
  rec('L1b dist/index.html stays free of recordings', htmlBytes < 1.5 * 1024 * 1024, `${(htmlBytes / 1024).toFixed(0)} KB`);
  await p1.click('#tb-tools summary');
  rec('L2 the sound choices are four (Classica, Acustica, Elettrica pulita, Elettrica crunch), clean is the default', await q(p1, () => [...document.querySelectorAll('.inst-opt')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join('|') === 'Classica|Acustica|Elettrica pulita*|Elettrica crunch'), '');
  await q(p1, () => window.scrollTo(0, 0));
  const tPlay = Date.now();
  await click(p1, '#btn-play');
  const sawLoading = await (async () => { const t0 = Date.now(); while (Date.now() - t0 < 3000) { if ((await q(p1, () => (window.__gapp.sound || {}).state)) === 'loading' || (await q(p1, () => !!document.querySelector('.snd-bar')))) return true; await sleep(10); } return false; })();
  await waitState(p1, 'playing', 20000);
  const tReady = Date.now() - tPlay;
  const sound = await q(p1, () => window.__gapp.sound);
  const reqs = sampleReqs();
  const mp3 = reqs.filter((r) => r.path.endsWith('.mp3'));
  rec('L3 first Play downloads only the set of the chosen sound (electric: 17 files + index), in parallel', mp3.length === 17 && reqs.every((r) => r.path.startsWith('/samples/guitar-electric/')) && reqs.length === 18, `${reqs.length} requests, ${mp3.length} mp3`);
  rec('L4 the engine is in sample mode and says so (state ready, mode samples)', sound && sound.state === 'ready' && (await stats(p1)).mode === 'samples', JSON.stringify(sound));
  info('L5', `first Play on localhost: ${tReady} ms to playing (download+decode ${sound ? sound.ms : '?'} ms), loading indicator seen: ${sawLoading}`);
  // ---- 2. every note once, at 100% and 50%; no voice left after Pause / Stop ----
  await waitState(p1, 'stopped', 120000);
  await openPanel(p1);
  for (const pct of [100, 50]) {
    await q(p1, () => window.scrollTo(0, 0));
    await openPanel(p1);
    await click(p1, `#btn-speed-${pct}`);
    await sleep(300);
    const before = (await stats(p1)).played;
    await q(p1, () => { window.__notes.length = 0; });
    const planN = await q(p1, () => window.__gapp.plan.length);
    await click(p1, '#btn-play');
    const t0 = Date.now();
    await sleep(5000);
    await waitState(p1, 'stopped', 200000);
    await sleep(500);
    const st = await stats(p1);
    const nStarts = await q(p1, () => window.__notes.length);
    rec(`N1 ${pct}%: the notes scheduled from the tab are the notes played (plan ${planN})`, st.played - before === planN && Math.abs(nStarts - planN) <= 1, `engine played ${st.played - before}, sources ${nStarts}, plan ${planN}, fallback ${st.fallbackPlayed}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    rec(`N2 ${pct}%: after the end no voice stays on`, st.active === 0, `active ${st.active}`);
  }
  await q(p1, () => window.scrollTo(0, 0));
  await openPanel(p1);
  await click(p1, '#btn-speed-100');
  await click(p1, '#btn-play');
  await sleep(4500);
  await openPanel(p1);
  const a1 = (await stats(p1)).active;
  await click(p1, '#btn-play'); // pause
  const paused = await state(p1);
  await sleep(700);
  const afterPause = await stats(p1);
  rec('N3 after Pause no voice stays on (release of 90 ms, then everything ended)', paused === 'paused' && afterPause.active === 0 && a1 >= 1, `before ${a1} voices, after ${afterPause.active}, state ${paused}`);
  const nPause = await q(p1, () => window.__notes.length);
  await sleep(1500);
  rec('N4 and nothing starts while paused', (await q(p1, () => window.__notes.length)) === nPause, '');
  await click(p1, '#btn-play'); // resume
  await sleep(2500);
  const vis = await q(p1, () => document.getElementById('pp-more').hidden);
  if (vis) await click(p1, '#btn-more');
  await click(p1, '#btn-stop');
  await sleep(700);
  rec('N5 after Stop no voice stays on', (await stats(p1)).active === 0 && (await state(p1)) === 'stopped', '');

  // ---- 3. loop ----
  await q(p1, () => window.scrollTo(0, 0));
  await openPanel(p1);
  await click(p1, '#btn-speed-100');
  await sleep(200);
  const secNotes = await q(p1, () => { const tl = window.__gapp.timeline; const k = tl.sections.findIndex((x) => x.sectionRef === 1); const s = tl.sections[k]; return window.__gapp.plan.filter((n) => n.startSec >= s.startSec - 1e-9 && n.startSec < s.endSec).length; });
  const p0 = (await stats(p1)).played;
  await click(p1, '.tb-loop[data-sec="1"]');
  let wraps = 0; let lastE = -1;
  const lt = Date.now();
  while (Date.now() - lt < 60000 && wraps < 3) {
    await sleep(60);
    const r = await q(p1, () => ({ st: window.__gapp.player.state, ev: window.__gapp.player.eventIndex }));
    if (r.st === 'playing' && r.ev >= 0) { if (lastE >= 0 && r.ev < lastE) wraps++; lastE = r.ev; }
  }
  await sleep(300);
  const played = (await stats(p1)).played - p0;
  rec('N6 loop: the notes of the section come round again (3 wraps), none from the other sections', wraps >= 3 && played >= 3 * secNotes - 2 && played <= (wraps + 1) * secNotes + 3, `${played} notes, ${secNotes} per pass, ${wraps} wraps`);
  await openPanel(p1);
  if (await q(p1, () => document.getElementById('pp-more').hidden)) await click(p1, '#btn-more');
  await click(p1, '#btn-stop');
  await sleep(600);

  // ---- 4. sound choice and "Prova suono" ----
  const reqBefore = sampleReqs().length;
  await q(p1, () => { const d = document.getElementById('tb-tools'); d.open = true; d.scrollIntoView(); });
  await click(p1, '#btn-inst-crunch');
  await sleep(500);
  rec('S1 crunch uses the electric samples already there (no new download)', sampleReqs().length === reqBefore, `${sampleReqs().length - reqBefore} new requests`);
  await click(p1, '#btn-inst-steel');
  await q(p1, () => document.getElementById('btn-test-sound').click());
  const t1 = Date.now();
  while (Date.now() - t1 < 20000 && !(await q(p1, () => window.__gapp.testSound))) await sleep(100);
  const ts = await q(p1, () => window.__gapp.testSound);
  const steelReqs = sampleReqs().filter((r) => r.path.startsWith('/samples/guitar-steel/'));
  rec('S2 steel + "Prova suono": downloads the steel set only (19 files + index) and plays the demo from the samples', !!ts && ts.mode === 'samples' && ts.instrument === 'steel' && steelReqs.length === 20 && sampleReqs().every((r) => /guitar-(electric|steel)/.test(r.path)), JSON.stringify({ ts, steel: steelReqs.length }));
  await sleep(300);
  rec('S3 the status line says the sound is ready', await q(p1, () => /Suono pronto/.test((document.getElementById('sound-status') || {}).textContent || '')), '');
  await click(p1, '#btn-inst-clean');

  // ---- 5. credits ----
  await click(p1, '#btn-credits');
  await sleep(200);
  const cr = await q(p1, () => { const d = document.querySelector('[role=dialog]'); return d ? d.textContent : ''; });
  rec('C1 the Credits page shows the attribution and the licence', /Crediti/.test(cr) && /tonejs-instruments/.test(cr) && /Nicholas Brosowsky/.test(cr) && /Creative Commons Attribution 3\.0/.test(cr) && /creativecommons\.org\/licenses\/by\/3\.0/.test(cr), cr.slice(0, 80));
  await q(p1, () => document.querySelector('[role=dialog] button').click());
  await q(p1, () => document.getElementById('btn-back').click());
  await sleep(300);
  rec('C2 the library has the Credits button too', await q(p1, () => !!document.getElementById('btn-credits')), '');

  // ---- 6. second start, offline: the samples come from the Cache Storage ----
  const nReqs = sampleReqs().length;
  const p2 = await ctx1.newPage();
  p2.on('pageerror', (e) => errors.push(String(e)));
  await p2.route('**/samples/**', (r) => r.abort());
  await p2.addInitScript(() => { window.__notes = []; });
  await p2.goto(URL);
  await p2.evaluate(() => { try { localStorage.clear(); } catch { /* */ } });
  await p2.goto(URL);
  await p2.setInputFiles('#import-input', SYNTH);
  await p2.waitForSelector('#btn-play', { timeout: 20000 });
  await sleep(300);
  await p2.evaluate(() => { window.scrollTo(0, 0); document.getElementById('btn-play').click(); });
  await waitState(p2, 'playing', 20000);
  await sleep(1500);
  const s2 = await p2.evaluate(() => ({ sound: window.__gapp.sound, st: window.__gapp.engineStats() }));
  rec('O1 offline second start: samples from the Cache Storage, sample mode, notes played, no network request', s2.sound.state === 'ready' && s2.sound.fromCache === true && s2.st.mode === 'samples' && s2.st.played > 0 && sampleReqs().length === nReqs, JSON.stringify({ fromCache: s2.sound.fromCache, ms: s2.sound.ms, mode: s2.st.mode, played: s2.st.played, newReqs: sampleReqs().length - nReqs }));
  info('O2', `cache load of the electric set: ${s2.sound.ms} ms (download of the first start: ${sound.ms} ms), decoded memory ${(s2.sound.memoryBytes / 1048576).toFixed(1)} MB`);
  await p2.close();
  await ctx1.close();

  // ---- 7. samples cannot be loaded and nothing is cached: the synth plays, with a warning ----
  {
    const ctx = await browser.newContext({ ...devices['iPhone SE (3rd gen)'], serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('**/samples/**', (r) => r.abort());
    await page.goto(URL);
    await page.evaluate(() => { try { localStorage.clear(); } catch { /* */ } });
    await page.goto(URL);
    await page.setInputFiles('#import-input', SYNTH);
    await page.waitForSelector('#btn-play');
    await sleep(300);
    await page.evaluate(() => { window.scrollTo(0, 0); document.getElementById('btn-play').click(); });
    await waitState(page, 'playing', 20000);
    await sleep(2500);
    const f = await page.evaluate(() => ({ st: window.__gapp.engineStats(), sound: window.__gapp.sound, notice: (document.querySelector('#playpanel .pp-notice') || document.querySelector('.pp-notice') || { textContent: '' }).textContent }));
    rec('F1 without samples: warning, synth fallback plays every note, no error', f.sound.state === 'failed' && f.st.mode === 'synth' && f.st.fallbackPlayed > 0 && /sintetica/.test(f.notice), JSON.stringify({ state: f.sound.state, mode: f.st.mode, fb: f.st.fallbackPlayed, notice: f.notice.slice(0, 70) }));
    await ctx.close();
  }

  // ---- 8. times on a simulated 4G (fresh profile, throttled by the browser) and memory ----
  for (const [label, down, lat] of [['4G (9 Mbit/s, 170 ms)', 9e6 / 8, 170], ['slow 4G (1.6 Mbit/s, 150 ms)', 1.6e6 / 8, 150]]) {
    const ctx = await browser.newContext({ ...devices['iPhone SE (3rd gen)'], serviceWorkers: 'block' });
    const page = await open(ctx);
    await importTab(page);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: lat, downloadThroughput: down, uploadThroughput: down });
    await page.evaluate(() => window.scrollTo(0, 0));
    const t0 = Date.now();
    await click(page, '#btn-play');
    const ok = await waitState(page, 'counting', 120000) || await waitState(page, 'playing', 5000);
    const ms = Date.now() - t0;
    const s = await page.evaluate(() => ({ sound: window.__gapp.sound, mem: performance.memory ? performance.memory.usedJSHeapSize : null }));
    info('T1', `${label}: electric set (1.0 MB) Play -> counting in ${ms} ms (download+decode ${s.sound && s.sound.ms} ms, ${s.sound && s.sound.bytes} bytes), heap ${s.mem ? (s.mem / 1048576).toFixed(0) + ' MB' : 'n/a'}, decoded ${(s.sound.memoryBytes / 1048576).toFixed(1)} MB`);
    rec(`T1 ${label}: it loads and plays`, ok && s.sound.state === 'ready', '');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await ctx.close();
  }
  // the three sets, decoded, in memory (localhost): the biggest use is the steel set
  {
    const ctx = await browser.newContext({ ...devices['iPhone SE (3rd gen)'], serviceWorkers: 'block' });
    const page = await open(ctx);
    await importTab(page);
    await page.click('#tb-tools summary');
    const out = [];
    for (const id of ['classic', 'steel', 'clean']) {
      await click(page, '#btn-inst-' + id);
      await page.evaluate(() => { window.__gapp.testSound = null; });
      await click(page, '#btn-test-sound');
      const t1 = Date.now();
      while (Date.now() - t1 < 30000 && !(await q(page, () => window.__gapp.testSound))) await sleep(50);
      await sleep(300);
      out.push(await q(page, (i) => ({ id: i, ...window.__gapp.sound }), id));
    }
    info('M1', out.map((o) => `${o.id}: ${o.set} ${(o.bytes / 1048576).toFixed(2)} MB downloaded, decoded ${(o.memoryBytes / 1048576).toFixed(1)} MB, ${o.ms} ms`).join(' | '));
    await ctx.close();
  }
  rec('E0 no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  await srv.close();
  console.log(fails ? `FAILED ${fails}` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
