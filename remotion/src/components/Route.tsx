// "EMS route" HR-platform promo scenes: a ruled-paper backdrop, flat full-page screen recordings with a
// printed offset shadow, ledger-style side notes that get ticked, and one route line along the bottom of
// every scene whose marker travels from stop to stop. Scenes draw their own opaque backdrop and put the
// route in the same place, so a fade between two scenes moves only the content and the marker.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {EmEndScene, EmOpenScene, EmRail, EmScreenScene, EmSplitScene, EmStepsScene, EmWordScene} from '../types';
import {Screen} from './Promo';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.4, 0, 0.15, 1);
const MONO = "'Cascadia Mono', Consolas, 'Courier New', monospace";
const RAIL_BAND = 11; // units kept free at the bottom of every scene for the route

const useUnits = () => {
  const {width, height} = useVideoConfig();
  return {width, height, u: Math.min(width, height) / 100};
};

/** #RRGGBB or #RGB -> rgba(), for tints of the theme ink. */
const tint = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

const useIn = (delay: number, dur = 0.5) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delay * fps, fps, config: {damping: 200}, durationInFrames: Math.max(1, Math.round(dur * fps))});
};

/** Ruled paper: faint horizontal rules and one margin line. Static, so loops and fades stay still. */
const Paper: React.FC = () => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  return (
    <AbsoluteFill style={{background: theme.background}}>
      <AbsoluteFill style={{backgroundImage: `linear-gradient(${tint(theme.text, 0.045)} 1px, transparent 1px)`, backgroundSize: `100% ${4 * u}px`, backgroundPosition: `0 ${2 * u}px`}} />
      <div style={{position: 'absolute', left: 3.2 * u, top: 0, bottom: 0, width: 1, background: tint(theme.accent2 ?? theme.accent, 0.35)}} />
    </AbsoluteFill>
  );
};

const railX = (rail: EmRail, i: number, width: number, u: number) => {
  const x0 = 11 * u;
  const x1 = width - 11 * u;
  return rail.stops.length > 1 ? x0 + ((x1 - x0) * i) / (rail.stops.length - 1) : (x0 + x1) / 2;
};

/** The route: stops with labels, the travelled part in ink, the marker moving from `from` to `at`. */
const Rail: React.FC<{rail?: EmRail; draw?: number; opacity?: number}> = ({rail, draw = 1, opacity = 1}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  if (!rail || rail.stops.length === 0) return null;
  const y = height - 6.4 * u;
  const first = railX(rail, 0, width, u);
  const last = railX(rail, rail.stops.length - 1, width, u);
  const move = interpolate(frame, [0.15 * fps, 0.95 * fps], [0, 1], {...clamp, easing: ease});
  const fromI = rail.from ?? rail.at;
  const pos = fromI + (rail.at - fromI) * move; // fractional stop index of the marker
  const hasMarker = typeof rail.at === 'number' && rail.at >= 0;
  const markerX = first + ((last - first) * Math.max(0, pos)) / Math.max(1, rail.stops.length - 1);
  const pulse = 1 + 0.25 * Math.sin((frame / fps) * Math.PI * 1.6);
  return (
    <div style={{position: 'absolute', inset: 0, opacity}}>
      <div style={{position: 'absolute', left: first, top: y, width: (last - first) * draw, height: 1.5, background: tint(theme.text, 0.2)}} />
      {hasMarker ? <div style={{position: 'absolute', left: first, top: y - 0.5, width: markerX - first, height: 2.5, background: theme.text}} /> : null}
      {rail.stops.map((label, i) => {
        const x = railX(rail, i, width, u);
        const shown = interpolate(draw, [i / rail.stops.length, i / rail.stops.length + 0.12], [0, 1], clamp);
        const passed = hasMarker && i <= pos + 0.02;
        const current = hasMarker && i === rail.at && move > 0.9;
        const r = 0.55 * u;
        return (
          <React.Fragment key={i}>
            <div style={{position: 'absolute', left: x - r, top: y - r + 0.75, width: 2 * r, height: 2 * r, borderRadius: '50%', background: passed ? theme.text : theme.background, border: `1.5px solid ${passed ? theme.text : tint(theme.text, 0.4)}`, opacity: shown, transform: `scale(${0.4 + 0.6 * shown})`}} />
            <div style={{position: 'absolute', left: x - 12 * u, width: 24 * u, top: y + 1.7 * u, textAlign: 'center', fontFamily: MONO, fontSize: 1.25 * u, fontWeight: current ? 600 : 400, color: current ? theme.text : passed ? tint(theme.text, 0.75) : theme.muted, opacity: shown}}>
              <span style={{color: current ? theme.accent : 'inherit'}}>{String(i + 1).padStart(2, '0')}</span> {label}
            </div>
          </React.Fragment>
        );
      })}
      {hasMarker ? (
        <>
          <div style={{position: 'absolute', left: markerX - 1.7 * u, top: y - 1.7 * u + 0.75, width: 3.4 * u, height: 3.4 * u, borderRadius: '50%', background: tint(theme.accent, 0.18), transform: `scale(${pulse})`}} />
          <div style={{position: 'absolute', left: markerX - 0.95 * u, top: y - 0.95 * u + 0.75, width: 1.9 * u, height: 1.9 * u, borderRadius: '50%', background: theme.accent, border: `${0.28 * u}px solid ${theme.background}`}} />
        </>
      ) : null}
    </div>
  );
};

