// "Sprint Pulse" scenes: an editorial, brand-led corporate promo. Paper or ink grounds with faint
// column rules and grain, big serif headlines, and one hand-drawn thread (stroke that draws itself)
// that circles a phrase, becomes a timeline, underlines numbers, turns into a voice waveform and
// ends in the logo. Built for B2B / tech companies with a print-like web identity.
// Layout adapts to portrait (stacked) and landscape (two columns).
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {SpEndScene, SpEventScene, SpOpenScene, SpSiteScene, SpStatsScene, SpTalkScene, SpTimelineScene, SpTone, SpVoiceScene} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const easeIO = Easing.bezier(0.65, 0, 0.35, 1);

const useLayout = () => {
  const {width, height, fps} = useVideoConfig();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  return {width, height, portrait, u, fps};
};

/** Seconds since the scene started. */
const useT = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return frame / fps;
};

/** Progress 0..1 of an animation that starts at `at` and lasts `dur` seconds. */
const prog = (t: number, at: number, dur: number, ease = easeOut) => ease(interpolate(t, [at, at + dur], [0, 1], clamp));

/** Colours of a tone: ink (dark) or paper (light). */
const usePalette = (tone: SpTone = 'ink') => {
  const th = useContext(ThemeContext);
  const ink = th.background;
  const paper = th.text;
  const dark = tone === 'ink';
  return {
    dark,
    bg: dark ? ink : paper,
    fg: dark ? paper : ink,
    muted: dark ? th.muted : th.background2,
    rule: dark ? 'rgba(244,242,236,0.07)' : 'rgba(16,21,24,0.07)',
    line: dark ? 'rgba(244,242,236,0.18)' : 'rgba(16,21,24,0.16)',
    thread: dark ? th.accent : th.accent2 ?? th.accent,
    serif: th.headingFont,
    sans: th.font,
  };
};

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E\")";

