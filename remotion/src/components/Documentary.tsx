// "Documentary" scenes: a cinematic profile-film style. Near-black field with a deep navy glow, fine film
// grain, a 2.39:1 letterbox in landscape, slow camera drift, focus-pull text (blur to sharp), real footage
// on floating screens with a cool rim light and a floor reflection, and a restrained brand end card.
// Text is large and sparse: one idea per scene. Portrait drops the letterbox and stacks text over screens.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, Sequence, interpolate, random, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {DcEndScene, DcGraphScene, DcHookScene, DcLinesScene, DcMedia, DcMorphScene, DcQuoteScene, DcScreenScene, DcYearScene, Theme} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);

const useLayout = () => {
  const {width, height} = useVideoConfig();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  return {width, height, portrait, u};
};

const mono = (t: Theme) => t.mono ?? 'Consolas, monospace';
const isImage = (f: string) => /\.(png|jpe?g|webp|gif)$/i.test(f);

/** Opacity that fades the scene out over its last frames. */
const useOut = (frames = 8) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return interpolate(frame, [durationInFrames - frames, durationInFrames], [1, 0], clamp);
};

/** Letterbox bar height for a 2.39:1 picture inside the frame (0 in portrait). */
const barHeight = (width: number, height: number, portrait: boolean) => (portrait ? 0 : Math.max(0, (height - width / 2.39) / 2));

// ---------------------------------------------------------------------------------------------
// Stage: background glow, faint perspective grid, grain, vignette and letterbox.

const Grain: React.FC<{seed: number}> = ({seed}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const s = Math.floor(frame / 2) + seed * 97; // new grain every 2 frames
  return (
    <svg width={width} height={height} style={{position: 'absolute', inset: 0, opacity: 0.07, mixBlendMode: 'screen', pointerEvents: 'none'}}>
      <filter id={`dcgrain${seed}`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={s} stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#dcgrain${seed})`} />
    </svg>
  );
};

export const DcStage: React.FC<{seed?: number; letterbox?: boolean; glowX?: number; glowY?: number; grid?: number; children?: React.ReactNode; bars?: number}> = ({
  seed = 1, letterbox = true, glowX = 0.5, glowY = 0.45, grid = 0.5, children, bars = 1,
}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const bh = letterbox ? barHeight(width, height, portrait) * bars : 0;
  const gx = glowX * 100 + Math.sin(t * 0.25 + seed) * 4;
  const gy = glowY * 100 + Math.cos(t * 0.2 + seed) * 3;
  const gridShift = (t * 1.2 * u) % (8 * u);
  return (
    <AbsoluteFill style={{background: theme.background, overflow: 'hidden'}}>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 70% 60% at ${gx}% ${gy}%, ${theme.background2} 0%, transparent 70%)`}} />
      <AbsoluteFill style={{background: `radial-gradient(ellipse 40% 30% at ${gx + 10}% ${gy + 18}%, ${theme.accent}14 0%, transparent 70%)`}} />
      {grid > 0 ? (
        <div style={{position: 'absolute', left: -width * 0.5, right: -width * 0.5, top: height * 0.58, height: height * 0.9, transformOrigin: '50% 0%', transform: 'perspective(900px) rotateX(72deg)',
          backgroundImage: `linear-gradient(${theme.accent}33 1px, transparent 1px), linear-gradient(90deg, ${theme.accent}26 1px, transparent 1px)`,
          backgroundSize: `${8 * u}px ${8 * u}px`, backgroundPosition: `0 ${gridShift}px`, opacity: grid * 0.55,
          maskImage: 'linear-gradient(to bottom, black 0%, transparent 70%)', WebkitMaskImage: 'linear-gradient(to bottom, black 0%, transparent 70%)'}} />
      ) : null}
      {children}
      <AbsoluteFill style={{background: 'radial-gradient(ellipse 85% 80% at 50% 50%, transparent 55%, rgba(0,0,0,0.65) 100%)', pointerEvents: 'none'}} />
      <Grain seed={seed} />
      {bh > 0 ? (
        <>
          <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bh, background: '#000'}} />
          <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: bh, background: '#000'}} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Text: lines that focus in (blur -> sharp, slight rise), with accent words.

const EmText: React.FC<{text: string; em?: string[]}> = ({text, em = []}) => {
  const theme = useContext(ThemeContext);
  if (!em.length) return <>{text}</>;
  const re = new RegExp(`(${em.map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return (
    <>
      {text.split(re).map((part, i) => (em.includes(part) ? <span key={i} style={{color: theme.accent2 ?? theme.accent}}>{part}</span> : <React.Fragment key={i}>{part}</React.Fragment>))}
    </>
  );
};

const FocusLine: React.FC<{text: string; at: number; size: number; em?: string[]; color?: string; weight?: number; font?: string; align?: 'left' | 'center'; tracking?: number; out?: number}> = ({
  text, at, size, em, color, weight = 600, font, align = 'center', tracking = -0.01, out = 1,
}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps - at;
  const p = interpolate(t, [0, 0.9], [0, 1], {...clamp, easing: easeOut});
  return (
    <div style={{fontFamily: font ?? theme.headingFont, fontSize: size, fontWeight: weight, lineHeight: 1.16, letterSpacing: `${tracking}em`, color: color ?? theme.text,
      textAlign: align, opacity: p * out, filter: `blur(${(1 - p) * size * 0.18}px)`, transform: `translateY(${(1 - p) * size * 0.25}px)`}}>
      <EmText text={text} em={em} />
    </div>
  );
};

const Eyebrow: React.FC<{text: string; at?: number; size: number; align?: 'left' | 'center'}> = ({text, at = 0, size, align = 'left'}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = interpolate(frame / fps - at, [0, 0.6], [0, 1], {...clamp, easing: easeOut});
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: size * 0.7, justifyContent: align === 'center' ? 'center' : 'flex-start', opacity: p}}>
      <div style={{width: size * 2.4 * p, height: Math.max(2, size * 0.08), background: theme.accent2 ?? theme.accent}} />
      <div style={{fontFamily: mono(theme), fontSize: size, letterSpacing: '0.18em', color: theme.accent2 ?? theme.accent, textTransform: 'uppercase'}}>{text}</div>
    </div>
  );
};

