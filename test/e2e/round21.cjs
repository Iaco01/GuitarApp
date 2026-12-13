// Round 21 in the app (Playwright, Chromium, dist/ over HTTP, touch gestures): parts inside a chord sheet.
// Run: node scripts/build.mjs && node test/e2e/round21.cjs   (screenshots in test-artifacts/round-21/)
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(path.resolve(__dirname, '..', '..'), 'test-artifacts', 'round-21');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${ok ? '' : info}`); };
const chord = (id, frets, name) => ({ id, name, nameAuto: false, fingersManual: false, frets, fingers: [null, null, null, null, null, null], barre: null });

(async () => {
  const srv = await (await import('./serve.mjs')).serveDist();
  const browser = await chromium.launch();
  const errors = [];
  async function open(opts) {
    const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(srv.url + 'index.html');
    await page.evaluate(() => localStorage.clear());
    await page.goto(srv.url + 'index.html');
    const cdp = await ctx.newCDPSession(page);
    return { ctx, page, cdp };
  }
  const songs = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('gapp.index.v1') || '[]').map((e) => JSON.parse(localStorage.getItem('gapp.song.' + e.id))));
  const sheet = async (page) => (await songs(page)).find((s) => s.kind === 'sheet');
  const names = (sh) => sh.sheet.parts.map((p) => ({ name: p.name, chords: p.chordIds.map((id) => sh.sheet.chords.find((c) => c.id === id).name) }));
  const fmt = (x) => JSON.stringify(x);
  const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  // touch drag: press, hold past the long press, move in steps, release
  async function drag(page, cdp, from, to) {
    const b = await page.locator(from).boundingBox();
    const x0 = b.x + b.width / 2;
    const y0 = b.y + b.height / 3;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    await sleep(520);
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((to.x - x0) * i) / 12, y: y0 + ((to.y - y0) * i) / 12 }] });
      await sleep(30);
    }
    await sleep(250);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(250);
  }
  const center = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

  const devs = [['SE', devices['iPhone SE (3rd gen)']], ['360', { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } }], ['13', devices['iPhone 13']]];
  for (const [label, opts] of devs.filter(([l]) => !process.env.ONLY || process.env.ONLY === l)) {
    const T = `[${label}]`;
    // ---- 1. an old sheet (no parts) opens as before ----
    {
      const { ctx, page } = await open(opts);
      await page.locator('#btn-new-sheet').tap();
      await page.waitForSelector('#sheet-title');
      await page.evaluate(() => {
        const idx = JSON.parse(localStorage.getItem('gapp.index.v1'));
        const s = JSON.parse(localStorage.getItem('gapp.song.' + idx[0].id));
        delete s.sheet.parts;
        s.sheet.chords = [[0, 3, 2, 0, 1, 0, 'C'], [3, 2, 0, 0, 0, 3, 'G']].map(([a, b, c, d, e, f, n], i) => ({ id: 'old' + i, name: n, nameAuto: false, fingersManual: false, frets: [a, b, c, d, e, f], fingers: [null, null, null, null, null, null], barre: null }));
        localStorage.setItem('gapp.song.' + idx[0].id, JSON.stringify(s));
      });
      await page.reload();
      await page.waitForSelector('.sc[data-id]');
      const o = await page.evaluate(() => ({ heads: document.querySelectorAll('.sp-head').length, jump: !document.getElementById('sp-jump').hidden, grid: document.getElementById('sc-grid').className, cards: document.querySelectorAll('.sc[data-id]').length, bar: document.getElementById('btn-add-chord').textContent }));
      rec(`1 ${T} an old sheet opens as before: no titles, no jump buttons, "+ Accordo"`, o.heads === 0 && !o.jump && o.grid === 'sc-grid' && o.cards === 2 && o.bar === '+ Accordo', fmt(o));
      await page.screenshot({ path: path.join(OUT, `old-sheet-${label}.png`) });
      await ctx.close();
    }
    // ---- 2. the user trial: Strofa with 4 chords, Ritornello with 2, counting the taps ----
    {
      const { ctx, page, cdp } = await open(opts);
      let taps = 0;
      const tap = async (sel) => { taps++; await page.locator(sel).first().tap(); };
      await page.locator('#btn-new-sheet').tap(); // creating the sheet is not counted
      await page.waitForSelector('#empty-pick');
      const addChord = async (name, opener) => { await tap(opener); await tap(`.ad-chip[data-name="${name}"]`); await tap('.ad-res .ad-pick'); await sleep(80); };
      await addChord('Am', '#empty-pick');
      for (const n of ['F', 'C', 'G']) await addChord(n, '#btn-add-chord');
      await tap('#btn-add-part');
      await tap('.sp-name-chip[data-name="Ritornello"]');
      await sleep(250);
      const lab = await page.locator('#btn-add-chord').textContent();
      rec(`2a ${T} after "+ Parte" the bottom button says where it adds`, lab === '+ Accordo in Ritornello', lab);
      for (const n of ['C', 'G']) await addChord(n, '#btn-add-chord');
      const sh = await sheet(page);
      rec(`2b ${T} Strofa (Am F C G) and Ritornello (C G) with ${taps} taps (goal: 20 or fewer)`, fmt(names(sh)) === fmt([{ name: 'Strofa', chords: ['Am', 'F', 'C', 'G'] }, { name: 'Ritornello', chords: ['C', 'G'] }]) && taps <= 20, `${taps} taps ${fmt(names(sh))}`);
      console.log(`INFO ${T} taps for Strofa 4 + Ritornello 2 chords: ${taps}`);
      rec(`2c ${T} no horizontal scroll, title bar and jump buttons visible`, (await noHScroll(page)) && (await page.locator('#sp-jump').isVisible()), '');
      await page.screenshot({ path: path.join(OUT, `parts-${label}.png`) });
      // ---- 3. smaller cards, then drag a chord of the Strofa into the Ritornello ----
      await page.locator('#cols-plus').tap();
      await page.locator('#cols-plus').tap();
      await sleep(200);
      const firstId = (await sheet(page)).sheet.parts[0].chordIds[1]; // F
      const target = await center(page, '.sp[data-part="' + sh.sheet.parts[1].id + '"] .sc-add');
      await drag(page, cdp, `.sc[data-id="${firstId}"] .sc-play`, target);
      let now = await sheet(page);
      rec(`3 ${T} dragging F from the Strofa into the Ritornello`, fmt(names(now)) === fmt([{ name: 'Strofa', chords: ['Am', 'C', 'G'] }, { name: 'Ritornello', chords: ['C', 'G', 'F'] }]), fmt(names(now)));
      await page.screenshot({ path: path.join(OUT, `dragged-${label}.png`) });
      // Annulla
      await page.locator('#sv-toast-undo').tap();
      now = await sheet(page);
      rec(`3b ${T} the toast "Annulla" brings F back`, names(now)[0].chords.join() === 'Am,F,C,G', fmt(names(now)));
      // ---- 4. Copia in… ----
      await page.locator(`.sc[data-id="${firstId}"] .sc-menu`).tap();
      await page.locator('#mn-copy-to').tap();
      await page.locator('.pp-item').first().tap();
      await sleep(250);
      now = await sheet(page);
      rec(`4 ${T} "Copia in…" puts a copy of F in the Ritornello, the Strofa keeps it`, names(now)[0].chords.join() === 'Am,F,C,G' && names(now)[1].chords.join() === 'C,G,F', fmt(names(now)));
      const ids = now.sheet.chords.map((c) => c.id);
      rec(`4b ${T} the copy has its own id`, new Set(ids).size === ids.length, '');
      await page.locator('#sv-toast-undo').tap();
      // Sposta in…
      await page.locator(`.sc[data-id="${firstId}"] .sc-menu`).tap();
      await page.locator('#mn-move-to').tap();
      await page.locator('.pp-item').first().tap();
      await sleep(250);
      now = await sheet(page);
      rec(`4c ${T} "Sposta in…" moves F`, names(now)[0].chords.join() === 'Am,C,G' && names(now)[1].chords.join() === 'C,G,F', fmt(names(now)));
      await page.locator('#sv-toast-undo').tap();
      // ---- 5. the jump buttons ----
      await page.evaluate(() => window.scrollTo(0, 0));
      const rit = now.sheet.parts[1].id;
      await page.locator(`.sp-jump-btn[data-part="${rit}"]`).tap();
      await sleep(900);
      const top = await page.evaluate((id) => document.querySelector(`.sp[data-part="${id}"]`).getBoundingClientRect().top, rit);
      const on = await page.evaluate(() => document.querySelector('.sp-jump-btn.on') && document.querySelector('.sp-jump-btn.on').textContent);
      rec(`5 ${T} the jump button brings the Ritornello to the top and is highlighted`, top < 140 && top > -5 || (await page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4)), `top ${top}`);
      rec(`5b ${T} the highlighted button is the Ritornello`, on === 'Ritornello', on);
      // ---- 6. collapse and reload ----
      await page.locator('.sp[data-part="' + now.sheet.parts[0].id + '"] .sp-toggle').tap();
      await sleep(150);
      const collapsedCards = await page.evaluate(() => document.querySelectorAll('.sp.collapsed .sc[data-id]').length);
      await page.reload();
      await page.waitForSelector('.sp');
      const after = await page.evaluate(() => ({ collapsed: document.querySelectorAll('.sp.collapsed').length, count: document.querySelector('.sp.collapsed .sp-count').textContent }));
      rec(`6 ${T} a closed part stays closed after reload and says how many chords it holds`, collapsedCards === 0 && after.collapsed === 1 && after.count === '4 accordi', fmt(after));
      await page.screenshot({ path: path.join(OUT, `collapsed-${label}.png`) });
      await page.locator('.sp.collapsed .sp-toggle').tap();
      // ---- 7. delete a part, then Annulla ----
      await page.locator('.sp').nth(1).locator('.sp-menu').tap();
      await page.locator('#pm-del').tap();
      await sleep(200);
      let n = (await sheet(page)).sheet.parts.length;
      await page.locator('#sv-toast-undo').tap();
      await sleep(200);
      const back = await sheet(page);
      rec(`7 ${T} deleting a part and "Annulla" gives it back with its chords`, n === 1 && back.sheet.parts.length === 2 && names(back)[1].chords.join() === 'C,G', `${n} ${fmt(names(back))}`);
      // rename: tap the title, the whole name is selected
      await page.locator('.sp').nth(1).locator('.sp-name').tap();
      const sel = await page.evaluate(() => { const i = document.querySelector('.sp-name-input'); return i ? i.selectionStart === 0 && i.selectionEnd === i.value.length : null; });
      await page.keyboard.type('Finale');
      await page.keyboard.press('Enter');
      await sleep(200);
      rec(`7b ${T} a tap on the title selects the name, typing replaces it`, sel === true && (await sheet(page)).sheet.parts[1].name === 'Finale', String(sel));
      // ---- 8. Crea brano ----
      await page.locator('#btn-make-song').tap();
      await page.waitForSelector('.ow-bar, #own-title, [id^="ow"]', { timeout: 8000 }).catch(() => {});
      await sleep(400);
      const own = (await songs(page)).find((s) => s.kind === 'own');
      const secs = own ? own.own.sections.map((sec) => ({ name: sec.name, bars: sec.bars.map((b) => own.own.palette.find((c) => c.id === b.chords[0].chordId).name) })) : null;
      rec(`8 ${T} "Crea brano": a section per part with its chords`, !!own && fmt(secs) === fmt([{ name: 'Strofa', bars: ['Am', 'F', 'C', 'G'] }, { name: 'Finale', bars: ['C', 'G', 'C', 'G'] }]), fmt(secs));
      await page.screenshot({ path: path.join(OUT, `own-${label}.png`) });
      await ctx.close();
    }
  }
  await browser.close();
  srv.close && srv.close();
  console.log(errors.length ? 'PAGE ERRORS ' + errors.join(' | ') : 'no page errors');
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
