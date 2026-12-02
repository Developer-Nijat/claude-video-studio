// "Situation briefing" scenes for calm, official presentations.
// A calm, official look: deep navy grid, a tricolour stripe, an ECG pulse line as the recurring motif,
// numbered chapters, count-up figures, and screen recordings floating as tilted 3D panes with
// AR-style callouts (dot + leader line + mono label) instead of caption boxes.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {
  BriefChapterScene,
  BriefContactScene,
  BriefPaneScene,
  BriefPrinciplesScene,
  BriefPulseScene,
  BriefRoadmapScene,
  BriefStatsScene,
  BriefTerminalScene,
} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.45, 0, 0.2, 1);
const MONO = "'Cascadia Mono', Consolas, monospace";
/** Stripe / mark colours: theme.stripe (1-3 colours), else the theme's accents. */
const stripeOf = (t: {accent: string; accent2?: string; stripe?: string[]}): string[] => {
  const c = t.stripe && t.stripe.length ? t.stripe : [t.accent2 ?? t.accent, t.accent, t.accent2 ?? t.accent];
  return [0, 1, 2].map((i) => c[i % c.length]);
};
const TONE: Record<string, string> = {ok: '#22C55E', err: '#F04452', warn: '#F5A524'};

const useU = () => {
  const {width, height} = useVideoConfig();
  return {width, height, u: Math.min(width, height) / 100};
};

/** Spring 0..1 starting at `at` seconds. */
const useIn = (at = 0, dur = 0.7) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - at * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * dur)});
};

/** Fade out over the last frames of the scene. */
const useOut = (frames = 8) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return interpolate(frame, [durationInFrames - frames, durationInFrames], [1, 0], clamp);
};

// ---------- ECG pulse ----------

/** One heartbeat over a period of 1: flat, P wave, QRS spike, T wave. Returns -1..1 (up is positive). */
const beat = (p: number): number => {
  const g = (c: number, w: number) => Math.exp(-((p - c) ** 2) / (2 * w * w));
  return 0.12 * g(0.3, 0.025) - 0.18 * g(0.43, 0.008) + 1.0 * g(0.46, 0.009) - 0.32 * g(0.49, 0.01) + 0.22 * g(0.66, 0.04);
};

const ecgPath = (w: number, period: number, amp: number, offset = 0, step = 3): string => {
  let d = '';
  for (let x = 0; x <= w; x += step) {
    const p = (((x + offset) / period) % 1 + 1) % 1;
    d += `${x === 0 ? 'M' : 'L'}${x.toFixed(1)},${(-beat(p) * amp).toFixed(1)}`;
  }
  return d;
};

/** A thin pulse trace scrolling right-to-left (bottom of every briefing scene). */
const Trace: React.FC<{y: number; opacity?: number; color?: string}> = ({y, opacity = 0.22, color}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {width, u} = useU();
  const period = 34 * u;
  return (
    <svg width={width} height={8 * u} style={{position: 'absolute', left: 0, top: y - 4 * u, opacity}}>
      <g transform={`translate(0 ${4 * u})`}>
        <path d={ecgPath(width, period, 3 * u, frame * 2.2)} fill="none" stroke={color ?? theme.accent} strokeWidth={Math.max(1.5, 0.18 * u)} strokeLinejoin="round" />
      </g>
    </svg>
  );
};

// ---------- backdrop + HUD ----------

