// Web app screen recorder for promo videos.
// Records a scripted browser session with the Chrome DevTools screencast (sharp JPEG frames at the
// device pixel ratio), draws a smooth fake cursor with click ripples, and encodes a constant 30 fps
// H.264 MP4 that `studio import` and the Remotion `device` scene (frame: "browser" or phone) accept.
//
// Used by run.cjs; see README.md. Never overwrites: an existing output gets _v2, _v3...
const fs = require('fs');
const os = require('os');
const path = require('path');
const {execFileSync} = require('child_process');

function loadPlaywright() {
  const tries = [() => require('playwright'), () => require('@playwright/test')];
  if (process.env.PLAYWRIGHT_FROM) {
    const {createRequire} = require('module');
    const r = createRequire(path.join(path.resolve(process.env.PLAYWRIGHT_FROM), 'package.json'));
    tries.unshift(() => r('playwright'), () => r('@playwright/test'));
  }
  for (const t of tries) {
    try { return t(); } catch (e) { /* next */ }
  }
  throw new Error('Playwright not found: run `npm install` in tools/web-recorder, or set PLAYWRIGHT_FROM=<a project that has it>');
}

const PRESETS = {
  // 1440x810 CSS px at 1.5x -> 2160x1215 frames (encoded 2160x1216): crisp text after camera zooms.
  desktop: {viewport: {width: 1440, height: 810}, deviceScaleFactor: 1.5},
  // iPhone-sized PWA / mobile web: 390x844 at 3x -> 1170x2532 (aspect 0.462 for the phone frame).
  // 1920x1080 at 2x -> true 3840x2160 for 4K films and strong camera zooms (use with smooth: true).
  desktop4k: {viewport: {width: 1920, height: 1080}, deviceScaleFactor: 2},
  mobile: {viewport: {width: 390, height: 844}, deviceScaleFactor: 3, isMobile: true, hasTouch: false},
};

// Injected into every page: hides dev overlays and scrollbars, draws the cursor and click ripples.
// The cursor position survives client and full navigations via sessionStorage.
const CURSOR = `
(() => {
  const css = 'nextjs-portal,[data-nextjs-toast],#__next-build-watcher,vite-error-overlay{display:none!important}' +
    '::-webkit-scrollbar{width:0;height:0}' +
    '#__cur{position:fixed;z-index:2147483647;pointer-events:none;width:26px;height:26px;left:0;top:0}' +
    '#__rip{position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(59,130,246,.35);transform:scale(0);opacity:0}';
  const add = () => {
    if (document.getElementById('__cur') || !document.body) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const c = document.createElement('div'); c.id = '__cur';
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('width', '26'); svg.setAttribute('height', '26'); svg.setAttribute('viewBox', '0 0 26 26');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M3 2 L3 21 L8 16.5 L11.5 24 L14.6 22.6 L11.2 15.3 L18 15.3 Z');
    p.setAttribute('fill', '#111827'); p.setAttribute('stroke', 'white'); p.setAttribute('stroke-width', '1.6'); p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p); c.appendChild(svg); document.body.appendChild(c);
    const r = document.createElement('div'); r.id = '__rip'; document.body.appendChild(r);
    let s = {}; try { s = JSON.parse(sessionStorage.getItem('__cp') || '{}'); } catch (e) {}
    c.style.transform = 'translate(' + (s.x == null ? 700 : s.x) + 'px,' + (s.y == null ? 450 : s.y) + 'px)';
    if (s.hidden) c.style.display = 'none';
  };
  document.addEventListener('DOMContentLoaded', add);
  if (document.readyState !== 'loading') add();
  window.addEventListener('mousemove', e => {
    const c = document.getElementById('__cur'); if (!c) return;
    c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
    try { const o = JSON.parse(sessionStorage.getItem('__cp') || '{}'); sessionStorage.setItem('__cp', JSON.stringify({x: e.clientX, y: e.clientY, hidden: o.hidden})); } catch (er) {}
  }, true);
  window.addEventListener('mousedown', e => {
    const r = document.getElementById('__rip'); if (!r) return;
    r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
    r.animate([{transform: 'scale(0.2)', opacity: 1}, {transform: 'scale(1.4)', opacity: 0}], {duration: 450, easing: 'ease-out'});
  }, true);
})();`;

// ---- helpers for scenario scripts -------------------------------------------------------------

const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Smooth eased mouse move to (x, y) in CSS px. */
async function move(page, x, y, ms = 700) {
  const s = page.__m || {x: 700, y: 450};
  const n = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= n; i++) {
    const e = easeInOut(i / n);
    await page.mouse.move(s.x + (x - s.x) * e, s.y + (y - s.y) * e);
    await page.waitForTimeout(ms / n);
  }
  page.__m = {x, y};
}

/** Move the cursor onto an element (CSS selector string or Playwright locator); dx/dy = point inside it (0..1). */
async function to(page, loc, ms = 700, dx = 0.5, dy = 0.5) {
  const l = typeof loc === 'string' ? page.locator(loc).first() : loc.first();
  const b = await l.boundingBox();
  if (!b) throw new Error('element not visible: ' + loc);
  await move(page, b.x + b.width * dx, b.y + b.height * dy, ms);
}