// ---------------------------------------------------------------------------------------------
// Media: video (with parts) or still image (optional slow vertical pan).

const DcFootage: React.FC<{m: DcMedia; w: number; h: number; sceneDur: number}> = ({m, w, h, sceneDur}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const top = m.cropTop ?? 0;
  const vh = h / (1 - top - (m.cropBottom ?? 0));
  if (isImage(m.file)) {
    const pan = m.pan ?? 0;
    const p = interpolate(frame / fps, [0.4, Math.max(0.5, sceneDur - 0.4)], [0, 1], {...clamp, easing: easeInOut});
    return (
      <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
        <Img src={staticFile(m.file)} style={{position: 'absolute', left: 0, top: -top * vh - p * pan * vh, width: w, height: pan > 0 ? 'auto' : vh, objectFit: 'cover', objectPosition: 'top'}} />
      </div>
    );
  }
  const parts = m.parts && m.parts.length ? m.parts : [{start: m.start ?? 0, rate: m.rate, duration: sceneDur}];
  let from = 0;
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
      {parts.map((p, i) => {
        const dur = Math.max(1, Math.round(p.duration * fps));
        const el = (
          <Sequence key={i} from={from} durationInFrames={i === parts.length - 1 ? undefined : dur} layout="none">
            <OffthreadVideo src={staticFile(m.file)} trimBefore={Math.round((p.start ?? 0) * fps)} playbackRate={p.rate ?? 1} muted
              style={{position: 'absolute', left: 0, top: -top * vh, width: w, height: vh, objectFit: 'cover'}} />
          </Sequence>
        );
        from += dur;
        return el;
      })}
    </div>
  );
};

/** A screen floating in dark space: rim light, glass edge, optional browser chrome, floor reflection. */
const FloatingScreen: React.FC<{m: DcMedia; w: number; h: number; sceneDur: number; frame?: 'phone' | 'browser' | 'flat'; url?: string; reflect?: boolean}> = ({
  m, w, h, sceneDur, frame = 'flat', url, reflect = true,
}) => {
  const theme = useContext(ThemeContext);
  const {u} = useLayout();
  const radius = frame === 'phone' ? w * 0.09 : frame === 'browser' ? 1.1 * u : 0.6 * u;
  const chrome = frame === 'browser' ? Math.max(18, h * 0.055) : 0;
  const body = (
    <div style={{position: 'absolute', inset: 0, borderRadius: radius, overflow: 'hidden', background: '#0B0F18',
      boxShadow: `0 0 0 ${Math.max(1.5, 0.18 * u)}px ${theme.accent2 ?? theme.accent}55, 0 ${3 * u}px ${9 * u}px rgba(0,0,0,0.7), 0 0 ${6 * u}px ${theme.accent}30`}}>
      {chrome ? (
        <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: chrome, background: '#111827', display: 'flex', alignItems: 'center', gap: chrome * 0.22, paddingLeft: chrome * 0.45}}>
          {['#3B4252', '#3B4252', '#3B4252'].map((c, i) => <div key={i} style={{width: chrome * 0.26, height: chrome * 0.26, borderRadius: '50%', background: c}} />)}
          {url ? (
            <div style={{marginLeft: chrome * 0.5, height: chrome * 0.56, borderRadius: chrome * 0.28, background: '#0B0F18', color: '#9AA7BD', fontFamily: mono(theme), fontSize: chrome * 0.34,
              display: 'flex', alignItems: 'center', padding: `0 ${chrome * 0.5}px`, minWidth: w * 0.32}}>{url}</div>
          ) : null}
        </div>
      ) : null}
      <div style={{position: 'absolute', left: 0, right: 0, top: chrome, bottom: 0, overflow: 'hidden'}}>
        <DcFootage m={m} w={w} h={h - chrome} sceneDur={sceneDur} />
      </div>
      {/* glass sheen */}
      <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(115deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 32%)', pointerEvents: 'none'}} />
    </div>
  );
  return (
    <div style={{position: 'relative', width: w, height: h}}>
      {body}
      {reflect ? (
        <div style={{position: 'absolute', left: 0, top: h + 0.8 * u, width: w, height: h, transform: 'scaleY(-1)', opacity: 0.16, filter: `blur(${0.5 * u}px)`,
          maskImage: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 28%)', WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 28%)'}}>
          {body}
        </div>
      ) : null}
    </div>
  );
};

