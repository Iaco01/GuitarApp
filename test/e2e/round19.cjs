// Round 19 in the app (Playwright, Chromium, dist/ over HTTP): one capo convention (frets relative to the capo, the neck in real frets with
// the capo bar at fret N), the names of what sounds, old sheets with absolute frets, 2-6 cards per row and the visible play button.
// Run: node scripts/build.mjs && node test/e2e/round19.cjs   (screenshots in test-artifacts/round-19/)
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(path.resolve(__dirname, '..', '..'), 'test-artifacts', 'round-19');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };
const f = (s) => s.split(' ').map((t) => (t === 'x' ? 'x' : Number(t)));
const chord = (id, frets) => ({ id, name: '', nameAuto: true, fingersManual: false, frets: f(frets), fingers: [null, null, null, null, null, null], barre: null });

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
  const stored = (page) => q(page, () => { const idx = JSON.parse(localStorage.getItem('gapp.index.v1') || '[]'); return idx.map((e) => JSON.parse(localStorage.getItem('gapp.song.' + e.id))); });
  // an empty sheet, then its chords written straight into storage (like a sheet saved by an older version when `legacy`)
  async function seed(page, { capo, shapes, cols, legacy = false }) {
    await page.locator('#btn-new-sheet').tap();
    await page.waitForSelector('#sheet-title');
    await q(page, ({ capo, chords, cols, legacy }) => {
      const idx = JSON.parse(localStorage.getItem('gapp.index.v1') || '[]');
      const song = JSON.parse(localStorage.getItem('gapp.song.' + idx[0].id));
      song.sheet.capo = capo;
      song.sheet.chords = chords;
      if (cols) song.sheet.cols = cols;
      if (legacy) delete song.sheet.fretBase;
      localStorage.setItem('gapp.song.' + idx[0].id, JSON.stringify(song));
    }, { capo, chords: shapes.map((s, i) => chord('c' + i, s)), cols, legacy });
    await page.reload();
    await page.waitForSelector('.sc[data-id]');
  }
  const cards = (page) => q(page, () => [...document.querySelectorAll('.sc[data-id]')].map((c) => ({ name: c.querySelector('.sc-name').textContent, shape: c.querySelector('.sc-shape').textContent })));
  const SHAPES = ['0 3 2 0 1 0', '0 0 2 0 1 0', '0 0 3 2 1 0', '0 2 0 0 1 0'];

  for (const [label, opts] of [['360', { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } }], ['SE', devices['iPhone SE (3rd gen)']]]) {
    const T = `[${label}]`;
    // ---- names with and without capo ----
    {
      const { ctx, page } = await open(opts);
      await seed(page, { capo: 0, shapes: SHAPES });
      let c = await cards(page);
      rec(`N1 ${T} capo 0: C/E, Am7/E, Fmaj7/E, Cmaj9/E and no "forma di"`, c.map((x) => x.name).join() === 'C/E,Am7/E,Fmaj7/E,Cmaj9/E' && c.every((x) => !/forma/.test(x.shape)), JSON.stringify(c));
      for (let i = 0; i < 9; i++) await page.click('#capo-plus');
      c = await cards(page);
      rec(`N2 ${T} capo 9: the big name is what sounds, the shape is the small line`, c.map((x) => x.name).join() === 'A/C#,F#m7/C#,Dmaj7/C#,Amaj9/C#' && c.map((x) => x.shape).join() === 'forma di C/E,forma di Am7/E,forma di Fmaj7/E,forma di Cmaj9/E', JSON.stringify(c));
      const digits = await q(page, () => [...document.querySelectorAll('.sc-dg svg text')].map((t) => t.textContent).filter((t) => /^\d{2}$/.test(t)));
      rec(`N3 ${T} the diagrams at capo 9 show shapes from the first fret (no "10" and up)`, digits.length === 0, JSON.stringify(digits));
      const stored9 = (await stored(page))[0].sheet;
      rec(`N4 ${T} the stored frets did not change with the capo (relative)`, stored9.capo === 9 && stored9.chords[0].frets.join(' ') === SHAPES[0], JSON.stringify(stored9.chords[0].frets));
      const note = await q(page, () => document.getElementById('capo-note').hidden);
      rec(`N5 ${T} a note says that the frets are counted from the capo`, note === false, '');
      await page.screenshot({ path: path.join(OUT, `cards-capo9-${label}.png`) });
      await ctx.close();
    }
    // ---- an old sheet with absolute frets is converted ----
    {
      const { ctx, page } = await open(opts);
      await seed(page, { capo: 9, shapes: ['0 0 11 0 10 0', '0 12 11 0 10 0', '0 3 2 0 1 0'], legacy: true });
      const c = await cards(page);
      rec(`M1 ${T} old absolute frets at capo 9 read as Am7/E-shape (F#m7/C#), the relative one is left alone`, c[0].name === 'F#m7/C#' && c[2].name === 'A/C#', JSON.stringify(c));
      await q(page, () => document.getElementById('sheet-title').dispatchEvent(new Event('change')));
      await page.locator('.sc-go').first().click();
      await sleep(200);
      const st = (await stored(page))[0].sheet;
      rec(`M2 ${T} the converted sheet is saved with the new convention`, st.fretBase === 'capo' && st.chords[0].frets.join(' ') === '0 0 2 0 1 0', JSON.stringify(st.chords[0].frets));
      await ctx.close();
    }
    // ---- the fretboard with a capo ----
    {
      const { ctx, page } = await open(opts);
      await seed(page, { capo: 9, shapes: ['0 3 2 0 1 0'] });
      await page.locator('.sc-menu').first().tap();
      await page.click('#mn-edit');
      await page.waitForSelector('#fb');
      if (await page.$('#fb-help-close')) await page.click('#fb-help-close');
      await sleep(200);
      const g = await q(page, () => {
        const b = document.getElementById('fb-board');
        const bar = document.getElementById('fb-capobar');
        const r = b.getBoundingClientRect();
        const rb = bar.getBoundingClientRect();
        const row = parseFloat(getComputedStyle(b).getPropertyValue('--row'));
        const nums = [...b.querySelectorAll('.fb-num')].map((n) => n.textContent);
        return { row, barRow: (rb.top - r.top) / row, hidden: bar.hidden, text: bar.textContent, nums: nums.length, first: nums[0], last: nums[nums.length - 1], h: r.height / row, dead: !document.getElementById('fb-dead').hidden };
      });
      rec(`B1 ${T} the capo bar sits on real fret 9 (row 9), the rows above are switched off, numbers 1..${g.last}`, !g.hidden && g.barRow > 7.9 && g.barRow < 9 && /Capo 9/.test(g.text) && g.dead && g.first === '1' && Number(g.last) === 24 && Math.round(g.h) === 24, JSON.stringify(g));
      const lab = await q(page, () => ({ name: document.getElementById('fb-name').textContent, shape: document.getElementById('fb-sounds').textContent }));
      rec(`B2 ${T} the editor names the sounding chord and the shape`, lab.name === 'A/C#' && lab.shape === 'forma di C/E', JSON.stringify(lab));
      await page.screenshot({ path: path.join(OUT, `fb-capo9-${label}.png`) });
      // a tap on the real fret 12 of string A (index 1) stores relative 3 (already there: it cycles the finger); tap fret 10 on the high E stores 1
      const cell = (s, real) => q(page, ({ s, real }) => {
        const b = document.getElementById('fb-board');
        const sc = document.getElementById('fb-scroll');
        const r = b.getBoundingClientRect();
        const row = r.height / 24;
        const y = r.top + (real - 0.5) * row;
        const vis = sc.getBoundingClientRect();
        if (y < vis.top + 60 || y > vis.bottom - 10) { sc.scrollTop += y - (vis.top + vis.height / 2); }
        const r2 = b.getBoundingClientRect();
        return { x: r2.left + ((s + 0.5) * r2.width) / 6, y: r2.top + (real - 0.5) * row };
      }, { s, real });
      let p = await cell(5, 10);
      await page.touchscreen.tap(p.x, p.y);
      await sleep(200);
      let sc = (await stored(page))[0].sheet.chords[0];
      rec(`B3 ${T} a tap on real fret 10 stores 10 - 9 = 1 on that string`, sc.frets[5] === 1, sc.frets.join(' '));
      p = await cell(0, 5); // above the capo: nothing happens
      const before = JSON.stringify((await stored(page))[0].sheet.chords[0]);
      await page.touchscreen.tap(p.x, p.y);
      await sleep(150);
      rec(`B4 ${T} a tap above the capo changes nothing`, JSON.stringify((await stored(page))[0].sheet.chords[0]) === before, '');
      await page.click('#fb-capo-minus'); await page.click('#fb-capo-minus');
      const after = await q(page, () => ({ barRow: Math.round((document.getElementById('fb-capobar').getBoundingClientRect().top - document.getElementById('fb-board').getBoundingClientRect().top) / 44), dots: [...document.querySelectorAll('.fb-dot')].map((d) => d.dataset.fret).join(), name: document.getElementById('fb-name').textContent }));
      sc = (await stored(page))[0].sheet;
      rec(`B5 ${T} the capo moves to 7 and the fingers keep their shape (stored frets unchanged), name follows`, sc.capo === 7 && sc.chords[0].frets.join(' ') === '0 3 2 0 1 1' && after.barRow === 6 && after.name === 'Gadd11/B', JSON.stringify({ after, frets: sc.chords[0].frets }));
      await page.screenshot({ path: path.join(OUT, `fb-capo7-${label}.png`) });
      await page.click('#fb-done');
      await ctx.close();
    }
    // ---- card size and the play button ----
    {
      const { ctx, page } = await open(opts);
      await seed(page, { capo: 0, shapes: ['x 3 2 0 1 0', 'x 0 2 2 1 0', '3 2 0 0 0 3', '1 3 3 2 1 1', 'x x 0 2 3 2', '0 2 2 0 0 0', 'x 0 2 2 2 0', '0 2 2 1 0 0'] });
      for (const n of [2, 3, 4, 5, 6]) {
        while ((await q(page, () => parseInt(document.getElementById('cols-label').textContent, 10))) < n) await page.click('#cols-plus');
        while ((await q(page, () => parseInt(document.getElementById('cols-label').textContent, 10))) > n) await page.click('#cols-minus');
        await sleep(100);
        const m = await q(page, () => {
          const cs = [...document.querySelectorAll('.sc[data-id]')];
          const tops = new Set(cs.map((c) => Math.round(c.getBoundingClientRect().top)));
          const first = cs[0];
          const perRow = cs.filter((c) => Math.round(c.getBoundingClientRect().top) === Math.round(first.getBoundingClientRect().top)).length;
          const name = parseFloat(getComputedStyle(first.querySelector('.sc-name')).fontSize);
          const go = first.querySelector('.sc-go').getBoundingClientRect();
          const goIn = first.querySelector('.sc-go-in').getBoundingClientRect();
          const menu = first.querySelector('.sc-menu').getBoundingClientRect();
          return { perRow, name, goW: go.width, goH: go.height, inW: goIn.width, inH: goIn.height, menuW: menu.width, menuH: menu.height, noScroll: document.documentElement.scrollWidth <= innerWidth + 1, w: first.getBoundingClientRect().width };
        });
        rec(`C${n} ${T} ${n} per row: name >= 12 px, play pill >= 32 px, touch areas >= 44 px, no sideways scroll`, m.perRow === n && m.name >= 12 && m.inH >= 32 && m.inW >= 32 && m.goH >= 43.5 && m.goW >= 43.5 && m.menuH >= 43.5 && m.menuW >= 43.5 && m.noScroll, JSON.stringify(m));
        await page.screenshot({ path: path.join(OUT, `cards-${n}-${label}.png`) });
      }
      const saved = (await stored(page))[0].sheet.cols;
      await page.reload();
      await page.waitForSelector('.sc[data-id]');
      rec(`C7 ${T} the size is saved with the sheet and survives a reload`, saved === 6 && (await q(page, () => document.getElementById('cols-label').textContent)) === '6 per riga', String(saved));
      // the play button sounds the chord, one stroke, like a tap on the card
      await q(page, () => { window.__gapp.sheet.audio.plays.length = 0; });
      await page.locator('.sc-go').nth(2).click();
      await sleep(100);
      const pl = (await q(page, () => window.__gapp.sheet.audio.plays.map((p) => ({ tag: p.tag, notes: p.notes })))).filter((p) => p.tag.startsWith('card:'));
      rec(`P1 ${T} the play button plays the chord (G: 6 notes), once`, pl.length === 1 && pl[0].notes === 6, JSON.stringify(pl));
      await page.locator('.sc-play').nth(1).click();
      const pl2 = (await q(page, () => window.__gapp.sheet.audio.plays.map((p) => ({ tag: p.tag, notes: p.notes })))).filter((p) => p.tag.startsWith('card:'));
      rec(`P2 ${T} a tap on the card still plays`, pl2.length === 2 && pl2[1].notes === 5, JSON.stringify(pl2));
      await ctx.close();
    }
  }
  rec('E0 no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
