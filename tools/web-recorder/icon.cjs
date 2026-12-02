// Render an app icon PNG for endcards: a rounded gradient tile with a white line icon.
//   node tools/web-recorder/icon.cjs <out.png> [--svg "<svg children>"] [--from #235BC8] [--to #7C3AED] [--size 512]
// --svg takes the inner markup of a 24x24 stroke icon (e.g. copied from lucide.dev: the <path>,
// <circle> ... elements). Default: lucide "compass".
const path = require('path');
const {loadPlaywright} = require('./recorder.cjs');

const args = process.argv.slice(2);
const out = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i > 0 ? args[i + 1] : d; };
if (!out || out.startsWith('--')) {
  console.error('usage: node icon.cjs <out.png> [--svg "<svg children>"] [--from #hex] [--to #hex] [--size 512]');
  process.exit(2);
}
const svg = opt('svg', '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/>');
const from = opt('from', '#235BC8'), to = opt('to', '#7C3AED');
const size = Number(opt('size', 512));

(async () => {
  const {chromium} = loadPlaywright();
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport: {width: size, height: size}})).newPage();
  await p.setContent(`<html><body style="margin:0;background:transparent">
    <div style="width:${size}px;height:${size}px;border-radius:${size * 0.23}px;background:linear-gradient(135deg,${from},${to});display:flex;align-items:center;justify-content:center">
    <svg width="${size * 0.58}" height="${size * 0.58}" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>
    </div></body></html>`);
  await p.screenshot({path: path.resolve(out), omitBackground: true});
  await b.close();
  console.log('icon -> ' + path.resolve(out));
})();
