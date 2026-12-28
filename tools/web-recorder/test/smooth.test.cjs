// node --test tools/web-recorder/test/smooth.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const {execFile, execFileSync} = require('child_process');
const {record, click, wait} = require('../recorder.cjs');
const {SmoothClock} = require('../smooth.cjs');

const OUT = path.join(__dirname, '..', '..', '..', '.cache', `recorder-test-${process.pid}`);
let server;
let baseUrl;

test.before(async () => {
  const page = fs.readFileSync(path.join(__dirname, 'demo.html'));
  server = http.createServer((req, res) => {
    if (req.url === '/slow') setTimeout(() => res.end('ready'), 1500);
    else res.setHeader('Content-Type', 'text/html').end(page);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => {
  server.close();
  fs.rmSync(OUT, {recursive: true, force: true});
});

/** x of the red box (0..1) in every frame, read from the pixel row through its middle. */
function boxTrack(file) {
  const w = 720, h = 406, row = Math.round((40 / 810) * h) * w * 3, frame = w * h * 3;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], {maxBuffer: 1 << 30});
  const xs = [];
  for (let f = 0; f < raw.length; f += frame) {
    let sum = 0, mass = 0;
    for (let i = 0; i < w; i++) {
      const red = Math.max(0, raw[f + row + i * 3] - raw[f + row + i * 3 + 1] - 40);
      sum += i * red;
      mass += red;
    }
    xs.push(sum / mass / w);
  }
  return xs;
}

test('page time moves one even step per frame; waiting for the network is not in the clip', async () => {
  const seen = {};
  const out = await record({
    name: 'demo', outDir: OUT, baseUrl, start: '/', pre: 200, smooth: true, fps: 60,
    scenario: async (p) => {
      const before = +(await p.textContent('#ticks'));
      await wait(p, 1000);
      seen.ticks = +(await p.textContent('#ticks')) - before;
      await click(p, '#go', 300);
      await wait(p, 1100);
      const frames = p.__clock.frames;
      await p.click('#load');
      await p.waitForFunction(() => data.textContent === 'ready');
      seen.framesWhileLoading = p.__clock.frames - frames;
      await wait(p, 200);
    },
  });
  assert.ok(Math.abs(seen.ticks - 10) <= 1, `100 ms timer ticked ${seen.ticks} times in 1 s of video`);
  assert.strictEqual(seen.framesWhileLoading, 0);

  const size = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out]).toString().trim();
  assert.match(size, /^2160,121[46]$/, `the desktop preset is recorded in device pixels, not ${size}`);

  const xs = boxTrack(out);
  const steps = xs.slice(1).map((x, i) => x - xs[i]).filter((d) => d > 0.0005);
  const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
  assert.ok(steps.length >= 57 && steps.length <= 62, `the 1 s move took ${steps.length} frames`);
  assert.ok(steps.slice(1, -1).every((d) => Math.abs(d - mean) < mean * 0.35), 'every frame moves the box equally far');

  const log = JSON.parse(fs.readFileSync(out.replace(/\.mp4$/, '.events.json'), 'utf8'));
  const press = log.events.find((e) => e.type === 'click');
  const moved = xs.findIndex((x) => x > xs[0] + 0.0005) / 60;
  assert.ok(Math.abs(press.t - moved) < 0.15, `click at ${press.t}s, the box starts at ${moved}s`);
});

test('slow pictures do not make the page run ahead', async () => {
  let moved = 0;
  const page = {clock: {pauseAt: async () => {}, runFor: async (ms) => { moved += ms; }}, evaluate: async () => {}, waitForTimeout: async () => {}};
  const cdp = {send: async () => { await new Promise((r) => setTimeout(r, 400)); return {data: ''}; }};
  const clock = Object.create(SmoothClock.prototype, Object.getOwnPropertyDescriptors({page, cdp, fps: 20, frames: 0, owed: 0, busy: 0, pumping: false,
    last: Date.now(), queue: Promise.resolve(), closed: false, shot: {}, encoder: {write: async () => {}, end: async () => {}}}));
  await clock.start();
  await clock.spend(200);
  await clock.stop();
  assert.strictEqual(clock.frames, 4);
  assert.strictEqual(moved, 200);
});

test('layers: whole cards are found, nested boxes stay inside them', async () => {
  const scenes = path.join(OUT, 'scenes.cjs');
  fs.mkdirSync(OUT, {recursive: true});
  fs.writeFileSync(scenes, `module.exports = {baseUrl: ${JSON.stringify(baseUrl)}, scenes: {demo: {start: '/', pre: 100}}};`);
  await new Promise((res, rej) => execFile(process.execPath, [path.join(__dirname, '..', 'layers.cjs'), scenes, OUT, 'demo'], (e, _out, err) => (e ? rej(new Error(err)) : res())));
  const {file, layers} = JSON.parse(fs.readFileSync(path.join(OUT, 'demo.layers.json'), 'utf8'));
  assert.ok(fs.existsSync(path.join(OUT, file)));
  assert.deepStrictEqual(layers.map((l) => l.label), ['Calls today', 'Operators', 'Status']);
  for (const {rect: [x, y, w, h]} of layers) assert.ok(x >= 0 && y >= 0 && x + w <= 1 && y + h <= 1);
});