// ---------------------------------------------------------------------------------------------
// Hook: a cursor blinks on black, a line types itself, then real screens flash past.

export const DcHook: React.FC<{s: DcHookScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const speed = s.typeSpeed ?? 22; // characters per second
  const line = s.lines[0];
  const typeStart = 0.7;
  const shown = Math.max(0, Math.min(line.length, Math.floor((t - typeStart) * speed)));
  const typedEnd = typeStart + line.length / speed;
  const flash = s.flash ?? [];
  const flashAt = s.flashAt ?? Math.max(typedEnd + 1.2, s.duration - flash.length * 0.22 - 0.1);
  const fi = Math.floor((t - flashAt) / 0.22);
  const inFlash = flash.length > 0 && t >= flashAt && fi < flash.length;
  const blink = Math.floor(t * 2.2) % 2 === 0 || (t > typeStart && t < typedEnd);
  const size = (portrait ? 6.2 : 4.6) * u * (s.textScale ?? 1);
  const second = s.lines[1];
  return (
    <DcStage seed={s.seed ?? 3} letterbox={s.letterbox ?? true} grid={0}>
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', padding: `0 ${portrait ? 8 * u : 12 * u}px`}}>
        <div style={{fontFamily: mono(theme), fontSize: size, color: theme.text, letterSpacing: '0.01em', textAlign: 'center', lineHeight: 1.3}}>
          <span>{line.slice(0, shown)}</span>
          <span style={{display: 'inline-block', width: size * 0.55, height: size * 1.05, marginLeft: size * 0.08, verticalAlign: 'text-bottom', background: theme.accent2 ?? theme.accent, opacity: blink ? 1 : 0,
            boxShadow: `0 0 ${size * 0.5}px ${theme.accent}`}} />
        </div>
        {second ? <div style={{marginTop: size * 0.9}}><FocusLine text={second} at={typedEnd + 0.4} size={size * 0.55} color={theme.muted} weight={400} font={theme.font} /></div> : null}
      </AbsoluteFill>
      {inFlash ? (
        <AbsoluteFill style={{background: '#000'}}>
          <div style={{position: 'absolute', inset: 0, transform: `scale(${1.08 - 0.06 * (((t - flashAt) % 0.22) / 0.22)})`, filter: 'saturate(0.85) contrast(1.05)'}}>
            <DcFootage m={{file: flash[fi], start: 1 + fi * 0.7}} w={width} h={height} sceneDur={0.3} />
          </div>
          <AbsoluteFill style={{background: `linear-gradient(180deg, ${theme.background}AA, transparent 30%, transparent 70%, ${theme.background}AA)`}} />
        </AbsoluteFill>
      ) : null}
    </DcStage>
  );
};

// ---------------------------------------------------------------------------------------------
// Year: a mono year counter rolls to the year on a scrolling ruler; lines focus in beside it.

