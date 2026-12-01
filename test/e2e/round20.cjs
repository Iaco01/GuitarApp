// Round 20 in the app (Playwright, Chromium, dist/ over HTTP): the split library, own songs, bar sheet, user trial.
// Run: node scripts/build.mjs && node test/e2e/round20.cjs   (screenshots in test-artifacts/round-20/)
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(path.resolve(__dirname, '..', '..'), 'test-artifacts', 'round-20');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };
const f = (s) => s.split(' ').map((t) => (t === 'x' ? 'x' : Number(t)));
const chord = (id, frets) => ({ id, name: '', nameAuto: true, fingersManual: false, frets: f(frets), fingers: [null, null, null, null, null, null], barre: null });
const ONLY = process.argv[2] || '';

(async () => {
  const srv = await (await import('./serve.mjs')).serveDist();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  async function open(opts) {
    const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(srv.url + 'index.html');
    await page.evaluate(() => localStorage.clear());
    await page.goto(srv.url + 'index.html');
    return { ctx, page };
  }
  const q = (page, fn, arg) => page.evaluate(fn, arg);
  const noHScroll = (page) => q(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1);
  // writes songs straight into storage
  async function putSongs(page, songs) {
    await q(page, (songs) => {
      const idx = JSON.parse(localStorage.getItem('gapp.index.v1') || '[]');
      const now = new Date().toISOString();
      for (const s of songs) {
        localStorage.setItem('gapp.song.' + s.id, JSON.stringify({ ...s, updatedAt: now }));
        idx.unshift({ id: s.id, title: s.title, artist: s.artist || '', kind: s.kind, chordCount: s.sheet ? s.sheet.chords.length : 0, capo: 0, importedAt: now, updatedAt: now, timingSource: 'default', bars: 0 });
      }
      localStorage.setItem('gapp.index.v1', JSON.stringify(idx));
    }, songs);
  }
  const SHAPES = { Am: 'x 0 2 2 1 0', F: '1 3 3 2 1 1', C: 'x 3 2 0 1 0', G: '3 2 0 0 0 3' };
  const sheetOf = (title, id = 'sh1') => ({ id, kind: 'sheet', title, artist: '', view: { theme: 'light' }, sheet: { capo: 0, tuning: [40, 45, 50, 55, 59, 64], chords: Object.entries(SHAPES).map(([n, fr], i) => chord('c' + i, fr)), fretBase: 'capo' } });

  // ---------------- task 2: split library ----------------
  if (!ONLY || ONLY === '2') {
    const { ctx, page } = await open({ ...devices['Pixel 7'], viewport: { width: 320, height: 700 } });
    const empty = await q(page, () => ({ songs: !!document.querySelector('#sec-songs'), sheets: !!document.querySelector('#sec-sheets'), inv: [...document.querySelectorAll('.lib-invite')].length }));
    rec('L1 both sections are there on an empty library, each with an invitation', empty.songs && empty.sheets && empty.inv === 2, JSON.stringify(empty));
    await page.locator('#btn-new-sheet').tap();
    await page.waitForSelector('#sheet-title');
    await page.goBack();
    await page.waitForSelector('#sec-sheets');
    const rows = await q(page, () => ({ sheets: document.querySelectorAll('#sec-sheets .songs li').length, songs: document.querySelectorAll('#sec-songs .songs li').length }));
    rec('L2 a new sheet lands in "Schede accordi", not in "Brani"', rows.sheets === 1 && rows.songs === 0, JSON.stringify(rows));
    await page.screenshot({ path: path.join(OUT, 'lib-320.png') });
    rec('L3 no horizontal scroll at 320 px', await noHScroll(page));
    await page.locator('#toggle-sheets').tap();
    rec('L4 collapsing hides the list', (await q(page, () => document.querySelectorAll('#sec-sheets .songs li').length)) === 0);
    await page.reload();
    await page.waitForSelector('#sec-sheets');
    rec('L5 the collapsed state survives a reload', (await q(page, () => document.querySelector('#toggle-sheets').getAttribute('aria-expanded'))) === 'false');
    await page.locator('#toggle-sheets').tap();
    await ctx.close();
  }
  if (!ONLY || ONLY === '2') {
    const { ctx, page } = await open({ ...devices['iPhone SE (3rd gen)'] });
    await putSongs(page, [sheetOf('Scheda di prova')]);
    await page.reload();
    await page.waitForSelector('#sec-sheets .songs li');
    await page.fill('#lib-search', 'prova');
    const r1 = await q(page, () => document.querySelectorAll('#sec-sheets .songs li').length);
    await page.fill('#lib-search', 'zzzz');
    const r2 = await q(page, () => ({ none: !!document.querySelector('#lib-none'), secs: document.querySelectorAll('.lib-sec').length }));
    rec('L6 search filters the sheets section and shows the "no results" line', r1 === 1 && r2.none && r2.secs === 2, JSON.stringify([r1, r2]));
    await ctx.close();
  }


  // ---------------- own songs ----------------
  const DEVS = [['360', { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } }], ['SE', devices['iPhone SE (3rd gen)']], ['tablet', { ...devices['iPad (gen 7)'] }]];
  const waitOwn = (page) => page.waitForSelector('.ob');
  // a sheet with Am F C G, then "+ Nuovo brano" -> that sheet
  async function newOwnFromSheet(page, sheetTitle = 'Scheda di prova') {
    await putSongs(page, [sheetOf(sheetTitle)]);
    await page.reload();
    await page.waitForSelector('#btn-new-own');
    await page.locator('#btn-new-own').tap();
    await page.locator('.new-own-sheet').first().tap();
    await waitOwn(page);
  }
  const gq = (page, fn, arg) => page.evaluate(fn, arg);
  const barNames = (page) => gq(page, () => [...document.querySelectorAll('.ob')].map((b) => b.querySelector('.ob-chords').textContent));

  if (!ONLY || ONLY === '4') {
    {
      const { ctx, page } = await open({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 } });
      await newOwnFromSheet(page);
      const names = await barNames(page);
      rec('O1 "+ Nuovo brano" from a sheet opens the Strofa of 4 bars with the first four chords', names.join() === 'Am,F,C,G' && (await gq(page, () => document.querySelector('.ow-sec-name').textContent.includes('Strofa'))), names.join());
      rec('O1b the title is the sheet title and the summary shows tempo, meter and capo', (await gq(page, () => document.querySelector('#own-title').value)) === 'Scheda di prova' && (await gq(page, () => document.querySelector('#ow-summary-text').textContent)) === '92 BPM · 4/4 · Senza capo');
      await page.screenshot({ path: path.join(OUT, 'own-360-stopped.png') });
      // Play: sound at once (no count-in), the bar and the cell light up
      await page.locator('#ow-play').tap();
      await page.waitForFunction(() => window.__gapp.own.played.length > 5, null, { timeout: 8000 });
      await page.waitForFunction(() => document.querySelector('.ob.now') && document.querySelector('.oc.now'), null, { timeout: 3000 });
      rec('O2 Play sounds at once and lights the current bar and cell', true, 'played ' + (await gq(page, () => window.__gapp.own.played.length)));
      await page.screenshot({ path: path.join(OUT, 'own-360-playing.png') });
      rec('O2b the button turns into Pausa', (await gq(page, () => document.querySelector('#ow-play').textContent)).includes('Pausa'));
      await page.locator('#ow-play').tap();
      await page.waitForFunction(() => window.__gapp.own.player.state === 'paused');
      // the notes of the first bar of "Pop" at 92 BPM: 6 strokes, together
      const chk = await gq(page, () => {
        const g = window.__gapp.own;
        const bar0 = g.plan.filter((n) => n.startSec < g.timeline.bars[0].endSec);
        const byCi = new Map();
        for (const n of bar0) { if (!byCi.has(n.ci)) byCi.set(n.ci, []); byCi.get(n.ci).push(n); }
        const spreads = [...byCi.values()].map((x) => Math.max(...x.map((n) => n.startSec)) - Math.min(...x.map((n) => n.startSec)));
        return { strokes: byCi.size, notes: bar0.length, maxSpread: Math.max(...spreads), cis: [...byCi.keys()] };
      });
      rec('O3 a Pop bar of Am has 6 strokes (3 down x 5 strings, 3 up x 4), spread <= 25 ms', chk.strokes === 6 && chk.maxSpread <= 0.025 + 1e-9 && chk.cis.join() === '0,2,3,5,6,7' && chk.notes === 27, JSON.stringify(chk));
      rec('O6 no horizontal scroll at 360', await noHScroll(page));
      await ctx.close();
    }
    {
      // x2, loop and no double or lost strokes; 50% speed
      const { ctx, page } = await open({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 } });
      await newOwnFromSheet(page);
      await page.locator('.ow-times').first().tap();
      const t2 = await gq(page, () => ({ txt: document.querySelector('.ow-times').textContent, bars: window.__gapp.own.timeline.bars.length, reps: window.__gapp.own.timeline.bars.map((b) => b.rep).join('') }));
      rec('O4 tapping "Ripeti ×1" makes it ×2: 8 bars played, reps 00001111', t2.txt === 'Ripeti ×2' && t2.bars === 8 && t2.reps === '00001111', JSON.stringify(t2));
      // fast: 300 BPM through the settings sheet (typed into the stepper by holding is slow: write the song)
      await q(page, () => { const idx = JSON.parse(localStorage.getItem('gapp.index.v1')); const k = 'gapp.song.' + idx[0].id; const s = JSON.parse(localStorage.getItem(k)); s.own.bpm = 300; s.own.order[0].times = 1; localStorage.setItem(k, JSON.stringify(s)); });
      await page.reload();
      await waitOwn(page);
      await page.locator('.ow-loop').first().tap();
      rec('O4b the loop button lights up and a chip says what loops', (await gq(page, () => document.querySelector('.ow-loop').getAttribute('aria-pressed'))) === 'true' && !(await gq(page, () => document.querySelector('#ow-loop-chip').hidden)));
      await page.locator('#ow-play').tap();
      await page.waitForFunction(() => window.__gapp.own.player.state === 'playing');
      await page.waitForTimeout(9500);
      await page.locator('#ow-play').tap();
      const loop = await gq(page, () => {
        const g = window.__gapp.own;
        const passDur = g.timeline.sections[0].endSec - g.timeline.sections[0].startSec;
        const played = g.played;
        const w0 = played[0].when - played[0].startSec;
        const seen = new Map();
        let dup = 0;
        for (const n of played) { const pass = Math.round((n.when - n.startSec - w0) / passDur); const key = pass + '.' + n.ci + '.' + Math.round(n.hz * 100); if (seen.has(key)) dup++; seen.set(key, 1); }
        const lastPass = Math.max(...[...seen.keys()].map((k) => Number(k.split('.')[0])));
        let missing = 0;
        for (let pass = 0; pass < lastPass; pass++) for (const n of g.plan) if (!seen.has(pass + '.' + n.ci + '.' + Math.round(n.hz * 100))) missing++;
        return { dup, missing, lastPass, total: played.length, planLen: g.plan.length, passDur };
      });
      rec('O5 loop: no strokes played twice and none lost over the laps', loop.dup === 0 && loop.missing === 0 && loop.lastPass >= 2, JSON.stringify(loop));
      await ctx.close();
    }
    {
      // an empty bar does not break anything; speed 50 %
      const { ctx, page } = await open({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 } });
      await newOwnFromSheet(page);
      await q(page, () => { const idx = JSON.parse(localStorage.getItem('gapp.index.v1')); const k = 'gapp.song.' + idx[0].id; const s = JSON.parse(localStorage.getItem(k)); s.own.sections[0].bars[1].chords = []; s.own.bpm = 200; localStorage.setItem(k, JSON.stringify(s)); });
      await page.reload();
      await waitOwn(page);
      const names = await barNames(page);
      rec('O7 a bar without chord shows "—"', names[1] === '—', names.join());
      await page.locator('#ow-more').tap();
      await page.evaluate(() => { const r = document.querySelector('#more-speed'); r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.locator('#more-done').tap();
      const tl = await gq(page, () => ({ total: window.__gapp.own.timeline.totalSec, speed: window.__gapp.own.timeline.speed, bar1: window.__gapp.own.plan.filter((n) => n.startSec >= window.__gapp.own.timeline.bars[1].startSec && n.startSec < window.__gapp.own.timeline.bars[1].endSec).length }));
      rec('O8 at 50% the song lasts twice as long, the empty bar makes 0 notes', Math.abs(tl.total - 4 * 4 * 60 / 200 * 2) < 1e-6 && tl.bar1 === 0, JSON.stringify(tl));
      await page.locator('#ow-play').tap();
      await page.waitForFunction(() => window.__gapp.own.played.length > 6, null, { timeout: 8000 });
      const ok = await gq(page, () => { const g = window.__gapp.own; const sp = g.plan.filter((n) => n.ci < 8); return g.played.every((n) => n.ci !== undefined) && sp.length > 0; });
      rec('O9 playing at 50% with an empty bar works', ok);
      await page.locator('#ow-play').tap();
      await ctx.close();
    }
    for (const [label, opts] of DEVS) {
      for (const dark of [false, true]) {
        const { ctx, page } = await open({ ...opts, colorScheme: dark ? 'dark' : 'light' });
        await newOwnFromSheet(page);
        if (dark) await page.locator('#ow-theme').tap();
        rec(`O10 [${label}${dark ? ' dark' : ''}] no horizontal scroll`, await noHScroll(page));
        await page.screenshot({ path: path.join(OUT, `own-${label}${dark ? '-dark' : ''}.png`) });
        await ctx.close();
      }
    }
    {
      const { ctx, page } = await open({ ...devices['Pixel 7'], viewport: { width: 320, height: 640 } });
      await newOwnFromSheet(page);
      rec('O11 no horizontal scroll at 320', await noHScroll(page));
      await ctx.close();
    }
  }

  console.log(errors.length ? 'PAGE ERRORS ' + errors.join(' | ') : 'no page errors');
  await browser.close();
  await srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