/** Mono index line and the headline, top left of every content scene. */
const Head: React.FC<{index?: string; title: string; right?: boolean}> = ({index, title, right}) => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  const a = useIn(0.1, 0.45);
  const b = useIn(0.2, 0.55);
  return (
    <div style={{position: 'absolute', top: 4.6 * u, ...(right ? {right: 6 * u, textAlign: 'right'} : {left: 6 * u})}}>
      {index ? <div style={{fontFamily: MONO, fontSize: 1.45 * u, letterSpacing: 0.12 * u, color: theme.accent, opacity: a, marginBottom: 0.9 * u}}>{index}</div> : null}
      <div style={{overflow: 'hidden', paddingBottom: 0.5 * u}}>
        <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 4.3 * u, lineHeight: 1.12, letterSpacing: -0.05 * u, color: theme.text, transform: `translateY(${(1 - b) * 110}%)`}}>{title}</div>
      </div>
    </div>
  );
};

const Tick: React.FC<{p: number; size: number}> = ({p, size}) => {
  const theme = useContext(ThemeContext);
  return (
    <div style={{width: size, height: size, flexShrink: 0, borderRadius: size * 0.22, border: `1.5px solid ${p > 0.5 ? theme.accent : tint(theme.text, 0.4)}`, background: p > 0.5 ? theme.accent : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
      <svg width={size * 0.7} height={size * 0.7} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5 10 17.5 19 7" strokeDasharray="24" strokeDashoffset={24 * (1 - Math.max(0, (p - 0.5) * 2))} />
      </svg>
    </div>
  );
};

/** Opening: the headline rises line by line while the route draws itself and its stops appear. */
export const EmOpen: React.FC<{s: EmOpenScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {u} = useUnits();
  const brand = useIn(0.15);
  const sub = useIn(0.9 + s.lines.length * 0.18);
  const draw = interpolate(frame, [1.1 * fps, 3.2 * fps], [0, 1], {...clamp, easing: ease});
  return (
    <AbsoluteFill>
      <Paper />
      {s.brand ? (
        <div style={{position: 'absolute', left: 6 * u, top: 5 * u, display: 'flex', alignItems: 'center', gap: 1.4 * u, opacity: brand}}>
          <AppMark size={4.4 * u} />
          <div>
            <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 2.1 * u, color: theme.text, lineHeight: 1.1}}>{s.brand}</div>
            {s.brandSub ? <div style={{fontFamily: MONO, fontSize: 1.25 * u, color: theme.muted, marginTop: 0.3 * u}}>{s.brandSub}</div> : null}
          </div>
        </div>
      ) : null}
      <div style={{position: 'absolute', left: 6 * u, right: 6 * u, top: 24 * u}}>
        {s.lines.map((line, i) => {
          const p = spring({frame: frame - (0.35 + i * 0.18) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.65 * fps)});
          return (
            <div key={i} style={{overflow: 'hidden', paddingBottom: 1.2 * u, marginBottom: -1.2 * u}}>
              <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 10.4 * u, lineHeight: 1.08, letterSpacing: -0.22 * u, color: i === s.lines.length - 1 ? theme.accent : theme.text, transform: `translateY(${(1 - p) * 108}%)`}}>{line}</div>
            </div>
          );
        })}
        {s.subtitle ? <div style={{fontFamily: theme.font, fontSize: 2.9 * u, color: theme.muted, marginTop: 3.2 * u, opacity: sub, transform: `translateY(${(1 - sub) * u}px)`}}>{s.subtitle}</div> : null}
      </div>
      <Rail rail={s.rail} draw={draw} />
    </AbsoluteFill>
  );
};

