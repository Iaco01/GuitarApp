// Round 17, "as a user" trial: counts the taps and the (simulated: 700 ms per tap + the real waits) time of five jobs on an iPhone SE and an
// iPhone 13, and takes the screenshots of the other layouts (320 px, dark, tablet, landscape).
// Run: node scripts/build.mjs && node test/e2e/round17-user.cjs
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(path.resolve(__dirname, '..', '..'), 'test-artifacts', 'round-17');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };
const THINK = 700;

(async () => {
  const srv = await (await import('./serve.mjs')).serveDist();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const mk = async (opts) => {
    const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(srv.url + 'index.html');
    await page.evaluate(() => localStorage.clear());
    await page.goto(srv.url + 'index.html');
    return { ctx, page };
  };
  // the SHAPE names (round 19: under a capo the big name is the sounding chord, the shape is the small line)
  const names = (page) => page.evaluate(() => [...document.querySelectorAll('.sc[data-id]')].map((c) => { const sh = c.querySelector('.sc-shape').textContent; return /^forma di /.test(sh) ? sh.slice(9) : c.querySelector('.sc-name').textContent; }));

  for (const dev of ['iPhone SE (3rd gen)', 'iPhone 13']) {
    const { ctx, page } = await mk(devices[dev]);
    const T = `[${dev}]`;
    let taps = 0;
    let simMs = 0;
    const tap = async (sel) => { taps++; await page.locator(sel).first().tap(); await sleep(60); simMs += THINK + 60; };
    const tapAt = async (x, y) => { taps++; await page.touchscreen.tap(x, y); await sleep(60); simMs += THINK + 60; };
    const job = async (label, fn, check, maxTaps, maxSec) => {
      taps = 0; simMs = 0;
      await fn();
      const ok = await check();
      rec(`U ${T} ${label}`, ok && taps <= maxTaps && simMs / 1000 <= maxSec, `${taps} taps, ~${(simMs / 1000).toFixed(1)} s simulated`);
    };
    await job('1. new sheet + Am, F, C, G ready', async () => {
      await tap('#btn-new-sheet');
      for (const n of ['Am', 'F', 'C', 'G']) { await tap('#btn-add-chord'); await tap(`.ad-chip[data-name="${n}"]`); await tap('.ad-pick'); await sleep(100); }
    }, async () => (await names(page)).join() === 'Am,F,C,G', 13, 30);
    await job('2. Em7 drawn from scratch (A string fret 2)', async () => {
      await tap('#btn-add-chord'); await tap('#add-draw');
      await page.waitForSelector('#fb');
      await tap('#fb-help-close');
      const b = await page.locator('#fb-board').boundingBox();
      await tapAt(b.x + b.width / 6 * 1.5, b.y + b.height / 15 * 1.5);
      await sleep(100);
    }, async () => (await page.evaluate(() => document.getElementById('fb-name').textContent)) === 'Em7', 4, 30);
    await page.screenshot({ path: path.join(OUT, `user-em7-${dev.includes('SE') ? 'se' : '13'}.png`) });
    await tap('#fb-done');
    await job('3. capo 2 and play the four chords', async () => {
      await tap('#capo-plus'); await tap('#capo-plus');
      for (let i = 0; i < 4; i++) await tap(`.sc[data-id]:nth-child(${i + 1}) .sc-play`);
    }, async () => (await page.evaluate(() => window.__gapp.sheet.audio.plays.filter((p) => p.tag.startsWith('card:')).length)) === 4, 6, 30);
    await job('4. move Am to the end (long press + drag)', async () => {
      await page.evaluate(() => window.scrollTo(0, 0)); await sleep(700); // the smooth scroll of the last tap has to end
      const a = await page.locator('.sc[data-id]').nth(0).boundingBox();
      const z = await page.locator('.sc[data-id]').nth(3).boundingBox();
      taps++;
      await page.mouse.move(a.x + a.width / 2, a.y + 40); await page.mouse.down(); await sleep(520);
      await page.mouse.move(z.x + z.width / 2, z.y + 40, { steps: 10 }); await page.mouse.up(); simMs += 2000;
    }, async () => { await sleep(200); return (await names(page)).join() === 'F,C,G,Am,Em7'; }, 1, 10);
    await job('5. leave and come back', async () => {
      await tap('#sv-back'); await page.waitForSelector('.songs'); await tap('.song-row'); await page.waitForSelector('.sc[data-id]');
    }, async () => (await names(page)).length === 5 && (await page.evaluate(() => document.getElementById('capo-label').textContent)) === 'Capo 2° tasto', 2, 10);
    console.log('INFO', T, 'order now:', (await names(page)).join());
    await page.screenshot({ path: path.join(OUT, `user-final-${dev.includes('SE') ? 'se' : '13'}.png`) });
    await ctx.close();
  }

  // other layouts
  const seed = async (page) => {
    await page.click('#btn-new-sheet');
    for (const n of ['Am', 'F', 'C', 'G', 'Em']) { await page.click('#btn-add-chord'); await page.click(`.ad-chip[data-name="${n}"]`); await page.click('.ad-pick'); await sleep(80); }
    await page.click('#capo-plus'); await page.click('#capo-plus'); await page.click('#capo-plus');
  };
  const shots = [
    ['320', { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
    ['dark-360', { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'dark' }],
    ['tablet', devices['iPad Mini']],
    ['landscape', devices['iPhone 13 landscape']],
  ];
  for (const [tag, o] of shots) {
    const { ctx, page } = await mk(o);
    await seed(page);
    await sleep(300);
    rec(`L ${tag} no sideways scroll on the sheet`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '');
    await page.screenshot({ path: path.join(OUT, `layout-sheet-${tag}.png`) });
    await page.click('#sheet-title'); await page.evaluate(() => document.activeElement.blur());
    await page.locator('.sc-menu').first().tap();
    await page.click('#mn-edit');
    await page.waitForSelector('#fb');
    await sleep(300);
    rec(`L ${tag} no sideways scroll in the editor`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('fb').scrollWidth <= window.innerWidth + 1), '');
    await page.screenshot({ path: path.join(OUT, `layout-fb-${tag}.png`) });
    await ctx.close();
  }
  rec('E0 no page errors', errors.length === 0, errors.join(' | '));
  await browser.close(); await srv.close();
  process.exit(fails ? 1 : 0);
})();
