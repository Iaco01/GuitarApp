// Round 17 tester, parts B/C: capo 12 + high frets, double tap, reload mid-edit, Ascolta with all muted, search, reorder by long press with scrolling page, backup/export/import, delete from library.
const { launch, mk, PROFILES, sleep } = require('./round17-tester-lib.cjs');
const fs = require('fs');
const rec = (id, ok, info = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`);
(async () => {
  const env = await launch();
  const u = await mk(env, PROFILES.se); const { page, cdp } = u;
  const nm = () => page.evaluate(() => document.getElementById('fb-name').textContent);
  const lastC = async () => { const s = await u.song(); return s.sheet.chords[s.sheet.chords.length - 1]; };
  await u.tap('#btn-new-sheet'); await u.tap('#empty-draw'); await sleep(500);
  if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
  await sleep(300);
  // Ascolta with an empty / all-muted chord
  const p0 = (await u.plays()).length; await u.tap('#fb-listen'); await sleep(300);
  console.log('INFO Ascolta on empty board: new plays', (await u.plays()).length - p0, 'visible feedback:', await page.evaluate(() => document.getElementById('sv-hint') ? document.getElementById('sv-hint').textContent : '(none)'));
  await u.shot('b-listen-empty');
  // double tap fast on the same cell
  let g = await u.geo(); const y1 = g.nums[0].y + g.nums[0].h / 2;
  await page.touchscreen.tap(g.xs[1], y1); await page.touchscreen.tap(g.xs[1], y1); await sleep(200);
  let c = await lastC(); console.log('INFO fast double tap on a cell -> frets', JSON.stringify(c.frets), 'fingers', JSON.stringify(c.fingers));
  // capo 12 and tapping frets 1..4 (= absolute 13..16)
  for (let i = 0; i < 12; i++) await page.evaluate(() => document.getElementById('fb-capo-plus').click());
  await sleep(300); await u.shot('b-capo12');
  console.log('INFO capo label in editor:', await page.evaluate(() => document.querySelector('.fb-capo-label, #fb-capo-label') ? (document.querySelector('.fb-capo-label, #fb-capo-label')).textContent : [...document.querySelectorAll('#fb *')].filter((e) => /Capo/.test(e.textContent) && !e.children.length).map((e) => e.textContent).join('|')));
  g = await u.geo();
  const tapRel = async (s, f) => { await page.evaluate((ff) => { const sc = document.querySelector('.fb-scroll'); const n = [...document.querySelectorAll('#fb-board .fb-num')][ff - 1]; sc.scrollTop = Math.max(0, n.offsetTop - 120); }, f); await sleep(200); const gg = await u.geo(); await u.tapAt(gg.xs[s], gg.nums[f - 1].y + gg.nums[f - 1].h / 2); await sleep(120); };
  // Em shape at capo 12: A2 D2 (rel) => frets [0,2,2,0,0,0]
  await tapRel(1, 2); await tapRel(2, 2);
  c = await lastC(); console.log('INFO capo12 chord', JSON.stringify(c.frets), 'capo', (await u.song()).sheet.capo, 'name', await nm());
  await u.tap('#fb-listen'); await sleep(300);
  console.log('INFO capo12 listen hz', JSON.stringify((await u.plays()).slice(-1)[0].hz));
  await u.shot('b-capo12-em');
  // high relative frets 12-15 (rel) with capo 12 => absolute 24-27
  await tapRel(3, 12); await tapRel(4, 15); await sleep(200);
  c = await lastC(); console.log('INFO high frets', JSON.stringify(c.frets), 'name', await nm()); console.log('INFO plays after:', JSON.stringify((await u.plays()).slice(-1)[0].hz)); await u.shot('b-highfret');
  // reload mid-edit
  await page.reload(); await sleep(800);
  console.log('INFO after reload: url', page.url().split('#')[1], 'cards', JSON.stringify(await u.names()), 'editor', await page.locator('#fb-board').count());
  await u.shot('b-after-reload');
  await page.goto(env.srv.url + 'index.html');
  await sleep(300);

  // ---- search (C3)
  const u2 = await mk(env, PROFILES.se);
  const p = u2.page;
  await u2.tap('#btn-new-sheet'); await u2.tap('#btn-add-chord' === 0 ? '' : '#empty-pick'); await sleep(300);
  for (const q of ['am', 'AM', 'Bb', 'A#', 'Am7', 'sus', 'zzz', 'H', 'Db', 'c#m']) {
    await p.fill('#add-search', q); await sleep(120);
    const r = await p.evaluate(() => ({ chips: [...document.querySelectorAll('.ad-chip')].map((e) => e.textContent).slice(0, 8), cards: document.querySelectorAll('.ad-pick').length, msg: [...document.querySelectorAll('#add-sheet p, .ad-empty, .ad-msg')].map((e) => e.textContent.trim()).join('|').slice(0, 120) }));
    console.log(`INFO search "${q}":`, JSON.stringify(r));
    if (q === 'zzz' || q === 'sus') await u2.shot('c-search-' + q);
  }
  // ---- reorder with long press and page scroll (C2)
  await p.keyboard.press('Escape'); await sleep(200);
  await env.browser.close(); env.srv.close();
})();
