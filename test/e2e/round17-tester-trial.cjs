// Round 17 tester, part A: cold user trial with real touch (SE, iPhone 13, Pixel 7 with hasTouch). Counts taps and simulated time (700 ms per tap).
// Run: node scripts/build.mjs && node test/e2e/round17-tester-trial.cjs
const { launch, mk, PROFILES, sleep } = require('./round17-tester-lib.cjs');
const rows = [];
const info = (...a) => console.log('INFO', ...a);
(async () => {
  const env = await launch();
  for (const [key, prof] of Object.entries(PROFILES)) {
    const u = await mk(env, prof);
    const { page } = u;
    const T = `[${key}]`;
    const job = async (id, label, fn, check) => {
      u.reset(); const t0 = Date.now();
      let ok = false, note = '';
      try { await fn(); const r = await check(); ok = r === true; note = ok ? '' : String(r); } catch (e) { note = 'EXC ' + String(e).split('\n')[0]; }
      const r = { dev: key, id, label, ok, taps: u.t.taps, simS: +((u.t.ms + (Date.now() - t0) * 0) / 1000).toFixed(1), note };
      rows.push(r); console.log(`${ok ? 'PASS' : 'FAIL'} ${T} ${id} ${label}: ${r.taps} taps, ~${r.simS}s ${note}`);
    };
    // select-all in the title like a user would (long-press → Select all is ~3 taps): counted as 3
    await job('1', 'new sheet "Strofa" + Am F C G', async () => {
      await u.tap('#btn-new-sheet'); await sleep(300);
      await u.tap('#sheet-title'); u.t.taps += 2; u.t.ms += 2 * 760;
      await page.keyboard.press('Control+A'); await page.keyboard.type('Strofa'); await page.keyboard.press('Enter');
      u.t.ms += 3000; // typing 6 letters
      for (const n of ['Am', 'F', 'C', 'G']) { await u.tap('#btn-add-chord'); await u.tap(`.ad-chip[data-name="${n}"]`); await u.tap('.ad-pick'); await sleep(250); }
    }, async () => { const n = (await u.names()).join(); return n === 'Am,F,C,G' ? true : n; });
    await u.shot(`a-${key}-1-sheet`);

    // ---- task 2: Dsus4 from scratch
    const board = async () => {
      await page.waitForSelector('#fb-board'); await sleep(200);
      return u.geo();
    };
    const fretY = (g, n) => { const r = g.nums.find((x) => x.n === String(n)); return r.y + r.h / 2 - g.scrollY * 0 ; };
    await job('2a', 'draw Dsus4 (xx0233)', async () => {
      await u.tap('#btn-add-chord'); await u.tap('#add-draw');
      let g = await board();
      if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
      await sleep(250); g = await u.geo();
      await u.tap('.fb-mark', 0); await u.tap('.fb-mark', 1); // mute E and A
      await u.tapAt(g.xs[3], fretY(g, 2)); await u.tapAt(g.xs[4], fretY(g, 3)); await u.tapAt(g.xs[5], fretY(g, 3));
      await sleep(150);
    }, async () => { const nm = await page.evaluate(() => document.getElementById('fb-name').textContent); return nm === 'Dsus4' ? true : 'name=' + nm; });
    await u.shot(`a-${key}-2a-dsus4`);
    await u.tap('#fb-done'); await sleep(300);

    await job('2b', 'draw Bm barre fret 2 (x24432)', async () => {
      await u.tap('#btn-add-chord'); await u.tap('#add-draw'); await board();
      if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
      await sleep(250); const g = await u.geo();
      await u.tap('.fb-mark', 0);
      const y2 = fretY(g, 2);
      await u.drag(u.line([g.xs[1], y2], [g.xs[5], y2], 10));
      await u.tapAt(g.xs[2], fretY(g, 4)); await u.tapAt(g.xs[3], fretY(g, 4)); await u.tapAt(g.xs[4], fretY(g, 3));
      await sleep(150);
    }, async () => { const nm = await page.evaluate(() => document.getElementById('fb-name').textContent); return nm === 'Bm' ? true : 'name=' + nm; });
    await u.shot(`a-${key}-2b-bm`);
    info(T, 'Bm state', JSON.stringify(await page.evaluate(() => document.getElementById('fb-name').textContent)));
    await u.tap('#fb-done'); await sleep(300);
    info(T, 'cards:', (await u.names()).join());

    // ---- task 3: capo 3
    await job('3', 'capo 3 and read the "suona" names', async () => {
      await u.tap('#capo-plus'); await u.tap('#capo-plus'); await u.tap('#capo-plus'); await sleep(200);
    }, async () => {
      const t = await page.evaluate(() => [...document.querySelectorAll('.sc[data-id]')].map((c) => c.innerText.replace(/\n/g, ' / ') + ' | ' + (c.querySelector('.sc-play') || c).getAttribute('aria-label')));
      info(T, 'capo cards:', JSON.stringify(t)); info(T, 'capo label:', await page.evaluate(() => document.getElementById('capo-label').textContent));
      return true;
    });
    await u.shot(`a-${key}-3-capo`);

    // ---- task 4: G first (menu route)
    await job('4a', 'G (Bb under capo 3, round 19) to first via menu (Sposta ◀)', async () => {
      const idx = (await u.names()).indexOf('Bb');
      for (let i = 0; i < idx; i++) { await u.tap('.sc-menu', idx - i); await sleep(300); await u.tap('#mn-left'); await sleep(250); }
    }, async () => { const n = (await u.names()); return n[0] === 'Bb' ? true : n.join(); });
    info(T, 'order:', (await u.names()).join());

    // ---- task 5: delete + undo
    await job('5', 'delete a chord then Annulla', async () => {
      await u.tap('.sc-menu', 1); await sleep(300); await u.tap('#mn-del'); await sleep(400);
      info(T, 'after delete', (await u.names()).join(), 'toast/text:', await page.evaluate(() => document.getElementById('sv-hint') ? document.getElementById('sv-hint').textContent : ''));
      await u.shot(`a-${key}-5-deleted`);
      await u.tap('#btn-undo'); await sleep(300);
    }, async () => { const n = (await u.names()); return n.length === 6 ? true : n.join(); });

    // ---- task 6: back mid-edit
    await job('6', 'browser Back in the middle of an edit, re-enter', async () => {
      await u.tap('.sc-menu', 0); await sleep(300); await u.tap('#mn-edit'); const g0 = await board();
      if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
      await sleep(250); const g = await u.geo();
      info(T, 'before', await page.evaluate(() => document.getElementById('fb-name').textContent));
      await u.tapAt(g.xs[0], fretY(g, 5)); await sleep(150);
      info(T, 'edited', await page.evaluate(() => document.getElementById('fb-name').textContent));
      await page.goBack(); await sleep(500);
      info(T, 'after Back: url', page.url().split('#')[1], 'editor open:', await page.locator('#fb-board').count(), 'cards', (await u.names()).join());
      await u.shot(`a-${key}-6-afterback`);
    }, async () => true);
    info(T, 'errors', JSON.stringify(u.errors));
    await u.ctx.close();
  }
  require('fs').writeFileSync(require('path').join(require('./round17-tester-lib.cjs').OUT, 'trial-rows.json'), JSON.stringify(rows, null, 1));
  await env.browser.close(); env.srv.close();
})();
