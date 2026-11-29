// Round 15 in the app (Playwright, Chromium): the SVG staff, chords recognized and drawn as strokes, the cursor and the lighting in play,
// the choice of the guitar sound, the synth at 100% and 50%. The real PDF (when present) only gives counts.
// Run: node test/e2e/round14-make.mjs && node test/e2e/round15-make.mjs && node scripts/build.mjs && node test/e2e/round15.cjs [320|360|SE|13|13L|tablet]
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
let URL; // set from the HTTP server of dist/ (serve.mjs): the samples are fetched, which does not work from file://
const OUT = path.join(ROOT, 'test-artifacts', 'round-15');
const SYNTH = path.join(ROOT, 'test-artifacts', 'round-14', 'synth.pdf');
const UNNAMED = path.join(OUT, 'unnamed.pdf');
const REAL = path.join(ROOT, 'test', 'fixtures', 'local', 'what-you-know-tab.pdf');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dev = process.argv[2] || '360';
const PROFILES = {
  320: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  360: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  SE: devices['iPhone SE (3rd gen)'],
  13: devices['iPhone 13'],
  '13L': devices['iPhone 13 landscape'],
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} [${dev}] ${id} ${info}`); };

(async () => {
  const srv = await (await import('./serve.mjs')).serveDist();
  URL = srv.url + 'index.html';
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const vw = PROFILES[dev].viewport.width;
  const errors = [];
  async function open(file, theme = 'light') {
    const ctx = await browser.newContext({ ...PROFILES[dev], colorScheme: theme });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('dialog', (d) => d.accept());
    await page.goto(URL);
    await page.evaluate(() => { try { localStorage.clear(); } catch { /* */ } });
    await page.goto(URL);
    await page.setInputFiles('#import-input', file);
    await page.waitForSelector('#btn-play', { timeout: 20000 });
    await sleep(500);
    return { ctx, page };
  }
  const layoutCheck = (page) => page.evaluate(() => {
    const svgs = [...document.querySelectorAll('.tb-svg')];
    const over = svgs.filter((s) => s.getBoundingClientRect().right > innerWidth + 0.5 || s.getBoundingClientRect().left < -0.5).length;
    const els = [...document.querySelectorAll('.tb-pill, .tb-rake, .tb-chord')];
    const out = els.filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 0.5 || r.left < -0.5; }).length;
    const pill = document.querySelector('.tb-pill');
    return { sw: document.documentElement.scrollWidth, svgs: svgs.length, over, out, pillH: pill ? pill.getBoundingClientRect().height : 0, fretPx: parseFloat(getComputedStyle(document.querySelector('.tb-fret') || document.body).fontSize) };
  });

  for (const [name, file] of [['synthetic', SYNTH], ['unnamed', UNNAMED], ['real', REAL]]) {
    if (!fs.existsSync(file)) continue;
    for (const theme of ['light', 'dark']) {
      const { ctx, page } = await open(file, theme);
      const r = await layoutCheck(page);
      rec(`A1 ${name}/${theme}: nothing past the edge, no horizontal scroll`, r.sw <= vw && r.over === 0 && r.out === 0 && r.svgs > 0, JSON.stringify(r));
      if (theme === 'light' && name !== 'unnamed') rec(`A2 ${name}: the fret numbers are at least 13 px`, r.fretPx >= 13, `${r.fretPx}px`);
      await page.screenshot({ path: path.join(OUT, `r15-${name}-${dev}-${theme}.png`), fullPage: true });
      await ctx.close();
    }
  }

  // ---- recognized chords (invented PDF without names) ----
  {
    const { ctx, page } = await open(UNNAMED);
    const c = await page.evaluate(() => ({
      labels: [...document.querySelectorAll('.tb-chord')].map((b) => b.dataset.chord + (b.classList.contains('rec') ? '*' : '')),
      strokes: [...document.querySelectorAll('.tb-stroke')].map((g) => g.dataset.dir),
      pills: document.querySelectorAll('.tb-stroke ~ .tb-pill').length,
      side: [...document.querySelectorAll('#dg-col .dg-btn')].map((b) => b.dataset.chord + (b.classList.contains('recognized') ? '*' : '')),
      rec: [...document.querySelectorAll('.dg-rec')].length,
    }));
    rec('B1 chords with no written name are recognized (Am, G), marked, with the fingers in the side column', c.labels.includes('Am*') && c.labels.includes('G*') && c.side.includes('Am*') && c.side.includes('G*') && c.rec >= 2, JSON.stringify(c));
    const first = c.strokes.slice(0, 6).join('');
    rec('B2 strokes sit at the right beats: down on the beat, up in between (DDUUDU)', first === 'DDUUDU' && c.strokes.length >= 12, c.strokes.join(''));
    const geo = await page.evaluate(() => {
      const xs = [...document.querySelectorAll('.tb-piece')][0].querySelectorAll('.tb-stroke .tb-shaft');
      return [...xs].map((l) => parseFloat(l.getAttribute('x1')));
    });
    const mono = geo.every((x, i) => i === 0 || x > geo[i - 1]);
    rec('B3 the strokes of a bar are in order and (when the bar is whole) the 4->6 step is not longer than the 0->4 one', geo.length >= 3 && mono && (geo.length < 6 || geo[2] - geo[1] <= geo[1] - geo[0] + 0.01), geo.map((x) => x.toFixed(0)).join(' '));
    await page.click('.tb-stroke .tb-hit');
    const bub = await page.evaluate(() => { const b = document.querySelector('.tb-bubble'); return b ? b.textContent : null; });
    rec('B4 a tap on a stroke shows the exact notes in a bubble', !!bub && /E 0|A 0/.test(bub), String(bub));
    await ctx.close();
  }

  // ---- real PDF: counts only ----
  if (fs.existsSync(REAL)) {
    const { ctx, page } = await open(REAL);
    const c = await page.evaluate(() => {
      const names = {};
      for (const b of document.querySelectorAll('.tb-chord')) names[b.dataset.chord] = (names[b.dataset.chord] || 0) + 1;
      return { names, strokes: document.querySelectorAll('.tb-stroke').length, pills: document.querySelectorAll('.tb-pill').length, secs: document.querySelectorAll('.tb-sec').length };
    });
    rec('R1 real tab: chords drawn as strokes, 5 named chords labelled, 2 sections', c.strokes >= 20 && ['F#m7', 'A', 'D', 'E', 'C#m'].every((n) => c.names[n] > 0) && c.secs >= 2, JSON.stringify(c));
    await ctx.close();
  }

  // ---- play: cursor, lighting, sound choice, 100% and 50% ----
  {
    const { ctx, page } = await open(UNNAMED);
    await page.click('#tb-tools summary');
    await page.click('#btn-inst-classic');
    const inst = await page.evaluate(() => ({ g: window.__gapp.synth.instrument, saved: Object.keys(localStorage).map((k) => localStorage.getItem(k)).join('').includes('"tabInstrument":"classic"') }));
    rec('S1 the sound choice is applied and saved with the song', inst.g === 'classic' && inst.saved, JSON.stringify(inst));
    await page.click('#btn-test-sound');
    for (let i = 0; i < 100 && !(await page.evaluate(() => window.__gapp.testSound)); i++) await sleep(100); // the samples are downloaded the first time
    const ts = await page.evaluate(() => window.__gapp.testSound || null);
    rec('S2 "Prova suono" plays a chord and a riff', !!ts && ts.notes >= 10 && ts.instrument === 'classic', JSON.stringify(ts));
    await page.click('#btn-inst-clean');
    for (const pct of [100, 50]) {
      await page.evaluate(() => window.scrollTo(0, 0));
      const btn = await page.$(`#btn-speed-${pct}`);
      const collapsed = await page.evaluate(() => document.getElementById('playpanel').dataset.collapsed === '1');
      if (collapsed) { await page.evaluate(() => document.getElementById('btn-mini-open').click()); await sleep(250); }
      await page.evaluate((p) => document.getElementById('btn-speed-' + p).click(), pct);
      await sleep(250);
      await page.evaluate(() => document.getElementById('btn-play').click());
      const xs = new Set();
      let lit = 0;
      let samples = 0;
      const t0 = Date.now();
      while (Date.now() - t0 < 9000) {
        await sleep(100);
        const r = await page.evaluate(() => ({ st: window.__gapp.player.state, tf: (document.querySelector('.tb-cursor') || { style: {} }).style.transform, lit: document.querySelectorAll('.tb-col.on').length, cur: document.querySelectorAll('.tb-piece.cur').length }));
        if (r.st === 'playing') { samples++; xs.add(r.tf); if (r.lit > 0 && r.cur > 0) lit++; }
        if (samples >= 40) break;
      }
      rec(`P1 ${pct}%: the soft cursor glides (many positions) and the sounding strokes light up`, xs.size >= 15 && lit >= samples * 0.6, `${xs.size} positions, lit ${lit}/${samples}`);
      const plan = await page.evaluate(() => ({ n: window.__gapp.plan.length, last: window.__gapp.plan[window.__gapp.plan.length - 1].startSec, inst: window.__gapp.synth.instrument }));
      rec(`P2 ${pct}%: note plan present`, plan.n > 20 && plan.inst === 'clean', JSON.stringify(plan));
      await page.evaluate(() => { const m = document.getElementById('btn-more'); if (document.getElementById('pp-more').hidden) m.click(); });
      await sleep(100);
      await page.evaluate(() => document.getElementById('btn-stop').click());
      await sleep(300);
    }
    await ctx.close();
  }
  rec('E0 no page errors', errors.length === 0, errors.join(' | ').slice(0, 300));
  await browser.close();
  await srv.close();
  process.exit(fails ? 1 : 0);
})();
