// Page picture + the places of its cards, for the `cnLayers` scene (the UI comes apart in 3D).
//   node tools/web-recorder/layers.cjs <scenes.cjs> <outDir> <sceneName> [--select ".card, table"] [--max 8] [--scale 2.5]
// Opens the scene's start page (login, preset and `pre` as in run.cjs; the scenario is not played), writes
// <scene>.png and <scene>.layers.json: {"file", "layers": [{"rect": [x, y, w, h], "label"}]} with 0..1 places.
// Without --select the cards are found by their look: a border, shadow or own background, and a sensible size.
const fs = require('fs');
const path = require('path');
const {loadPlaywright, PRESETS, settle, nextFree} = require('./recorder.cjs');

/** Runs in the page. */
function findCards({select, max}) {
  const W = innerWidth, H = innerHeight;
  const clear = (c) => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c);
  const looksLikeCard = (el) => {
    const s = getComputedStyle(el);
    if (s.position === 'fixed' || s.visibility === 'hidden' || +s.opacity < 0.5) return false;
    const border = parseFloat(s.borderTopWidth) > 0 && !clear(s.borderTopColor) && s.borderTopStyle !== 'none';
    const parent = el.parentElement ? getComputedStyle(el.parentElement).backgroundColor : '';
    const own = !clear(s.backgroundColor) && s.backgroundColor !== parent;
    return parseFloat(s.borderTopLeftRadius) >= 4 && (border || own || s.boxShadow !== 'none');
  };
  const found = [];
  for (const el of document.querySelectorAll(select || 'body *')) {
    if (!select && !looksLikeCard(el)) continue;
    const b = el.getBoundingClientRect();
    if (b.left < 0 || b.top < 0 || b.right > W + 1 || b.bottom > H + 1) continue; // only whole cards lift off
    const share = (b.width * b.height) / (W * H);
    if (!select && (share < 0.006 || share > 0.42 || b.width < 60 || b.height < 34)) continue;
    found.push({el, share, x: b.left / W, y: b.top / H, w: b.width / W, h: b.height / H, label: (el.innerText || '').trim().split('\n')[0].slice(0, 40)});
  }
  // outermost card wins; a card inside another one would tear the picture
  const top = found.filter((a) => !found.some((b) => b !== a && b.el.contains(a.el)));
  top.sort((a, b) => b.share - a.share);
  return top.slice(0, max).sort((a, b) => a.y - b.y || a.x - b.x)
    .map((c) => ({rect: [c.x, c.y, c.w, c.h].map((v) => +v.toFixed(5)), label: c.label}));
}

const option = (args, name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};

(async () => {
  const args = process.argv.slice(2);
  const select = option(args, '--select', '');
  const max = +option(args, '--max', 8);
  const scale = +option(args, '--scale', 2.5);
  const [file, outDir, name] = args;
  if (!file || !outDir || !name) {
    console.error('usage: node layers.cjs <scenes.cjs> <outDir> <sceneName> [--select css] [--max 8] [--scale 2.5]');
    process.exit(2);
  }
  const cfg = require(path.resolve(file));
  const s = cfg.scenes[name];
  if (!s) throw new Error(`unknown scene '${name}'`);
  const baseUrl = s.baseUrl || cfg.baseUrl;
  const login = s.login === false ? null : s.login || cfg.login;
  const browser = await loadPlaywright().chromium.launch({args: ['--hide-scrollbars', '--font-render-hinting=none']});
  try {
    const preset = PRESETS[s.preset || cfg.preset || 'desktop'];
    const ctx = await browser.newContext({...preset, deviceScaleFactor: scale, ...(s.context || cfg.context || {}), colorScheme: s.colorScheme || cfg.colorScheme || 'light', locale: s.locale || cfg.locale || 'az-AZ', timezoneId: s.timezoneId || cfg.timezoneId || 'Asia/Baku'});
    const page = await ctx.newPage();
    page.setDefaultTimeout(s.timeout || 25000);
    if (login) await login(page, baseUrl);
    await page.goto(baseUrl + (s.start || '/'), {waitUntil: 'load', timeout: 180000});
    await settle(page, 8000);
    await page.waitForTimeout(s.pre ?? 1500);
    await page.addStyleTag({content: 'nextjs-portal,[data-nextjs-toast],vite-error-overlay{display:none!important}'});
    fs.mkdirSync(outDir, {recursive: true});
    const png = nextFree(path.join(path.resolve(outDir), `${name}.png`));
    await page.screenshot({path: png});
    const layers = await page.evaluate(findCards, {select, max});
    if (!layers.length) throw new Error('no cards found: name them with --select');
    const json = png.replace(/\.png$/, '.layers.json');
    fs.writeFileSync(json, JSON.stringify({file: path.basename(png), layers}, null, 1));
    console.log(`${png}\n${json}`);
    layers.forEach((l, i) => console.log(`  ${i + 1}. ${l.rect.map((v) => v.toFixed(3)).join(' ')}  ${l.label}`));
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error('FAIL', String(e.message).split('\n')[0]); process.exit(1); });