// Interaction log written next to the MP4 as <name>.events.json (used by `studio autozoom` and the
// "autoCam" / "autozoom" options to zoom the camera onto clicks and marked elements).
function logEvent(page, ev) {
  if (page.__events) page.__events.push({at: page.__clock ? page.__clock.time : Date.now() / 1000, ...ev});
}

/** Move onto an element, then press (the ripple shows the click). */
async function click(page, loc, ms = 700, dx = 0.5, dy = 0.5) {
  await to(page, loc, ms, dx, dy);
  await page.waitForTimeout(150);
  logEvent(page, {type: 'click', x: page.__m.x, y: page.__m.y});
  await page.mouse.down(); await page.waitForTimeout(70); await page.mouse.up();
}

/** Ask the camera to frame an element for `ms` (no cursor move): a highlight for important UI. */
async function mark(page, loc, ms = 1800, label = '') {
  const l = typeof loc === 'string' ? page.locator(loc).first() : loc.first();
  const b = await l.boundingBox();
  if (!b) throw new Error('element not visible: ' + loc);
  logEvent(page, {type: 'focus', x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, dur: ms / 1000, label});
  await page.waitForTimeout(ms);
}

/** Mouse-wheel scroll of dy CSS px spread over ms (scrolls whatever is under the cursor). */
async function wheel(page, dy, ms = 900) {
  logEvent(page, {type: 'scroll', x: (page.__m || {}).x, y: (page.__m || {}).y, dy, dur: ms / 1000});
  const n = Math.max(6, Math.round(ms / 16));
  for (let i = 0; i < n; i++) { await page.mouse.wheel(0, dy / n); await page.waitForTimeout(ms / n); }
}

/** Eased window scroll to an absolute y (use on mobile pages, where the wheel may not scroll). */
function smoothScroll(page, y, ms = 1500) {
  return page.evaluate(([to, ms]) => new Promise(res => {
    const s = scrollY, t0 = performance.now();
    const f = now => {
      const t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      scrollTo(0, s + (to - s) * e);
      t < 1 ? requestAnimationFrame(f) : res();
    };
    requestAnimationFrame(f);
  }), [y, ms]);
}

/** Document y of the first leaf element whose text is exactly `text` (for smoothScroll targets). */
function yOfText(page, text) {
  return page.evaluate(t => {
    const el = [...document.querySelectorAll('body *')].find(e => e.childElementCount === 0 && e.textContent.trim() === t);
    return el ? el.getBoundingClientRect().top + scrollY : 0;
  }, text);
}

/** Wait for client navigation / data to settle without hanging on pages that poll. */
async function settle(page, ms = 6000) {
  await page.waitForLoadState('networkidle', {timeout: ms}).catch(() => {});
}

const wait = (page, ms) => page.waitForTimeout(ms);

// ---- recording ------------------------------------------------------------------------------

function nextFree(file) {
  if (!fs.existsSync(file)) return file;
  const {dir, name, ext} = path.parse(file);
  for (let v = 2; ; v++) {
    const f = path.join(dir, `${name}_v${v}${ext}`);
    if (!fs.existsSync(f)) return f;
  }
}

/** The interaction log next to the MP4: times on the video timeline, places as fractions of the frame. */
function writeEvents(page, out, {W, H, viewport, start, duration}) {
  const vw = viewport.width, vh = viewport.height;
  const events = (page.__events || []).map(e => {
    const o = {...e, t: +(e.at - start).toFixed(3), x: +(e.x / vw).toFixed(4), y: +(e.y / vh).toFixed(4)};
    if (e.w) { o.w = +(e.w / vw).toFixed(4); o.h = +(e.h / vh).toFixed(4); }
    delete o.at;
    return o;
  }).filter(e => e.t >= 0);
  fs.writeFileSync(out.replace(/\.mp4$/, '.events.json'), JSON.stringify(
    {video: path.basename(out), width: W + (W % 2), height: H + (H % 2), duration: +duration.toFixed(3), events}, null, 1));
}

/** Frame-exact version of the recording: see smooth.cjs. */
async function recordSmooth(page, ctx, o, W, H, viewport) {
  const {SmoothClock} = require('./smooth.cjs');
  const fps = o.fps || 60;
  fs.mkdirSync(o.outDir, {recursive: true});
  const out = nextFree(path.join(o.outDir, o.name + '.mp4'));
  const clock = new SmoothClock(page, await ctx.newCDPSession(page), out, fps, {...viewport, scale: W / viewport.width});
  try {
    await clock.start();
    page.__events = [];
    await page.waitForTimeout(600);
    await o.scenario(page);
    await page.waitForTimeout(800);
  } finally {
    await clock.stop();
  }
  writeEvents(page, out, {W, H, viewport, start: 0, duration: clock.time});
  console.log(`${o.name}: ${clock.frames} frames, ${clock.time.toFixed(1)}s at ${fps} fps, ${W + (W % 2)}x${H + (H % 2)} -> ${out}`);
  return out;
}

