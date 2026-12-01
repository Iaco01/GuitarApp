// Round 18 in the app (Playwright, Chromium, dist/ over HTTP): the polish of the chord sheets after the round 17 test. Title selected on
// touch, a fretboard that does not move while drawing, the second barre with its notice, the short sound labels, the chord search, the barre
// inside the diagram, the Italian string names and the gentle auto-scroll while a card is dragged.
// Run: node scripts/build.mjs && node test/e2e/round18.cjs   (screenshots in test-artifacts/round-18/)
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(path.resolve(__dirname, '..', '..'), 'test-artifacts', 'round-18');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };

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
  const stored = (page) => page.evaluate(() => { const idx = JSON.parse(localStorage.getItem('gapp.index.v1') || '[]'); return idx.map((e) => JSON.parse(localStorage.getItem('gapp.song.' + e.id))); });

  for (const [label, opts] of [['SE', devices['iPhone SE (3rd gen)']], ['360', { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } }], ['320', { ...devices['iPhone SE (3rd gen)'], viewport: { width: 320, height: 568 } }]]) {
    const { ctx, page } = await open(opts);
    const T = `[${label}]`;
    await page.locator('#btn-new-sheet').tap();
    await page.waitForSelector('#sheet-title');

    // 1. title: the whole text is selected at the touch, typing replaces it, Esc cancels
    await page.locator('#sheet-title').tap();
    await sleep(150);
    const sel = await page.evaluate(() => { const t = document.getElementById('sheet-title'); return [t.selectionStart, t.selectionEnd, t.value.length]; });
    rec(`T1 ${T} a tap on the title selects all of it`, sel[0] === 0 && sel[1] === sel[2] && sel[2] > 0, JSON.stringify(sel));
    await page.keyboard.type('Strofa');
    await page.keyboard.press('Enter');
    rec(`T1b ${T} typing replaces the name and Enter confirms`, (await stored(page))[0].title === 'Strofa', (await stored(page))[0].title);
    await page.locator('#sheet-title').tap();
    await sleep(100);
    await page.keyboard.type('xyz');
    await page.keyboard.press('Escape');
    rec(`T1c ${T} Esc cancels the edit`, (await page.inputValue('#sheet-title')) === 'Strofa' && (await stored(page))[0].title === 'Strofa', await page.inputValue('#sheet-title'));

    // 4. sound selector not truncated
    const snd = await page.evaluate(() => {
      const s = document.getElementById('sheet-sound');
      const r = s.getBoundingClientRect();
      const probe = document.createElement('span');
      const cs = getComputedStyle(s);
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font}`;
      probe.textContent = s.options[s.selectedIndex].text;
      document.body.append(probe);
      const need = probe.getBoundingClientRect().width + 8 + 8 + 24; // padding and the arrow
      probe.remove();
      return { w: r.width, need, text: s.options[s.selectedIndex].text, labels: [...s.options].map((o) => o.text), right: r.right, vw: innerWidth };
    });
    rec(`T4 ${T} the sound selector shows its whole (short) label`, snd.w >= snd.need && snd.right <= snd.vw, JSON.stringify(snd));

    // 5. search
    await page.locator('#empty-pick').tap();
    await page.locator('#add-search').fill('zzz');
    const none = await page.evaluate(() => { const n = document.getElementById('ad-none'); const p = document.querySelector('.sv-panel'); if (!n) return null; return { ratio: n.getBoundingClientRect().width / (p.clientWidth - 32), chips: n.querySelectorAll('.ad-chip').length, h: n.getBoundingClientRect().height }; });
    rec(`T5a ${T} unknown chord: full width message with 3 near chords`, !!none && none.ratio > 0.85 && none.chips === 3 && none.h < 130, JSON.stringify(none));
    await page.screenshot({ path: path.join(OUT, `search-none-${label}.png`) });
    await page.locator('#add-search').fill('sus');
    const sus = await page.evaluate(() => [...document.querySelectorAll('#ad-chips .ad-chip')].map((c) => c.dataset.name));
    rec(`T5b ${T} "sus" shows sus2 and sus4 chips`, sus.includes('Dsus4') && sus.includes('Asus4') && sus.includes('Dsus2'), sus.join());
    await page.locator('#add-search').fill('A#');
    const sharp = await page.evaluate(() => [document.querySelectorAll('#ad-chips .ad-chip').length, document.querySelectorAll('.ad-pick').length]);
    rec(`T5c ${T} "A#" has chips and shapes`, sharp[0] >= 6 && sharp[1] > 0, JSON.stringify(sharp));
    await page.locator('#add-search').fill('AM');
    const am = await page.evaluate(() => [[...document.querySelectorAll('#ad-chips .ad-chip')].map((c) => c.dataset.name).join(), [...document.querySelectorAll('.ad-name')].map((c) => c.textContent).join()]);
    rec(`T5d ${T} "AM" works like Am`, am[0].startsWith('Am') && am[1].startsWith('Am'), am.join(' | '));
    await page.locator('#add-search').fill('F');
    const barreInside = await page.evaluate(() => {
      const out = [];
      for (const svg of document.querySelectorAll('.ad-pick svg')) {
        const r = svg.querySelector('rect');
        if (!r) continue;
        const x = Number(r.getAttribute('x')); const w = Number(r.getAttribute('width'));
        out.push(x >= 24 - 0.01 && x + w <= 89 + 0.01);
      }
      return out;
    });
    rec(`T6 ${T} the barre bar stays between the outer strings in the ready shapes`, barreInside.length > 0 && barreInside.every(Boolean), JSON.stringify(barreInside));
    await page.screenshot({ path: path.join(OUT, `search-F-${label}.png`) });
    await page.keyboard.press('Escape');

    // fretboard
    await page.locator('#empty-draw').tap();
    await page.waitForSelector('#fb');
    if (await page.locator('#fb-help-close').count()) await page.locator('#fb-help-close').tap();
    const cell = async (s, f) => { const b = await page.locator('#fb-board').boundingBox(); return { x: b.x + (b.width / 6) * (s + 0.5), y: b.y + (b.height / 15) * (f - 0.5) }; };
    const boardTop = () => page.evaluate(() => document.getElementById('fb-board').getBoundingClientRect().top);
    const tops = [await boardTop()];
    const tapCell = async (s, f) => { const p = await cell(s, f); await page.touchscreen.tap(p.x, p.y); await sleep(120); tops.push(await boardTop()); };
    await tapCell(1, 3); await tapCell(2, 2); await tapCell(4, 1); await tapCell(3, 2); await tapCell(5, 1); // names appear, change, become "?" and so on
    await page.locator('#fb-undo').tap(); await page.locator('#fb-undo').tap(); await sleep(100); tops.push(await boardTop());
    await page.locator('#fb-name').tap(); await sleep(100); tops.push(await boardTop());
    await page.keyboard.type('Zeta'); await page.keyboard.press('Enter'); await sleep(100); tops.push(await boardTop());
    await page.locator('#fb-auto').tap(); await sleep(100); tops.push(await boardTop());
    rec(`T2 ${T} the neck does not move while drawing (0 px over ${tops.length} states)`, Math.max(...tops) - Math.min(...tops) === 0, JSON.stringify(tops));
    await page.screenshot({ path: path.join(OUT, `board-${label}.png`) });

    // 7. string names
    const names = await page.evaluate(() => [[...document.querySelectorAll('.fb-sl')].map((e) => e.textContent).join(' '), [...document.querySelectorAll('.fb-mark')].map((e) => e.getAttribute('aria-label').split(':')[0]).join('|')]);
    rec(`T7 ${T} the strings are Mi La Re Sol Si Mi on the neck and in the labels`, names[0] === 'Mi La Re Sol Si Mi' && names[1] === 'Corda Mi basso|Corda La|Corda Re|Corda Sol|Corda Si|Corda Mi cantino', names.join(' / '));

    // 3. the second barre
    // start over: close and open a fresh editor
    await page.locator('#fb-done').tap();
    await page.locator('#sc-add').tap();
    await page.locator('#add-draw').tap();
    await page.waitForSelector('#fb');
    const drag = async (fret, a, b) => {
      const p0 = await cell(a, fret); const p1 = await cell(b, fret);
      await page.mouse.move(p0.x, p0.y); await page.mouse.down(); await page.mouse.move((p0.x + p1.x) / 2, p0.y, { steps: 4 }); await page.mouse.move(p1.x, p0.y, { steps: 4 }); await page.mouse.up(); await sleep(150);
    };
    await drag(2, 0, 3);
    const noNotice = await page.evaluate(() => document.getElementById('fb-notice').hidden);
    await drag(4, 2, 5);
    const bar2 = await page.evaluate(() => ({ shown: !document.getElementById('fb-notice').hidden, text: document.getElementById('fb-notice').textContent }));
    await page.screenshot({ path: path.join(OUT, `barre2-${label}.png`) });
    let cur = (await stored(page))[0].sheet.chords.slice(-1)[0];
    rec(`T3 ${T} a second barre replaces the first, keeps the old notes and shows the notice`, noNotice && bar2.shown && /Barré spostato/.test(bar2.text) && /Annulla/.test(bar2.text) && cur.barre.fret === 4 && cur.barre.from === 2 && cur.frets[0] === 2 && cur.frets[1] === 2, JSON.stringify({ frets: cur.frets, barre: cur.barre, bar2 }));
    await page.locator('#fb-notice-undo').tap(); await sleep(150);
    cur = (await stored(page))[0].sheet.chords.slice(-1)[0];
    rec(`T3b ${T} Undo from the notice brings the first barre back`, cur.barre && cur.barre.fret === 2 && cur.barre.to === 3, JSON.stringify(cur.barre));
    await drag(4, 2, 5);
    await sleep(4400);
    rec(`T3c ${T} the notice goes away after 4 s`, await page.evaluate(() => document.getElementById('fb-notice').hidden), '');
    await page.locator('#fb-done').tap();
    await page.screenshot({ path: path.join(OUT, `sheet-${label}.png`) });
    await ctx.close();
  }

  // 8. auto-scroll while dragging a card to the bottom edge
  {
    const { ctx, page } = await open(devices['iPhone SE (3rd gen)']);
    await page.locator('#btn-new-sheet').tap();
    for (let i = 0; i < 14; i++) {
      await page.locator(i === 0 ? '#empty-pick' : '#sc-add').tap();
      await page.locator('.ad-chip[data-name="C"]').tap();
      await page.locator('.ad-pick').first().tap();
      await sleep(60);
    }
    await sleep(800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(200);
    const first = await page.locator('.sc[data-id]').first().boundingBox();
    await page.mouse.move(first.x + first.width / 2, first.y + 40); await page.mouse.down(); await sleep(520);
    const vh = await page.evaluate(() => innerHeight);
    await page.mouse.move(first.x + first.width / 2, vh - 3, { steps: 8 });
    const y0 = await page.evaluate(() => scrollY); const t0 = Date.now();
    await sleep(1000);
    const y1 = await page.evaluate(() => scrollY); const dt = (Date.now() - t0) / 1000;
    const speed = (y1 - y0) / dt;
    // just inside the zone: slower than at the edge
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(first.x + first.width / 2, vh - 60, { steps: 4 });
    const y2 = await page.evaluate(() => scrollY); const t2 = Date.now();
    await sleep(1000);
    const y3 = await page.evaluate(() => scrollY); const speed2 = (y3 - y2) / ((Date.now() - t2) / 1000);
    await page.mouse.up();
    rec('T8 [SE] auto-scroll at the very edge is at most ~600 px/s and slower further from it', speed > 300 && speed <= 680 && speed2 < speed && speed2 > 0, `edge ${speed.toFixed(0)} px/s, 60 px from the edge ${speed2.toFixed(0)} px/s`);
    await ctx.close();
  }

  rec('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