export const DcYear: React.FC<{s: DcYearScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut();
  const from = s.from ?? s.year;
  const roll = interpolate(t, [0.2, 1.4], [0, 1], {...clamp, easing: easeOut});
  const yr = Math.round(from + (s.year - from) * roll);
  const ys = (portrait ? 26 : 17) * u * (s.textScale ?? 1);
  const ls = (portrait ? 6.4 : 5.2) * u * (s.textScale ?? 1);
  // ruler: ticks every year, scrolls with the counter
  const step = 14 * u;
  const rulerY = portrait ? height * 0.42 : height * 0.5 + ys * 0.62;
  const offset = (yr + (roll < 1 ? (from + (s.year - from) * roll) % 1 : 0)) * step;
  const ticks = [];
  for (let k = -8; k <= 8; k++) {
    const y = Math.round(from + (s.year - from) * roll) + k;
    const x = width / 2 + y * step - offset + (portrait ? 0 : -width * 0.17);
    ticks.push(
      <div key={k} style={{position: 'absolute', left: x, top: rulerY, width: 1.5, height: k === 0 ? 2.4 * u : 1.2 * u, background: k === 0 ? theme.accent2 ?? theme.accent : `${theme.muted}88`}}>
        <div style={{position: 'absolute', top: 2.8 * u, left: -3 * u, width: 6 * u, textAlign: 'center', fontFamily: mono(theme), fontSize: 2.4 * u, color: theme.muted, opacity: Math.abs(k) <= 3 ? 0.8 : 0.3}}>{y}</div>
      </div>,
    );
  }
  return (
    <DcStage seed={s.seed ?? 5} letterbox={s.letterbox ?? true} glowX={portrait ? 0.5 : 0.3}>
      <AbsoluteFill style={{opacity: out}}>
        <div style={{position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, maskImage: 'linear-gradient(90deg, transparent, black 20%, black 80%, transparent)', WebkitMaskImage: 'linear-gradient(90deg, transparent, black 20%, black 80%, transparent)'}}>
          {ticks}
        </div>
        <div style={{position: 'absolute', left: portrait ? 0 : width * 0.08, width: portrait ? width : width * 0.42, top: portrait ? height * 0.2 : height / 2 - ys * 0.62, textAlign: portrait ? 'center' : 'center'}}>
          {s.place ? <div style={{fontFamily: mono(theme), fontSize: ls * 0.42, letterSpacing: '0.4em', color: theme.accent2 ?? theme.accent, marginBottom: ls * 0.2, opacity: interpolate(t, [0.1, 0.6], [0, 1], clamp)}}>{s.place}</div> : null}
          <div style={{fontFamily: mono(theme), fontSize: ys, fontWeight: 300, lineHeight: 1, color: theme.text, letterSpacing: '-0.02em', textShadow: `0 0 ${3 * u}px ${theme.accent}55`}}>{yr}</div>
        </div>
        <div style={{position: 'absolute', left: portrait ? 8 * u : width * 0.53, right: portrait ? 8 * u : width * 0.07, top: portrait ? height * 0.52 : 0, bottom: portrait ? undefined : 0,
          display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: ls * 0.55}}>
          {s.lines.map((l, i) => <FocusLine key={i} text={l} at={1.0 + i * 0.9} size={i === 0 ? ls : ls * 0.8} em={s.em} align={portrait ? 'center' : 'left'}
            color={i === 0 ? theme.text : theme.muted} weight={i === 0 ? 600 : 400} font={i === 0 ? theme.headingFont : theme.font} />)}
        </div>
      </AbsoluteFill>
    </DcStage>
  );
};

// ---------------------------------------------------------------------------------------------
// Graph: the career as a git graph. The main line draws across; each role is a commit that lights up
// and lifts its label; optional diagram chips build underneath.

