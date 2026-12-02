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


  // ---------------- bar sheet ----------------
  const barCellsOf = (page, b, s = 0) => gq(page, ({ b, s }) => [...document.querySelectorAll(`.ob[data-s="${s}"][data-b="${b}"] .oc`)].map((c) => (c.classList.contains('v-p') ? '-' : c.classList.contains('v-U') ? 'U' : c.classList.contains('v-x') ? 'x' : 'D')).join(''), { b, s });
  const gridVals = (page) => gq(page, () => [...document.querySelectorAll('#rs-grid .rs-cell')].map((c) => c.dataset.v).map((v) => v).join(''));
  const openBar = async (page, b = 0, s = 0) => { await page.locator(`.ob[data-s="${s}"][data-b="${b}"]`).tap(); await page.waitForSelector('.rs-panel #rs-grid'); };
  if (!ONLY || ONLY === '5') {
    {
      const { ctx, page } = await open({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 } });
      await newOwnFromSheet(page);
      await page.locator('#ow-intro-ok').tap();
      await openBar(page, 0);
      await page.screenshot({ path: path.join(OUT, 'sheet-360.png') });
      const plays0 = await gq(page, () => window.__gapp.own.audio.plays.length);
      await page.locator('.rs-chip[aria-label="Accordo F"]').tap();
      rec('B1 choosing the chord F changes the bar and sounds it', (await barNames(page))[0] === 'F' && (await gq(page, () => window.__gapp.own.audio.plays.length)) > plays0, (await barNames(page)).join());
      await page.locator('.rs-preset[data-id="44-ballata"]').tap();
      rec('B2 choosing "Ballata" gives D - - U - U D U', (await barCellsOf(page, 0)) === 'D--U-UDU' && (await gridVals(page)) === 'D--U-UDU', await barCellsOf(page, 0));
      await page.locator('#rs-grid .rs-cell[data-c="3"]').tap();
      rec('B3 one tap on cell 4 turns U into x', (await gridVals(page)) === 'D--x-UDU', await gridVals(page));
      await page.locator('#rs-section').tap();
      const all = await Promise.all([0, 1, 2, 3].map((i) => barCellsOf(page, i)));
      rec('B4 "Usa questo ritmo in tutta la sezione": the 4 bars show the same arrows', all.every((x) => x === 'D--x-UDU'), all.join('|'));
      // save the rhythm as "Mio"
      await page.locator('#rs-save').tap();
      await page.fill('#rs-name', 'Mio');
      await page.locator('#rs-name-ok').tap();
      rec('B5 a saved rhythm appears in the row with its name', (await gq(page, () => [...document.querySelectorAll('.rs-preset.mine .rs-preset-name')].map((e) => e.textContent).join())) === 'Mio');
      await page.screenshot({ path: path.join(OUT, 'sheet-360-grid.png'), fullPage: false });
      await page.locator('#rs-done').tap();
      await page.waitForSelector('.rs-panel', { state: 'detached' });
      // reuse it in another section
      await page.locator('#ow-add-section').tap();
      await page.locator('.ad-chip[data-name="Ritornello"]').tap();
      await page.waitForSelector('.ow-sec[data-s="1"]');
      await openBar(page, 0, 1);
      await page.locator('.rs-preset.mine[data-id]').first().tap();
      rec('B6 the saved rhythm is reused in another section', (await barCellsOf(page, 0, 1)) === 'D--x-UDU', await barCellsOf(page, 0, 1));
      // start from zero
      await page.locator('#rs-clear').tap();
      rec('B7 "Parti da zero" leaves 8 pauses', (await gridVals(page)) === '--------' && (await barCellsOf(page, 0, 1)) === '--------');
      // split: two chords
      await page.locator('#rs-split').tap();
      await page.locator('#rs-halves .ow-seg-btn[data-half="0"]').tap();
      await page.locator('.rs-chip[aria-label="Accordo G"]').tap();
      await page.locator('#rs-halves .ow-seg-btn[data-half="1"]').tap();
      await page.locator('.rs-chip[aria-label="Accordo C"]').tap();
      rec('B8 "Dividi a metà": the bar shows two chords', (await barNames(page))[4] === 'G|C', (await barNames(page))[4]);
      // more chords by name
      await page.locator('#rs-more-chord').tap();
      await page.fill('#rs-ad-search', 'D');
      await page.locator('#rs-ad-results .ad-pick').first().tap();
      rec('B9 "+ altro" adds a ready chord to the palette and puts it in the bar', (await gq(page, () => window.__gapp.own.song.own.palette.length)) === 5 && (await barNames(page))[4].endsWith('D'), (await barNames(page))[4]);
      // copy to the next bar moves on to it
      await page.locator('#rs-copy').tap();
      rec('B10 "Copia nella battuta dopo" copies and moves to the next bar', (await gq(page, () => document.querySelector('#rs-title').textContent)).startsWith('Battuta 2 di 4') && (await barNames(page))[5] === (await barNames(page))[4]);
      await page.locator('#rs-done').tap();
      // back to Strofa: 16ths
      await page.locator('#ow-summary').tap();
      await page.locator('#set-sub .ow-seg-btn[data-value="16"]').tap();
      await page.locator('#set-done').tap();
      await openBar(page, 0, 0);
      const g16 = await gq(page, () => ({ n: document.querySelectorAll('#rs-grid .rs-cell').length, labels: [...document.querySelectorAll('#rs-grid .rs-lab')].slice(0, 8).map((e) => e.textContent).join(' '), rows: new Set([...document.querySelectorAll('#rs-grid .rs-cell')].map((c) => Math.round(c.getBoundingClientRect().top))).size, hscroll: document.documentElement.scrollWidth <= window.innerWidth + 1 }));
      rec('B11 sixteenths: 16 cells in 4 rows (one beat each) counted 1 e & a 2 e & a', g16.n === 16 && g16.rows === 4 && g16.labels === '1 e & a 2 e & a' && g16.hscroll, JSON.stringify(g16));
      await page.screenshot({ path: path.join(OUT, 'sheet-360-16.png') });
      await page.locator('#rs-done').tap();
      await ctx.close();
    }
    {
      // 6/8 and 3/4 (with the warning and Undo)
      const { ctx, page } = await open({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 } });
      await newOwnFromSheet(page);
      await page.locator('#ow-summary').tap();
      await page.locator('#set-meter .ow-seg-btn[data-value="3/4"]').tap();
      rec('B12 changing to 3/4 shows "Ritmi adattati" with Annulla', (await gq(page, () => !document.querySelector('#set-adapted').hidden && document.querySelector('#set-adapted').textContent.includes('Ritmi adattati'))));
      await page.locator('#set-adapted-undo').tap();
      rec('B13 Annulla brings 4/4 back (and the sheet shows it)', (await gq(page, () => window.__gapp.own.song.own.meter)) === '4/4' && (await barCellsOf(page, 0)) === 'D-DU-UDU' && (await gq(page, () => document.querySelector('#set-meter [aria-pressed="true"]').dataset.value)) === '4/4', await barCellsOf(page, 0));
      await page.locator('#set-meter .ow-seg-btn[data-value="6/8"]').tap();
      await page.locator('#set-done').tap();
      await openBar(page, 0);
      const g68 = await gq(page, () => ({ n: document.querySelectorAll('#rs-grid .rs-cell').length, bs: [...document.querySelectorAll('#rs-grid .rs-cell')].map((c) => c.classList.contains('bs')).join(), labels: [...document.querySelectorAll('#rs-grid .rs-lab')].map((e) => e.textContent).join(' '), presets: [...document.querySelectorAll('.rs-preset-name')].map((e) => e.textContent).join() }));
      rec('B14 6/8: 6 cells in two groups of 3, counted 1 2 3 4 5 6, with 6/8 presets', g68.n === 6 && g68.bs === 'false,false,false,true,false,false' && g68.labels === '1 2 3 4 5 6' && g68.presets.includes('6/8 lento'), JSON.stringify(g68));
      await page.screenshot({ path: path.join(OUT, 'sheet-360-68.png') });
      await ctx.close();
    }
    for (const [label, opts] of DEVS) {
      for (const dark of [false, true]) {
        const { ctx, page } = await open({ ...opts, colorScheme: dark ? 'dark' : 'light' });
        await newOwnFromSheet(page);
        if (dark) await page.locator('#ow-theme').tap();
        await openBar(page, 1);
        rec(`B15 [${label}${dark ? ' dark' : ''}] the sheet has no horizontal scroll and every target is at least 40 px`, await gq(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll('.rs-panel button')].every((b) => { const r = b.getBoundingClientRect(); return r.width === 0 || (r.height >= 39.5 && r.width >= 39.5); })));
        await page.screenshot({ path: path.join(OUT, `sheet-${label}${dark ? '-dark' : ''}.png`) });
        await ctx.close();
      }
    }
  }


  // ---------------- task 6: "Crea brano" from a sheet and the user trial with touch gestures ----------------
  if (!ONLY || ONLY === '6') {
    const trial = {};
    const TRIAL_DEVS = [['SE', devices['iPhone SE (3rd gen)']], ['iPhone13', devices['iPhone 13']], ['Pixel7', devices['Pixel 7']]];
    for (const [label, opts] of TRIAL_DEVS) {
      const { ctx, page } = await open(opts);
      const T = `[${label}]`;
      let taps = 0;
      const tap = async (sel) => { taps++; await page.locator(sel).first().tap(); };
      const run = async (name, fn) => { taps = 0; const t0 = Date.now(); await fn(); trial[`${label}/${name}`] = { taps, ms: Date.now() - t0 }; return taps; };
      // a sheet with 4 chords, opened
      await putSongs(page, [sheetOf('Brano di prova')]);
      await page.reload();
      await page.waitForSelector('#sec-sheets .songs li');
      await page.locator('#sec-sheets .song-row').first().tap();
      await page.waitForSelector('.sc[data-id]');
      // 1: sheet -> own song -> Play
      const n1 = await run('1 crea e suona', async () => {
        await tap('#btn-make-song');
        await waitOwn(page);
        await tap('#ow-play');
        await page.waitForFunction(() => window.__gapp.own.played.length > 3, null, { timeout: 8000 });
      });
      rec(`U1 ${T} sheet -> "Crea brano" -> Suona: at most 2 taps to hear it`, n1 <= 2 && (await barNames(page)).join() === 'Am,F,C,G', `${n1} taps`);
      await page.locator('#ow-play').tap();
      await page.waitForFunction(() => window.__gapp.own.player.state === 'paused');
      // 2: Ritornello x2 with 4 bars and another rhythm
      const n2 = await run('2 ritornello x2 ritmo diverso', async () => {
        await tap('#ow-add-section');
        await tap('.ad-chip[data-name="Ritornello"]');
        await page.waitForSelector('.ow-sec[data-s="1"]');
        await tap('.ow-times[data-s="1"]');
        await tap('.ob[data-s="1"][data-b="0"]');
        await page.waitForSelector('#rs-grid');
        await tap('.rs-preset[data-id="44-folk"]');
        await tap('#rs-section');
        await tap('#rs-done');
        await page.waitForSelector('.rs-panel', { state: 'detached' });
      });
      const c2 = await gq(page, () => { const s = window.__gapp.own.song.own; return { name: s.sections[1].name, bars: s.sections[1].bars.length, times: s.order[1].times, rhy: s.sections[1].bars.every((b) => b.rhythmId === '44-folk') }; });
      rec(`U2 ${T} "Ritornello" x2, 4 bars, another rhythm in 7 taps`, c2.name === 'Ritornello' && c2.bars === 4 && c2.times === 2 && c2.rhy && n2 <= 7, `${n2} taps ${JSON.stringify(c2)}`);
      // 3: draw a rhythm from zero and save it
      const n3 = await run('3 ritmo da zero salvato', async () => {
        await tap('.ob[data-s="0"][data-b="0"]');
        await page.waitForSelector('#rs-grid');
        await tap('#rs-clear');
        for (const i of [0, 2, 3, 6]) await tap(`#rs-grid .rs-cell[data-c="${i}"]`);
        await tap('#rs-save');
        await page.fill('#rs-name', 'Prova');
        await tap('#rs-name-ok');
        await tap('#rs-done');
        await page.waitForSelector('.rs-panel', { state: 'detached' });
      });
      const c3 = await gq(page, () => { const o = window.__gapp.own.song.own; return { saved: o.rhythms.map((r) => r.name + ':' + r.cells.join('')).join() }; });
      rec(`U3 ${T} a rhythm drawn from zero and saved (D at 1, 2, 2e, 3e: cells tapped once each = D)`, c3.saved === 'Prova:D-DD--D-' && n3 <= 9, `${n3} taps ${JSON.stringify(c3)}`);
      // 4: 3/4 and undo
      const n4 = await run('4 tre quarti e annulla', async () => {
        await tap('#ow-summary');
        await tap('#set-meter .ow-seg-btn[data-value="3/4"]');
        await tap('#set-adapted-undo');
        await tap('#set-done');
      });
      rec(`U4 ${T} to 3/4 and back with Annulla in 4 taps`, (await gq(page, () => window.__gapp.own.song.own.meter)) === '4/4' && n4 <= 4, `${n4} taps`);
      // touch targets of the main screen
      const small = await gq(page, () => [...document.querySelectorAll('.own-screen button, .own-screen input')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((b) => (b.id || b.className) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)));
      rec(`U5 ${T} every button of the song screen is at least 44 px`, small.length === 0, small.join(' | '));
      await page.screenshot({ path: path.join(OUT, `trial-${label}.png`) });
      await ctx.close();
    }
    fs.writeFileSync(path.join(OUT, 'trial.json'), JSON.stringify(trial, null, 1));
    console.log(JSON.stringify(trial));
  }

  console.log(errors.length ? 'PAGE ERRORS ' + errors.join(' | ') : 'no page errors');
  await browser.close();
  await srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
