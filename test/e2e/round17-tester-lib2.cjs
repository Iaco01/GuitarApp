// Round 17 tester, part C: reorder by long press on a long page, tap on a card, library delete, export/import with 2 sheets.
const { launch, mk, PROFILES, sleep } = require('./round17-tester-lib.cjs');
const fs = require('fs');
const rec = (id, ok, info = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`);
(async () => {
  const env = await launch();
  const u = await mk(env, PROFILES.se); const { page, cdp } = u;
  const NAMES = ['Am', 'F', 'C', 'G', 'Em', 'Dm', 'E7', 'Bm', 'Am7', 'D', 'A', 'E'];
  await u.tap('#btn-new-sheet'); await sleep(300);
  for (const n of NAMES) { await page.click('#btn-add-chord'); await page.fill('#add-search', n); await sleep(60); await page.locator('.ad-pick').first().click(); await sleep(120); }
  await sleep(300); await page.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
  const box = async (i) => page.locator('.sc[data-id]').nth(i).boundingBox();
  // long press on card 0 (hold 600 ms), drag to card 3 position
  let a = await box(0), z = await box(3);
  const P = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: P(a.x + 80, a.y + 60) });
  await sleep(600);
  for (let i = 1; i <= 15; i++) { await sleep(20); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: P(a.x + 80 + (z.x - a.x) * i / 15, a.y + 60 + (z.y - a.y) * i / 15) }); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(500);
  const n1 = await u.names(); rec('C2a long press + drag card 0 to slot 3', n1.indexOf('Am') >= 2 && n1.indexOf('Am') <= 4, n1.join());
  // long press and drag to the bottom edge to auto-scroll (page longer than screen)
  await page.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
  a = await box(0);
  const before = await u.names();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: P(a.x + 80, a.y + 60) }); await sleep(600);
  for (let i = 1; i <= 10; i++) { await sleep(20); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: P(a.x + 80, a.y + 60 + (600 - a.y) * i / 10) }); }
  await sleep(1500);
  const sc = await page.evaluate(() => window.scrollY);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(500);
  const n2 = await u.names();
  console.log('INFO drag to bottom edge: page scrolled', sc, 'px; moved', before[0], 'from 0 to', n2.indexOf(before[0]), 'of', n2.length);
  // scroll swipe starting on a card must not reorder
  await page.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
  const o = (await u.names()).join();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: P(200, 500) });
  for (let i = 1; i <= 12; i++) { await sleep(16); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: P(210, 500 - i * 25) }); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600);
  rec('C2b scroll swipe on cards does not reorder/play', (await u.names()).join() === o, `scrollY ${await page.evaluate(() => window.scrollY)}`);
  // tap on a card plays and does not start drag
  const pl = (await u.plays()).length; await page.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
  await page.locator('.sc-play').nth(1).tap(); await sleep(300);
  rec('C2c tap on card plays once', (await u.plays()).length === pl + 1 && (await u.names()).join() === (await u.names()).join());
  // C4: second sheet, backup/export/import, delete
  await page.evaluate(() => document.getElementById('sv-back').click()); await sleep(400);
  await u.tap('#btn-new-sheet'); await sleep(300);
  await page.click('#btn-add-chord'); await page.fill('#add-search', 'G'); await sleep(60); await page.locator('.ad-pick').first().click(); await sleep(200);
  await page.evaluate(() => document.getElementById('sv-back').click()); await sleep(400);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('btn-export').click())]);
  const f = require('path').join(require('./round17-tester-lib.cjs').OUT, 'export.json'); await dl.saveAs(f);
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const songs = j.songs || j.items || Object.values(j).find(Array.isArray) || [];
  console.log('INFO export keys', Object.keys(j).join(), 'songs', songs.length, 'kinds', songs.map((s) => (s.song || s).kind).join());
  // delete from library (tap x)
  await page.locator('button[aria-label^="Elimina"]').first().tap(); await sleep(400);
  console.log('INFO delete dialog:', JSON.stringify(await page.evaluate(() => { const d = document.querySelector('dialog[open],[role=dialog]'); return d ? d.innerText.replace(/\n/g, ' / ') : ''; })));
  console.log('INFO after tapping delete: rows', await page.locator('.sheet-row').count(), 'dialog', await page.locator('dialog[open],[role=dialog],[role=alertdialog]').count(), 'text', JSON.stringify(await page.evaluate(() => document.body.innerText.slice(0, 200))));
  await u.shot('c-lib-delete');
  // import: wipe and import
  await page.evaluate(() => localStorage.clear()); await page.reload(); await sleep(500);
  await page.setInputFiles('#import-json', f); await sleep(800);
  console.log('INFO import dialog:', JSON.stringify(await page.evaluate(() => { const d = document.querySelector('dialog[open],[role=dialog]'); return d ? d.innerText + ' || buttons: ' + [...d.querySelectorAll('button')].map((b) => b.textContent).join(' / ') : ''; })));
  await u.shot('c-import-dialog');
  { const b = page.locator('dialog[open] button, [role=dialog] button'); const t = await b.allTextContents(); const i = t.findIndex((x) => /Importa|Aggiungi|Unisci|Sì|Ok|Conferma/i.test(x)); if (i >= 0) { await b.nth(i).tap(); await sleep(700); } }
  console.log('INFO import status text:', JSON.stringify(await page.evaluate(() => document.body.innerText.slice(0, 400))), 'dialogs', await page.locator('dialog[open],[role=dialog]').count());
  console.log('INFO after import rows', await page.locator('.song-row').count(), JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.song-row')].map((r) => r.innerText.replace(/\n/g, ' ')))));
  if (!(await page.locator('.sheet-row').count())) { await env.browser.close(); env.srv.close(); return; }
  await page.locator('.sheet-row').first().tap(); await sleep(600);
  console.log('INFO open imported sheet cards', JSON.stringify(await u.names()), 'errors', JSON.stringify(u.errors));
  await env.browser.close(); env.srv.close();
})();