export const DcGraph: React.FC<{s: DcGraphScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut();
  const n = s.nodes.length;
  const drawEnd = Math.min(s.duration - 1.2, 0.8 + n * 1.1);
  const prog = interpolate(t, [0.6, drawEnd], [0, 1], {...clamp, easing: easeInOut});
  const accent2 = theme.accent2 ?? theme.accent;
  const ts = (portrait ? 5.6 : 4.4) * u * (s.textScale ?? 1);
  // geometry: horizontal (landscape) or vertical (portrait) main line
  const a0 = portrait ? height * 0.26 : width * 0.1;
  const a1 = portrait ? height * 0.7 : width * 0.9;
  const pos = (i: number) => a0 + ((i + 0.5) / n) * (a1 - a0);
  const lineC = portrait ? width * 0.2 : height * 0.56;
  const head = a0 + (a1 - a0) * prog;
  const svgPath = [] as React.ReactNode[];
  s.nodes.forEach((_, i) => {
    const p = pos(i);
    const lit = head >= p;
    const lp = interpolate(head - p, [0, 4 * u], [0, 1], clamp);
    const branch = (portrait ? 1 : -1) * (i % 2 === 0 ? 1 : 1) * 7 * u;
    if (portrait) {
      svgPath.push(<path key={`b${i}`} d={`M ${lineC} ${p} C ${lineC + 3 * u} ${p}, ${lineC + 5 * u} ${p}, ${lineC + 8 * u} ${p}`} stroke={accent2} strokeWidth={0.28 * u} fill="none" opacity={lit ? lp : 0} />);
    } else {
      svgPath.push(<path key={`b${i}`} d={`M ${p - 6 * u} ${lineC} C ${p - 3 * u} ${lineC}, ${p - 2 * u} ${lineC + branch}, ${p} ${lineC + branch}`} stroke={accent2} strokeWidth={0.22 * u} fill="none"
        strokeDasharray={20 * u} strokeDashoffset={20 * u * (1 - lp)} opacity={lit ? 0.9 : 0} />);
    }
  });
  const last = n - 1;
  return (
    <DcStage seed={s.seed ?? 7} letterbox={s.letterbox ?? true} grid={0.35}>
      <AbsoluteFill style={{opacity: out}}>
        {s.eyebrow || s.title ? (
          <div style={{position: 'absolute', left: portrait ? 8 * u : width * 0.1, right: portrait ? 8 * u : width * 0.1, top: portrait ? height * 0.12 : barHeight(width, height, portrait) + 5 * u}}>
            {s.eyebrow ? <Eyebrow text={s.eyebrow} size={(portrait ? 2.8 : 2.5) * u} align={portrait ? 'center' : 'left'} /> : null}
            {s.title ? <div style={{marginTop: 1.6 * u}}><FocusLine text={s.title} at={0.2} size={ts * 1.15} align={portrait ? 'center' : 'left'} /></div> : null}
          </div>
        ) : null}
        <svg width={width} height={height} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
          {portrait ? (
            <>
              <line x1={lineC} y1={a0} x2={lineC} y2={a1} stroke={`${theme.muted}33`} strokeWidth={0.2 * u} />
              <line x1={lineC} y1={a0} x2={lineC} y2={head} stroke={theme.accent} strokeWidth={0.35 * u} style={{filter: `drop-shadow(0 0 ${0.8 * u}px ${theme.accent})`}} />
            </>
          ) : (
            <>
              <line x1={a0} y1={lineC} x2={a1} y2={lineC} stroke={`${theme.muted}33`} strokeWidth={0.15 * u} />
              <line x1={a0} y1={lineC} x2={head} y2={lineC} stroke={theme.accent} strokeWidth={0.28 * u} style={{filter: `drop-shadow(0 0 ${0.8 * u}px ${theme.accent})`}} />
            </>
          )}
          {svgPath}
          {s.nodes.map((_, i) => {
            const p = pos(i);
            const lit = head >= p - 0.5 * u;
            const big = i === last;
            const r = (big ? 1.1 : 0.7) * u;
            const cx = portrait ? lineC : p;
            const cy = portrait ? p : lineC;
            return (
              <g key={i}>
                <circle cx={cx} cy={cy} r={r * 1.9} fill="none" stroke={accent2} strokeWidth={0.12 * u} opacity={lit && big ? 0.5 + 0.3 * Math.sin(t * 4) : 0} />
                <circle cx={cx} cy={cy} r={r} fill={lit ? (big ? accent2 : theme.accent) : theme.background} stroke={lit ? accent2 : `${theme.muted}66`} strokeWidth={0.18 * u}
                  style={{filter: lit ? `drop-shadow(0 0 ${u}px ${theme.accent})` : undefined}} />
              </g>
            );
          })}
        </svg>
        {s.nodes.map((nd, i) => {
          const p = pos(i);
          const lp = interpolate(head - p, [0, 5 * u], [0, 1], {...clamp, easing: easeOut});
          const big = i === last;
          const boxW = portrait ? width - lineC - 14 * u : (a1 - a0) / n - 1.5 * u;
          const style: React.CSSProperties = portrait
            ? {position: 'absolute', left: lineC + 10 * u, width: boxW, top: p - 4 * u}
            : {position: 'absolute', left: p - boxW / 2 + 1 * u, width: boxW, top: lineC - 19 * u};
          return (
            <div key={i} style={{...style, opacity: lp, transform: `translateY(${(1 - lp) * 2 * u}px)`, filter: `blur(${(1 - lp) * 6}px)`}}>
              <div style={{fontFamily: mono(theme), fontSize: (portrait ? 2.8 : 2.5) * u, color: big ? accent2 : theme.muted, letterSpacing: '0.12em'}}>{nd.year}</div>
              <div style={{fontFamily: theme.headingFont, fontSize: (portrait ? 4.4 : 3.4) * u * (big ? 1.12 : 1) * (s.textScale ?? 1), fontWeight: 600, color: theme.text, lineHeight: 1.12, marginTop: 0.5 * u}}>{nd.title}</div>
              {nd.note ? <div style={{fontFamily: theme.font, fontSize: (portrait ? 3.0 : 2.5) * u, color: theme.muted, marginTop: 0.6 * u, lineHeight: 1.3}}>{nd.note}</div> : null}
            </div>
          );
        })}
        {s.diagram && !portrait ? (
          <div style={{position: 'absolute', left: a0, right: width - a1, top: lineC + 6 * u, display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
            {s.diagram.map((d, i) => {
              const at = 0.9 + (i / Math.max(1, s.diagram!.length - 1)) * (drawEnd - 0.9);
              const p = interpolate(t - at, [0, 0.5], [0, 1], {...clamp, easing: easeOut});
              return (
                <React.Fragment key={i}>
                  {i > 0 ? <div style={{flex: 1, height: 1.5, margin: `0 ${1.2 * u}px`, background: `linear-gradient(90deg, ${theme.accent}00, ${theme.accent}AA)`, opacity: p}} /> : null}
                  <div style={{padding: `${0.7 * u}px ${1.5 * u}px`, border: `1.5px solid ${accent2}66`, borderRadius: 0.6 * u, fontFamily: mono(theme), fontSize: 2.5 * u, color: theme.text,
                    background: `${theme.background2}CC`, opacity: p, transform: `scale(${0.9 + 0.1 * p})`, whiteSpace: 'nowrap'}}>{d}</div>
                </React.Fragment>
              );
            })}
          </div>
        ) : null}
      </AbsoluteFill>
    </DcStage>
  );
};

// ---------------------------------------------------------------------------------------------
// Morph: package ids decode from the old list into the new one (character scramble), mono type.

const GLYPHS = 'abcdefghijklmnopqrstuvwxyz.0123456789_';
const scramble = (a: string, b: string, p: number, salt: number) => {
  const len = Math.round(a.length + (b.length - a.length) * p);
  let out = '';
  for (let i = 0; i < len; i++) {
    const local = interpolate(p, [i / Math.max(1, len) * 0.6, i / Math.max(1, len) * 0.6 + 0.4], [0, 1], clamp);
    if (local >= 1) out += b[i] ?? '';
    else if (local <= 0) out += a[i] ?? ' ';
    else out += GLYPHS[Math.floor(random(`${salt}-${i}-${Math.floor(p * 40)}`) * GLYPHS.length)];
  }
  return out;
};

// "com.team.app", "com.team.shop" -> "com.team"; empty for a single name or when nothing is shared.
const sharedPrefix = (names: string[]) => {
  const parts = names.filter(Boolean).map((n) => n.split('.'));
  if (parts.length < 2) return '';
  let n = 0;
  while (parts.every((p) => p.length > n + 1 && p[n] === parts[0][n])) n++;
  return parts[0].slice(0, n).join('.');
};

export const DcMorph: React.FC<{s: DcMorphScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut();
  const from = Array.isArray(s.from) ? s.from : [s.from];
  const to = Array.isArray(s.to) ? s.to : [s.to];
  const rows = Math.max(from.length, to.length);
  const at = s.morphAt ?? 1.8;
  const p = interpolate(t, [at, at + 1.6], [0, 1], {...clamp, easing: easeInOut});
  const size = (portrait ? 4.6 : 3.8) * u * (s.textScale ?? 1);
  const accent2 = theme.accent2 ?? theme.accent;
  const label = p < 0.5 ? s.fromLabel : s.toLabel;
  const shared = sharedPrefix(to); // the part all new names have in common is highlighted
  return (
    <DcStage seed={s.seed ?? 11} letterbox={s.letterbox ?? true} grid={0.25}>
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', opacity: out}}>
        {label ? (
          <div style={{fontFamily: mono(theme), fontSize: size * 0.5, letterSpacing: '0.3em', color: accent2, marginBottom: size * 0.9, opacity: Math.abs(p - 0.5) * 2 * interpolate(t, [0.2, 0.7], [0, 1], clamp)}}>{label}</div>
        ) : null}
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: size * 0.32}}>
          {Array.from({length: rows}).map((_, i) => {
            const a = from[i] ?? '';
            const b = to[i] ?? '';
            const appear = interpolate(t, [0.2 + i * 0.12, 0.7 + i * 0.12], [0, 1], clamp);
            const txt = scramble(a, b, p, i + 1);
            const done = p >= 1;
            return (
              <div key={i} style={{fontFamily: mono(theme), fontSize: size, color: done ? theme.text : p > 0 ? accent2 : theme.muted, opacity: appear * (b || p < 0.5 ? 1 : 1 - p),
                whiteSpace: 'pre', textShadow: p > 0 && !done ? `0 0 ${size * 0.4}px ${theme.accent}` : undefined}}>
                <span style={{color: done ? accent2 : 'inherit'}}>{done && b ? shared : ''}</span>
                {done && b ? txt.slice(shared.length) : txt}
              </div>
            );
          })}
        </div>
        {s.caption ? <div style={{marginTop: size * 1.4, maxWidth: portrait ? '84%' : '70%'}}><FocusLine text={s.caption} at={at + 1.9} size={size * 1.15} /></div> : null}
      </AbsoluteFill>
    </DcStage>
  );
};

