// Screenshots of the tab view for the visual check of round 15 (never committed). Usage: node test/e2e/round15-shots.cjs [real|synth] [width]...
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const URL = 'file://' + path.join(ROOT, 'dist', 'index.html');
const OUT = path.join(ROOT, 'test-artifacts', 'round-15');
fs.mkdirSync(OUT, { recursive: true });
const FILES = { synth: path.join(ROOT, 'test-artifacts', 'round-14', 'synth.pdf'), real: path.join(ROOT, 'test', 'fixtures', 'local', 'what-you-know-tab.pdf') };
const PROFILES = {
  320: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  360: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  SE: devices['iPhone SE (3rd gen)'],
  13: devices['iPhone 13'],
  '13L': devices['iPhone 13 landscape'],
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};
(async () => {
  const which = process.argv[2] || 'synth';
  const devs = process.argv.slice(3).length ? process.argv.slice(3) : ['360'];
  const browser = await chromium.launch();
  for (const dev of devs) for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...PROFILES[dev], colorScheme: theme });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERROR', e));
    await page.goto(URL);
    await page.evaluate(() => { try { localStorage.clear(); } catch { /* */ } });
    await page.goto(URL);
    await page.setInputFiles('#import-input', FILES[which]);
    await page.waitForSelector('#btn-play', { timeout: 20000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `${which}-${dev}-${theme}.png`), fullPage: true });
    await ctx.close();
  }
  await browser.close();
})();
