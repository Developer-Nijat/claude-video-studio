// Render an HTML banner to a seamless looping MP4 + poster JPG, or to still PNGs.
//   node tools/web-banner/render.cjs <banner.html> <out.mp4> [options]
//   node tools/web-banner/render.cjs <banner.html> <outDir> --still 0,2.5,6 [options]
// The page draws any moment on demand (window.seek), so every frame is exact. See README.md for the page contract.
// Never overwrites: an existing output gets _v2, _v3...
const fs = require('fs');
const path = require('path');
const {pathToFileURL} = require('url');
const {execFileSync} = require('child_process');
const {loadPlaywright, nextFree} = require('../web-recorder/recorder.cjs');

const DEFAULTS = {width: 1110, height: 138, scale: 2, fps: 30, crf: 20, workers: 4, query: '', still: ''};
const TEXT = new Set(['query', 'still']);

function parseArgs(argv) {
  const pos = [];
  const opt = {...DEFAULTS};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { pos.push(argv[i]); continue; }
    const key = argv[i].slice(2);
    if (!(key in DEFAULTS)) throw new Error(`unknown option --${key}`);
    const value = argv[++i];
    if (value === undefined) throw new Error(`--${key} needs a value`);
    opt[key] = TEXT.has(key) ? value : Number(value);
    if (!TEXT.has(key) && !(opt[key] > 0)) throw new Error(`--${key} must be a positive number`);
  }
  if (pos.length !== 2) throw new Error('usage: node render.cjs <banner.html> <out.mp4 | outDir> [--still t1,t2] [--width --height --scale --fps --crf --workers --query]');
  if (!Number.isInteger(opt.workers)) throw new Error('--workers must be a whole number');
  if (!fs.existsSync(pos[0])) throw new Error(`no such page: ${pos[0]}`);
  for (const side of ['width', 'height']) {
    const px = opt[side] * opt.scale;
    if (!opt.still && Math.abs(px / 2 - Math.round(px / 2)) > 1e-6) throw new Error(`${side} x scale = ${px}: H.264 needs an even whole number`);
  }
  return {html: pos[0], out: pos[1], ...opt};
}

async function openBanner(browser, o) {
  const page = await browser.newPage({viewport: {width: o.width, height: o.height}, deviceScaleFactor: o.scale});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const url = pathToFileURL(path.resolve(o.html));
  url.search = o.query;
  await page.goto(url.href);
  const duration = await page.evaluate(async () => {
    await window.ready;
    await document.fonts.ready;
    return typeof window.seek === 'function' ? window.DURATION : null;
  });
  if (errors.length) throw new Error(`page error: ${errors[0]}`);
  if (!(duration > 0 && Number.isFinite(duration))) throw new Error('the page must define window.seek(t) and window.DURATION (seconds)');
  const snap = async (t, file) => {
    await page.evaluate(s => new Promise(done => { window.seek(s); requestAnimationFrame(() => requestAnimationFrame(done)); }), t);
    await page.screenshot({path: file});
    if (errors.length) throw new Error(`page error at ${t}s: ${errors[0]}`);
  };
  return {duration, snap};
}

const ffmpeg = args => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n', ...args]);

// Biggest colour change (0..255) of any small block between two frames: a jumping caption counts as much as a full cut.
function blockDiff(a, b) {
  const blocks = f => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-vf', 'scale=96:-1:flags=area,format=rgb24', '-f', 'rawvideo', '-'], {maxBuffer: 1 << 26});
  const [x, y] = [blocks(a), blocks(b)];
  let max = 0;
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i] - y[i]));
  return max;
}

// The step last -> first should look like its neighbours; allow double their motion plus a little noise.
function seamReport(frame, total) {
  if (total < 3) return 'loop seam not checked (fewer than 3 frames)';
  const seam = blockDiff(frame(total - 1), frame(0));
  const usual = Math.max(blockDiff(frame(0), frame(1)), blockDiff(frame(total - 2), frame(total - 1)));
  const jump = seam > 2 * usual + 8;
  return `loop seam ${seam} (neighbouring steps ${usual})${jump ? ' WARNING: visible jump when the video restarts' : ' ok'}`;
}

// The video and its poster share one name: the first version that is free for both.
function freePair(out) {
  const base = path.resolve(out).replace(/\.mp4$/i, '');
  for (let v = 1; ; v++) {
    const pair = ['.mp4', '.jpg'].map(ext => `${base}${v > 1 ? `_v${v}` : ''}${ext}`);
    if (!pair.some(f => fs.existsSync(f))) return pair;
  }
}

// Draw all frames with several pages. The first error stops every worker before the caller cleans up.
async function drawFrames(browser, o, frame) {
  let next = 0;
  let total = Infinity;
  let error = null;
  const work = async () => {
    try {
      const {duration, snap} = await openBanner(browser, o);
      total = Math.round(duration * o.fps);
      if (total < 1) throw new Error(`DURATION ${duration}s is shorter than one frame at ${o.fps} fps`);
      while (!error && next < total) { const i = next++; await snap(i / o.fps, frame(i)); }
    } catch (e) {
      error = error || e;
    }
  };
  await Promise.all(Array.from({length: o.workers}, work));
  if (error) throw error;
  return total;
}

async function renderVideo(browser, o) {
  const outDir = path.dirname(path.resolve(o.out));
  fs.mkdirSync(outDir, {recursive: true});
  const tmp = fs.mkdtempSync(path.join(outDir, '.frames-')); // next to the output, removed below
  const frame = i => path.join(tmp, `f${String(i).padStart(5, '0')}.png`);
  try {
    const total = await drawFrames(browser, o, frame);
    const [mp4, jpg] = freePair(o.out);
    ffmpeg(['-framerate', String(o.fps), '-i', path.join(tmp, 'f%05d.png'),
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', String(o.crf), '-profile:v', 'high',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-an', '-movflags', '+faststart', mp4]);
    ffmpeg(['-i', frame(0), '-q:v', '2', jpg]);
    console.log(`${mp4}\n${jpg}\n${total} frames, ${(fs.statSync(mp4).size / 1e6).toFixed(2)} MB, ${seamReport(frame, total)}`);
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}

async function renderStills(browser, o) {
  const times = o.still.split(',').map(Number);
  if (times.some(t => !(t >= 0))) throw new Error('--still takes seconds, e.g. 0,2.5,6');
  fs.mkdirSync(o.out, {recursive: true});
  const {snap} = await openBanner(browser, o);
  for (const t of times) {
    const file = nextFree(path.join(path.resolve(o.out), `still_${t.toFixed(2)}s.png`));
    await snap(t, file);
    console.log(file);
  }
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!o.still && !/\.mp4$/i.test(o.out)) throw new Error('the output must end in .mp4 (or use --still with a folder)');
  const browser = await loadPlaywright().chromium.launch({args: ['--hide-scrollbars', '--force-color-profile=srgb']});
  try {
    await (o.still ? renderStills(browser, o) : renderVideo(browser, o));
  } finally {
    await browser.close();
  }
}

main().catch(e => { console.error(`FAIL ${e.message}`); process.exit(1); });
