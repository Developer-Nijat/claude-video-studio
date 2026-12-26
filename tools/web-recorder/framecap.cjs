// Frame-exact capture of canvas games and animations: the page is asked for one picture per video frame, so a slow
// computer still gives a perfectly smooth 60 fps clip. The page must define
//   window.capReady  : promise, resolved when everything is loaded
//   window.capStart(opts) -> {frames}     prepare the clip (may simulate ahead)
//   window.capFrame(i)    -> data URL      advance one frame and return a JPEG/PNG (null: take a page screenshot)
//   window.capAudio()     -> base64 WAV    optional, the sound of the clip
// A page without its own clock can use VIRTUAL_CLOCK: performance.now / requestAnimationFrame / CSS animations then
// move only when window.__tick(ms) is called. Never overwrites: an existing output gets _v2, _v3...
const fs = require('fs');
const path = require('path');
const {spawn, execFileSync} = require('child_process');
const {loadPlaywright} = require('./recorder.cjs');

const VIRTUAL_CLOCK = `(() => {
  let now = 1000, id = 0; const q = new Map(); const seen = new WeakSet();
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (q.set(++id, f), id);
  window.cancelAnimationFrame = (i) => q.delete(i);
  window.__tick = (ms) => {
    now += ms;
    const l = [...q.values()]; q.clear();
    for (const f of l) f(now);
    for (const a of document.getAnimations()) { try { if (!seen.has(a)) { a.pause(); seen.add(a); } a.currentTime = Number(a.currentTime || 0) + ms; const e = a.effect.getComputedTiming().endTime; if (Number.isFinite(e) && a.currentTime >= e) a.finish(); } catch (e) {} }
  };
})();`;

function nextFree(file) {
  const {dir, name, ext} = path.parse(file);
  let f = file;
  for (let v = 2; fs.existsSync(f); v++) f = path.join(dir, `${name}_v${v}${ext}`);
  return f;
}

/** Pipe pictures into an H.264 file with short GOPs (quick seeking in Remotion). */
function encoder(out, fps, type = 'mjpeg') {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'image2pipe', '-c:v', type, '-framerate', String(fps), '-i', '-',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '13', '-g', '15',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], {stdio: ['pipe', 'inherit', 'inherit']});
  const done = new Promise((res, rej) => p.on('close', (c) => (c ? rej(new Error('ffmpeg ' + c)) : res())));
  return {write: (b) => new Promise((r) => (p.stdin.write(b) ? r() : p.stdin.once('drain', r))), end: () => (p.stdin.end(), done)};
}

/** clip: {name, opts}; o: {url, outDir, width, height, fps} */
async function capture(browser, clip, o) {
  const page = await browser.newPage({viewport: {width: o.width, height: o.height}, deviceScaleFactor: o.scale ?? 1});
  if (o.virtualClock) await page.addInitScript(VIRTUAL_CLOCK);
  page.on('pageerror', (e) => console.error(clip.name, 'page error:', e.message));
  try {
    await page.goto(o.url);
    await page.evaluate(() => window.capReady);
    const {frames} = await page.evaluate((x) => window.capStart(x), clip.opts);
    const fps = o.fps ?? 60;
    const out = nextFree(path.join(o.outDir, clip.name + '.mp4'));
    const silent = nextFree(out.replace(/\.mp4$/, '.video.mp4'));
    const enc = encoder(silent, fps);
    for (let i = 0; i < frames; i++) {
      const url = await page.evaluate((n) => window.capFrame(n), i);
      await enc.write(url ? Buffer.from(url.slice(url.indexOf(',') + 1), 'base64') : await page.screenshot({type: 'jpeg', quality: 95}));
    }
    await enc.end();
    const wav = await page.evaluate(() => window.capAudio?.());
    if (wav) {
      const w = out.replace(/\.mp4$/, '.wav');
      fs.writeFileSync(w, Buffer.from(wav, 'base64'));
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n', '-i', silent, '-i', w, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out]);
      fs.rmSync(w);
      fs.rmSync(silent);
    } else fs.renameSync(silent, out);
    console.log(`${path.basename(out)}: ${frames} frames`);
    return out;
  } finally {
    await page.close();
  }
}

/** Several clips at a time, each in its own page. */
async function captureAll(clips, o) {
  const {chromium} = loadPlaywright();
  fs.mkdirSync(o.outDir, {recursive: true});
  const browser = await chromium.launch({args: ['--hide-scrollbars', '--font-render-hinting=none', '--disable-renderer-backgrounding', '--disable-background-timer-throttling']});
  const queue = [...clips];
  let failed = 0;
  try {
    await Promise.all(Array.from({length: o.jobs ?? 4}, async () => {
      for (let c; (c = queue.shift()); ) await capture(browser, c, {...o, ...c}).catch((e) => { failed++; console.error('FAIL', c.name, e.message); });
    }));
  } finally {
    await browser.close();
  }
  return failed;
}

module.exports = {captureAll, capture, encoder, nextFree, VIRTUAL_CLOCK};
