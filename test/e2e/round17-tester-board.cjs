// Round 17 tester, part B (cont.): fretboard cases: one note per string, finger cycle, o/x, high frets with capo 12, odd chords, undo, double tap, reload.
// Run: node scripts/build.mjs && node test/e2e/round17-tester-board.cjs
const { launch, mk, PROFILES, sleep, OUT } = require('./round17-tester-lib.cjs');
let fails = 0;
const rec = (id, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${info}`); };
(async () => {
  const env = await launch();
  const u = await mk(env, PROFILES.se);
  const { page } = u;
  const cur = async () => { const s = await u.song(); const c = s.sheet.chords[s.sheet.chords.length - 1]; return c; };
  const nm = () => page.evaluate(() => document.getElementById('fb-name').textContent);
  const scrollTo = async (fret) => { await page.evaluate((f) => { const sc = document.querySelector('.fb-scroll'); const n = [...document.querySelectorAll('#fb-board .fb-num')][f - 1]; sc.scrollTop = Math.max(0, n.offsetTop - 120); }, fret); await sleep(250); };
  const cell = async (str, fret) => { await scrollTo(fret); const g = await u.geo(); const r = g.nums[fret - 1]; return [g.xs[str], r.y + r.h / 2]; };
  const tapCell = async (str, fret) => { const [x, y] = await cell(str, fret); await u.tapAt(x, y); await sleep(120); };
  const open = async () => { await page.evaluate(() => document.getElementById('btn-add-chord') || 0); };
  await u.tap('#btn-new-sheet'); await u.tap('#empty-draw'); await sleep(500);
  if (await page.locator('#fb-help-close').isVisible()) await u.tap('#fb-help-close');
  await sleep(300);

  // one note per string
  await tapCell(1, 2); await tapCell(1, 4);
  let c = await cur(); rec('B1 one note per string (A: fret 2 then 4)', c.frets[1] === 4, JSON.stringify(c.frets));
  // finger cycle: tap the same cell repeatedly
  const seq = [];
  for (let i = 0; i < 6; i++) { await tapCell(1, 4); const k = await cur(); seq.push(k ? k.frets[1] + ':' + (k.fingers && k.fingers[1]) : '-'); }
  rec('B2 finger cycle on same cell (info)', true, seq.join('  '));
  console.log('INFO cycle labels', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('#fb-board .fb-dot')].map((d) => d.textContent))));
  // o/x on a string with a finger
  await tapCell(2, 3); c = await cur(); const before = JSON.stringify(c.frets);
  await page.evaluate(() => { const sc = document.querySelector('.fb-scroll'); sc.scrollTop = 0; }); await sleep(250);
  const marks = await page.evaluate(() => [...document.querySelectorAll('.fb-mark')].map((m) => { const r = m.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, m.getAttribute('aria-label')]; }));
  await u.tapAt(marks[2][0], marks[2][1]); await sleep(150); c = await cur();
  console.log('INFO o/x tap on fretted string D:', before, '->', JSON.stringify(c.frets), marks[2][2]);
  await u.tapAt(marks[2][0], marks[2][1]); await sleep(150); c = await cur(); console.log('INFO second tap:', JSON.stringify(c.frets));
  await u.tapAt(marks[2][0], marks[2][1]); await sleep(150); c = await cur(); console.log('INFO third tap:', JSON.stringify(c.frets));
  await u.shot('b-board-ox');

  // undo repeatedly to the beginning
  let steps = 0; while (!(await page.locator('#fb-undo').isDisabled()) && steps < 80) { await u.tap('#fb-undo'); steps++; await sleep(40); }
  c = await cur();
  rec('B3 undo to the start', await page.locator('#fb-undo').isDisabled(), `${steps} undos, frets=${c ? JSON.stringify(c.frets) : 'chord removed'}; name=${await nm()}`);

  // all muted
  for (let i = 0; i < 6; i++) await u.tap('.fb-mark', i);
  c = await cur(); console.log('INFO all muted:', JSON.stringify(c && c.frets), 'name', await nm()); await u.shot('b-allmuted');
  await u.tap('#fb-listen'); await sleep(300);
  console.log('INFO listen all-muted plays:', JSON.stringify((await u.plays()).slice(-1)));
  // single note
  await u.tap('.fb-mark', 3); await u.tap('.fb-mark', 3);
  await tapCell(3, 2); c = await cur(); console.log('INFO single note G2:', JSON.stringify(c.frets), 'name', await nm()); await u.shot('b-singlenote');
  // cluster (chromatic) : E1 A1... 
  await tapCell(0, 1); await tapCell(1, 2); await tapCell(2, 1); await tapCell(4, 1); await tapCell(5, 2);
  c = await cur(); console.log('INFO cluster:', JSON.stringify(c.frets), 'name', await nm()); await u.shot('b-cluster');
  // is name editable?
  await u.tap('#fb-name'); await sleep(400); await u.shot('b-name-edit');
  console.log('INFO after tapping the name: active=', await page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName)), 'dialogs', await page.locator('dialog,[role=dialog],.sheet-modal,input:visible').count());
  await env.browser.close(); env.srv.close();
})();
