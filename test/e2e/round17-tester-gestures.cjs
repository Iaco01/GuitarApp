// Round 17 tester, part B: real touch gestures on the fretboard (CDP touch events): does scrolling create accidental fingers/barres?
// Run: node scripts/build.mjs && node test/e2e/round17-tester-gestures.cjs
const { launch, mk, PROFILES, sleep } = require('./round17-tester-lib.cjs');
const path = require('path'); const fs = require('fs');
const OUTJ = path.join(require('./round17-tester-lib.cjs').OUT, 'gestures.json');
(async () => {
  const env = await launch();
  const res = [];
  for (const key of (process.env.DEVS || 'se,px').split(',')) {
    const u = await mk(env, PROFILES[key]);
    const { page } = u;
    await u.tap('#btn-new-sheet'); await u.tap('#empty-draw'); await sleep(500);
    if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
    await sleep(300);
    const read = () => page.evaluate(() => ({ dots: document.querySelectorAll('#fb-board .fb-dot:not(.pop)').length + document.querySelectorAll('#fb-board .fb-dot.pop').length, barres: document.querySelectorAll('#fb-board .fb-barre:not(.ghost)').length, st: document.querySelector('.fb-scroll').scrollTop, name: document.getElementById('fb-name').textContent, undo: !document.getElementById('fb-undo').disabled }));
    const reset = async () => { for (let i = 0; i < 12; i++) { const r = await read(); if (!r.undo) break; await page.evaluate(() => document.getElementById('fb-undo').click()); await sleep(40); } await page.evaluate(() => { document.querySelector('.fb-scroll').scrollTop = 0; }); await sleep(250); };
    const g = await u.geo();
    const vh = prof => 0;
    const rows = [];
    const vp = page.viewportSize();
    // start points: string columns between strings, y inside the visible board between 480 and 900
    const starts = [[g.xs[1] + 20, 760], [g.xs[3] - 10, 600]];
    for (const dir of ['up', 'down']) for (const ang of [0, 10, 20, 30, 40, 55, 70, 90]) for (const len of [8, 15, 40, 120]) {
      let bad = 0; let scrolled = 0; let n = 0; let maxD = 0; let anyBarre = 0;
      for (const s0 of starts) {
        if ((await read()).undo) await reset(); else await page.evaluate(() => { document.querySelector('.fb-scroll').scrollTop = 0; });
        await sleep(120);
        const before = await read();
        const dy = (dir === 'up' ? -1 : 1) * len * Math.cos(ang * Math.PI / 180); const dx = len * Math.sin(ang * Math.PI / 180);
        // make sure we start where the end stays inside the screen
        const sx = s0[0] - dx / 2, sy = Math.min(Math.max(s0[1], 300), vp.height - 200);
        await u.drag(u.line([sx, sy], [sx + dx, sy + dy], 6), { stepMs: 16 });
        await sleep(150);
        const after = await read();
        n++; const d = after.dots - before.dots; if (d > 0) { bad++; maxD = Math.max(maxD, d); } if (after.barres > before.barres) anyBarre++; if (after.st !== before.st) scrolled++;
      }
      rows.push({ dev: key, dir, ang, len, n, accidentalDots: bad, accidentalBarres: anyBarre, scrolled }); if (bad || anyBarre) console.log(`  BAD [${key}] ${dir} ${ang}deg ${len}px: dots ${bad}/${n} barres ${anyBarre}/${n} scrolled ${scrolled}/${n}`);
    }
    res.push(...rows);
    console.log(`[${key}] gesture matrix (dir ang len : dots/barres/scrolled out of 4)`);
    for (const r of rows) if (r.accidentalDots || r.accidentalBarres) console.log(`  BAD ${r.dir} ${r.ang}deg ${r.len}px: dots ${r.accidentalDots}/4 barres ${r.accidentalBarres}/4 scrolled ${r.scrolled}/4`);
    console.log(`  total ${rows.length} combos, bad ${rows.filter((r) => r.accidentalDots || r.accidentalBarres).length}`);
    await u.ctx.close();
  }
  fs.writeFileSync(OUTJ, JSON.stringify(res, null, 1));
  await env.browser.close(); env.srv.close();
})();
