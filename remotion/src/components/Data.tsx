// Data films: a ranking race through time, line charts that draw themselves with called-out points, and maps
// whose areas fill with their values. Numbers come from the composition or from an Excel / CSV file
// (compose.py reads it into the same fields).
import React, {useContext, useMemo, useId} from 'react';
import {AbsoluteFill, Easing, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {DtLinesScene, DtMapScene, DtRaceScene, Theme} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const inOut = Easing.bezier(0.45, 0, 0.25, 1);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 1234567.8 -> "1 234 568" ("1 234 567,8" with decimals). */
export const number = (v: number, decimals = 0): string => {
  const [int, dec] = Math.abs(v).toFixed(decimals).split('.');
  const minus = v < 0 && Number(Math.abs(v).toFixed(decimals)) !== 0 ? '-' : '';
  return minus + int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') + (dec ? `,${dec}` : '');
};

/** Distinct colours around the brand accent, steady per name. */
const paletteOf = (theme: Theme, n: number): string[] => {
  const base = [theme.accent, theme.accent2 ?? '#5B8DEF', '#F2A65A', '#E56B8C', '#8E7CF0', '#4FC3D9', '#9CCC65', '#F0D264', '#B0896E', '#90A4AE'];
  return Array.from({length: n}, (_, i) => base[i % base.length]);
};

const Head: React.FC<{title: string; subtitle?: string; u: number; pad: number}> = ({title, subtitle, u, pad}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const k = interpolate(frame / fps, [0.1, 0.9], [0, 1], {...clamp, easing: out});
  return (
    <div style={{position: 'absolute', left: pad, right: pad, top: 6.5 * u, opacity: k, transform: `translateY(${(1 - k) * 1.8 * u}px)`}}>
      <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 5.2 * u, lineHeight: 1.1, letterSpacing: -0.1 * u, color: theme.text}}>{title}</div>
      {subtitle ? <div style={{fontFamily: theme.font, fontSize: 2.4 * u, color: theme.muted, marginTop: 1 * u}}>{subtitle}</div> : null}
    </div>
  );
};

const Source: React.FC<{text?: string; u: number; pad: number}> = ({text, u, pad}) => {
  const theme = useContext(ThemeContext);
  return text ? <div style={{position: 'absolute', left: pad, bottom: 3.4 * u, fontFamily: theme.font, fontSize: 1.7 * u, color: theme.muted, opacity: 0.75}}>{text}</div> : null;
};