/**
 * Record one scene.
 * @param {object} o
 *   name      output base name (<outDir>/<name>.mp4)
 *   outDir    where the MP4 goes (e.g. projects/<p>/intermediates/recordings)
 *   baseUrl   app origin, e.g. http://localhost:3000
 *   start     path opened before recording starts
 *   scenario  async (page) => {...} scripted actions while recording
 *   preset    'desktop' | 'mobile' (or pass `context` with Playwright context options)
 *   login     optional async (page) => {...} run before `start` (not recorded)
 *   pre       ms to let the start page settle before recording (default 1500)
 *   smooth    true: frame-exact 60 fps (smooth.cjs) instead of the real-time 30 fps screencast; fps changes the rate
 *   colorScheme 'light' | 'dark' (default light), locale, timezoneId
 */
async function record(o) {
  const {chromium} = loadPlaywright();
  const preset = PRESETS[o.preset || 'desktop'];
  const ctxOpts = {...preset, ...(o.context || {}), colorScheme: o.colorScheme || 'light', locale: o.locale || 'az-AZ', timezoneId: o.timezoneId || 'Asia/Baku'};
  const mobile = !!ctxOpts.isMobile;
  const W = Math.round(ctxOpts.viewport.width * ctxOpts.deviceScaleFactor);
  const H = Math.round(ctxOpts.viewport.height * ctxOpts.deviceScaleFactor);

  const browser = await chromium.launch({args: ['--hide-scrollbars', '--font-render-hinting=none']});
  try {
    const ctx = await browser.newContext(ctxOpts);
    await ctx.addInitScript(CURSOR);
    const page = await ctx.newPage();
    if (o.smooth) await page.clock.install();
    page.setDefaultTimeout(o.timeout || 25000);
    if (o.login) await o.login(page, o.baseUrl);
    if (mobile) await page.addInitScript(() => { try { sessionStorage.setItem('__cp', JSON.stringify({hidden: true})); } catch (e) {} });
    await page.goto(o.baseUrl + (o.start || '/'), {waitUntil: 'load', timeout: 180000});
    await settle(page, 8000);
    await page.waitForTimeout(o.pre ?? 1500);
    page.__m = {x: 700, y: 450};
    if (!mobile) await page.mouse.move(700, 450);

    if (o.smooth) return await recordSmooth(page, ctx, o, W, H, ctxOpts.viewport);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `webrec-${o.name}-`));
    const cdp = await ctx.newCDPSession(page);
    const frames = [];
    cdp.on('Page.screencastFrame', f => {
      const file = path.join(tmp, String(frames.length).padStart(5, '0') + '.jpg');
      fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
      frames.push({file, ts: f.metadata.timestamp});
      cdp.send('Page.screencastFrameAck', {sessionId: f.sessionId}).catch(() => {});
    });
    page.__events = [];
    await cdp.send('Page.startScreencast', {format: 'jpeg', quality: 93, maxWidth: W, maxHeight: H, everyNthFrame: 1});
    await page.waitForTimeout(600);
    await o.scenario(page);
    await page.waitForTimeout(800);
    const t1 = Date.now() / 1000;
    await cdp.send('Page.stopScreencast');
    await browser.close();
    if (!frames.length) throw new Error('no frames captured');

    // Screencast frames arrive only when the page changes (VFR): hold each until the next one.
    let list = '';
    for (let i = 0; i < frames.length; i++) {
      const d = (i + 1 < frames.length ? frames[i + 1].ts : t1) - frames[i].ts;
      list += `file '${frames[i].file.replace(/\\/g, '/')}'\nduration ${Math.max(0.001, d).toFixed(4)}\n`;
    }
    list += `file '${frames[frames.length - 1].file.replace(/\\/g, '/')}'\n`;
    const listFile = path.join(tmp, 'frames.txt');
    fs.writeFileSync(listFile, list);
    fs.mkdirSync(o.outDir, {recursive: true});
    const out = nextFree(path.join(o.outDir, o.name + '.mp4'));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'concat', '-safe', '0', '-i', listFile,
      '-vf', `fps=30,scale=${W + (W % 2)}:${H + (H % 2)}:flags=lanczos,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-movflags', '+faststart', out]);
    fs.rmSync(tmp, {recursive: true, force: true});
    writeEvents(page, out, {W, H, viewport: ctxOpts.viewport, start: frames[0].ts, duration: t1 - frames[0].ts});
    const secs = (t1 - frames[0].ts).toFixed(1);
    console.log(`${o.name}: ${frames.length} frames, ${secs}s, ${W + (W % 2)}x${H + (H % 2)} -> ${out}`);
    return out;
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = {nextFree, record, move, to, click, mark, wheel, smoothScroll, yOfText, settle, wait, PRESETS, loadPlaywright};
