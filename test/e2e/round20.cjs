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

  console.log(errors.length ? 'PAGE ERRORS ' + errors.join(' | ') : 'no page errors');
  await browser.close();
  await srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
