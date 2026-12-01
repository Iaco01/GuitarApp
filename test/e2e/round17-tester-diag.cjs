// Round 17 tester, part B: which swipe directions scroll the fretboard and which draw a barre (CDP touch, 12 steps of 16 ms, 150 px).
const { launch, mk, PROFILES, sleep } = require('./round17-tester-lib.cjs');
(async () => {
  const env = await launch(); const u = await mk(env, PROFILES.se); const { page, cdp } = u;
  await u.tap('#btn-new-sheet'); await u.tap('#empty-draw'); await sleep(600);
  if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
  await sleep(400);
  const P = (x, y) => [{ x, y, id: 1 }];
  const rd = () => page.evaluate(() => ({ st: Math.round(document.querySelector('.fb-scroll').scrollTop), dots: document.querySelectorAll('#fb-board .fb-dot').length, barre: document.querySelectorAll('#fb-board .fb-barre:not(.ghost)').length }));
  for (const len of [30, 150]) for (const ang of [0, 20, 30, 40, 45, 50, 55, 60, 70, 90]) for (const sgn of [1, -1]) {
    await page.evaluate(() => { document.getElementById('fb-undo'); const b = document.getElementById('fb-undo'); let n = 0; while (!b.disabled && n++ < 20) b.click(); document.querySelector('.fb-scroll').scrollTop = 0; }); await sleep(300);
    const rad = ang * Math.PI / 180; const dx = sgn * len * Math.sin(rad), dy = -len * Math.cos(rad);
    const x0 = 200 - dx / 2, y0 = 400 - dy / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: P(x0, y0) });
    for (let i = 1; i <= 12; i++) { await sleep(16); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: P(x0 + dx * i / 12, y0 + dy * i / 12) }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600);
    const r = await rd();
    console.log(`len ${len} ${ang}deg from vertical ${sgn > 0 ? 'right' : 'left'}: scrolled ${r.st > 0 ? 'YES' : 'no '} dots ${r.dots} barre ${r.barre}${r.st === 0 && (r.dots || r.barre) ? '  <-- accidental' : ''}`);
  }
  await env.browser.close(); env.srv.close();
})();
