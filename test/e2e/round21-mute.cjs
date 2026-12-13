// Round 21 user bug: with a capo the ○/× row of the fretboard editor must stay tappable (real touch on the row's own coordinates).
// Run: node scripts/build.mjs && node test/e2e/round21-mute.cjs   (screenshots in test-artifacts/round-21/)
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(path.resolve(__dirname, '..', '..'), 'test-artifacts', 'round-21');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };

(async () => {
  const srv = await (await import('./serve.mjs')).serveDist();
  const browser = await chromium.launch();
  try {
    const sets = [['360', { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } }], ['SE', devices['iPhone SE (3rd gen)']],
      ['SE-land', { ...devices['iPhone SE (3rd gen) landscape'] }]];
    for (const [label, opts] of sets) {
      for (const theme of label === 'SE' ? ['light', 'dark'] : ['light']) {
        for (const [capo, mode] of [[0, 'in'], [1, 'in'], [3, 'in'], [9, 'in'], [12, 'in'], [3, 'pre'], [9, 'pre'], [12, 'pre'], [9, 'scrolled'], [12, 'scrolled']]) {
          const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block', colorScheme: theme });
          const page = await ctx.newPage();
          await page.goto(srv.url + 'index.html');
          await page.evaluate(() => localStorage.clear());
          await page.goto(srv.url + 'index.html');
          await page.locator('#btn-new-sheet').tap();
          await page.waitForSelector('#empty-draw');
          // 'pre': the capo is set on the sheet before the editor opens; 'scrolled': the neck is then dragged by hand
          if (mode === 'pre') for (let i = 0; i < capo; i++) await page.locator('#capo-plus').tap();
          await page.locator('#empty-draw').tap();
          await page.waitForSelector('#fb-board');
          if (mode !== 'pre') for (let i = 0; i < capo; i++) await page.locator('#fb-capo-plus').tap();
          if (mode === 'scrolled') {
            await page.evaluate(() => { document.querySelector('#fb-scroll').scrollTop = 99999; });
            await page.waitForTimeout(100);
            await page.evaluate(() => { document.querySelector('#fb-scroll').scrollTop = 37; });
          }
          await page.waitForTimeout(150);
          const T = `[${label} ${theme} capo ${capo} ${mode}]`;
          const frets = () => page.evaluate(() => {
            const idx = JSON.parse(localStorage.getItem('gapp.index.v1') || '[]');
            const s = idx.length ? JSON.parse(localStorage.getItem('gapp.song.' + idx[0].id)) : null;
            return s && s.sheet.chords[0] ? s.sheet.chords[0].frets.slice() : null;
          });
          let ok = true;
          const sizes = [];
          for (let s = 0; s < 6; s++) {
            const m = page.locator(`.fb-mark[data-s="${s}"]`);
            const box = await m.boundingBox();
            const vp = page.viewportSize();
            sizes.push(Math.round(box.height));
            const visible = box.y >= 0 && box.y + box.height <= vp.height && box.x >= 0 && box.x + box.width <= vp.width;
            if (!visible || box.height < 44 - 0.5) { ok = false; console.log(T, 'string', s, 'box', JSON.stringify(box), 'vp', JSON.stringify(vp)); }
            for (const want of ['x', 0]) {
              await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
              await page.waitForTimeout(60);
              const got = (await frets())[s];
              if (got !== want) { ok = false; console.log(T, 'string', s, 'expected', want, 'got', got); }
            }
          }
          // a real finger drifts a little: touch down, 7 px down, 3 px sideways, up (must still count as a tap)
          const cdp = await ctx.newCDPSession(page);
          const b0 = await page.locator('.fb-mark[data-s="2"]').boundingBox();
          const cx = b0.x + b0.width / 2;
          const cy = b0.y + b0.height / 2;
          const before = (await frets())[2];
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
          await page.waitForTimeout(40);
          for (const [dx, dy] of [[1, 3], [2, 5], [3, 7]]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + dx, y: cy + dy }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await page.waitForTimeout(100);
          const after = (await frets())[2];
          if (after === before) { ok = false; console.log(T, 'a tap with a small drift did nothing'); }
          rec(T + ' x then o on all strings, >=44px, in view', ok, 'heights ' + sizes.join(','));
          if (capo === 9 || capo === 3) await page.screenshot({ path: path.join(OUT, `mute-${label}-${theme}-capo${capo}.png`) });
          await ctx.close();
        }
      }
    }
  } finally {
    await browser.close();
    srv.close && srv.close();
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