/** Bars overtake each other while the period counter runs. */
export const DtRace: React.FC<{s: DtRaceScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const pad = width * 0.065;
  const t = frame / fps;
  const show = Math.min(s.show ?? 8, s.series.length);
  const colors = useMemo(() => paletteOf(theme, s.series.length), [theme, s.series.length]);
  const last = s.periods.length - 1;
  const start = 1;
  const span = Math.max(0.5, s.duration - start - 1.4); // the final standing holds for a moment
  const at = (time: number) => clamp01((time - start) / span) * last;
  const valueAt = (i: number, x: number) => {
    const a = Math.floor(x);
    const v = s.series[i].values;
    return v[a] + ((v[Math.min(last, a + 1)] ?? v[a]) - v[a]) * (x - a);
  };
  const ranks = (x: number) => {
    const order = s.series.map((_, i) => i).sort((a, b) => valueAt(b, x) - valueAt(a, x) || a - b);
    const r: number[] = [];
    order.forEach((i, k) => { r[i] = k; });
    return r;
  };
  // the rank is averaged over a short window, so bars slide past each other instead of jumping
  const N = 9;
  const slot = s.series.map(() => 0);
  for (let k = 0; k < N; k++) ranks(at(t + (k / (N - 1) - 0.5) * 0.32)).forEach((r, i) => { slot[i] += r / N; });
  const x = at(t);
  const values = s.series.map((_, i) => valueAt(i, x));
  const max = Math.max(...values, 1e-9);
  const head = (s.subtitle ? 19 : 16) * u;
  const rowH = Math.min(13 * u, (height - head - 9 * u) / show); // a few bars stay bars in a tall frame
  const top = head + (height - head - 9 * u - rowH * show) * 0.4;
  const nameW = Math.min(width * 0.26, Math.max(...s.series.map((r) => r.name.length)) * rowH * 0.2 + 2 * u);
  const valueSize = Math.min(2.8 * u, rowH * 0.36);
  const digits = Math.max(...s.series.flatMap((r) => r.values.map((v) => number(v, s.decimals).length))) + (s.unit ? s.unit.length + 1 : 0);
  const barW = width - pad * 2 - nameW - Math.max(15 * u, digits * 0.58 * valueSize + 2 * u);
  const enter = (i: number) => interpolate(t, [0.3 + i * 0.05, 1 + i * 0.05], [0, 1], {...clamp, easing: out});
  return (
    <AbsoluteFill>
      <Head title={s.title} subtitle={s.subtitle} u={u} pad={pad} />
      {s.series.map((r, i) => {
        const y = top + slot[i] * rowH;
        const fade = clamp01(show - slot[i]) * enter(Math.min(i, show));
        if (fade <= 0) return null;
        const w = Math.max(0.6 * u, (values[i] / max) * barW * enter(0));
        return (
          <div key={r.name} style={{position: 'absolute', left: pad, top: y, height: rowH, width: width - pad * 2, opacity: fade}}>
            <div style={{position: 'absolute', left: 0, width: nameW - 1.6 * u, top: 0, height: rowH, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', textAlign: 'right', fontFamily: theme.font, fontWeight: 600, fontSize: Math.min(2.9 * u, rowH * 0.36), color: theme.text}}>{r.name}</div>
            <div style={{position: 'absolute', left: nameW, top: rowH * 0.14, height: rowH * 0.72, width: w, borderRadius: rowH * 0.12, background: `linear-gradient(90deg, ${r.color ?? colors[i]}B0, ${r.color ?? colors[i]})`}} />
            <div style={{position: 'absolute', left: nameW + w + 1.3 * u, top: 0, height: rowH, display: 'flex', alignItems: 'center', fontFamily: theme.font, fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontSize: valueSize, color: theme.muted}}>{number(values[i], s.decimals)}{s.unit ? `\u00A0${s.unit}` : ''}</div>
          </div>
        );
      })}
      <div style={{position: 'absolute', right: pad, bottom: 6 * u, fontFamily: theme.headingFont, fontWeight: 700, fontSize: 13 * u, lineHeight: 1, letterSpacing: -0.4 * u, color: theme.text, opacity: 0.2 * enter(3), fontVariantNumeric: 'tabular-nums'}}>{s.periods[Math.min(last, Math.round(x))]}</div>
      <Source text={s.source} u={u} pad={pad} />
    </AbsoluteFill>
  );
};

/** A nice axis step: 1, 2 or 5 times a power of ten. */
const niceStep = (range: number, ticks: number): number => {
  const raw = range / ticks;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m > 5 ? 10 : m > 2 ? 5 : m > 1 ? 2 : 1) * p;
};

/** Lines draw from left to right; the camera of attention stops at the called-out points. */
export const DtLines: React.FC<{s: DtLinesScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const pad = width * 0.065;
  const t = frame / fps;
  const colors = paletteOf(theme, s.series.length);
  const all = s.series.flatMap((r) => r.values);
  const lowest = Math.min(0, ...all);
  const step = niceStep(Math.max(...all) - lowest || 1, 4);
  const low = Math.floor(lowest / step) * step;
  const high = Math.ceil(Math.max(...all) / step) * step || 1;
  const box = {x: pad + 9 * u, y: (s.subtitle ? 23 : 20) * u, w: width - pad * 2 - 9 * u - (s.series.length > 1 ? 17 * u : 9 * u), h: 0};
  box.h = height - box.y - 15 * u;
  const n = s.periods.length;
  const px = (i: number) => box.x + (n > 1 ? i / (n - 1) : 0.5) * box.w;
  const py = (v: number) => box.y + box.h * (1 - (v - low) / (high - low));
  const drawn = inOut(clamp01((t - 0.9) / Math.max(0.5, s.duration - 2.6))) * (n - 1);
  const ticks = Array.from({length: Math.round((high - low) / step) + 1}, (_, i) => (Math.round(low / step) + i) * step);
  const every = Math.ceil(n / (width > height ? 12 : 6));
  const grid = (i: number) => interpolate(t, [0.25 + i * 0.06, 0.8 + i * 0.06], [0, 1], {...clamp, easing: out});
  const decimals = s.decimals ?? (step < 1 ? 1 : 0);
  const id = useId().replace(/\W/g, ''); // two charts can be on screen during a transition
  return (
    <AbsoluteFill>
      <Head title={s.title} subtitle={s.subtitle} u={u} pad={pad} />
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        <defs>
          <clipPath id={`drawn${id}`}><rect x={0} y={0} width={px(0) + (drawn / Math.max(1, n - 1)) * box.w} height={height} /></clipPath>
          <linearGradient id={`fill${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.series[0].color ?? colors[0]} stopOpacity="0.32" /><stop offset="1" stopColor={s.series[0].color ?? colors[0]} stopOpacity="0" /></linearGradient>
        </defs>
        {ticks.map((v, i) => <line key={v} x1={box.x} x2={box.x + box.w * grid(i)} y1={py(v)} y2={py(v)} stroke={theme.muted} strokeOpacity={v === 0 ? 0.55 : 0.18} strokeWidth={Math.max(1, 0.12 * u)} />)}
        {s.series.length === 1 ? <path clipPath={`url(#drawn${id})`} fill={`url(#fill${id})`} d={`M${px(0)},${py(0)} ${s.series[0].values.map((v, i) => `L${px(i)},${py(v)}`).join(' ')} L${px(n - 1)},${py(0)}Z`} /> : null}
        {s.series.map((r, k) => <polyline key={r.name} clipPath={`url(#drawn${id})`} points={r.values.map((v, i) => `${px(i)},${py(v)}`).join(' ')} fill="none" stroke={r.color ?? colors[k]} strokeWidth={0.55 * u} strokeLinejoin="round" strokeLinecap="round" />)}
        {t > 0.9 ? s.series.map((r, k) => {
          const a = Math.min(n - 1, Math.floor(drawn));
          const v = r.values[a] + ((r.values[Math.min(n - 1, a + 1)] ?? r.values[a]) - r.values[a]) * (drawn - a);
          return <circle key={r.name} cx={px(drawn)} cy={py(v)} r={0.95 * u} fill={r.color ?? colors[k]} stroke={theme.background} strokeWidth={0.3 * u} />;
        }) : null}
      </svg>
      {ticks.map((v, i) => <div key={v} style={{position: 'absolute', left: pad, width: 7.6 * u, top: py(v) - 1.3 * u, textAlign: 'right', fontFamily: theme.font, fontVariantNumeric: 'tabular-nums', fontSize: 1.95 * u, lineHeight: `${2.6 * u}px`, color: theme.muted, opacity: grid(i)}}>{number(v, decimals)}</div>)}
      {s.periods.map((p, i) => (i % every === 0 ? <div key={i} style={{position: 'absolute', left: px(i) - 10 * u, width: 20 * u, top: box.y + box.h + 1.8 * u, textAlign: 'center', fontFamily: theme.font, fontSize: 1.95 * u, color: theme.muted, opacity: grid(2) * (i <= drawn + 0.5 ? 1 : 0.45)}}>{p}</div> : null))}
      {s.series.length > 1 ? endLabels(s, n, drawn, py, 3 * u).map((l, k) => <div key={k} style={{position: 'absolute', left: px(drawn) + 1.8 * u, top: l.y - 1.6 * u, fontFamily: theme.font, fontWeight: 600, fontSize: 2.15 * u, lineHeight: `${3.2 * u}px`, whiteSpace: 'nowrap', color: s.series[k].color ?? colors[k], opacity: grid(4)}}>{s.series[k].name}</div>) : null}
      {(s.callouts ?? []).map((c, i) => {
        const line = Math.max(0, s.series.findIndex((r) => r.name === c.series));
        const k = interpolate(drawn, [c.at, c.at + Math.max(0.35, n * 0.02)], [0, 1], {...clamp, easing: out}) || (drawn >= n - 1 ? 1 : 0);
        const v = s.series[line].values[c.at];
        const below = py(v) - box.y < 13 * u;
        const cx = Math.min(box.x + box.w - 9 * u, Math.max(box.x + 9 * u, px(c.at)));
        return (
          <div key={i} style={{position: 'absolute', left: cx, top: py(v) + (below ? 2.6 : -2.6) * u, transform: `translate(-50%, ${below ? 0 : -100}%) scale(${0.8 + 0.2 * k})`, transformOrigin: below ? '50% 0' : '50% 100%', opacity: k, padding: `${0.9 * u}px ${1.7 * u}px`, borderRadius: 1 * u, background: theme.text, color: theme.background, fontFamily: theme.font, fontWeight: 600, fontSize: 2.1 * u, lineHeight: 1.25, textAlign: 'center', whiteSpace: 'pre'}}>
            {`${number(v, decimals)}${s.unit ? ` ${s.unit}` : ''}`}{c.text ? <div style={{fontWeight: 400, fontSize: 1.8 * u}}>{c.text}</div> : null}
          </div>
        );
      })}
      <Source text={s.source} u={u} pad={pad} />
    </AbsoluteFill>
  );
};

/** Names at the line ends, pushed apart so that they never overlap. */
const endLabels = (s: DtLinesScene, n: number, drawn: number, py: (v: number) => number, gap: number): {y: number}[] => {
  const a = Math.min(n - 1, Math.floor(drawn));
  const ys = s.series.map((r, i) => ({i, y: py(r.values[a] + ((r.values[Math.min(n - 1, a + 1)] ?? r.values[a]) - r.values[a]) * (drawn - a))})).sort((p, q) => p.y - q.y);
  const placed: {y: number}[] = [];
  ys.reduce((prev, cur) => {
    const y = Math.max(cur.y, prev + gap);
    placed[cur.i] = {y};
    return y;
  }, -Infinity);
  return placed;
};

type Geo = {type: string; features: {properties: Record<string, unknown> | null; geometry: {type: string; coordinates: unknown} | null}[]};
type Ring = [number, number][];

const ringsOf = (g: Geo['features'][number]['geometry']): Ring[] => {
  if (!g) return [];
  if (g.type === 'Polygon') return g.coordinates as Ring[];
  if (g.type === 'MultiPolygon') return (g.coordinates as Ring[][]).flat();
  return [];
};
const mercator = ([lon, lat]: [number, number]): [number, number] => [(lon * Math.PI) / 180, -Math.log(Math.tan(Math.PI / 4 + (Math.max(-84, Math.min(84, lat)) * Math.PI) / 360))];

/** Areas of a GeoJSON file rise and fill with their value, biggest last, with name labels. */
export const DtMap: React.FC<{s: DtMapScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const [geo, setGeo] = React.useState<Geo | null>(null);
  const [handle] = React.useState(() => delayRender('map'));
  React.useEffect(() => {
    fetch(staticFile(s.geo)).then((r) => r.json()).then(setGeo).catch((e) => console.error('map failed', e)).finally(() => continueRender(handle));
  }, [s.geo, handle]);
  const u = Math.min(width, height) / 100;
  const pad = width * 0.065;
  const portrait = height > width;
  const top = (s.subtitle ? 19 : 16) * u;
  const view = {x: pad, y: top, w: width - pad * 2, h: height - top - (portrait ? 24 : 9) * u};
  const areas = useMemo(() => {
    if (!geo) return [];
    const key = s.nameKey ?? 'name';
    const flat = geo.features.map((f) => ({name: String(f.properties?.[key] ?? ''), rings: ringsOf(f.geometry).map((r) => r.map(mercator))})).filter((f) => f.rings.length);
    const pts = flat.flatMap((f) => f.rings.flat());
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [x0, x1] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b))];
    const [y0, y1] = [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))];
    const k = Math.min(view.w / (x1 - x0), view.h / (y1 - y0));
    const ox = view.x + (view.w - (x1 - x0) * k) / 2;
    const oy = view.y + (view.h - (y1 - y0) * k) / 2;
    return flat.map((f) => {
      const rings = f.rings.map((r) => r.map(([x, y]) => [ox + (x - x0) * k, oy + (y - y0) * k] as [number, number]));
      const main = rings.reduce((a, b) => (Math.abs(areaOf(b)) > Math.abs(areaOf(a)) ? b : a));
      return {name: f.name, d: rings.map((r) => `M${r.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('L')}Z`).join(''), c: centroid(main)};
    });
  }, [geo, s.nameKey, view.x, view.y, view.w, view.h]);
  const t = frame / fps;
  const values = new Map(s.values.map((v) => [v.name, v]));
  const max = Math.max(...s.values.map((v) => v.value), 1e-9);
  const min = Math.min(...s.values.map((v) => v.value), max);
  const order = [...s.values].sort((a, b) => a.value - b.value).map((v) => v.name);
  const pace = Math.max(0.05, (s.duration - 3) / Math.max(1, order.length));
  const grown = (name: string) => out(clamp01((t - 0.9 - order.indexOf(name) * pace) / 0.7));
  const labels = new Set([...s.values].sort((a, b) => b.value - a.value).slice(0, s.labels ?? 6).map((v) => v.name));
  return (
    <AbsoluteFill>
      <Head title={s.title} subtitle={s.subtitle} u={u} pad={pad} />
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {areas.map((a, i) => {
          const v = values.get(a.name);
          const k = v ? grown(a.name) : 0;
          const strength = v ? 0.4 + 0.6 * ((v.value - min) / (max - min || 1)) : 0;
          return (
            <g key={i} transform={`translate(0 ${-k * strength * 0.7 * u})`} opacity={interpolate(t, [0.1 + (i % 12) * 0.03, 0.7 + (i % 12) * 0.03], [0, 1], clamp)}>
              {k > 0 ? <path d={a.d} fill={theme.background} opacity={0.5 * k} transform={`translate(0 ${k * strength * 1.4 * u})`} /> : null}
              <path d={a.d} fill={theme.background2} stroke={theme.muted} strokeOpacity={0.4} strokeWidth={0.12 * u} />
              {k > 0 ? <path d={a.d} fill={theme.accent} fillOpacity={k * strength} stroke={theme.text} strokeOpacity={0.5 * k} strokeWidth={0.14 * u} /> : null}
            </g>
          );
        })}
      </svg>
      {apart(areas.filter((a) => labels.has(a.name)), 5.6 * u, 11 * u).map((a) => {
        const v = values.get(a.name);
        const k = grown(a.name);
        if (!v || k <= 0) return null;
        return (
          <div key={a.name} style={{position: 'absolute', left: a.c[0], top: a.c[1] - 0.7 * u * k, transform: `translate(-50%, -50%) scale(${0.7 + 0.3 * k})`, opacity: k, textAlign: 'center', fontFamily: theme.font, color: theme.text, textShadow: `0 0 ${0.8 * u}px ${theme.background}, 0 0 ${0.3 * u}px ${theme.background}`, whiteSpace: 'nowrap'}}>
            <div style={{fontSize: 1.8 * u, fontWeight: 600}}>{v.label ?? v.name}</div>
            <div style={{fontSize: 2.7 * u, fontWeight: 700, fontVariantNumeric: 'tabular-nums'}}>{number(v.value * k, s.decimals)}{s.unit ? ` ${s.unit}` : ''}</div>
          </div>
        );
      })}
      <Source text={s.source} u={u} pad={pad} />
    </AbsoluteFill>
  );
};

