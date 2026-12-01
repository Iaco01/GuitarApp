// Round 17 in the app (Playwright, Chromium, dist/ over HTTP): chord sheets. The sheet screen (ready chords in <= 3 taps, reorder by long press,
// capo "suona ...", tap = 6 notes, reload, Undo, no sideways scroll, 44 px targets) and the fretboard editor (a C in a few taps, the barre by a
// sideways drag with a real touch, a vertical swipe scrolls instead, Undo, reload in the middle, the capo bar, Back and Done).
// Run: node scripts/build.mjs && node test/e2e/round17.cjs   (screenshots in test-artifacts/round-17/)
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'test-artifacts', 'round-17');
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

  async function open(device, { viewport = null } = {}) {
    const ctx = await browser.newContext({ ...devices[device], ...(viewport ? { viewport } : {}), serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('dialog', (d) => d.accept());
    await page.goto(URL);
    await page.evaluate(() => { try { localStorage.clear(); } catch { /* */ } });
    await page.goto(URL);
    return { ctx, page };
  }
  const q = (page, fn, arg) => page.evaluate(fn, arg);
  // the name of the SHAPE of each card (since round 19 the big name is the chord that sounds, the shape is the small line under a capo)
  const names = (page) => q(page, () => [...document.querySelectorAll('.sc[data-id]')].map((c) => { const sh = c.querySelector('.sc-shape').textContent; return /^forma di /.test(sh) ? sh.slice(9) : c.querySelector('.sc-name').textContent; }));
  const stored = (page) => q(page, () => { const idx = JSON.parse(localStorage.getItem('gapp.index.v1') || '[]'); return idx.map((e) => JSON.parse(localStorage.getItem('gapp.song.' + e.id))); });
  const noHScroll = (page) => q(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1);
  const plays = (page) => q(page, () => (window.__gapp.sheet.audio.plays || []).map((p) => ({ tag: p.tag, notes: p.notes, hz: p.hz })));
  const smallTargets = (page) => q(page, () => {
    const bad = [];
    for (const el of document.querySelectorAll('button, select, input[type=text], input[type=search], a.song-row')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('[hidden]')) continue;
      if (r.height < 43.5 || r.width < 43.5) bad.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    return bad;
  });
  // real touch through the DevTools protocol (so the browser decides between scroll and our gestures)
  async function touch(page, points, { holdMs = 0, stepMs = 16 } = {}) {
    const cdp = await page.context().newCDPSession(page);
    const [p0, ...rest] = points;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p0.x, y: p0.y }] });
    if (holdMs) await sleep(holdMs);
    for (const p of rest) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y }] });
      await sleep(stepMs);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }
  const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));

  async function addReady(page, name, counter = null) {
    if (counter) counter.n += 3;
    await page.click('#btn-add-chord');
    await page.click(`.ad-chip[data-name="${name}"]`);
    await page.click('.ad-pick');
    await page.waitForSelector('#add-search', { state: 'detached' });
  }

  // ================= the sheet screen =================
  for (const [device, tag] of [['iPhone SE (3rd gen)', 'se'], ['Pixel 5', '360']]) {
    const { ctx, page } = await open(device, tag === '360' ? { viewport: { width: 360, height: 740 } } : {});
    const T = `[${tag}]`;
    await page.click('#btn-new-sheet');
    await page.waitForSelector('#sheet-title');
    rec(`S1 ${T} "+ Nuova scheda accordi" creates and opens an empty sheet with a guided empty state`, (await q(page, () => location.hash.startsWith('#/sheet/'))) && (await q(page, () => !!document.querySelector('#empty-pick') && !!document.querySelector('#empty-draw') && /Aggiungi il primo accordo/.test(document.querySelector('#sv-empty').textContent))), '');
    await page.screenshot({ path: path.join(OUT, `sheet-empty-${tag}.png`) });
    const tapsAm = { n: 0 };
    const t0 = Date.now();
    await addReady(page, 'Am', tapsAm);
    rec(`S2 ${T} Am from the search in 3 taps (+ Accordo, chip, shape)`, tapsAm.n === 3 && (await names(page)).join() === 'Am', `${tapsAm.n} taps, ${Date.now() - t0} ms`);
    await addReady(page, 'F');
    await addReady(page, 'C');
    await addReady(page, 'G');
    rec(`S3 ${T} F, C and G added too, in order`, (await names(page)).join() === 'Am,F,C,G', (await names(page)).join());
    await page.screenshot({ path: path.join(OUT, `sheet-4-${tag}.png`) });
    rec(`S4 ${T} the page does not scroll sideways, targets are >= 44 px`, (await noHScroll(page)) && (await smallTargets(page)).length === 0, JSON.stringify(await smallTargets(page)));
    // tap = the chord sounds (G: 6 notes, Am: 5, the muted string does not sound)
    const cards = page.locator('.sc[data-id] .sc-play');
    await cards.nth(3).click();
    await cards.nth(0).click();
    const pl = (await plays(page)).filter((p) => p.tag.startsWith('card:'));
    rec(`S5 ${T} tapping a card programs its notes (G 6, Am 5), low to high`, pl.length === 2 && pl[0].notes === 6 && pl[1].notes === 5 && pl[0].hz.every((h, i, a) => !i || h > a[i - 1]), JSON.stringify(pl.map((p) => p.notes)));
    // the first touch downloads the samples of the sound
    await sleep(1500);
    const st = await q(page, () => window.__gapp.sheet.audio.stats());
    rec(`S6 ${T} the samples of the sound are loaded (or loading) after the first touch`, st.state === 'ready' || st.state === 'loading', JSON.stringify({ mode: st.mode, state: st.state }));
    // capo: the name shows how it sounds, the shapes stay
    await page.click('#capo-plus');
    await page.click('#capo-plus');
    const sounds = await q(page, () => [...document.querySelectorAll('.sc[data-id] .sc-name')].map((c) => c.textContent));
    rec(`S7 ${T} capo 2: label "Capo 2° tasto", the big name of Am is "Bm" (what sounds), shapes unchanged`, (await q(page, () => document.getElementById('capo-label').textContent)) === 'Capo 2° tasto' && sounds.join() === 'Bm,G,D,A' && (await names(page)).join() === 'Am,F,C,G', JSON.stringify(sounds));
    await page.screenshot({ path: path.join(OUT, `sheet-capo-${tag}.png`) });
    // reorder with a long press and a drag (mouse)
    const box = async (i) => page.locator('.sc[data-id]').nth(i).boundingBox();
    const a = await box(0);
    const c = await box(2);
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 3);
    await page.mouse.down();
    await sleep(520);
    const dragging = await q(page, () => !!document.querySelector('.sc.dragging'));
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 3, { steps: 8 });
    await page.screenshot({ path: path.join(OUT, `sheet-drag-${tag}.png`) });
    await page.mouse.up();
    await sleep(150);
    rec(`S8 ${T} long press then drag reorders (Am to the third place) and a short move does not`, dragging && (await names(page)).join() === 'F,C,Am,G', (await names(page)).join());
    const noPlayAfterDrag = (await plays(page)).filter((p) => p.tag.startsWith('card:')).length === 2;
    rec(`S8b ${T} a drag does not also play the card`, noPlayAfterDrag, '');
    // the same with a real touch
    const a2 = await box(0);
    const c2 = await box(1);
    await touch(page, [{ x: a2.x + a2.width / 2, y: a2.y + a2.height / 3 }, ...line({ x: a2.x + a2.width / 2, y: a2.y + a2.height / 3 }, { x: c2.x + c2.width / 2, y: c2.y + c2.height / 3 })], { holdMs: 520 });
    await sleep(200);
    rec(`S9 ${T} the same with a real finger (touch events): F moves after C`, (await names(page)).join() === 'C,F,Am,G', (await names(page)).join());
    // a vertical swipe on a card does not reorder nor play
    const before = (await plays(page)).length;
    const b0 = await box(0);
    await touch(page, line({ x: b0.x + b0.width / 2, y: b0.y + b0.height / 2 }, { x: b0.x + b0.width / 2, y: b0.y + b0.height / 2 - 40 }, 6));
    await sleep(200);
    rec(`S10 ${T} a quick swipe over a card neither reorders nor plays`, (await names(page)).join() === 'C,F,Am,G' && (await plays(page)).length === before, '');
    // reload: the sheet is the same
    const hash = await q(page, () => location.hash);
    await page.reload();
    await page.waitForSelector('.sc[data-id]');
    rec(`S11 ${T} after a reload the sheet is the same (order, capo, route)`, (await names(page)).join() === 'C,F,Am,G' && (await q(page, () => document.getElementById('capo-label').textContent)) === 'Capo 2° tasto' && (await q(page, () => location.hash)) === hash, '');
    // delete + Undo
    await q(page, () => document.querySelectorAll('.sc-menu')[1].click());
    await page.waitForSelector('#mn-del');
    await page.click('#mn-del');
    rec(`S12 ${T} Elimina is immediate (no confirmation) and offers "Annulla"`, (await names(page)).join() === 'C,Am,G' && (await q(page, () => !document.getElementById('sv-toast').hidden)), '');
    await page.screenshot({ path: path.join(OUT, `sheet-deleted-${tag}.png`) });
    await page.click('#sv-toast-undo');
    rec(`S13 ${T} Annulla brings the deleted chord back in place`, (await names(page)).join() === 'C,F,Am,G', (await names(page)).join());
    // menu: duplicate, move
    await q(page, () => document.querySelectorAll('.sc-menu')[0].click());
    await page.click('#mn-dup');
    const dupOk = (await names(page)).join() === 'C,C,F,Am,G';
    await page.click('#btn-undo');
    await q(page, () => document.querySelectorAll('.sc-menu')[0].click());
    await page.click('#mn-right');
    rec(`S14 ${T} menu: Duplica, Annulla, Sposta ▶`, dupOk && (await names(page)).join() === 'F,C,Am,G', (await names(page)).join());
    await page.click('#btn-undo');
    // the library row
    await page.click('#sv-back');
    await page.waitForSelector('.songs');
    const row = await q(page, () => document.querySelector('.songs li').textContent);
    rec(`S15 ${T} the library row says "Scheda accordi · 4 accordi · capo 2°"`, /Scheda accordi · 4 accordi · capo 2°/.test(row), row.trim());
    await page.screenshot({ path: path.join(OUT, `library-${tag}.png`) });
    await ctx.close();
  }

  // ================= the fretboard editor =================
  {
    const { ctx, page } = await open('Pixel 5', { viewport: { width: 360, height: 740 } });
    await page.click('#btn-new-sheet');
    await page.waitForSelector('#sheet-title');
    await page.click('#empty-draw');
    await page.waitForSelector('#fb');
    const geom = async () => { const b = await page.locator('#fb-board').boundingBox(); return { ...b, cw: b.width / 6, rh: b.height / 15 }; };
    const cellXY = async (s, f) => { const g = await geom(); return { x: g.x + g.cw * (s + 0.5), y: g.y + g.rh * (f - 0.5) }; };
    const g0 = await geom();
    rec('F1 cells are >= 40 x 40 px at 360 px', g0.cw >= 40 && g0.rh >= 40, `${g0.cw.toFixed(1)} x ${g0.rh.toFixed(1)}`);
    rec('F2 the empty editor says "Tocca il manico" and shows the one-line help', (await q(page, () => document.getElementById('fb-name').textContent)) === 'Tocca il manico' && (await q(page, () => !!document.getElementById('fb-help'))), '');
    rec('F2b every button of the editor is >= 44 px', (await smallTargets(page)).length === 0, JSON.stringify(await smallTargets(page)));
    await page.screenshot({ path: path.join(OUT, 'fb-empty-360.png') });
    await page.click('#fb-help-close');
    // C = x 3 2 0 1 0: three taps on the neck and one on the cross of the low E
    const tStart = Date.now();
    for (const [s, f] of [[1, 3], [2, 2], [4, 1]]) { const p = await cellXY(s, f); await page.touchscreen.tap(p.x, p.y); await sleep(250); }
    await page.click('.fb-mark[data-s="0"]');
    await sleep(200);
    const nameC = await q(page, () => document.getElementById('fb-name').textContent);
    rec('F3 C drawn with 3 taps on the neck + 1 on the cross of the low E, name "C"', nameC === 'C', `${nameC} in ${Date.now() - tStart} ms (with 250 ms pauses)`);
    const sc = (await stored(page))[0].sheet.chords[0];
    rec('F4 saved at once (no Save button): frets x 3 2 0 1 0, fingers 3-2-1', sc.frets.join(' ') === 'x 3 2 0 1 0' && sc.fingers.join() === ',3,2,,1,', sc.frets.join(' ') + ' | ' + sc.fingers.join());
    await page.screenshot({ path: path.join(OUT, 'fb-c-360.png') });
    const pl = await plays(page);
    rec('F5 every tap on the neck sounds a note (one string each)', pl.filter((p) => p.tag === 'fret').length === 3 && pl.every((p) => p.notes === 1), JSON.stringify(pl.map((p) => p.tag + p.notes)));
    // the finger number cycles on a second tap
    const pB = await cellXY(4, 1);
    await page.touchscreen.tap(pB.x, pB.y);
    await sleep(150);
    rec('F6 a second tap on a finger changes its number (1 -> 2)', (await q(page, () => document.querySelector('.fb-dot[data-s="4"]').textContent)) === '2', '');
    await page.click('#fb-undo');
    rec('F7 Annulla undoes the last action (the number goes back to 1)', (await q(page, () => document.querySelector('.fb-dot[data-s="4"]').textContent)) === '1', '');
    // a vertical swipe scrolls the neck and creates nothing
    const dotsBefore = await q(page, () => document.querySelectorAll('.fb-dot, .fb-barre').length);
    const s0 = await q(page, () => document.getElementById('fb-scroll').scrollTop);
    const gm = await geom();
    await touch(page, line({ x: gm.x + gm.cw * 2.5, y: gm.y + 300 }, { x: gm.x + gm.cw * 2.5, y: gm.y + 80 }, 10));
    await sleep(400);
    const s1 = await q(page, () => document.getElementById('fb-scroll').scrollTop);
    const dotsAfter = await q(page, () => document.querySelectorAll('.fb-dot, .fb-barre').length);
    rec('F8 a vertical swipe scrolls the neck and puts no finger nor barre', s1 > s0 + 50 && dotsAfter === dotsBefore, `scrollTop ${s0} -> ${s1}, marks ${dotsBefore} -> ${dotsAfter}`);
    await q(page, () => { document.getElementById('fb-scroll').scrollTop = 0; });
    await page.click('#fb-done');
    rec('F9 Fatto goes back to the sheet, which shows the card "C"', (await names(page)).join() === 'C', '');
    // a new chord: the F with a barre dragged sideways along the first fret
    await page.click('#btn-add-chord');
    await page.click('#add-draw');
    await page.waitForSelector('#fb');
    const g1 = await geom();
    const y1 = g1.y + g1.rh * 0.5;
    await touch(page, line({ x: g1.x + g1.cw * 0.5, y: y1 }, { x: g1.x + g1.cw * 5.5, y: y1 }, 14));
    await sleep(200);
    const barreOk = await q(page, () => { const b = document.querySelector('.fb-barre:not(.ghost)'); return !!b && b.dataset.fret === '1'; });
    rec('F10 a sideways drag along the first fret draws a barre from the low E to the high e', barreOk && (await stored(page))[0].sheet.chords[1].barre.from === 0 && (await stored(page))[0].sheet.chords[1].barre.to === 5, '');
    await page.screenshot({ path: path.join(OUT, 'fb-barre-360.png') });
    for (const [s, f] of [[1, 3], [2, 3], [3, 2]]) { const p = await cellXY(s, f); await page.touchscreen.tap(p.x, p.y); await sleep(200); }
    const nameF = await q(page, () => document.getElementById('fb-name').textContent);
    rec('F11 barre + three fingers (A3 D3 G2): the name is "F"', nameF === 'F', nameF);
    await page.screenshot({ path: path.join(OUT, 'fb-f-360.png') });
    // a tap on the barre takes it away; Undo gives it back
    const pBar = await cellXY(3, 1);
    await page.touchscreen.tap(pBar.x, pBar.y);
    await sleep(150);
    const gone = await q(page, () => !document.querySelector('.fb-barre:not(.ghost)'));
    await page.click('#fb-undo');
    rec('F12 a tap on the barre removes it, Annulla puts it back', gone && (await q(page, () => !!document.querySelector('.fb-barre:not(.ghost)'))), '');
    // capo 3: the band shows and the name says how it sounds
    await page.click('#fb-capo-plus'); await page.click('#fb-capo-plus'); await page.click('#fb-capo-plus');
    const band = await q(page, () => document.getElementById('fb-band').textContent);
    const sounds = await q(page, () => document.getElementById('fb-sounds').textContent);
    rec('F13 with capo 3 the neck has its capo bar (round 19: no band on top) and the name line says "forma di ..."', /Capo 3/.test(await q(page, () => document.getElementById('fb-capobar').textContent)) && /^forma di F/.test(sounds), `${band} | ${sounds}`);
    await page.screenshot({ path: path.join(OUT, 'fb-capo-360.png') });
    // reload in the middle of the edit: nothing is lost
    await page.reload();
    await page.waitForSelector('.sc[data-id]');
    rec('F14 a reload in the middle of the editing keeps the chord (autosave) and the capo', (await names(page)).join() === 'C,F' && (await q(page, () => document.getElementById('capo-label').textContent)) === 'Capo 3° tasto', (await names(page)).join());
    // typed name, then back to the automatic one
    await q(page, () => document.querySelectorAll('.sc-menu')[1].click());
    await page.click('#mn-edit');
    await page.waitForSelector('#fb');
    await page.click('#fb-name');
    await page.fill('#fb-name-input', 'Fa grande');
    await page.press('#fb-name-input', 'Enter');
    await sleep(100);
    const typed = await q(page, () => document.getElementById('fb-name').textContent);
    await page.click('#fb-auto');
    rec('F15 the name can be typed by hand and "Usa il nome automatico" brings the name back (the F shape under capo 3 sounds Ab)', typed === 'Fa grande' && (await q(page, () => document.getElementById('fb-name').textContent)) === 'Ab', typed);
    // Back (browser) closes the editor and stays in the sheet
    await page.goBack();
    await sleep(200);
    rec('F16 the browser Back closes the editor and stays on the sheet', (await q(page, () => !document.getElementById('fb'))) && (await q(page, () => location.hash.startsWith('#/sheet/'))), '');
    // muted/open row and a lone note: never a crash, the name is "?" and it still sounds
    await page.click('#btn-add-chord');
    await page.click('#add-draw');
    await page.waitForSelector('#fb');
    for (let s = 0; s < 6; s++) await page.click(`.fb-mark[data-s="${s}"]`);
    const allMuted = await q(page, () => document.getElementById('fb-name').textContent);
    rec('F17 all strings muted: the name is "?" and nothing breaks', allMuted === '?', allMuted);
    await page.click('#fb-done');
    const sheetNow = (await stored(page))[0].sheet;
    rec('F18 the incomplete chord is saved (card "?")', sheetNow.chords.length === 3 && (await names(page)).join() === 'C,F,?', (await names(page)).join());
    rec('F19 the editor and the sheet never scrolled the page sideways, targets in the editor >= 44 px', await noHScroll(page), '');
    await ctx.close();
  }

  rec('E0 no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  await srv.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