/** Ground: flat tone, faint column rules (like a print grid), a soft accent glow and grain. */
const Ground: React.FC<{tone?: SpTone; glow?: [number, number]}> = ({tone = 'ink', glow}) => {
  const p = usePalette(tone);
  const {width, height, portrait} = useLayout();
  const t = useT();
  const cols = portrait ? 6 : 12;
  const rules = [];
  for (let i = 1; i < cols; i++) {
    rules.push(<div key={i} style={{position: 'absolute', top: 0, bottom: 0, left: (width * i) / cols, width: 1, background: p.rule}} />);
  }
  const [gx, gy] = glow ?? [0.8, 0.2];
  const m = Math.max(width, height);
  return (
    <AbsoluteFill style={{background: p.bg}}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${(gx + Math.sin(t * 0.35) * 0.03) * 100}% ${(gy + Math.cos(t * 0.3) * 0.03) * 100}%, ${p.thread}${p.dark ? '2e' : '1c'} 0px, transparent ${m * 0.45}px)`,
        }}
      />
      {rules}
      <AbsoluteFill style={{backgroundImage: GRAIN, backgroundSize: '180px 180px', opacity: p.dark ? 0.09 : 0.12, mixBlendMode: p.dark ? 'screen' : 'multiply'}} />
    </AbsoluteFill>
  );
};

/** A path that draws itself (progress 0..1). Coordinates in the parent SVG's units. */
const Draw: React.FC<{d: string; p: number; color: string; w: number; scaleFree?: boolean; opacity?: number}> = ({d, p, color, w, scaleFree, opacity = 1}) => (
  <path
    d={d}
    pathLength={1}
    fill="none"
    stroke={color}
    strokeWidth={w}
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeDasharray="1 1"
    strokeDashoffset={1 - p}
    vectorEffect={scaleFree ? 'non-scaling-stroke' : undefined}
    opacity={p <= 0.001 ? 0 : opacity}
  />
);

/** Arrow head at (x, y) pointing along angle (radians). */
const Arrow: React.FC<{x: number; y: number; a: number; size: number; color: string; w: number; p: number}> = ({x, y, a, size, color, w, p}) => {
  if (p <= 0) return null;
  const s = size * easeOut(p);
  const l = (k: number) => `${x + Math.cos(a + k) * s},${y + Math.sin(a + k) * s}`;
  return <polyline points={`${l(Math.PI * 0.82)} ${x},${y} ${l(-Math.PI * 0.82)}`} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
};

/** Text line that rises out of a mask. */
const Rise: React.FC<{at: number; dur?: number; children: React.ReactNode; style?: React.CSSProperties; dy?: number}> = ({at, dur = 0.8, children, style, dy = 105}) => {
  const t = useT();
  const k = prog(t, at, dur);
  return (
    <div style={{overflow: k < 1 ? 'hidden' : 'visible', paddingBottom: '0.12em', marginBottom: '-0.12em', ...style}}>
      <div style={{transform: `translateY(${(1 - k) * dy}%)`, opacity: interpolate(k, [0, 0.25], [0, 1], clamp)}}>{children}</div>
    </div>
  );
};

/** Fade + small lift. */
const Lift: React.FC<{at: number; dur?: number; children: React.ReactNode; style?: React.CSSProperties; px?: number}> = ({at, dur = 0.7, children, style, px = 18}) => {
  const t = useT();
  const k = prog(t, at, dur);
  return <div style={{opacity: k, transform: `translateY(${(1 - k) * px}px)`, ...style}}>{children}</div>;
};

/** Small caps label with letter spacing, like the site's section eyebrows. */
const Eyebrow: React.FC<{text: string; size: number; color: string; font: string; at?: number; dot?: string}> = ({text, size, color, font, at = 0.1, dot}) => (
  <Lift at={at}>
    <div style={{display: 'flex', alignItems: 'center', gap: size * 0.8, fontFamily: font, fontSize: size, letterSpacing: size * 0.22, color, fontWeight: 500}}>
      {dot ? <div style={{width: size * 0.55, height: size * 0.55, borderRadius: '50%', background: dot}} /> : null}
      {text}
    </div>
  </Lift>
);

/** Scene exit: everything drifts up and fades in the last `dur` seconds (the transition covers the rest). */
const useExit = (sceneDur: number, dur = 0.45) => {
  const t = useT();
  const k = prog(t, sceneDur - dur, dur, easeIO);
  return {transform: `translateY(${-k * 12}px)`};
};

/** The left-margin thread with a section-number ring, e.g. "(01)". */
const MarginThread: React.FC<{color: string; at?: number; label?: string; font: string}> = ({color, at = 0, label, font}) => {
  const {u, height} = useLayout();
  const t = useT();
  const p = prog(t, at, 1.6, easeIO);
  const x = 5 * u;
  const cy = 17 * u;
  const r = 3.6 * u;
  const end = height * 0.62;
  const d = `M ${x - 1.2 * u} -10 C ${x - 1.5 * u} ${6 * u}, ${x - 2 * u} ${cy - 2 * u}, ${x + 0.4 * u} ${cy + 2.6 * u}
    C ${x + 3 * u} ${cy + 5.5 * u}, ${x + 2 * r} ${cy + 2 * u}, ${x + 2 * r - 0.3 * u} ${cy - 0.2 * u}
    C ${x + 2 * r - 0.8 * u} ${cy - r}, ${x + 0.2 * u} ${cy - r - 0.6 * u}, ${x + 0.1 * u} ${cy + 0.6 * u}
    C ${x} ${cy + 8 * u}, ${x - 0.8 * u} ${end - 14 * u}, ${x - 0.6 * u} ${end}`;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <svg width="100%" height="100%" style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
        <Draw d={d} p={p} color={color} w={Math.max(2, 0.22 * u)} />
        <Arrow x={x - 0.6 * u} y={end} a={Math.PI / 2} size={1.2 * u} color={color} w={Math.max(2, 0.22 * u)} p={interpolate(p, [0.95, 1], [0, 1], clamp)} />
      </svg>
      {label ? (
        <div style={{position: 'absolute', left: x + r * 0.95 - 4 * u, top: cy - 1.6 * u, width: 8 * u, textAlign: 'center', fontFamily: font, fontSize: 1.9 * u, color, opacity: prog(t, at + 0.6, 0.6), letterSpacing: 0.1 * u}}>
          {label}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/** Hand-drawn loop around inline content (sized to its box). */
const LoopMark: React.FC<{p: number; color: string; w: number; children: React.ReactNode}> = ({p, color, w, children}) => (
  <span style={{position: 'relative', display: 'inline-block'}}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{position: 'absolute', left: '-6%', top: '-14%', width: '112%', height: '134%', overflow: 'visible'}}>
      <Draw d="M 22 14 C 52 4, 95 6, 99 40 C 102 72, 68 99, 36 95 C 8 92, -4 70, 1 46 C 6 20, 36 9, 70 10 L 82 9" p={p} color={color} w={w} scaleFree />
    </svg>
    {children}
  </span>
);

// ---------------------------------------------------------------------------------------------
// Opening: the brand headline, a phrase circled by the thread.
export const SpOpen: React.FC<{s: SpOpenScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'paper');
  const {u, portrait} = useLayout();
  const t = useT();
  const size = (s.size ?? (portrait ? 10.5 : 11)) * u;
  const lines = portrait && s.linesPortrait ? s.linesPortrait : s.lines;
  const loopAt = 0.45 + lines.length * 0.22 + 0.75;
  const italic = new Set(s.italic ?? []);
  const renderLine = (line: string) => {
    const words = line.split(' ');
    const out: React.ReactNode[] = [];
    const circ = s.circle ?? '';
    const idx = circ ? line.indexOf(circ) : -1;
    if (idx >= 0) {
      const before = line.slice(0, idx);
      const after = line.slice(idx + circ.length);
      return (
        <>
          {before}
          <LoopMark p={prog(t, loopAt, 1.1, easeIO)} color={pal.thread} w={Math.max(2.5, 0.26 * u)}>
            <span style={{fontStyle: 'italic'}}>{circ}</span>
          </LoopMark>
          {after}
        </>
      );
    }
    words.forEach((w, i) => out.push(<span key={i} style={{fontStyle: italic.has(w) ? 'italic' : undefined}}>{(i ? ' ' : '') + w}</span>));
    return out;
  };
  const exit = useExit(s.duration);
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'paper'} glow={[0.85, 0.85]} />
      <MarginThread color={pal.thread} at={0.05} label={s.index ?? '(01)'} font={pal.sans} />
      <AbsoluteFill style={{...exit, padding: portrait ? `0 ${8 * u}px 0 ${15 * u}px` : `0 ${10 * u}px 0 ${16 * u}px`, justifyContent: 'center'}}>
        {s.eyebrow ? (
          <div style={{marginBottom: (portrait ? 6 : 4.5) * u}}>
            <Eyebrow text={s.eyebrow} size={(portrait ? 2.3 : 1.9) * u} color={pal.fg} font={pal.sans} at={0.25} />
          </div>
        ) : null}
        <div style={{fontFamily: pal.serif, fontSize: size, lineHeight: 1.08, color: pal.fg, letterSpacing: -0.012 * size, fontWeight: 400}}>
          {lines.map((l, i) => (
            <Rise key={i} at={0.45 + i * 0.22} dur={0.9}>
              <div style={{whiteSpace: 'nowrap'}}>{renderLine(l)}</div>
            </Rise>
          ))}
        </div>
        {s.subtitle ? (
          <Lift at={loopAt + 0.6} style={{marginTop: (portrait ? 6 : 4) * u, maxWidth: portrait ? '100%' : '52%'}}>
            <div style={{fontFamily: pal.sans, fontSize: (portrait ? 3.2 : 2.3) * u, lineHeight: 1.45, color: pal.muted}}>{s.subtitle}</div>
          </Lift>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Timeline: the thread runs through the years.
export const SpTimeline: React.FC<{s: SpTimelineScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'ink');
  const {u, width, height, portrait} = useLayout();
  const t = useT();
  const n = s.items.length;
  const drawAt = 0.7;
  const drawDur = Math.max(1.5, s.duration - 2.2);
  const p = prog(t, drawAt, drawDur, (x) => x);
  const sw = Math.max(2.5, 0.26 * u);
  // the line: a gentle wave, horizontal in landscape, vertical in portrait
  const pts: [number, number][] = [];
  const steps = 60;
  const a = portrait ? {x0: 13 * u, y0: height * 0.3, x1: 13 * u, y1: height * 0.78} : {x0: 8 * u, y0: height * 0.66, x1: width - 8 * u, y1: height * 0.66};
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const wave = Math.sin(f * Math.PI * 3.2) * 1.1 * u;
    pts.push(portrait ? [a.x0 + wave, a.y0 + (a.y1 - a.y0) * f] : [a.x0 + (a.x1 - a.x0) * f, a.y0 + wave]);
  }
  const d = 'M ' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ');
  const at = (f: number) => pts[Math.round(f * steps)];
  const fr = (i: number) => (n === 1 ? 0.5 : portrait ? 0.06 + (0.88 * i) / (n - 1) : 0.05 + (0.72 * i) / (n - 1));
  const exit = useExit(s.duration);
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'ink'} glow={[0.2, 0.2]} />
      <AbsoluteFill style={exit}>
        <div style={{position: 'absolute', left: 8 * u, top: portrait ? 9 * u : 9 * u, right: 8 * u}}>
          {s.eyebrow ? <Eyebrow text={s.eyebrow} size={(portrait ? 2.3 : 1.8) * u} color={pal.thread} font={pal.sans} at={0.1} /> : null}
          <div style={{fontFamily: pal.serif, fontSize: (portrait ? 8.2 : 7.6) * u, lineHeight: 1.08, color: pal.fg, marginTop: 2 * u, letterSpacing: -0.08 * u}}>
            {s.title.split('\n').map((l, i) => (
              <Rise key={i} at={0.25 + i * 0.18}>{l}</Rise>
            ))}
          </div>
        </div>
        <svg width={width} height={height} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
          <Draw d={d} p={1} color={pal.line} w={Math.max(1, 0.1 * u)} opacity={prog(t, 0.4, 0.6)} />
          <Draw d={d} p={p} color={pal.thread} w={sw} />
          {s.items.map((_, i) => {
            const [x, y] = at(fr(i));
            const k = prog(t, drawAt + fr(i) * drawDur - 0.05, 0.5);
            return (
              <g key={i} opacity={k}>
                <circle cx={x} cy={y} r={2.2 * u * (0.6 + 0.4 * k)} fill="none" stroke={pal.thread} strokeWidth={Math.max(1.5, 0.14 * u)} opacity={0.5} />
                <circle cx={x} cy={y} r={0.9 * u} fill={pal.thread} />
              </g>
            );
          })}
          <Arrow
            x={pts[steps][0]}
            y={pts[steps][1]}
            a={portrait ? Math.PI / 2 : 0}
            size={1.3 * u}
            color={pal.thread}
            w={sw}
            p={interpolate(p, [0.97, 1], [0, 1], clamp)}
          />
        </svg>
        {s.items.map((it, i) => {
          const [x, y] = at(fr(i));
          const k0 = drawAt + fr(i) * drawDur;
          const boxW = portrait ? width - x - 12 * u : Math.min(34 * u, (width - 16 * u) / n - 2 * u);
          const style: React.CSSProperties = portrait
            ? {position: 'absolute', left: x + 5 * u, top: y - 4.6 * u, width: boxW}
            : {position: 'absolute', left: x - 1 * u, top: y - 12.5 * u, width: boxW};
          return (
            <div key={i} style={style}>
              <Rise at={k0} dur={0.6}>
                <div style={{fontFamily: pal.serif, fontSize: (portrait ? 6.4 : 6.2) * u, color: pal.fg, lineHeight: 1, letterSpacing: -0.06 * u}}>{it.year}</div>
              </Rise>
              <Lift at={k0 + 0.15} style={portrait ? {marginTop: 1.2 * u} : {position: 'absolute', top: 16.5 * u, left: 0, right: 0}}>
                <div style={{fontFamily: pal.sans, fontSize: (portrait ? 3.1 : 2.5) * u, color: pal.muted, lineHeight: 1.38}}>{it.text}</div>
              </Lift>
            </div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Numbers: big serif counters, each underlined by a stroke of the thread.
export const SpStats: React.FC<{s: SpStatsScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'paper');
  const {u, portrait} = useLayout();
  const t = useT();
  const cols = portrait ? 2 : s.items.length;
  const numSize = (portrait ? 15 : 12.5) * u;
  const exit = useExit(s.duration);
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'paper'} glow={[0.15, 0.85]} />
      <AbsoluteFill style={{...exit, padding: portrait ? `${14 * u}px ${8 * u}px ${36 * u}px` : `${9 * u}px ${8 * u}px`, justifyContent: 'center'}}>
        {s.eyebrow ? <Eyebrow text={s.eyebrow} size={(portrait ? 2.3 : 1.8) * u} color={pal.thread} font={pal.sans} /> : null}
        {s.title ? (
          <div style={{fontFamily: pal.serif, fontSize: (portrait ? 7.4 : 5.6) * u, color: pal.fg, marginTop: 2 * u, lineHeight: 1.1, letterSpacing: -0.06 * u}}>
            {s.title.split('\n').map((l, i) => (
              <Rise key={i} at={0.2 + i * 0.15}>{l}</Rise>
            ))}
          </div>
        ) : null}
        <div style={{display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, columnGap: 4 * u, rowGap: (portrait ? 9 : 4) * u, marginTop: (portrait ? 14 : 8) * u}}>
          {s.items.map((it, i) => {
            const at = 0.55 + i * 0.18;
            const k = prog(t, at, 1.5, Easing.bezier(0.2, 0.7, 0.2, 1));
            const v = it.value !== undefined ? (it.value * k).toFixed(it.decimals ?? 0) : '';
            const shown = it.value !== undefined ? `${it.prefix ?? ''}${v}${it.suffix ?? ''}` : it.text ?? '';
            return (
              <div key={i} style={{borderTop: `1px solid ${pal.line}`, paddingTop: 2.2 * u}}>
                <Rise at={at} dur={0.7}>
                  <div style={{fontFamily: pal.serif, fontSize: numSize, lineHeight: 1, color: pal.fg, letterSpacing: -0.05 * numSize, fontVariantNumeric: 'tabular-nums'}}>{shown}</div>
                </Rise>
                <svg viewBox="0 0 100 10" preserveAspectRatio="none" style={{width: '62%', height: 1.6 * u, display: 'block', marginTop: 0.6 * u, overflow: 'visible'}}>
                  <Draw d="M 1 6 C 20 3, 45 8, 65 5 S 92 3, 99 4.5" p={prog(t, at + 0.5, 0.8, easeIO)} color={pal.thread} w={Math.max(2.5, 0.25 * u)} scaleFree />
                </svg>
                <Lift at={at + 0.35}>
                  <div style={{fontFamily: pal.sans, fontSize: (portrait ? 3.1 : 2.1) * u, color: pal.muted, marginTop: 1.4 * u, lineHeight: 1.35, maxWidth: '92%'}}>{it.label}</div>
                </Lift>
              </div>
            );
          })}
        </div>
        {s.note ? (
          <Lift at={1.6} style={{marginTop: (portrait ? 8 : 4) * u}}>
            <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2.4 : 1.6) * u, color: pal.muted, letterSpacing: 0.1 * u}}>{s.note}</div>
          </Lift>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Real website footage in a quiet browser window, caption beside (landscape) or above (portrait).
const SiteFootage: React.FC<{s: SpSiteScene; w: number; h: number}> = ({s, w, h}) => {
  const {fps} = useVideoConfig();
  const t = useT();
  const A = s.aspect ?? 2160 / 1216;
  const cam = s.cam && s.cam.length ? s.cam : [{t: 0, zoom: 1, x: 0.5, y: 0.5}];
  const ts = cam.map((c) => c.t);
  const lerp = (k: 'zoom' | 'x' | 'y') => (cam.length === 1 ? cam[0][k] : interpolate(t, ts, cam.map((c) => c[k]), {...clamp, easing: easeIO}));
  const z = lerp('zoom');
  let vw = Math.max(w, h * A) * z;
  let vh = vw / A;
  const left = Math.min(0, Math.max(w - vw, w / 2 - lerp('x') * vw));
  const top = Math.min(0, Math.max(h - vh, h / 2 - lerp('y') * vh));
  const parts = s.parts && s.parts.length ? s.parts : [{start: s.start ?? 0, rate: s.rate, duration: s.duration}];
  let from = 0;
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
      {parts.map((p, i) => {
        const dur = Math.max(1, Math.round(p.duration * fps));
        const el = (
          <Sequence key={i} from={from} durationInFrames={i === parts.length - 1 ? undefined : dur} layout="none">
            <OffthreadVideo src={staticFile(s.file)} trimBefore={Math.round((p.start ?? 0) * fps)} playbackRate={p.rate ?? 1} muted
              style={{position: 'absolute', left, top, width: vw, height: vh}} />
          </Sequence>
        );
        from += dur;
        return el;
      })}
    </div>
  );
};

export const SpSite: React.FC<{s: SpSiteScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'ink');
  const {u, width, height, portrait} = useLayout();
  const t = useT();
  const k = prog(t, 0.05, 1.1);
  const bar = 3.4 * u;
  const winW = portrait ? width - 20 * u : width * (s.size ?? 0.6);
  const winH = portrait ? Math.min(height * 0.44, winW / (s.portraitAspect ?? 0.78)) : winW / (s.aspect ?? 2160 / 1216) + bar;
  const right = (s.side ?? 'right') === 'right';
  const exit = useExit(s.duration);
  const win = (
    <div
      style={{
        position: 'absolute',
        width: winW,
        height: winH,
        ...(portrait ? {left: 7 * u, bottom: 36 * u} : {top: (height - winH) / 2, [right ? 'right' : 'left']: 6 * u}),
        borderRadius: 1.3 * u,
        overflow: 'hidden',
        background: '#f4f2ec',
        boxShadow: pal.dark ? `0 ${3 * u}px ${8 * u}px rgba(0,0,0,0.55), 0 0 0 1px rgba(244,242,236,0.16)` : `0 ${2.4 * u}px ${7 * u}px rgba(16,21,24,0.18), 0 0 0 1px rgba(16,21,24,0.12)`,
        transform: `perspective(${200 * u}px) translateY(${(1 - k) * 10 * u}px) rotateX(${(1 - k) * 10}deg) rotateY(${(portrait ? 0 : right ? -1 : 1) * (1 - k) * 8}deg) scale(${0.94 + 0.06 * k})`,
        opacity: interpolate(k, [0, 0.3], [0, 1], clamp),
      }}
    >
      <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: '#eae6dc', borderBottom: '1px solid rgba(16,21,24,0.1)', display: 'flex', alignItems: 'center', padding: `0 ${1.4 * u}px`, gap: 0.8 * u}}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{width: 1.1 * u, height: 1.1 * u, borderRadius: '50%', background: 'rgba(16,21,24,0.18)'}} />
        ))}
        <div style={{marginLeft: 2 * u, flex: 1, maxWidth: '55%', height: 2 * u, borderRadius: u, background: '#f4f2ec', display: 'flex', alignItems: 'center', padding: `0 ${1.2 * u}px`, fontFamily: pal.sans, fontSize: 1.35 * u, color: '#4a5357'}}>
          {s.url ?? ''}
        </div>
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: bar, bottom: 0}}>
        <SiteFootage s={s} w={winW} h={winH - bar} />
      </div>
    </div>
  );
  const textW = portrait ? width - 16 * u : width * (1 - (s.size ?? 0.6)) - 16 * u;
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'ink'} glow={right ? [0.8, 0.5] : [0.2, 0.5]} />
      <AbsoluteFill style={exit}>
        {win}
        <div
          style={{
            position: 'absolute',
            width: textW,
            ...(portrait ? {left: 8 * u, top: 11 * u} : {top: 0, bottom: 0, [right ? 'left' : 'right']: 8 * u, display: 'flex', flexDirection: 'column', justifyContent: 'center'}),
          }}
        >
          {s.eyebrow ? <Eyebrow text={s.eyebrow} size={(portrait ? 2.3 : 1.7) * u} color={pal.thread} font={pal.sans} at={0.3} dot={pal.thread} /> : null}
          <div style={{fontFamily: pal.serif, fontSize: (s.titleSize ?? (portrait ? 7 : 5)) * u, lineHeight: 1.12, color: pal.fg, marginTop: 2.2 * u, letterSpacing: -0.05 * u}}>
            {s.title.split('\n').map((l, i) => (
              <Rise key={i} at={0.45 + i * 0.16}>{l}</Rise>
            ))}
          </div>
          {s.body ? (
            <Lift at={0.9} style={{marginTop: 2.4 * u}}>
              <div style={{fontFamily: pal.sans, fontSize: (portrait ? 3 : 1.95) * u, lineHeight: 1.5, color: pal.muted}}>{s.body}</div>
            </Lift>
          ) : null}
          {s.chips && s.chips.length ? (
            <div style={{display: 'flex', flexWrap: 'wrap', gap: 1 * u, marginTop: 3 * u}}>
              {s.chips.map((c, i) => (
                <Lift key={i} at={1.1 + i * 0.1} px={10}>
                  <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2.5 : 1.6) * u, color: pal.fg, border: `1px solid ${pal.line}`, borderRadius: 4 * u, padding: `${0.6 * u}px ${1.5 * u}px`}}>{c}</div>
                </Lift>
              ))}
            </div>
          ) : null}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Voice: the thread becomes a live waveform; a short demo dialogue types in beside it.
export const SpVoice: React.FC<{s: SpVoiceScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'ink');
  const {u, width, portrait} = useLayout();
  const t = useT();
  const exit = useExit(s.duration);
  const bars = portrait ? 34 : 44;
  const waveW = portrait ? width - 16 * u : width * 0.42;
  const waveH = portrait ? 20 * u : 22 * u;
  const lineP = prog(t, 0.2, 0.8, easeIO);
  const grow = prog(t, 0.8, 0.8);
  // speaking envelope: who talks when (dialog times), else idle shimmer
  const speaking = (s.dialog ?? []).some((d) => t >= d.at && t <= d.at + 1.6);
  const amp = (i: number) => {
    const f = i / (bars - 1);
    const shape = Math.sin(f * Math.PI) ** 0.8;
    const n = 0.5 + 0.25 * Math.sin(t * 9 + i * 0.7) + 0.25 * Math.sin(t * 13.3 - i * 1.31);
    const syll = 0.55 + 0.45 * Math.abs(Math.sin(t * 5.2 + Math.sin(i * 0.4)));
    return Math.max(0.05, shape * n * (speaking ? syll : 0.35));
  };
  const barW = (waveW / bars) * 0.42;
  const wave = (
    <div style={{position: 'relative', width: waveW, height: waveH}}>
      <svg width={waveW} height={waveH} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
        <Draw d={`M 0 ${waveH / 2} L ${waveW} ${waveH / 2}`} p={lineP} color={pal.thread} w={Math.max(2, 0.2 * u)} opacity={1 - grow * 0.7} />
        {Array.from({length: bars}).map((_, i) => {
          const x = (waveW / bars) * (i + 0.5);
          const h = Math.max(barW, amp(i) * waveH * grow);
          return <rect key={i} x={x - barW / 2} y={waveH / 2 - h / 2} width={barW} height={h} rx={barW / 2} fill={pal.thread} opacity={0.35 + 0.65 * grow} />;
        })}
      </svg>
    </div>
  );
  const dialog = (
    <div style={{display: 'flex', flexDirection: 'column', gap: 1.8 * u, marginTop: portrait ? 7 * u : 4 * u, width: waveW}}>
      {(s.dialog ?? []).map((d, i) => {
        const k = prog(t, d.at, 0.5);
        const chars = Math.round(interpolate(t, [d.at + 0.1, d.at + 0.1 + d.text.length / 38], [0, d.text.length], clamp));
        const ai = d.side === 'ai';
        return (
          <div key={i} style={{opacity: k, transform: `translateY(${(1 - k) * 12}px)`, alignSelf: ai ? 'flex-end' : 'flex-start', maxWidth: '86%'}}>
            <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2 : 1.35) * u, letterSpacing: 0.25 * u, color: ai ? pal.thread : pal.muted, marginBottom: 0.6 * u, textAlign: ai ? 'right' : 'left'}}>{d.who.toLocaleUpperCase('az')}</div>
            <div
              style={{
                fontFamily: pal.serif,
                fontStyle: ai ? 'italic' : undefined,
                fontSize: (portrait ? 3.6 : 2.4) * u,
                lineHeight: 1.35,
                color: pal.fg,
                borderLeft: ai ? undefined : `${Math.max(2, 0.2 * u)}px solid ${pal.line}`,
                borderRight: ai ? `${Math.max(2, 0.2 * u)}px solid ${pal.thread}` : undefined,
                padding: ai ? `0 ${1.6 * u}px 0 0` : `0 0 0 ${1.6 * u}px`,
                textAlign: ai ? 'right' : 'left',
              }}
            >
              {d.text.slice(0, chars)}
              <span style={{opacity: 0}}>{d.text.slice(chars)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
  const text = (
    <div style={{width: portrait ? width - 16 * u : width * 0.4}}>
      {s.eyebrow ? <Eyebrow text={s.eyebrow} size={(portrait ? 2.3 : 1.7) * u} color={pal.thread} font={pal.sans} dot={pal.thread} /> : null}
      <div style={{fontFamily: pal.serif, fontSize: (s.titleSize ?? (portrait ? 8 : 6.2)) * u, lineHeight: 1.08, color: pal.fg, marginTop: 2 * u, letterSpacing: -0.07 * u}}>
        {s.title.split('\n').map((l, i) => (
          <Rise key={i} at={0.3 + i * 0.16}>{l}</Rise>
        ))}
      </div>
      {s.body ? (
        <Lift at={0.9} style={{marginTop: 2.4 * u}}>
          <div style={{fontFamily: pal.sans, fontSize: (portrait ? 3 : 2) * u, lineHeight: 1.5, color: pal.muted}}>{s.body}</div>
        </Lift>
      ) : null}
    </div>
  );
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'ink'} glow={[0.75, 0.45]} />
      <AbsoluteFill style={{...exit, padding: portrait ? `${11 * u}px ${8 * u}px ${34 * u}px` : `0 ${8 * u}px`, flexDirection: portrait ? 'column' : 'row', alignItems: portrait ? 'flex-start' : 'center', justifyContent: portrait ? 'center' : 'space-between'}}>
        {text}
        <div style={{marginTop: portrait ? 8 * u : 0, display: 'flex', flexDirection: 'column'}}>
          {wave}
          {dialog}
          {s.note ? <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2 : 1.3) * u, color: pal.muted, marginTop: 2.4 * u, letterSpacing: 0.15 * u, opacity: prog(t, 1.2, 0.6)}}>{s.note}</div> : null}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Event card: a big outlined numeral that draws itself, the event name, date and venue.
export const SpEvent: React.FC<{s: SpEventScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'ink');
  const {u, width, height, portrait} = useLayout();
  const t = useT();
  const exit = useExit(s.duration);
  const numSize = (portrait ? 62 : 78) * u;
  const draw = prog(t, 0.2, 2.4, easeIO);
  const fill = prog(t, 2.2, 1.2);
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'ink'} glow={portrait ? [0.7, 0.2] : [0.78, 0.5]} />
      <AbsoluteFill style={exit}>
        {s.numeral ? (
          <svg
            width={portrait ? width : width * 0.5}
            height={portrait ? height * 0.42 : height}
            style={{position: 'absolute', right: portrait ? 0 : 2 * u, top: portrait ? 2 * u : 0, overflow: 'visible'}}
          >
            <text
              x="50%"
              y={portrait ? '84%' : '74%'}
              textAnchor="middle"
              fontFamily={pal.serif}
              fontSize={numSize}
              fill={pal.thread}
              fillOpacity={fill * 0.16}
              stroke={pal.thread}
              strokeWidth={Math.max(2, 0.28 * u)}
              strokeDasharray={numSize * 4}
              strokeDashoffset={numSize * 4 * (1 - draw)}
              style={{fontStyle: 'italic'}}
            >
              {s.numeral}
            </text>
          </svg>
        ) : null}
        <div
          style={{
            position: 'absolute',
            left: 8 * u,
            width: portrait ? width - 16 * u : width * 0.52,
            ...(portrait ? {bottom: 36 * u} : {top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center'}),
          }}
        >
          {s.badge ? (
            <Lift at={0.2}>
              <div style={{display: 'inline-block', fontFamily: pal.sans, fontWeight: 600, fontSize: (portrait ? 2.3 : 1.6) * u, letterSpacing: 0.3 * u, color: pal.bg, background: pal.thread, borderRadius: 4 * u, padding: `${0.7 * u}px ${1.8 * u}px`}}>
                {s.badge}
              </div>
            </Lift>
          ) : null}
          {s.eyebrow ? (
            <div style={{marginTop: 3 * u}}>
              <Eyebrow text={s.eyebrow} size={(portrait ? 2.3 : 1.7) * u} color={pal.muted} font={pal.sans} at={0.35} />
            </div>
          ) : null}
          <div style={{fontFamily: pal.serif, fontSize: (s.nameSize ?? (portrait ? 7.6 : 6.2)) * u, lineHeight: 1.06, color: pal.fg, marginTop: 2 * u, letterSpacing: -0.06 * u}}>
            {s.name.split('\n').map((l, i) => (
              <Rise key={i} at={0.5 + i * 0.16}>{l}</Rise>
            ))}
          </div>
          {s.kicker ? (
            <Rise at={0.95} style={{marginTop: 1.4 * u}}>
              <div style={{fontFamily: pal.serif, fontStyle: 'italic', fontSize: (portrait ? 5 : 3.8) * u, color: pal.thread}}>{s.kicker}</div>
            </Rise>
          ) : null}
          <div style={{height: 1, background: pal.line, marginTop: 3.5 * u, transformOrigin: 'left', transform: `scaleX(${prog(t, 1.1, 0.9)})`}} />
          <div style={{display: 'flex', gap: (portrait ? 5 : 5) * u, marginTop: 2.6 * u, flexWrap: 'wrap'}}>
            {(s.facts ?? []).map((f, i) => (
              <Lift key={i} at={1.3 + i * 0.15}>
                <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2 : 1.4) * u, letterSpacing: 0.25 * u, color: pal.muted}}>{f.label.toLocaleUpperCase('az')}</div>
                <div style={{fontFamily: pal.sans, fontWeight: 500, fontSize: (portrait ? 4.2 : 3) * u, color: pal.fg, marginTop: 0.6 * u, letterSpacing: 0.05 * u}}>{f.value}</div>
              </Lift>
            ))}
          </div>
          {s.theme ? (
            <Lift at={1.9} style={{marginTop: 3.4 * u}}>
              <div style={{fontFamily: pal.serif, fontStyle: 'italic', fontSize: (portrait ? 3.4 : 2.3) * u, color: pal.muted, lineHeight: 1.35}}>{s.theme}</div>
            </Lift>
          ) : null}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Talk: agenda slot. Big time circled by the thread, talk title, speaker.
export const SpTalk: React.FC<{s: SpTalkScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'paper');
  const {u, portrait} = useLayout();
  const t = useT();
  const exit = useExit(s.duration);
  const timeSize = (portrait ? 20 : 17) * u;
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'paper'} glow={[0.2, 0.75]} />
      <AbsoluteFill style={{...exit, padding: portrait ? `${12 * u}px ${8 * u}px ${34 * u}px` : `0 ${9 * u}px`, flexDirection: portrait ? 'column' : 'row', alignItems: portrait ? 'flex-start' : 'center', justifyContent: 'center', gap: (portrait ? 7 : 8) * u}}>
        <div style={{flexShrink: 0}}>
          {s.eyebrow ? <Eyebrow text={s.eyebrow} size={(portrait ? 2.3 : 1.7) * u} color={pal.thread} font={pal.sans} dot={pal.thread} /> : null}
          <div style={{marginTop: 2.5 * u, fontFamily: pal.serif, fontSize: timeSize, lineHeight: 1, color: pal.fg, letterSpacing: -0.05 * timeSize}}>
            <Rise at={0.3} dur={0.9}>
              <LoopMark p={prog(t, 1.3, 1.1, easeIO)} color={pal.thread} w={Math.max(2.5, 0.26 * u)}>
                <span style={{padding: `0 ${0.12 * timeSize}px`}}>{s.time}</span>
              </LoopMark>
            </Rise>
          </div>
          {s.stage ? (
            <Lift at={0.8} style={{marginTop: 2.4 * u}}>
              <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2.6 : 1.8) * u, letterSpacing: 0.25 * u, color: pal.muted}}>{s.stage.toLocaleUpperCase('az')}</div>
            </Lift>
          ) : null}
        </div>
        <div style={{flex: portrait ? undefined : 1, alignSelf: portrait ? 'stretch' : undefined, borderLeft: portrait ? undefined : `1px solid ${pal.line}`, borderTop: portrait ? `1px solid ${pal.line}` : undefined, paddingLeft: portrait ? 0 : 6 * u, paddingTop: portrait ? 5 * u : 0}}>
          {s.kicker ? (
            <Lift at={0.6}>
              <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2.3 : 1.7) * u, letterSpacing: 0.25 * u, color: pal.muted}}>{s.kicker.toLocaleUpperCase('az')}</div>
            </Lift>
          ) : null}
          <div style={{fontFamily: pal.serif, fontStyle: 'italic', fontSize: (s.titleSize ?? (portrait ? 7.2 : 5.4)) * u, lineHeight: 1.12, color: pal.fg, marginTop: 1.6 * u, letterSpacing: -0.05 * u}}>
            {s.title.split('\n').map((l, i) => (
              <Rise key={i} at={0.75 + i * 0.16}>{l}</Rise>
            ))}
          </div>
          <Lift at={1.5} style={{marginTop: 4 * u, display: 'flex', alignItems: 'center', gap: 2 * u}}>
            <div style={{width: 5.5 * u, height: 1, background: pal.thread}} />
            <div>
              <div style={{fontFamily: pal.sans, fontWeight: 600, fontSize: (portrait ? 3.8 : 2.6) * u, color: pal.fg}}>{s.speaker}</div>
              {s.role ? <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2.9 : 1.95) * u, color: pal.muted, marginTop: 0.4 * u}}>{s.role}</div> : null}
            </div>
          </Lift>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// End: logo wiped in by the thread, tagline, CTA and a slowly turning seal.
export const SpEnd: React.FC<{s: SpEndScene}> = ({s}) => {
  const pal = usePalette(s.tone ?? 'ink');
  const {u, portrait} = useLayout();
  const t = useT();
  const logoW = (portrait ? 56 : 40) * u;
  const k = prog(t, 0.3, 1.2, easeIO);
  const sweepX = -10 + k * 120; // percent across the logo
  const sealR = (portrait ? 10 : 8.5) * u;
  const sealText = s.seal ?? '';
  return (
    <AbsoluteFill>
      <Ground tone={s.tone ?? 'ink'} glow={[0.5, 0.45]} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', paddingBottom: portrait ? 16 * u : 0}}>
        <div style={{position: 'relative', width: logoW}}>
          <div style={{clipPath: `inset(-10% ${Math.max(0, 100 - sweepX)}% -10% -10%)`}}>
            <Img src={staticFile(s.logo)} style={{width: '100%', display: 'block'}} />
          </div>
          <div style={{position: 'absolute', top: '-12%', bottom: '-12%', left: `${sweepX}%`, width: Math.max(2, 0.3 * u), background: pal.thread, opacity: k > 0 && k < 1 ? 1 : 0, borderRadius: u}} />
        </div>
        {s.tagline ? (
          <Lift at={1.3} style={{marginTop: (portrait ? 6 : 4) * u}}>
            <div style={{fontFamily: pal.serif, fontStyle: 'italic', fontSize: (portrait ? 4.3 : 3.6) * u, color: pal.fg, textAlign: 'center'}}>{s.tagline}</div>
          </Lift>
        ) : null}
        {s.cta ? (
          <Lift at={1.7} style={{marginTop: (portrait ? 6 : 3.6) * u}}>
            <div style={{fontFamily: pal.sans, fontWeight: 600, fontSize: (portrait ? 3.4 : 2.3) * u, color: pal.bg, background: pal.thread, borderRadius: 6 * u, padding: `${1.2 * u}px ${3.4 * u}px`}}>{s.cta}</div>
          </Lift>
        ) : null}
        {s.url ? (
          <Lift at={2} style={{marginTop: (portrait ? 3.6 : 2.4) * u}}>
            <div style={{fontFamily: pal.sans, fontSize: (portrait ? 2.8 : 1.9) * u, letterSpacing: 0.2 * u, color: pal.muted}}>{s.url}</div>
          </Lift>
        ) : null}
      </AbsoluteFill>
      {sealText ? (
        <div
          style={{
            position: 'absolute',
            left: portrait ? 8 * u : undefined,
            right: portrait ? undefined : 6 * u,
            bottom: (portrait ? 38 : 6) * u,
            width: sealR * 2,
            height: sealR * 2,
            opacity: prog(t, 1.6, 0.8),
            transform: `rotate(${t * 14}deg)`,
          }}
        >
          <svg viewBox="0 0 140 140" width="100%" height="100%">
            <defs>
              <path id="sp-seal" d="M 70 70 m -54 0 a 54 54 0 1 1 108 0 a 54 54 0 1 1 -108 0" />
            </defs>
            <circle cx="70" cy="70" r="66" fill="none" stroke={pal.line} strokeWidth="1" />
            <text fontFamily={pal.sans} fontSize="10.5" letterSpacing="1.4" fill={pal.muted}>
              <textPath href="#sp-seal" textLength={339} lengthAdjust="spacing">{sealText}</textPath>
            </text>
            <circle cx="70" cy="70" r="5" fill={pal.thread} />
          </svg>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
