// Browser helpers for banner pages: <script src=".../tools/web-banner/kit.js"></script>, then window.Kit.
// Everything is a pure function of time, so a frame looks the same whenever it is drawn.
(() => {
  const TAU = Math.PI * 2;
  const clamp = x => Math.min(1, Math.max(0, x));
  const smooth = x => { const c = clamp(x); return c * c * (3 - 2 * c); };
  const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);

  // Slides on a loop. `cuts[i]` = second when slide i starts to give way to slide i+1 (the last one returns to slide 0).
  // Put the last cut at least one transition before `duration`: the loop then restarts on a finished slide 0.
  const slides = (duration, cuts, transition) => {
    const ends = [...cuts.slice(1), duration];
    if (!cuts.length || !(cuts[0] >= 0) || cuts.some((c, i) => c + transition > ends[i] + 1e-9)) {
      throw new Error('cuts must rise, leave room for each transition, and the last one must end before the loop restarts');
    }
    return time => {
      const t = ((time % duration) + duration) % duration;
      const n = cuts.filter(c => t >= c).length;
      const start = n ? cuts[n - 1] : cuts[cuts.length - 1] - duration;
      const current = n % cuts.length;
      return {t, current, previous: (current + cuts.length - 1) % cuts.length, age: t - start, progress: clamp((t - start) / transition)};
    };
  };

  // Soft slanted edge for CSS mask-image. `x` = where it crosses the middle of a W x H layer,
  // slant = horizontal shift per pixel of height; keepRight: what stays visible.
  const slantMask = (W, H, x, {slant = 0.45, soft = 40, keepRight = false} = {}) => {
    const a = Math.atan(slant);
    const len = W * Math.cos(a) + H * Math.abs(Math.sin(a));
    const at = (x - W / 2) * Math.cos(a) + len / 2;
    const pc = v => `${((v / len) * 100).toFixed(2)}%`;
    const deg = 90 - (a * 180) / Math.PI;
    return keepRight
      ? `linear-gradient(${deg}deg,transparent ${pc(at)},#000 ${pc(at + soft)})`
      : `linear-gradient(${deg}deg,#000 ${pc(at - soft)},transparent ${pc(at)})`;
  };

  // Light beam crossing a banner. The old layer is wiped under the beam, the new one follows with a gap,
  // so two texts never overlap. Pass the same layer lists every frame.
  const beamWipe = (ctx, W, H, progress, {outgoing = [], incoming = [], slant = 0.45, color = '255,244,218', gap = 90} = {}) => {
    const lean = (Math.abs(slant) * H) / 2;                 // the slanted edge must clear both corners
    const from = -(130 + lean);
    const x = from + smooth(progress) * (W + gap + 140 + lean - from);
    const set = (els, mask) => els.forEach(el => { el.style.visibility = 'visible'; el.style.maskImage = mask; });
    set(outgoing, slantMask(W, H, x - 4, {slant, soft: 30, keepRight: true}));
    set(incoming, slantMask(W, H, x - gap, {slant, soft: 90}));
    const k = Math.sin(Math.PI * clamp(progress)) * 0.9;
    const g = ctx.createLinearGradient(x - 110, 0, x + 60, 0);
    [[0, 0], [0.45, 0.16], [0.64, 0.62], [0.72, 0.3], [1, 0]].forEach(([p, a]) => g.addColorStop(p, `rgba(${color},${a * k})`));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.transform(1, 0, slant, 1, (-H / 2) * slant, 0);
    ctx.fillStyle = g;
    ctx.fillRect(x - 110, 0, 170, H);
    ctx.restore();
  };

  // A family of thin lines between two cubic curves ([x0,y0, x1,y1, x2,y2, x3,y3]). `phase` 0..1 is one full loop.
  const waveLines = (ctx, from, to, phase, {count = 14, amplitude = 5, alpha = 0.5, shift = 0} = {}) => {
    for (let i = 0; i < count; i++) {
      const k = count > 1 ? i / (count - 1) : 0;
      const o = amplitude * Math.sin(TAU * phase + shift + k * 2.4);
      const p = from.map((v, j) => v + (to[j] - v) * k + (j === 3 || j === 5 ? o : o * 0.25));
      ctx.globalAlpha = alpha * (0.45 + 0.55 * Math.sin(Math.PI * (0.12 + 0.76 * k)));
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  // Next picture opens as a growing circle from (x, y). `before` / `after` draw the two pictures.
  const circleReveal = (ctx, x, y, radius, progress, before, after) => {
    if (progress >= 1) { after(); return; }
    before();
    const r = smooth(progress) * radius;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.clip();
    after();
    ctx.restore();
  };

  // Text lines leave upwards, the next ones rise. `spans` = one element per line.
  const riseLines = (spans, state, seconds) => spans.forEach((el, i) => {
    const p = state === 'in' ? easeOut((seconds - 0.24 - 0.06 * i) / 0.5) : 1 - smooth(seconds / 0.24);
    const y = state === 'in' ? 20 * (1 - p) : -14 * (1 - p);
    el.style.visibility = state === 'off' || p <= 0 ? 'hidden' : 'visible';
    el.style.opacity = p;
    el.style.transform = `translateY(${y}px)`;
  });

  window.Kit = {TAU, clamp, smooth, easeOut, slides, slantMask, beamWipe, waveLines, circleReveal, riseLines};
})();
