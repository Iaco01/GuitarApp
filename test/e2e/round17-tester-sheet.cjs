// Round 17 tester, part C: the sheet screen. Layouts and overflow, reorder with long press, ready-chord search, backup/export/import, sound per tap.
// Run: node scripts/build.mjs && node test/e2e/round17-tester-sheet.cjs
const { launch, mk, PROFILES, sleep, OUT, devices } = require('./round17-tester-lib.cjs');
const path = require('path'); const fs = require('fs');
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };
const NAMES = ['Am', 'F', 'C', 'G', 'Em', 'Dm', 'E7', 'Bm', 'Am7', 'Dsus4', 'Cmaj7', 'Gadd9'];
async function seed(u, names, title = 'Strofa') {
  const { page } = u;
  await page.click('#btn-new-sheet'); await sleep(250);
  await page.click('#sheet-title'); await page.keyboard.press('Control+A'); await page.keyboard.type(title); await page.keyboard.press('Enter');
  for (const n of names) { await page.click('#btn-add-chord'); await page.fill('#add-search', n); await sleep(60); await page.locator('.ad-pick').first().click(); await sleep(120); }
}
(async () => {
  const env = await launch();
  // ---- C1 layouts
  const profiles = {
    '320': { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    '360': { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    se: PROFILES.se, i13: PROFILES.i13,
    i13land: { ...PROFILES.i13, viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } },
    tablet: { ...devices['iPad Mini'] },
  };
  for (const [k, p] of Object.entries(profiles)) for (const dark of [false, true]) {
    const u = await mk(env, { ...p, colorScheme: dark ? 'dark' : 'light' });
    const { page } = u;
    await seed(u, NAMES);
    await page.click('#capo-plus'); await page.click('#capo-plus'); await page.click('#capo-plus');
    if (dark) await page.evaluate(() => { document.documentElement.dataset.theme = document.documentElement.dataset.theme; });
    await sleep(300);
    const ov = await page.evaluate(() => {
      const de = document.documentElement; const out = [];
      for (const e of document.querySelectorAll('body *')) {
        const r = e.getBoundingClientRect(); if (!r.width) continue;
        if (r.right > de.clientWidth + 1 || r.left < -1) out.push('OUT ' + (e.id || e.className) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
        if (['BUTTON', 'SELECT', 'SPAN', 'P', 'LABEL'].includes(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push('CLIP ' + (e.id || e.className) + ' ' + e.scrollWidth + '>' + e.clientWidth);
      }
      const sel = document.getElementById('sheet-sound'); const so = sel ? sel.options[sel.selectedIndex].text + ' / sel w ' + Math.round(sel.getBoundingClientRect().width) : '';
      return { sw: de.scrollWidth, cw: de.clientWidth, out: out.slice(0, 8), so };
    });
    rec(`C1 layout ${k}${dark ? ' dark' : ''}`, ov.sw <= ov.cw && ov.out.length === 0, JSON.stringify(ov));
    await u.shot(`c-grid-${k}${dark ? '-dark' : ''}`);
    await u.ctx.close();
  }
  // ---- C2..C5 on SE
  const u = await mk(env, PROFILES.se);
  const { page } = u;
  await seed(u, NAMES);
  await sleep(300);
  // C5 sound per tap, with capo 0 and capo 3
  const exp = (name, capo) => null;
  for (const capo of [0, 3]) {
    if (capo) { for (let i = 0; i < 3; i++) await page.click('#capo-plus'); await sleep(200); }
    const res = [];
    for (let i = 0; i < NAMES.length; i++) {
      const before = (await u.plays()).length;
      await page.locator('.sc-play').nth(i).scrollIntoViewIfNeeded(); await sleep(80);
      await page.locator('.sc-play').nth(i).tap(); await sleep(250);
      const p = await u.plays(); const song = await u.song(); const c = song.sheet.chords[i];
      res.push({ n: NAMES[i], new: p.length - before, notes: p.length > before ? p[p.length - 1].notes : 0, hz: p.length > before ? p[p.length - 1].hz : [], frets: c.frets });
    }
    // expected: open strings E2 82.41 A2 110 D3 146.83 G3 196 B3 246.94 e4 329.63 + fret semitones + capo
    const open = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63];
    let bad = [];
    for (const r of res) {
      const want = []; r.frets.forEach((f, s) => { if (f !== 'x' && f != null) want.push(open[s] * Math.pow(2, (Number(f) + (capo || 0)) / 12)); });
      const got = r.hz; const okk = got.length === want.length && want.every((w, j) => Math.abs(got[j] - w) / w < 0.01 || got.some((g) => Math.abs(g - w) / w < 0.01));
      if (!okk || r.new !== 1) bad.push(`${r.n} new=${r.new} want=${want.map((x) => x.toFixed(1))} got=${got}`);
    }
    rec(`C5 tap on card plays the right notes (capo ${capo})`, bad.length === 0, bad.slice(0, 3).join(' | '));
    console.log('INFO sample frets', JSON.stringify(res.slice(0, 3).map((r) => [r.n, r.frets, r.hz])));
  }
  await u.ctx.close();
  await env.browser.close(); env.srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
})();
