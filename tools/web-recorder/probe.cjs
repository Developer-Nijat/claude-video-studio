// First look at a web app before scripting scenes: signs in (with the scenes file's login), opens
// each route, saves a screenshot per route plus one contact sheet, and lists the links of each page
// (to find detail-page URLs). Also warms dev servers (Next/Vite compile on first visit), so run it
// before recording.
//   node tools/web-recorder/probe.cjs <scenes.cjs> <outDir> /route1 /route2 ...
const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');
const {loadPlaywright, PRESETS, settle} = require('./recorder.cjs');

(async () => {
  const [file, outDir, ...raw] = process.argv.slice(2);
  // Routes may be given without the leading slash ("events", "reports/tours"): Git Bash rewrites
  // "/events" into a Windows path unless MSYS_NO_PATHCONV=1 is set.
  const routes = raw.map(r => (r.startsWith('/') ? r : '/' + r));
  if (!file || !outDir || !routes.length) {
    console.error('usage: node probe.cjs <scenes.cjs> <outDir> /route1 /route2 ...');
    process.exit(2);
  }
  const cfg = require(path.resolve(file));
  const out = path.resolve(outDir);
  fs.mkdirSync(out, {recursive: true});
  const {chromium} = loadPlaywright();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({...PRESETS[cfg.preset || 'desktop'], deviceScaleFactor: 1, colorScheme: cfg.colorScheme || 'light', locale: cfg.locale || 'az-AZ'});
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  if (cfg.login) await cfg.login(page, cfg.baseUrl);
  const shots = [];
  for (const r of routes) {
    try {
      await page.goto(cfg.baseUrl + r, {waitUntil: 'load', timeout: 180000});
      await settle(page, 10000);
      await page.waitForTimeout(1200);
      const name = (r.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'root') + '.png';
      await page.screenshot({path: path.join(out, name)});
      shots.push(path.join(out, name));
      const links = await page.$$eval('main a[href^="/"], a[href^="/"]', as =>
        [...new Set(as.map(a => a.getAttribute('href') + ' | ' + a.innerText.replace(/\s+/g, ' ').trim().slice(0, 60)))].slice(0, 40));
      console.log(`ok ${r} -> ${name}\n  ${links.join('\n  ')}`);
    } catch (e) {
      console.log(`fail ${r}: ${String(e.message).split('\n')[0]}`);
    }
  }
  await browser.close();
  if (shots.length) {
    // One labeled contact sheet (3 columns) for a cheap visual review with the Read tool.
    const cols = Math.min(3, shots.length), rows = Math.ceil(shots.length / cols);
    const inputs = shots.flatMap(s => ['-i', s]);
    const scaled = shots.length === 1 ? '[0]scale=640:-1' : shots.map((_, i) => `[${i}]scale=640:-1[s${i}]`).join(';');
    const layout = shots.map((_, i) => `${(i % cols) ? Array.from({length: i % cols}, () => 'w0').join('+') : '0'}_${Math.floor(i / cols) ? Array.from({length: Math.floor(i / cols)}, () => 'h0').join('+') : '0'}`).join('|');
    const sheet = path.join(out, 'contact-sheet.jpg');
    const stack = shots.length > 1 ? `;${shots.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${shots.length}:layout=${layout}:fill=black` : '';
    try {
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...inputs, '-filter_complex', scaled + stack, '-frames:v', '1', '-q:v', '3', sheet]);
      console.log(`contact sheet: ${sheet} (${cols}x${rows}, in route order)`);
    } catch (e) {
      console.log('contact sheet failed: ' + String(e.message).split('\n')[0]);
    }
  }
})();