// ---------------------------------------------------------------------------------------------
// Screen: real footage on a floating screen; text on the other side (landscape) or above (portrait).

export const DcScreen: React.FC<{s: DcScreenScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut();
  const kind = s.frame ?? 'flat';
  const aspect = s.aspect ?? (kind === 'phone' ? 1080 / 2400 : 2160 / 1216);
  const bh = (s.letterbox ?? true) ? barHeight(width, height, portrait) : 0;
  const side = s.side ?? 'right';
  let sh: number;
  let sw: number;
  if (portrait) {
    sh = kind === 'phone' ? height * 0.5 : (width * 0.94) / aspect;
    sw = sh * aspect;
  } else if (kind === 'phone') {
    sh = (height - 2 * bh) * 0.86;
    sw = sh * aspect;
  } else {
    sw = width * 0.54;
    sh = sw / aspect;
  }
  const enter = interpolate(t, [0, 1.1], [0, 1], {...clamp, easing: easeOut});
  const tilt = s.tilt ?? (portrait ? 0 : side === 'right' ? -14 : 14);
  const rotY = tilt * (0.6 + 0.4 * (1 - enter)) + Math.sin(t * 0.5) * 1.2;
  const drift = 1 + 0.035 * (t / Math.max(1, s.duration));
  const cx = portrait ? width / 2 : side === 'right' ? width * 0.68 : width * 0.32;
  const cy = portrait ? height * 0.56 : height / 2;
  const ts = (portrait ? 6.6 : 5.4) * u * (s.textScale ?? 1);
  const textW = portrait ? width - 14 * u : width * 0.34;
  const textX = portrait ? 7 * u : side === 'right' ? width * 0.07 : width * 0.59;
  return (
    <DcStage seed={s.seed ?? 13} letterbox={s.letterbox ?? true} glowX={cx / width} glowY={0.5} grid={0.4}>
      <AbsoluteFill style={{opacity: out}}>
        <div style={{position: 'absolute', left: cx - sw / 2, top: cy - sh / 2 + (1 - enter) * 4 * u, width: sw, height: sh, opacity: enter,
          transform: `perspective(${220 * u}px) rotateY(${rotY}deg) scale(${drift})`, filter: `blur(${(1 - enter) * 8}px)`}}>
          <FloatingScreen m={s} w={sw} h={sh} sceneDur={s.duration} frame={kind} url={s.url} reflect={!portrait} />
        </div>
        <div style={{position: 'absolute', left: textX, width: textW, top: portrait ? height * 0.125 : 0, bottom: portrait ? undefined : 0,
          display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: portrait ? 'center' : 'flex-start', gap: 1.6 * u}}>
          {s.eyebrow ? <Eyebrow text={s.eyebrow} at={0.2} size={(portrait ? 2.8 : 2.5) * u} align={portrait ? 'center' : 'left'} /> : null}
          <FocusLine text={s.title} at={0.4} size={ts} align={portrait ? 'center' : 'left'} />
          {s.subtitle ? <FocusLine text={s.subtitle} at={1.1} size={ts * 0.74} color={theme.muted} weight={400} font={theme.font} align={portrait ? 'center' : 'left'} /> : null}
        </div>
      </AbsoluteFill>
    </DcStage>
  );
};

