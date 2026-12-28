// Before / after sheet for a client or a reviewer.
//   node tools/web-banner/compare.cjs <sheet.json> <out.png>
// sheet.json (paths relative to the file):
//   {"title": "...", "width": 1110, "lang": "en",
//    "groups": [{"label": "Before", "tone": "old", "images": ["old1.png"]}, {"label": "After", "images": ["new1.png", "new2.png"]}],
//    "points": ["what changed", "..."]}
const fs = require('fs');
const path = require('path');
const {loadPlaywright, nextFree} = require('../web-recorder/recorder.cjs');

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

// PNG frames from FFmpeg may carry colour tags that make the browser repaint them. Drop the tags so that
// "before" and "after" are shown with the pixels they really have.
function dataUri(file) {
  const raw = fs.readFileSync(file);
  if (/\.jpe?g$/i.test(file)) return `data:image/jpeg;base64,${raw.toString('base64')}`;
  if (raw.readUInt32BE(0) !== 0x89504e47) throw new Error(`not a PNG or JPG: ${file}`);
  const parts = [raw.subarray(0, 8)];
  for (let i = 8; i < raw.length;) {
    const size = raw.readUInt32BE(i) + 12;
    if (!['cICP', 'cHRM', 'gAMA', 'iCCP', 'sRGB'].includes(raw.toString('latin1', i + 4, i + 8))) parts.push(raw.subarray(i, i + size));
    i += size;
  }
  return `data:image/png;base64,${Buffer.concat(parts).toString('base64')}`;
}

function html(cfg, dir) {
  const {width} = cfg;
  const groups = cfg.groups.map(g => `<h2 class="${g.tone === 'old' ? 'old' : 'new'}">${esc(g.label)}</h2>` +
    g.images.map(f => `<img src="${dataUri(path.resolve(dir, f))}">`).join('')).join('');
  const points = (cfg.points || []).length ? `<ul>${cfg.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : '';
  return `<!DOCTYPE html><html lang="${esc(cfg.lang || 'en')}"><meta charset="utf-8"><style>
*{margin:0;box-sizing:border-box}body{width:${width + 80}px;background:#f3f6f8;font:600 17px/1.35 "Segoe UI",Arial,sans-serif;color:#17364a;padding:34px 40px 36px}
h1{font-size:29px;line-height:1.2}h2{display:flex;align-items:center;gap:12px;font-size:19px;margin:26px 0 12px}h2:after{content:"";flex:1;height:1px;background:#c9d5dd}
.old{color:#5f7480}.new{color:#0a7a5c}img{display:block;width:${width}px;border-radius:6px;margin-bottom:12px;box-shadow:0 1px 5px rgba(10,40,60,.18)}
ul{list-style:none;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:9px 34px;margin-top:22px}li{padding-left:18px;position:relative}
li:before{content:"";position:absolute;left:0;top:8px;width:8px;height:8px;border-radius:50%;background:#0a9a72}</style><h1>${esc(cfg.title)}</h1>${groups}${points}</html>`;
}

async function main() {
  const [file, out] = process.argv.slice(2);
  if (!file || !out) throw new Error('usage: node compare.cjs <sheet.json> <out.png>');
  if (!/\.(png|jpe?g)$/i.test(out)) throw new Error('the output must end in .png or .jpg');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const cfg = {...raw, width: Number(raw.width || 1110)};
  if (!(cfg.width > 0)) throw new Error('"width" must be a positive number');
  if (!cfg.title || !Array.isArray(cfg.groups) || cfg.groups.some(g => !g.label || !Array.isArray(g.images))) throw new Error('sheet.json needs "title" and "groups" [{label, images[]}]');
  const page = html(cfg, path.dirname(path.resolve(file)));
  const browser = await loadPlaywright().chromium.launch();
  try {
    const p = await browser.newPage({viewport: {width: cfg.width + 80, height: 100}, deviceScaleFactor: 2});
    await p.setContent(page, {waitUntil: 'load'});
    const target = nextFree(path.resolve(out));
    fs.mkdirSync(path.dirname(target), {recursive: true});
    await p.screenshot({path: target, fullPage: true});
    console.log(target);
  } finally {
    await browser.close();
  }
}

main().catch(e => { console.error(`FAIL ${e.message}`); process.exit(1); });