/** A recording shown flat and whole, the headline above it, ledger notes beside it. */
export const EmScreen: React.FC<{s: EmScreenScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const aspect = s.aspect ?? 2160 / 1216;
  const right = s.side === 'right';
  const top = 16.6 * u;
  const sh = height - top - (RAIL_BAND + 3.2) * u;
  const sw = sh * aspect;
  const left = right ? width - 6 * u - sw : 6 * u;
  const enter = spring({frame: frame - 0.05 * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
  const notes = s.notes ?? [];
  const colW = Math.max(0, width - sw - 6 * u - 6 * u - 4 * u);
  return (
    <AbsoluteFill>
      <Paper />
      <Head index={s.index} title={s.title} right={right} />
      <div style={{position: 'absolute', left, top, width: sw, height: sh, opacity: enter, transform: `translateX(${(1 - enter) * (right ? 1 : -1) * 3 * u}px)`}}>
        <div style={{position: 'absolute', left: 0.9 * u, top: 0.9 * u, width: sw, height: sh, borderRadius: 1.1 * u, background: tint(theme.text, 0.1)}} />
        <div style={{position: 'absolute', inset: 0, borderRadius: 1.1 * u, overflow: 'hidden', background: '#FFFFFF', border: `1.5px solid ${theme.text}`}}>
          <Screen s={s} />
        </div>
      </div>
      <div style={{position: 'absolute', top: top + 1.5 * u, width: colW, ...(right ? {left: 6 * u} : {right: 6 * u})}}>
        {notes.map((n, k) => {
          const p = spring({frame: frame - (1.0 + k * 1.0) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.7 * fps)});
          return (
            <div key={k} style={{display: 'flex', alignItems: 'flex-start', gap: 1.3 * u, padding: `${1.7 * u}px 0`, borderBottom: `1px solid ${tint(theme.text, 0.16)}`, opacity: Math.min(1, p * 2), transform: `translateY(${(1 - Math.min(1, p * 2)) * 1.2 * u}px)`}}>
              <div style={{marginTop: 0.35 * u}}><Tick p={p} size={2.1 * u} /></div>
              <div style={{fontFamily: theme.font, fontSize: 2.2 * u, lineHeight: 1.3, color: theme.text}}>{n}</div>
            </div>
          );
        })}
      </div>
      {s.note ? <div style={{position: 'absolute', top: 5 * u, fontFamily: MONO, fontSize: 1.15 * u, color: theme.muted, ...(right ? {left: 6 * u} : {right: 6 * u})}}>{s.note}</div> : null}
      <Rail rail={s.rail} />
    </AbsoluteFill>
  );
};

const Box: React.FC<{x: number; y: number; w: number; h: number; fill?: string; ink?: string; dashed?: boolean; opacity?: number; children?: React.ReactNode}> = ({x, y, w, h, fill, ink, dashed, opacity = 1, children}) => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: 1.1 * u, background: fill ?? theme.background, border: `1.5px ${dashed ? 'dashed' : 'solid'} ${ink ?? theme.text}`, opacity, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box'}}>
      {children}
    </div>
  );
};