// ---------------------------------------------------------------------------------------------
// Lines: one statement in a few lines, optional dimmed footage behind.

export const DcLines: React.FC<{s: DcLinesScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut();
  const size = (s.size ?? (portrait ? 6.6 : 5.6)) * u * (s.textScale ?? 1);
  const align = s.align ?? 'center';
  const step = Math.min(1.1, (s.duration - 1.6) / Math.max(1, s.lines.length));
  return (
    <DcStage seed={s.seed ?? 17} letterbox={s.letterbox ?? true} grid={s.backdrop ? 0 : 0.3}>
      {s.backdrop ? (
        <AbsoluteFill style={{opacity: 0.22, filter: 'blur(6px) saturate(0.6)', transform: `scale(${1.08 + 0.04 * (t / s.duration)})`}}>
          <DcFootage m={s.backdrop} w={width} h={height} sceneDur={s.duration} />
        </AbsoluteFill>
      ) : null}
      <AbsoluteFill style={{justifyContent: 'center', alignItems: align === 'center' ? 'center' : 'flex-start', padding: `0 ${portrait ? 8 * u : 12 * u}px`, gap: size * 0.38, opacity: out}}>
        {s.eyebrow ? <div style={{marginBottom: size * 0.3}}><Eyebrow text={s.eyebrow} size={size * 0.36} align={align} /></div> : null}
        {s.lines.map((l, i) => (
          <FocusLine key={i} text={l} at={0.3 + i * step} size={i === 0 ? size : size * 0.9} em={s.em} align={align} color={i === 0 ? theme.text : theme.text} weight={i === 0 ? 600 : 500} />
        ))}
      </AbsoluteFill>
    </DcStage>
  );
};

// ---------------------------------------------------------------------------------------------
// Quote: words surface one by one, attribution in mono.

