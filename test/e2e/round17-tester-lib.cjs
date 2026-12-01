// Round 17 tester helpers: touch contexts, counted taps, real touch drags (CDP Input.dispatchTouchEvent).
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(path.resolve(__dirname, '..', '..'), 'test-artifacts', 'round-17-test');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const THINK = 700;
const PROFILES = {
  se: devices['iPhone SE (3rd gen)'],
  i13: devices['iPhone 13'],
  px: { ...devices['Pixel 7'], hasTouch: true },
};

async function launch() {
  const srv = await (await import('./serve.mjs')).serveDist();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  return { srv, browser };
}

async function mk(env, opts) {
  const ctx = await env.browser.newContext({ ...opts, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(env.srv.url + 'index.html');
  await page.evaluate(() => localStorage.clear());
  await page.goto(env.srv.url + 'index.html');
  const cdp = await ctx.newCDPSession(page);
  const t = { taps: 0, ms: 0, log: [] };
  const api = {
    ctx, page, cdp, errors, t,
    reset() { t.taps = 0; t.ms = 0; },
    async tap(sel, nth = 0) { t.taps++; t.ms += THINK + 60; await page.locator(sel).nth(nth).tap(); await sleep(60); },
    async tapAt(x, y) { t.taps++; t.ms += THINK + 60; await page.touchscreen.tap(x, y); await sleep(60); },
    // real touch drag: pts = [[x,y],...]; holdMs before the first move; stepMs between moves
    async drag(pts, { holdMs = 0, stepMs = 16 } = {}) {
      t.taps++; t.ms += THINK + 400;
      const P = (p) => [{ x: p[0], y: p[1], id: 1, radiusX: 4, radiusY: 4, force: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: P(pts[0]) });
      if (holdMs) await sleep(holdMs);
      for (let i = 1; i < pts.length; i++) { await sleep(stepMs); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: P(pts[i]) }); }
      await sleep(stepMs);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(120);
    },
    line(a, b, n = 8) { const o = []; for (let i = 0; i <= n; i++) o.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); return o; },
    async song() { return page.evaluate(() => JSON.parse(JSON.stringify(window.__gapp.sheet.song))); },
    async plays() { return page.evaluate(() => window.__gapp.sheet.audio.plays.slice()); },
    async names() { return page.evaluate(() => [...document.querySelectorAll('.sc[data-id] .sc-name')].map((e) => e.textContent)); },
    async shot(name) { await page.screenshot({ path: path.join(OUT, name + '.png') }); },
    // geometry of the fretboard: x of each string, y top of each fret row (1 = first fret under the nut)
    async geo() {
      return page.evaluate(() => {
        const b = document.getElementById('fb-board').getBoundingClientRect();
        const xs = [...document.querySelectorAll('#fb-board .fb-str')].map((e) => { const r = e.getBoundingClientRect(); return r.x + r.width / 2; });
        const nums = [...document.querySelectorAll('#fb-board .fb-num')].map((e) => ({ n: e.textContent.trim(), y: e.getBoundingClientRect().y, h: e.getBoundingClientRect().height }));
        return { board: b.toJSON(), xs, nums, scrollY: window.scrollY };
      });
    },
  };
  return api;
}

module.exports = { launch, mk, PROFILES, OUT, sleep, THINK, devices, chromium };