/** Labels of neighbouring areas step aside vertically until none touches another. */
const apart = <T extends {c: [number, number]}>(items: T[], h: number, w: number): T[] => {
  const placed = [...items].sort((a, b) => a.c[1] - b.c[1]).map((a) => ({...a, c: [...a.c] as [number, number]}));
  for (let round = 0; round < 12; round++) {
    placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => {
      const gap = h - Math.abs(b.c[1] - a.c[1]);
      if (gap <= 0 || Math.abs(b.c[0] - a.c[0]) >= w) return;
      const push = b.c[1] >= a.c[1] ? gap / 2 : -gap / 2;
      a.c[1] -= push;
      b.c[1] += push;
    }));
  }
  return placed;
};

const areaOf = (r: Ring): number => r.reduce((sum, p, i) => { const q = r[(i + 1) % r.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const centroid = (r: Ring): [number, number] => {
  const a = areaOf(r) * 6 || 1;
  const c = r.reduce(([x, y], p, i) => { const q = r[(i + 1) % r.length]; const k = p[0] * q[1] - q[0] * p[1]; return [x + (p[0] + q[0]) * k, y + (p[1] + q[1]) * k] as [number, number]; }, [0, 0] as [number, number]);
  return [c[0] / a, c[1] / a];
};