/** Payroll in one picture: the gross block gives up its deductions one by one, the net remains. */
export const EmSplit: React.FC<{s: EmSplitScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const midY = (height - RAIL_BAND * u + 15 * u) / 2;
  const bw = 34 * u;
  const bh = 16 * u;
  const gx = 10 * u;
  const nx = width - 10 * u - bw;
  const slipW = 34 * u;
  const slipH = 5.4 * u;
  const gap = 1.3 * u;
  const n = s.parts.length;
  const trayH = n * slipH + (n + 1) * gap + 3.4 * u;
  const trayX = (width - slipW) / 2 - gap;
  const trayY = midY - trayH / 2;
  const grossIn = useIn(0.25);
  const trayIn = useIn(0.6);
  const lastSlip = 1.0 + (n - 1) * 0.4;
  const netIn = spring({frame: frame - (lastSlip + 0.75) * fps, fps, config: {damping: 14, stiffness: 120}});
  const line1 = interpolate(frame, [0.6 * fps, 1.0 * fps], [0, 1], {...clamp, easing: ease});
  const line2 = interpolate(frame, [(lastSlip + 0.35) * fps, (lastSlip + 0.8) * fps], [0, 1], {...clamp, easing: ease});
  const label = (t: string, color: string, size = 3.4): React.ReactNode => <span style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: size * u, color}}>{t}</span>;
  return (
    <AbsoluteFill>
      <Paper />
      <Head index={s.index} title={s.title} />
      <div style={{position: 'absolute', left: gx + bw, top: midY - 0.75, width: (trayX - gx - bw) * line1, height: 1.5, background: theme.text}} />
      <div style={{position: 'absolute', left: trayX + slipW + 2 * gap, top: midY - 0.75, width: (nx - trayX - slipW - 2 * gap) * line2, height: 1.5, background: theme.text}} />
      <Box x={gx} y={midY - bh / 2} w={bw} h={bh} fill={theme.text} opacity={grossIn}>{label(s.from, theme.background, 4.2)}</Box>
      <Box x={trayX} y={trayY} w={slipW + 2 * gap} h={trayH} dashed ink={tint(theme.text, 0.45)} opacity={trayIn} />
      <div style={{position: 'absolute', left: trayX, width: slipW + 2 * gap, top: trayY + 0.9 * u, textAlign: 'center', fontFamily: MONO, fontSize: 1.35 * u, letterSpacing: 0.1 * u, color: theme.muted, opacity: trayIn}}>{s.tray}</div>
      {s.parts.map((part, k) => {
        const p = spring({frame: frame - (1.0 + k * 0.4) * fps, fps, config: {damping: 18, stiffness: 110}});
        const tx = trayX + gap;
        const ty = trayY + 3.4 * u + gap + k * (slipH + gap);
        const sx = gx + (bw - slipW) / 2;
        const sy = midY - slipH / 2;
        return (
          <div key={k} style={{position: 'absolute', left: sx + (tx - sx) * p, top: sy + (ty - sy) * p, width: slipW, height: slipH, borderRadius: 0.8 * u, background: '#FFFFFF', border: `1.5px solid ${theme.text}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 1.2 * u, padding: `0 ${1.5 * u}px`, opacity: interpolate(p, [0, 0.15], [0, 1], clamp)}}>
            <span style={{fontFamily: MONO, fontSize: 1.9 * u, color: theme.accent2 ?? theme.accent, fontWeight: 600}}>-</span>
            <span style={{fontFamily: theme.font, fontSize: 2.15 * u, color: theme.text}}>{part}</span>
          </div>
        );
      })}
      <Box x={nx} y={midY - bh / 2} w={bw} h={bh} fill={theme.accent} ink={theme.accent} opacity={Math.min(1, netIn)}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.6 * u, transform: `scale(${0.85 + 0.15 * netIn})`}}>
          {label(s.to, '#FFFFFF', 4.2)}
        </div>
      </Box>
      {s.note ? <div style={{position: 'absolute', left: 0, right: 0, top: trayY + trayH + 2.6 * u, textAlign: 'center', fontFamily: theme.font, fontSize: 2.1 * u, color: theme.muted, opacity: Math.min(1, netIn)}}>{s.note}</div> : null}
      <Rail rail={s.rail} />
    </AbsoluteFill>
  );
};

/** A request's life: types enter on the left, one request rides the status steps, results get ticked. */
export const EmSteps: React.FC<{s: EmStepsScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const top = 19 * u;
  const bottom = height - (RAIL_BAND + 4) * u;
  const colW = 38 * u;
  const lx = 6 * u;
  const rx = width - 6 * u - colW;
  const lineY = (top + bottom) / 2;
  const itemsTop = lineY - (s.items.length * 6.3 * u + 2.8 * u) / 2;
  const resultsTop = lineY - ((s.results ?? []).length * 5.4 * u + 2.8 * u) / 2;
  // The step labels are 28 units wide and centred on their step: keep them clear of both columns.
  const sx0 = lx + colW + 13 * u;
  const sx1 = rx - 15 * u;
  const steps = s.steps;
  const stepX = (i: number) => (steps.length > 1 ? sx0 + ((sx1 - sx0) * i) / (steps.length - 1) : (sx0 + sx1) / 2);
  const t0 = 1.5;
  const per = 0.95;
  const travel = interpolate(frame, [t0 * fps, (t0 + per * Math.max(1, steps.length - 1)) * fps], [0, steps.length - 1], {...clamp, easing: Easing.inOut(Easing.quad)});
  const tokenIn = useIn(t0 - 0.35, 0.35);
  const doneAt = t0 + per * Math.max(1, steps.length - 1);
  const results = s.results ?? [];
  const colHead = (text: string, o: number): React.ReactNode => <div style={{fontFamily: MONO, fontSize: 1.4 * u, letterSpacing: 0.1 * u, color: theme.muted, marginBottom: 1.4 * u, opacity: o}}>{text}</div>;
  const headIn = useIn(0.3);
  return (
    <AbsoluteFill>
      <Paper />
      <Head index={s.index} title={s.title} />
      <div style={{position: 'absolute', left: lx, top: itemsTop, width: colW}}>
        {colHead(s.source, headIn)}
        {s.items.map((it, k) => {
          const p = spring({frame: frame - (0.4 + k * 0.14) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.45 * fps)});
          const active = k === 0;
          return (
            <div key={k} style={{height: 5.2 * u, marginBottom: 1.1 * u, borderRadius: 0.8 * u, border: `1.5px solid ${active ? theme.accent : theme.text}`, background: active ? '#E9F0FE' : '#FFFFFF', boxSizing: 'border-box', display: 'flex', alignItems: 'center', padding: `0 ${1.6 * u}px`, fontFamily: theme.font, fontSize: 2.15 * u, color: theme.text, opacity: p, transform: `translateX(${(p - 1) * 2 * u}px)`}}>{it}</div>
          );
        })}
      </div>
      <div style={{position: 'absolute', left: sx0, top: lineY - 0.75, width: sx1 - sx0, height: 1.5, background: tint(theme.text, 0.22), opacity: headIn}} />
      <div style={{position: 'absolute', left: sx0, top: lineY - 1.25, width: ((sx1 - sx0) * travel) / Math.max(1, steps.length - 1), height: 2.5, background: theme.text}} />
      {steps.map((st, i) => {
        const reached = travel >= i - 0.02 && frame >= (t0 - 0.2) * fps;
        const p = inAt(frame, fps, 0.5 + i * 0.12);
        const r = 1.5 * u;
        const lastStep = i === steps.length - 1;
        return (
          <React.Fragment key={i}>
            <div style={{position: 'absolute', left: stepX(i) - r, top: lineY - r, width: 2 * r, height: 2 * r, borderRadius: '50%', boxSizing: 'border-box', background: reached ? (lastStep ? theme.accent : theme.text) : theme.background, border: `1.5px solid ${reached ? (lastStep ? theme.accent : theme.text) : tint(theme.text, 0.45)}`, opacity: p, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 1.3 * u, color: reached ? theme.background : theme.muted}}>{i + 1}</div>
            <div style={{position: 'absolute', left: stepX(i) - 14 * u, width: 28 * u, top: lineY + 2.6 * u, textAlign: 'center', fontFamily: theme.headingFont, fontWeight: 600, fontSize: 2.5 * u, color: reached ? theme.text : theme.muted, opacity: p}}>{st}</div>
          </React.Fragment>
        );
      })}
      {s.token ? (
        <div style={{position: 'absolute', left: stepX(0) + ((sx1 - sx0) * travel) / Math.max(1, steps.length - 1) - 8 * u, top: lineY - 7.6 * u, width: 16 * u, height: 4.2 * u, borderRadius: 2.1 * u, background: theme.text, color: theme.background, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, fontSize: 1.45 * u, opacity: tokenIn}}>{s.token}</div>
      ) : null}
      <div style={{position: 'absolute', left: rx, top: resultsTop, width: colW}}>
        {results.length ? colHead(s.resultsTitle ?? '', inAt(frame, fps, doneAt - 0.1)) : null}
        {results.map((res, k) => {
          const p = spring({frame: frame - (doneAt + 0.1 + k * 0.4) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
          return (
            <div key={k} style={{display: 'flex', alignItems: 'center', gap: 1.3 * u, padding: `${1.5 * u}px 0`, borderBottom: `1px solid ${tint(theme.text, 0.16)}`, opacity: Math.min(1, p * 2)}}>
              <Tick p={p} size={2.1 * u} />
              <div style={{fontFamily: theme.font, fontSize: 2.2 * u, color: theme.text}}>{res}</div>
            </div>
          );
        })}
      </div>
      <Rail rail={s.rail} />
    </AbsoluteFill>
  );
};

/** Plain spring by delay (not a hook: safe inside a map or a condition). */
const inAt = (frame: number, fps: number, delay: number) =>
  spring({frame: frame - delay * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.45 * fps)});

/** A short list set as ledger lines: a beat between screens. */
export const EmWord: React.FC<{s: EmWordScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {height, u} = useUnits();
  const rowH = 12.5 * u;
  const top = (height - RAIL_BAND * u - s.words.length * rowH) / 2;
  return (
    <AbsoluteFill>
      <Paper />
      {s.words.map((w, i) => {
        const p = spring({frame: frame - (0.15 + i * 0.32) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.55 * fps)});
        const rule = interpolate(frame, [(0.15 + i * 0.32) * fps, (0.75 + i * 0.32) * fps], [0, 1], {...clamp, easing: ease});
        return (
          <div key={i} style={{position: 'absolute', left: 16 * u, right: 16 * u, top: top + i * rowH, height: rowH}}>
            <div style={{position: 'absolute', left: 0, bottom: 0, height: 1.5, width: `${rule * 100}%`, background: tint(theme.text, 0.3)}} />
            <div style={{position: 'absolute', left: 0, bottom: 2.6 * u, fontFamily: MONO, fontSize: 1.7 * u, color: theme.accent, opacity: p}}>{String(i + 1).padStart(2, '0')}</div>
            <div style={{position: 'absolute', left: 9 * u, right: 0, bottom: 0.6 * u, overflow: 'hidden', height: rowH}}>
              <div style={{position: 'absolute', left: 0, bottom: 0.8 * u, fontFamily: theme.headingFont, fontWeight: 600, fontSize: 8.2 * u, letterSpacing: -0.14 * u, lineHeight: 1.1, color: theme.text, transform: `translateY(${(1 - p) * 115}%)`}}>{w}</div>
            </div>
          </div>
        );
      })}
      <Rail rail={s.rail} />
    </AbsoluteFill>
  );
};

/** The app's own mark: a rounded tile with a briefcase (there is no product logo file). */
const AppMark: React.FC<{size: number}> = ({size}) => {
  const theme = useContext(ThemeContext);
  return (
    <div style={{width: size, height: size, borderRadius: size * 0.24, background: theme.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        <rect width="20" height="14" x="2" y="6" rx="2" />
      </svg>
    </div>
  );
};

/** End card: product mark and name, the maker's logo under a rule. The last 0.7 s return to bare paper. */
export const EmEnd: React.FC<{s: EmEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, u} = useUnits();
  const out = interpolate(frame, [durationInFrames - Math.round(0.7 * fps), durationInFrames - 1], [1, 0], clamp);
  const mark = spring({frame: frame - 0.15 * fps, fps, config: {damping: 13, stiffness: 110}});
  const name = useIn(0.4, 0.6);
  const tag = useIn(0.8);
  const rule = interpolate(frame, [1.0 * fps, 1.6 * fps], [0, 1], {...clamp, easing: ease});
  const maker = useIn(1.4);
  return (
    <AbsoluteFill>
      <Paper />
      <AbsoluteFill style={{opacity: out, alignItems: 'center', justifyContent: 'center', flexDirection: 'column', paddingBottom: RAIL_BAND * u}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 3 * u}}>
          <div style={{transform: `scale(${mark})`}}><AppMark size={13 * u} /></div>
          <div style={{overflow: 'hidden', paddingBottom: 0.8 * u}}>
            <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 8.6 * u, letterSpacing: -0.16 * u, lineHeight: 1.1, color: theme.text, transform: `translateY(${(1 - name) * 110}%)`}}>{s.name}</div>
          </div>
        </div>
        {s.tagline ? <div style={{fontFamily: theme.font, fontSize: 2.9 * u, color: theme.muted, marginTop: 3 * u, opacity: tag, transform: `translateY(${(1 - tag) * u}px)`}}>{s.tagline}</div> : null}
        <div style={{width: width * 0.3 * rule, height: 1.5, background: tint(theme.text, 0.3), margin: `${5 * u}px 0 ${3.4 * u}px`}} />
        <div style={{display: 'flex', alignItems: 'center', gap: 2.6 * u, opacity: maker, transform: `translateY(${(1 - maker) * u}px)`}}>
          {s.logo ? <Img src={staticFile(s.logo)} style={{height: 7 * u, objectFit: 'contain'}} /> : null}
          {s.url ? <div style={{fontFamily: MONO, fontSize: 1.9 * u, color: theme.text, borderLeft: s.logo ? `1.5px solid ${tint(theme.text, 0.3)}` : undefined, paddingLeft: s.logo ? 2.6 * u : 0}}>{s.url}</div> : null}
        </div>
      </AbsoluteFill>
      <Rail rail={s.rail} opacity={out} />
    </AbsoluteFill>
  );
};