export const BriefBackdrop: React.FC<{tag?: string; trace?: boolean}> = ({tag, trace: traceProp}) => {
  const theme = useContext(ThemeContext);
  const trace = (traceProp ?? true) && theme.trace !== false;
  const frame = useCurrentFrame();
  const {width, height, u} = useU();
  const grid = 6 * u;
  const drift = (frame * 0.15) % grid;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: `radial-gradient(120% 90% at 70% 20%, ${theme.background2} 0%, ${theme.background} 62%)`}} />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)`,
          backgroundSize: `${grid}px ${grid}px`,
          backgroundPosition: `${-drift}px ${-drift * 0.4}px`,
          maskImage: 'radial-gradient(90% 80% at 55% 40%, black 30%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(90% 80% at 55% 40%, black 30%, transparent 100%)',
        }}
      />
      {/* colour stripe */}
      <div style={{position: 'absolute', left: 0, top: 0, width, height: Math.max(4, 0.45 * u), display: 'flex'}}>
        {stripeOf(theme).map((c, i) => (
          <div key={i} style={{flex: 1, background: c}} />
        ))}
      </div>
      {theme.label ? (
        <div style={{position: 'absolute', left: 4 * u, top: 3.2 * u, fontFamily: MONO, fontSize: 1.25 * u, letterSpacing: 0.3 * u, color: theme.muted, opacity: 0.75}}>{theme.label}</div>
      ) : null}
      {tag ? (
        <div style={{position: 'absolute', right: 4 * u, top: 3.2 * u, fontFamily: MONO, fontSize: 1.25 * u, letterSpacing: 0.3 * u, color: theme.muted, opacity: 0.75}}>{tag}</div>
      ) : null}
      {trace ? <Trace y={height - 5 * u} /> : null}
    </AbsoluteFill>
  );
};

/** A simple mark: three rising bars in the stripe colours. */
export const BarsMark: React.FC<{size: number; grow?: number}> = ({size, grow = 1}) => {
  const c = stripeOf(useContext(ThemeContext));
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      {[0.42, 0.68, 1].map((h, i) => {
        const hh = 16 * h * grow;
        return <rect key={i} x={3 + i * 6.6} y={20 - hh} width={4.4} height={hh} rx={2.2} fill={c[i]} />;
      })}
    </svg>
  );
};

const Heading: React.FC<{text: string; size: number; at?: number; color?: string; weight?: number}> = ({text, size, at = 0, color, weight = 700}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const lines = text.split('\n');
  let k = 0;
  return (
    <div style={{fontFamily: theme.headingFont, fontWeight: weight, fontSize: size, lineHeight: 1.08, letterSpacing: -0.01 * size, color: color ?? theme.text}}>
      {lines.map((ln, li) => (
        <div key={li} style={{display: 'flex', flexWrap: 'wrap'}}>
          {ln.split(' ').map((w, i) => {
            const p = spring({frame: frame - (at + 0.045 * k++) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.7)});
            return (
              <span key={i} style={{display: 'inline-block', marginRight: '0.24em', opacity: p, transform: `translateY(${(1 - p) * 0.4 * size}px)`, clipPath: 'inset(-10% -5% -20% -5%)'}}>
                {w}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

const Mono: React.FC<{text: string; size: number; at?: number; color?: string; spacing?: number}> = ({text, size, at = 0, color, spacing = 0.18}) => {
  const theme = useContext(ThemeContext);
  const p = useIn(at, 0.6);
  return (
    <div style={{fontFamily: MONO, fontSize: size, letterSpacing: spacing * size, color: color ?? theme.accent, opacity: p, transform: `translateX(${(1 - p) * -size}px)`, textTransform: 'uppercase'}}>{text}</div>
  );
};

// ---------- terminal (opening) ----------

export const BriefTerminal: React.FC<{s: BriefTerminalScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useU();
  const t = frame / fps;
  const out = useOut();
  const size = 2.3 * u;
  const cps = 38;
  const titleAt = s.titleAt ?? 3;
  const lift = interpolate(t, [titleAt - 0.2, titleAt + 0.6], [0, 1], {...clamp, easing: ease});
  let lastVisible = -1;
  const rows = s.lines.map((ln, i) => {
    const n = Math.max(0, Math.floor((t - ln.at) * (ln.speed ?? cps)));
    if (t >= ln.at) lastVisible = i;
    return {ln, shown: ln.text.slice(0, n), typing: n < ln.text.length};
  });
  const blink = Math.floor(t * 2.2) % 2 === 0;
  return (
    <AbsoluteFill style={{opacity: out}}>
      <BriefBackdrop trace={false} />
      <div style={{position: 'absolute', left: width * 0.14, top: interpolate(lift, [0, 1], [height * 0.4, height * 0.2]), opacity: interpolate(lift, [0, 1], [1, 0.45])}}>
        {rows.map(({ln, shown, typing}, i) =>
          t >= ln.at ? (
            <div key={i} style={{fontFamily: MONO, fontSize: size, lineHeight: 1.7, color: ln.tone ? TONE[ln.tone] ?? theme.muted : theme.muted, whiteSpace: 'pre'}}>
              {shown}
              {i === lastVisible && (typing || blink) ? <span style={{display: 'inline-block', width: size * 0.55, height: size * 1.05, marginLeft: size * 0.1, verticalAlign: 'text-bottom', background: theme.text, opacity: 0.8}} /> : null}
            </div>
          ) : null,
        )}
      </div>
      <div style={{position: 'absolute', left: width * 0.14, right: width * 0.1, top: height * 0.5}}>
        {t >= titleAt - 0.1 ? <Heading text={s.title} size={7.4 * u} at={titleAt} /> : null}
        {s.subtitle && t >= titleAt + 0.4 ? (
          <div style={{marginTop: 2.4 * u, maxWidth: width * 0.72}}>
            <Heading text={s.subtitle} size={3 * u} at={titleAt + 0.5} color={theme.muted} weight={400} />
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------- pulse (title) ----------

export const BriefPulse: React.FC<{s: BriefPulseScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useU();
  const t = frame / fps;
  const out = useOut();
  const draw = interpolate(t, [0.1, 1.7], [0, 1], {...clamp, easing: Easing.bezier(0.3, 0, 0.3, 1)});
  const period = width / 2.2;
  const amp = 9 * u;
  const offset = period * 0.5 - width / 2 + period * 0.46; // a spike sits at the centre
  const path = ecgPath(width, period, amp, -offset + period * 0.5, 2);
  const headX = width * draw;
  const headP = ((((headX - offset + period * 0.5) / period) % 1) + 1) % 1;
  const headY = height * 0.36 - beat(headP) * amp;
  const settle = interpolate(t, [1.7, 2.4], [1, 0.28], clamp);
  const mark = useIn(1.5, 0.9);
  return (
    <AbsoluteFill style={{opacity: out}}>
      <BriefBackdrop trace={false} />
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        <defs>
          <linearGradient id="pulseFade" x1="0" x2="1">
            <stop offset="0" stopColor={theme.accent} stopOpacity="0" />
            <stop offset="0.35" stopColor={theme.accent} stopOpacity="1" />
            <stop offset="1" stopColor={theme.accent} stopOpacity="1" />
          </linearGradient>
          <clipPath id="pulseClip">
            <rect x={0} y={-height} width={headX} height={height * 2} />
          </clipPath>
        </defs>
        <g transform={`translate(0 ${height * 0.36})`} clipPath="url(#pulseClip)" opacity={settle}>
          <path d={path} fill="none" stroke="url(#pulseFade)" strokeWidth={0.35 * u} strokeLinejoin="round" style={{filter: `drop-shadow(0 0 ${0.8 * u}px ${theme.accent})`}} />
        </g>
        {draw < 1 ? <circle cx={headX} cy={headY} r={0.7 * u} fill="#FFFFFF" style={{filter: `drop-shadow(0 0 ${1.2 * u}px ${theme.accent})`}} /> : null}
      </svg>
      <div style={{position: 'absolute', left: 0, right: 0, top: height * 0.47, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 2 * u, opacity: mark, transform: `scale(${0.9 + 0.1 * mark})`}}>
          <BarsMark size={8 * u} grow={mark} />
          <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 8 * u, letterSpacing: -0.02 * 8 * u, color: theme.text}}>{s.name}</div>
        </div>
        {s.tagline && t > 2 ? (
          <div style={{marginTop: 3 * u, display: 'flex', justifyContent: 'center'}}>
            <Heading text={s.tagline} size={3.6 * u} at={2.1} color={theme.text} weight={600} />
          </div>
        ) : null}
        {s.subtitle && t > 2.6 ? (
          <div style={{marginTop: 1.6 * u, maxWidth: width * 0.56, textAlign: 'center', fontFamily: theme.font, fontSize: 2.1 * u, lineHeight: 1.45, color: theme.muted, opacity: interpolate(t, [2.7, 3.3], [0, 1], clamp)}}>{s.subtitle}</div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------- chapter card ----------

export const BriefChapter: React.FC<{s: BriefChapterScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useU();
  const t = frame / fps;
  const out = useOut();
  const p = useIn(0.05, 0.8);
  const line = interpolate(t, [0.15, 1.2], [0, 1], {...clamp, easing: ease});
  const lw = width * 0.5;
  const period = lw / 1.3;
  return (
    <AbsoluteFill style={{opacity: out}}>
      <BriefBackdrop tag={s.tag} />
      <div style={{position: 'absolute', left: width * 0.14, top: height * 0.3}}>
        <div style={{fontFamily: MONO, fontSize: 13 * u, fontWeight: 300, lineHeight: 1, color: 'transparent', WebkitTextStroke: `${Math.max(1.5, 0.16 * u)}px ${theme.accent}`, opacity: p, transform: `translateX(${(1 - p) * -4 * u}px)`}}>{s.index}</div>
        <svg width={lw} height={10 * u} style={{display: 'block', marginTop: 1 * u, marginBottom: 1.5 * u}}>
          <defs>
            <clipPath id={`ch${s.index}`}>
              <rect x={0} y={-10 * u} width={lw * line} height={20 * u} />
            </clipPath>
          </defs>
          <g transform={`translate(0 ${6 * u})`} clipPath={`url(#ch${s.index})`}>
            <path d={ecgPath(lw, period, 4 * u, period * 0.1)} fill="none" stroke={theme.accent} strokeWidth={0.25 * u} strokeLinejoin="round" style={{filter: `drop-shadow(0 0 ${0.5 * u}px ${theme.accent})`}} />
          </g>
        </svg>
        <Heading text={s.title} size={6.4 * u} at={0.3} />
        {s.subtitle ? (
          <div style={{marginTop: 1.6 * u, maxWidth: width * 0.6}}>
            <Heading text={s.subtitle} size={2.6 * u} at={0.6} color={theme.muted} weight={400} />
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------- count-up figures ----------

const fmt = (v: number, decimals: number) => {
  const fixed = v.toFixed(decimals);
  const [i, d] = fixed.split('.');
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return d ? `${int},${d}` : int;
};

export const BriefStats: React.FC<{s: BriefStatsScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useU();
  const t = frame / fps;
  const out = useOut();
  const n = s.items.length;
  const colW = (width * 0.76) / n;
  return (
    <AbsoluteFill style={{opacity: out}}>
      <BriefBackdrop tag={s.tag} />
      <div style={{position: 'absolute', left: width * 0.12, top: height * 0.2, right: width * 0.12}}>
        {s.eyebrow ? <Mono text={s.eyebrow} size={1.6 * u} /> : null}
        {s.title ? (
          <div style={{marginTop: 1.4 * u}}>
            <Heading text={s.title} size={4.6 * u} at={0.15} />
          </div>
        ) : null}
      </div>
      <div style={{position: 'absolute', left: width * 0.12, top: height * 0.43, display: 'flex'}}>
        {s.items.map((it, i) => {
          const at = 0.5 + i * 0.25;
          const p = spring({frame: frame - at * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.6)});
          const count = interpolate(t, [at, at + 1.4], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
          const v = it.count === false ? it.value : it.value * count;
          return (
            <div key={i} style={{width: colW, paddingLeft: 2.4 * u, borderLeft: `${Math.max(1, 0.12 * u)}px solid rgba(255,255,255,${0.18 * p})`, opacity: p, transform: `translateY(${(1 - p) * 3 * u}px)`}}>
              <div style={{display: 'flex', alignItems: 'baseline', gap: 0.8 * u}}>
                <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 11 * u, lineHeight: 1, color: i === s.highlight ? theme.accent : theme.text, fontVariantNumeric: 'tabular-nums'}}>
                  {it.prefix ?? ''}
                  {fmt(v, it.decimals ?? 0)}
                </div>
                {it.suffix ? <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 3.6 * u, color: theme.muted}}>{it.suffix}</div> : null}
              </div>
              <div style={{marginTop: 1.4 * u, fontFamily: MONO, fontSize: 1.5 * u, letterSpacing: 0.12 * u, color: theme.accent, textTransform: 'uppercase'}}>{it.label}</div>
              {it.note ? <div style={{marginTop: 0.8 * u, fontFamily: theme.font, fontSize: 1.8 * u, lineHeight: 1.4, color: theme.muted, maxWidth: colW * 0.86}}>{it.note}</div> : null}
            </div>
          );
        })}
      </div>
      {s.note ? (
        <div style={{position: 'absolute', left: width * 0.12, right: width * 0.12, top: height * 0.74, fontFamily: theme.font, fontSize: 2.1 * u, lineHeight: 1.5, color: theme.text, opacity: interpolate(t, [1.6, 2.2], [0, 0.85], clamp)}}>{s.note}</div>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------- tilted screen pane with callouts ----------

type Cam = {t: number; zoom: number; x: number; y: number};
const camAt = (cams: Cam[] | undefined, t: number): Cam => {
  const k = (cams && cams.length ? [...cams] : [{t: 0, zoom: 1, x: 0.5, y: 0.5}]).sort((a, b) => a.t - b.t);
  if (t <= k[0].t) return k[0];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].t) {
      const a = k[i - 1], b = k[i];
      const p = ease((t - a.t) / Math.max(1e-6, b.t - a.t));
      return {t, zoom: a.zoom + (b.zoom - a.zoom) * p, x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p};
    }
  }
  return k[k.length - 1];
};

