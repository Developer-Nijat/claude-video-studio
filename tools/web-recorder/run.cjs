// Record the scenes of a scenes file.
//   node tools/web-recorder/run.cjs <scenes.cjs> <outDir> [sceneName ...]
// With no scene names, every scene is recorded. See README.md for the scenes file format.
const path = require('path');
const {record} = require('./recorder.cjs');

(async () => {
  const [file, outDir, ...names] = process.argv.slice(2);
  if (!file || !outDir) {
    console.error('usage: node run.cjs <scenes.cjs> <outDir> [sceneName ...]');
    process.exit(2);
  }
  const cfg = require(path.resolve(file));
  const all = Object.keys(cfg.scenes);
  const todo = names.length ? names : all;
  let failed = 0;
  for (const n of todo) {
    const s = cfg.scenes[n];
    if (!s) { console.error(`unknown scene '${n}' (have: ${all.join(', ')})`); failed++; continue; }
    try {
      await record({
        name: n, outDir: path.resolve(outDir),
        baseUrl: s.baseUrl || cfg.baseUrl,
        login: s.login === false ? null : (s.login || cfg.login),
        preset: s.preset || cfg.preset || 'desktop',
        colorScheme: s.colorScheme || cfg.colorScheme,
        locale: s.locale || cfg.locale, timezoneId: s.timezoneId || cfg.timezoneId,
        context: s.context || cfg.context,
        smooth: s.smooth ?? cfg.smooth, fps: s.fps || cfg.fps,
        start: s.start, pre: s.pre, timeout: s.timeout, scenario: s.scenario,
      });
    } catch (e) {
      failed++;
      console.error(`FAIL ${n}: ${String(e.message).split('\n')[0]}`);
    }
  }
  process.exit(failed ? 1 : 0);
})();
