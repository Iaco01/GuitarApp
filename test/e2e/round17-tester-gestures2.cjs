// Round 17 tester, part B: does a vertical swipe really scroll the board; drag from a finger; 2-string barre; barre over fingers; layout shift of the name hint.
const { launch, mk, PROFILES, sleep } = require('./round17-tester-lib.cjs');
(async () => {
  const env = await launch();
  const u = await mk(env, PROFILES.se); const { page } = u;
  await u.tap('#btn-new-sheet'); await u.tap('#empty-draw'); await sleep(500);
  if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
  await sleep(300);
  const st = () => page.evaluate(() => ({ st: document.querySelector('.fb-scroll').scrollTop, dots: document.querySelectorAll('#fb-board .fb-dot').length, barre: document.querySelectorAll('#fb-board .fb-barre:not(.ghost)').length, nutY: Math.round(document.getElementById('fb-board').getBoundingClientRect().y), name: document.getElementById('fb-name').textContent, f: window.__gapp.sheet.song.sheet.chords.map((c) => JSON.stringify(c.frets) + (c.barre ? 'B' + JSON.stringify(c.barre) : '')).join(';') }));
  let g = await u.geo();
  console.log('start', JSON.stringify(await st()));
  await u.drag(u.line([g.xs[2], 800], [g.xs[2] + 6, 400], 10));
  await sleep(300); console.log('vertical swipe 400px up', JSON.stringify(await st()));
  await u.drag(u.line([g.xs[2], 400], [g.xs[2] + 20, 800], 10)); await sleep(300); console.log('swipe down', JSON.stringify(await st()));
  // swipe starting exactly on an existing finger
  await page.evaluate(() => { document.querySelector('.fb-scroll').scrollTop = 0; }); await sleep(250); g = await u.geo();
  const y2 = g.nums[1].y + g.nums[1].h / 2;
  await u.tapAt(g.xs[2], y2); await sleep(150);
  console.log('after tap', JSON.stringify(await st()));
  await u.drag(u.line([g.xs[2], y2], [g.xs[2] + 5, y2 + 150], 10)); await sleep(300); console.log('vertical swipe from a finger', JSON.stringify(await st()));
  await u.drag(u.line([g.xs[2], y2], [g.xs[4], y2], 10)); await sleep(300); console.log('barre drag starting on a finger', JSON.stringify(await st()));
  await u.shot('b-barre-from-finger');
  // 2-string barre
  const y3 = g.nums[2].y + g.nums[2].h / 2;
  await u.drag(u.line([g.xs[4], y3], [g.xs[5], y3], 6)); await sleep(300); console.log('barre over 2 strings', JSON.stringify(await st()));
  // barre over existing fingers
  const y4 = g.nums[3].y + g.nums[3].h / 2;
  await u.tapAt(g.xs[3], y4); await sleep(100);
  await u.drag(u.line([g.xs[1], y4], [g.xs[5], y4], 10)); await sleep(300); console.log('barre over a finger', JSON.stringify(await st())); await u.shot('b-barre-over');
  // layout shift of the hint while tapping
  console.log('INFO board y when name known / unknown: see nutY values above');
  await page.evaluate(() => document.getElementById('fb-undo').click());
  await env.browser.close(); env.srv.close();
})();