const Footage: React.FC<{s: BriefPaneScene}> = ({s}) => {
  const {fps} = useVideoConfig();
  const parts = s.parts && s.parts.length ? s.parts : [{start: s.start ?? 0, rate: s.rate, duration: s.duration}];
  let from = 0;
  return (
    <AbsoluteFill>
      {parts.map((p, i) => {
        const dur = Math.max(1, Math.round(p.duration * fps));
        const el = (
          <Sequence key={i} from={from} durationInFrames={i === parts.length - 1 ? undefined : dur} layout="none">
            <OffthreadVideo src={staticFile(s.file)} trimBefore={Math.round((p.start ?? 0) * fps)} playbackRate={p.rate ?? 1} muted style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'}} />
          </Sequence>
        );
        from += dur;
        return el;
      })}
    </AbsoluteFill>
  );
};

export const BriefPane: React.FC<{s: BriefPaneScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, height, u} = useU();
  const t = frame / fps;
  const out = useOut();
  const right = (s.side ?? 'right') === 'right';
  const aspect = s.aspect ?? 2160 / 1216;
  const pw = width * (s.size ?? 0.6);
  const ph = pw / aspect;
  const cx = right ? width * 0.635 : width * 0.365;
  const cy = height * 0.47;
  const enter = spring({frame, fps, config: {damping: 22, stiffness: 70, mass: 1}});
  const prog = frame / Math.max(1, durationInFrames);
  const tilt = s.tilt ?? 11;
  const rotY = (right ? -1 : 1) * (tilt - tilt * 0.45 * prog) * (0.6 + 0.4 * enter);
  const rotX = 3 - 1.5 * prog;
  const c = camAt(s.cam, t);
  // callout anchor position on the pane after the camera zoom (origin at the focus point)
  const place = (x: number, y: number) => ({x: c.x + (x - c.x) * c.zoom, y: c.y + (y - c.y) * c.zoom});
  const textW = width * 0.25;
  return (
    <AbsoluteFill style={{opacity: out}}>
      <BriefBackdrop tag={s.tag} />
      {/* glow under the pane */}
      <div style={{position: 'absolute', left: cx - pw * 0.55, top: cy - ph * 0.4, width: pw * 1.1, height: ph * 0.95, borderRadius: '50%', background: `radial-gradient(closest-side, ${theme.accent2 ?? theme.accent}33, transparent)`, filter: `blur(${6 * u}px)`, opacity: enter}} />
      <div style={{position: 'absolute', inset: 0, perspective: width * 1.3}}>
        <div
          style={{
            position: 'absolute', left: cx - pw / 2, top: cy - ph / 2, width: pw, height: ph,
            transformStyle: 'preserve-3d',
            transform: `translateZ(${(1 - enter) * -30 * u}px) rotateY(${rotY}deg) rotateX(${rotX}deg)`,
            opacity: enter,
          }}
        >
          <div style={{position: 'absolute', inset: 0, borderRadius: 1.1 * u, overflow: 'hidden', background: '#F3F5F9', boxShadow: `0 ${3 * u}px ${8 * u}px rgba(0,0,0,0.6), 0 0 0 ${Math.max(1, 0.1 * u)}px rgba(255,255,255,0.16)`}}>
            <div style={{position: 'absolute', inset: 0, transformOrigin: `${c.x * 100}% ${c.y * 100}%`, transform: `scale(${c.zoom})`}}>
              <Footage s={s} />
            </div>
            {/* glass sheen */}
            <div style={{position: 'absolute', inset: 0, background: `linear-gradient(${right ? 115 : 65}deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 35%)`}} />
          </div>
          {/* callouts live in the pane plane */}
          {(s.callouts ?? []).map((co, i) => {
            const dur = co.dur ?? (durationInFrames / fps - co.t);
            const pin = spring({frame: frame - co.t * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.5)});
            const pout = interpolate(t, [co.t + dur - 0.3, co.t + dur], [1, 0], clamp);
            const a = pin * pout;
            if (a <= 0.001) return null;
            const pt = place(co.x, co.y);
            const ax = pt.x * pw, ay = pt.y * ph;
            const lx = ax + (co.dx ?? 0.1) * pw, ly = ay + (co.dy ?? -0.1) * ph;
            const ring = 1 + ((t - co.t) * 1.4) % 1;
            const lineP = interpolate(pin, [0, 1], [0, 1]);
            const leftLabel = (co.dx ?? 0.1) < 0;
            return (
              <div key={i} style={{position: 'absolute', inset: 0, opacity: a, pointerEvents: 'none'}}>
                <svg width={pw} height={ph} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
                  <circle cx={ax} cy={ay} r={1.1 * u * ring} fill="none" stroke={theme.accent} strokeWidth={0.18 * u} opacity={2 - ring} />
                  <circle cx={ax} cy={ay} r={0.55 * u} fill={theme.accent} stroke="#0B1220" strokeWidth={0.15 * u} />
                  <line x1={ax} y1={ay} x2={ax + (lx - ax) * lineP} y2={ay + (ly - ay) * lineP} stroke={theme.accent} strokeWidth={0.18 * u} />
                </svg>
                <div
                  style={{
                    position: 'absolute', top: ly, left: lx,
                    transform: `translate(${leftLabel ? '-100%' : '0'}, -50%)`,
                    padding: `${0.7 * u}px ${1.2 * u}px`, borderRadius: 0.5 * u,
                    background: 'rgba(7,12,24,0.92)', border: `${Math.max(1, 0.12 * u)}px solid ${theme.accent}`,
                    fontFamily: MONO, fontSize: 1.55 * u, letterSpacing: 0.04 * u, color: '#FFFFFF', whiteSpace: 'nowrap',
                    boxShadow: `0 ${0.6 * u}px ${2 * u}px rgba(0,0,0,0.45)`,
                  }}
                >
                  {co.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {/* text block on the free side */}
      <div style={{position: 'absolute', zIndex: 2, top: height * 0.17, width: textW, ...(right ? {left: width * 0.045} : {right: width * 0.045})}}>
        {s.eyebrow ? <Mono text={s.eyebrow} size={1.45 * u} /> : null}
        <div style={{marginTop: 1.4 * u}}>
          <Heading text={s.title} size={(s.titleSize ?? 4.2) * u} at={0.2} />
        </div>
        {s.body ? (
          <div style={{marginTop: 2 * u, fontFamily: theme.font, fontSize: 1.95 * u, lineHeight: 1.5, color: theme.muted, opacity: interpolate(t, [0.6, 1.2], [0, 1], clamp)}}>{s.body}</div>
        ) : null}
        {s.chips ? (
          <div style={{marginTop: 2.4 * u, display: 'flex', flexDirection: 'column', gap: 1 * u}}>
            {s.chips.map((ch, i) => {
              const p = spring({frame: frame - (1 + i * 0.18) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.5)});
              return (
                <div key={i} style={{display: 'flex', alignItems: 'center', gap: 1 * u, opacity: p, transform: `translateX(${(1 - p) * -2 * u}px)`, fontFamily: theme.font, fontSize: 1.85 * u, color: theme.text}}>
                  <div style={{width: 0.8 * u, height: 0.8 * u, borderRadius: '50%', background: theme.accent, boxShadow: `0 0 ${0.8 * u}px ${theme.accent}`}} />
                  {ch}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
      {s.note ? (
        <div style={{position: 'absolute', right: 4 * u, bottom: 2.2 * u, fontFamily: MONO, fontSize: 1.2 * u, color: theme.muted, opacity: 0.8}}>{s.note}</div>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------- principles / numbered list ----------

export const BriefPrinciples: React.FC<{s: BriefPrinciplesScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useU();
  const out = useOut();
  const list = s.layout === 'list';
  const stagger = s.stagger ?? (list ? 0.45 : 0.35);
  return (
    <AbsoluteFill style={{opacity: out}}>
      <BriefBackdrop tag={s.tag} />
      <div style={{position: 'absolute', left: width * 0.1, right: width * 0.1, top: height * (list ? 0.13 : 0.18)}}>
        {s.eyebrow ? <Mono text={s.eyebrow} size={1.6 * u} /> : null}
        <div style={{marginTop: 1.4 * u}}>
          <Heading text={s.title} size={4.6 * u} at={0.15} />
        </div>
      </div>
      <div
        style={{
          position: 'absolute', left: width * 0.1, right: width * 0.1, top: height * (list ? 0.32 : 0.4),
          display: 'flex', flexDirection: list ? 'column' : 'row', gap: list ? 2.2 * u : 3 * u,
        }}
      >
        {s.items.map((it, i) => {
          const at = 0.6 + i * stagger;
          const p = spring({frame: frame - at * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.7)});
          const bar = interpolate(frame, [at * fps, (at + 0.8) * fps], [0, 1], {...clamp, easing: ease});
          return (
            <div key={i} style={{flex: list ? undefined : 1, display: 'flex', flexDirection: list ? 'row' : 'column', gap: list ? 2.4 * u : 0, opacity: p, transform: `translateY(${(1 - p) * 2.5 * u}px)`}}>
              <div style={{fontFamily: MONO, fontSize: list ? 2.2 * u : 2.2 * u, color: theme.accent, minWidth: list ? 4 * u : undefined}}>{String(i + 1).padStart(2, '0')}</div>
              {list ? null : <div style={{height: Math.max(2, 0.2 * u), width: `${bar * 100}%`, background: `linear-gradient(90deg, ${theme.accent}, transparent)`, margin: `${1.2 * u}px 0 ${1.8 * u}px`}} />}
              <div style={{flex: 1}}>
                <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: (list ? 2.6 : 3.8) * u, color: theme.text, lineHeight: 1.15}}>{it.title}</div>
                {it.text ? <div style={{marginTop: 0.9 * u, fontFamily: theme.font, fontSize: (list ? 1.9 : 2.4) * u, lineHeight: 1.5, color: theme.muted, maxWidth: list ? width * 0.68 : undefined}}>{it.text}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------- roadmap ----------

export const BriefRoadmap: React.FC<{s: BriefRoadmapScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useU();
  const t = frame / fps;
  const out = useOut();
  const n = s.stages.length;
  const left = width * 0.1, span = width * 0.8;
  const y = height * 0.47;
  const colW = span / n;
  const nodeX = (i: number) => left + colW * i + colW * 0.08;
  const doneCount = s.stages.filter((st) => st.state === 'done').length;
  const fillTo = doneCount > 0 ? nodeX(Math.min(n - 1, doneCount)) : left;
  const fill = interpolate(t, [0.6, 1.8], [0, 1], {...clamp, easing: ease});
  const color = (st: string) => (st === 'done' ? theme.accent : st === 'wait' ? '#F5A524' : theme.muted);
  return (
    <AbsoluteFill style={{opacity: out}}>
      <BriefBackdrop tag={s.tag} />
      <div style={{position: 'absolute', left: width * 0.1, right: width * 0.1, top: height * 0.16}}>
        {s.eyebrow ? <Mono text={s.eyebrow} size={1.6 * u} /> : null}
        <div style={{marginTop: 1.4 * u}}>
          <Heading text={s.title} size={4.6 * u} at={0.15} />
        </div>
      </div>
      <div style={{position: 'absolute', left, top: y - 0.15 * u, width: span, height: 0.3 * u, background: 'rgba(255,255,255,0.14)'}} />
      <div style={{position: 'absolute', left, top: y - 0.15 * u, width: (fillTo - left) * fill, height: 0.3 * u, background: theme.accent, boxShadow: `0 0 ${1 * u}px ${theme.accent}`}} />
      {s.stages.map((st, i) => {
        const at = 0.5 + i * 0.45;
        const p = spring({frame: frame - at * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.6)});
        const x = nodeX(i);
        const col = color(st.state);
        const pulse = st.state === 'wait' ? 1 + 0.6 * ((t * 0.9) % 1) : 1;
        return (
          <React.Fragment key={i}>
            {st.state === 'wait' ? (
              <div style={{position: 'absolute', left: x - 1.4 * u * pulse, top: y - 1.4 * u * pulse, width: 2.8 * u * pulse, height: 2.8 * u * pulse, borderRadius: '50%', border: `${0.2 * u}px solid ${col}`, opacity: (1.6 - pulse) * p}} />
            ) : null}
            <div style={{position: 'absolute', left: x - 1.4 * u, top: y - 1.4 * u, width: 2.8 * u, height: 2.8 * u, borderRadius: '50%', background: st.state === 'done' ? col : '#0A1222', border: `${0.3 * u}px solid ${col}`, transform: `scale(${p})`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              {st.state === 'done' ? (
                <svg width={1.6 * u} height={1.6 * u} viewBox="0 0 24 24" fill="none" stroke="#0A1222" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              ) : null}
            </div>
            <div style={{position: 'absolute', left: x - 1.4 * u, top: y + 3.4 * u, width: colW * 0.86, opacity: p, transform: `translateY(${(1 - p) * 2 * u}px)`}}>
              <div style={{fontFamily: MONO, fontSize: 1.45 * u, letterSpacing: 0.12 * u, color: col, textTransform: 'uppercase'}}>{st.status}</div>
              <div style={{marginTop: 1 * u, fontFamily: theme.headingFont, fontWeight: 700, fontSize: 3 * u, color: theme.text}}>{st.name}</div>
              {st.text ? <div style={{marginTop: 0.9 * u, fontFamily: theme.font, fontSize: 1.85 * u, lineHeight: 1.5, color: theme.muted}}>{st.text}</div> : null}
            </div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};

// ---------- contact / end ----------

export const BriefContact: React.FC<{s: BriefContactScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useU();
  const t = frame / fps;
  const mark = useIn(0.1, 0.9);
  const fadeEnd = useOut(20);
  return (
    <AbsoluteFill style={{opacity: fadeEnd}}>
      <BriefBackdrop />
      <div style={{position: 'absolute', left: 0, right: 0, top: height * 0.24, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.8 * u, opacity: mark, transform: `scale(${0.92 + 0.08 * mark})`}}>
          <BarsMark size={7 * u} grow={mark} />
          <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 7 * u, letterSpacing: -0.14 * u, color: theme.text}}>{s.name}</div>
        </div>
        {s.tagline ? (
          <div style={{marginTop: 2.4 * u}}>
            <Heading text={s.tagline} size={3 * u} at={0.5} color={theme.text} weight={600} />
          </div>
        ) : null}
        {s.lead ? (
          <div style={{marginTop: 5 * u, fontFamily: MONO, fontSize: 1.5 * u, letterSpacing: 0.25 * u, color: theme.accent, opacity: interpolate(t, [0.9, 1.4], [0, 1], clamp), textTransform: 'uppercase'}}>{s.lead}</div>
        ) : null}
        {s.email ? (
          <div style={{marginTop: 1.6 * u, padding: `${1.3 * u}px ${3 * u}px`, borderRadius: 1 * u, border: `${Math.max(1, 0.12 * u)}px solid rgba(255,255,255,0.22)`, background: 'rgba(255,255,255,0.04)', fontFamily: MONO, fontSize: 3 * u, color: theme.text, opacity: interpolate(t, [1.1, 1.7], [0, 1], clamp), transform: `translateY(${interpolate(t, [1.1, 1.7], [1.5 * u, 0], clamp)}px)`}}>{s.email}</div>
        ) : null}
      </div>
      {s.disclaimer ? (
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 9 * u, textAlign: 'center', fontFamily: theme.font, fontSize: 1.6 * u, color: theme.muted, opacity: interpolate(t, [1.6, 2.2], [0, 0.9], clamp)}}>{s.disclaimer}</div>
      ) : null}
      {s.credit ? (
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 6 * u, textAlign: 'center', fontFamily: MONO, fontSize: 1.2 * u, color: theme.muted, opacity: interpolate(t, [1.8, 2.4], [0, 0.7], clamp)}}>{s.credit}</div>
      ) : null}
    </AbsoluteFill>
  );
};