export const DcQuote: React.FC<{s: DcQuoteScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut(12);
  const words = s.text.split(' ');
  const size = (portrait ? 5.8 : 4.6) * u * (s.textScale ?? 1);
  const per = Math.min(0.12, (s.duration * 0.45) / words.length);
  const em = s.em ?? [];
  return (
    <DcStage seed={s.seed ?? 19} letterbox={s.letterbox ?? true} grid={0.2} glowY={0.4}>
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', padding: `0 ${portrait ? 9 * u : 16 * u}px`, opacity: out}}>
        <div style={{fontFamily: theme.headingFont, fontSize: size * 2.6, lineHeight: 0.6, color: theme.accent, opacity: interpolate(t, [0, 0.6], [0, 0.8], clamp), marginBottom: size * 0.4}}>{'\u201C'}</div>
        <div style={{fontFamily: theme.headingFont, fontSize: size, fontWeight: 500, lineHeight: 1.3, color: theme.text, textAlign: 'center'}}>
          {words.map((w, i) => {
            const p = interpolate(t - 0.4 - i * per, [0, 0.5], [0, 1], {...clamp, easing: easeOut});
            const hit = em.some((e) => w.replace(/[.,!?]/g, '') === e);
            return <span key={i} style={{display: 'inline-block', marginRight: '0.26em', opacity: p, filter: `blur(${(1 - p) * 8}px)`, color: hit ? theme.accent2 ?? theme.accent : undefined}}>{w}</span>;
          })}
        </div>
        {s.by ? (
          <div style={{marginTop: size * 1.1, fontFamily: mono(theme), fontSize: size * 0.42, letterSpacing: '0.25em', color: theme.muted, opacity: interpolate(t, [0.6 + words.length * per, 1.2 + words.length * per], [0, 1], clamp)}}>{s.by}</div>
        ) : null}
      </AbsoluteFill>
    </DcStage>
  );
};

// ---------------------------------------------------------------------------------------------
// End card: the letterbox opens, a thin line draws, the name tracks in, then role, platforms,
// tagline and the address. Slow particles drift upward.

const Particles: React.FC<{count?: number; seed?: number}> = ({count = 40, seed = 1}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useLayout();
  const t = frame / fps;
  return (
    <AbsoluteFill>
      {Array.from({length: count}).map((_, i) => {
        const x = random(`px${seed}${i}`) * width;
        const sp = 0.6 + random(`ps${seed}${i}`) * 1.4;
        const y = (((random(`py${seed}${i}`) * height - t * sp * u * 1.4) % height) + height) % height;
        const r = 0.12 * u + random(`pr${seed}${i}`) * 0.25 * u;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + sp) + i));
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: r * 2, height: r * 2, borderRadius: '50%', background: i % 3 ? theme.accent : theme.accent2 ?? theme.accent, opacity: 0.45 * tw, boxShadow: `0 0 ${r * 4}px ${theme.accent}`}} />;
      })}
    </AbsoluteFill>
  );
};

export const DcEnd: React.FC<{s: DcEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, portrait, u} = useLayout();
  const t = frame / fps;
  const open = interpolate(t, [0.2, 1.6], [1, 0], {...clamp, easing: easeInOut});
  const nameP = interpolate(t, [0.6, 2.0], [0, 1], {...clamp, easing: easeOut});
  const lineP = interpolate(t, [1.2, 2.2], [0, 1], {...clamp, easing: easeInOut});
  const ns = (portrait ? 7.2 : 7.2) * u * (s.textScale ?? 1);
  const accent2 = theme.accent2 ?? theme.accent;
  return (
    <DcStage seed={s.seed ?? 23} letterbox={s.letterbox ?? true} bars={open} grid={0.5} glowY={0.42}>
      <Particles count={portrait ? 46 : 60} seed={s.seed ?? 23} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', textAlign: 'center', padding: `0 ${6 * u}px`}}>
        <div style={{fontFamily: theme.headingFont, fontSize: ns, fontWeight: 700, color: theme.text, letterSpacing: `${0.02 + 0.16 * nameP}em`, opacity: nameP, filter: `blur(${(1 - nameP) * 10}px)`,
          textShadow: `0 0 ${4 * u}px ${theme.accent}66`, whiteSpace: portrait ? 'normal' : 'nowrap', lineHeight: 1.05}}>{s.name}</div>
        <div style={{width: Math.min(width * 0.5, 60 * u) * lineP, height: Math.max(2, 0.2 * u), margin: `${2.6 * u}px 0`, background: `linear-gradient(90deg, transparent, ${accent2}, transparent)`}} />
        <FocusLine text={s.role} at={1.7} size={ns * 0.5} weight={500} />
        <div style={{marginTop: 1.6 * u}}><FocusLine text={s.platforms} at={2.2} size={ns * 0.38} color={accent2} font={mono(theme)} weight={400} tracking={0.12} /></div>
        <div style={{marginTop: 3.2 * u}}><FocusLine text={s.tagline} at={2.8} size={ns * 0.44} color={theme.muted} weight={400} font={theme.font} /></div>
        <div style={{marginTop: 4.2 * u}}>
          <FocusLine text={s.url} at={3.5} size={ns * 0.52} color={theme.text} font={mono(theme)} weight={500} tracking={0.04} />
        </div>
      </AbsoluteFill>
    </DcStage>
  );
};
