// Explainer scenes: people drawn from a small jointed rig (no stock art) who stand, sit at a desk, talk,
// worry and celebrate, with speech bubbles and icons. A story is a few of these scenes in a row:
// problem -> solution -> result.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {ExActor, ExIconName, ExPose, ExSceneScene} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const inOut = Easing.bezier(0.45, 0, 0.2, 1);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

type Pt = [number, number];
/** Hand targets from the shoulder line centre, body lean and head tilt. Units: the figure is 100 tall. */
type Rig = {l: Pt; r: Pt; lean: number; head: number; drop: number; mood: number};

// l is the hand on the left of the picture, r the one on the right; mood -1 worried .. 1 happy
const POSES: Record<ExPose, Rig> = {
  stand: {l: [-13, 27], r: [13, 27], lean: 0, head: 0, drop: 0, mood: 0.3},
  talk: {l: [-13, 26], r: [21, 8], lean: 1, head: 2, drop: 0, mood: 0.6},
  phone: {l: [-13, 26], r: [8.6, -9], lean: -1, head: 5, drop: 0, mood: 0.2},
  think: {l: [4, 14], r: [5.4, -3.5], lean: -1, head: -5, drop: 0, mood: -0.1},
  worry: {l: [-7.5, -11], r: [7.5, -11], lean: 0, head: 0, drop: 1.4, mood: -1},
  cheer: {l: [-19, -21], r: [19, -21], lean: 0, head: 0, drop: -1.5, mood: 1},
  point: {l: [-13, 26], r: [26, -3], lean: 2, head: 4, drop: 0, mood: 0.7},
  wave: {l: [-13, 26], r: [19, -15], lean: 0, head: -3, drop: 0, mood: 0.9},
  type: {l: [-7, 19], r: [7, 19], lean: 0, head: 0, drop: 0, mood: 0.2},
};
const SKIN = {light: '#F3C9A5', medium: '#DDA57A', tan: '#B97F55', dark: '#7D5238'};
const HAIR = {black: '#23202A', brown: '#5B3A29', blond: '#D9A95B', grey: '#A9ADB5', red: '#A5482B'};

/** Two-bone arm: elbow position for a hand target. `side` chooses the way the elbow bends. */
const elbow = (s: Pt, h: Pt, upper: number, fore: number, side: number): {e: Pt; h: Pt} => {
  const dx = h[0] - s[0];
  const dy = h[1] - s[1];
  const d = Math.max(0.01, Math.hypot(dx, dy));
  const reach = Math.min(d, (upper + fore) * 0.995);
  const ux = dx / d;
  const uy = dy / d;
  const a = (upper * upper - fore * fore + reach * reach) / (2 * reach);
  const outward = Math.abs(h[0]) > Math.abs(s[0]) + 5;
  const way = outward && uy < 0.4 ? Math.sign(ux) || 1 : side; // arm held out: the elbow hangs down, never across the face
  const k = Math.sqrt(Math.max(0, upper * upper - a * a)) * way;
  return {e: [s[0] + ux * a - uy * k, s[1] + uy * a + ux * k], h: [s[0] + ux * reach, s[1] + uy * reach]};
};

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1, 7), 16);
  const f = (v: number) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
};

const rigAt = (a: ExActor, t: number): Rig => {
  const keys = a.poses && a.poses.length ? a.poses : [{at: 0, pose: a.pose ?? 'stand'}];
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].at <= t) i++;
  const from = POSES[keys[Math.max(0, i - 1)].pose];
  const to = POSES[keys[i].pose];
  const k = i === 0 ? 1 : Easing.bezier(0.34, 1.3, 0.5, 1)(clamp01((t - keys[i].at) / 0.55)); // small overshoot
  const m = (p: number, q: number) => mix(p, q, k);
  return {l: [m(from.l[0], to.l[0]), m(from.l[1], to.l[1])], r: [m(from.r[0], to.r[0]), m(from.r[1], to.r[1])], lean: m(from.lean, to.lean), head: m(from.head, to.head), drop: m(from.drop, to.drop), mood: m(from.mood, to.mood)};
};

const poseNow = (a: ExActor, t: number): ExPose => {
  const keys = a.poses && a.poses.length ? a.poses : [{at: 0, pose: a.pose ?? 'stand'}];
  return keys.reduce((cur, k) => (k.at <= t ? k.pose : cur), keys[0].pose);
};

const Hair: React.FC<{style: NonNullable<ExActor['hair']>; color: string; back?: boolean}> = ({style, color, back}) => {
  if (back) {
    if (style === 'long') return <path d="M-8.4,-2 C-10,-13 10,-13 8.4,-2 C9.6,5 9,11 7.4,14 L-7.4,14 C-9,11 -9.6,5 -8.4,-2Z" fill={shade(color, -0.18)} />;
    if (style === 'bun') return <circle cx={0} cy={-11.4} r={3.6} fill={shade(color, -0.12)} />;
    return null;
  }
  if (style === 'bald') return null;
  if (style === 'short') return <path d="M-7.9,-1.6 C-9.4,-11.6 9.4,-11.6 7.9,-1.6 C7.4,-3.8 6.6,-5 5,-5.6 C1,-4.6 -3,-4.8 -5.6,-6 C-6.8,-5 -7.4,-3.6 -7.9,-1.6Z" fill={color} />;
  return <path d="M-8.1,-0.4 C-9.6,-12 9.6,-12 8.1,-0.4 C7.6,-3.6 5.8,-5.8 2.4,-6.6 C-0.6,-4.2 -5.4,-3.6 -8.1,-0.4Z" fill={color} />;
};

const Figure: React.FC<{a: ExActor; t: number; seed: number; color: string}> = ({a, t, seed, color}) => {
  const rig = rigAt(a, t);
  const pose = poseNow(a, t);
  const skin = SKIN[a.skin ?? 'light'];
  const hair = HAIR[a.hairColor ?? 'black'];
  const breath = Math.sin(t * 1.9 + seed * 2.1) * 0.35;
  const speaking = (a.say ?? []).some((s) => t >= s.at && t < s.at + Math.min(s.for ?? 2.4, s.text.length * 0.07 + 0.4));
  const gesture = pose === 'talk' ? Math.sin(t * 4.1 + seed) * 2.4 : pose === 'wave' ? Math.sin(t * 9) * 3.6 : pose === 'cheer' ? Math.sin(t * 7.5) * 1.6 : pose === 'type' ? Math.sin(t * 17) * 0.7 : 0;
  const shoulderY = 27 + rig.drop + breath;
  const sl: Pt = [-8.6, shoulderY + 2.2];
  const sr: Pt = [8.6, shoulderY + 2.2];
  const left = elbow(sl, [rig.l[0] + (pose === 'type' ? -gesture : pose === 'cheer' ? -gesture : 0), shoulderY + rig.l[1] + (pose === 'type' ? gesture : 0)], 13, 12.4, 1);
  const right = elbow(sr, [rig.r[0] + gesture, shoulderY + rig.r[1] - Math.abs(gesture) * 0.3], 13, 12.4, -1);
  const sleeve = color;
  const cuff = shade(color, -0.16);
  const blink = (t + seed * 1.37) % 3.7 < 0.12 ? 0.12 : 1;
  const mouth = speaking ? 0.7 + 0.9 * Math.abs(Math.sin(t * 11 + seed)) : 0;
  const smile = rig.mood * 1.7;
  const arm = (p: {e: Pt; h: Pt}, s: Pt, key: string) => (
    <g key={key} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d={`M${s[0]},${s[1]} L${p.e[0]},${p.e[1]} L${mix(p.e[0], p.h[0], 0.82)},${mix(p.e[1], p.h[1], 0.82)}`} stroke={sleeve} strokeWidth={5.6} />
      <path d={`M${mix(p.e[0], p.h[0], 0.8)},${mix(p.e[1], p.h[1], 0.8)} L${mix(p.e[0], p.h[0], 0.84)},${mix(p.e[1], p.h[1], 0.84)}`} stroke={cuff} strokeWidth={5.8} />
      <circle cx={p.h[0]} cy={p.h[1]} r={2.9} fill={skin} />
    </g>
  );
  const raised = pose === 'worry' || pose === 'phone' || pose === 'think';
  const hop = pose === 'cheer' ? -Math.abs(Math.sin(t * 3.75)) * 2.2 : 0;
  const trousers = a.trousers ?? '#2B3245';
  return (
    <g transform={`translate(0 ${hop}) rotate(${rig.lean} 0 96)`}>
      {a.desk ? null : (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-4.2,58 L-4.8,76 L-5,93" stroke={trousers} strokeWidth={7} />
          <path d="M4.2,58 L4.8,76 L5,93" stroke={shade(trousers, 0.07)} strokeWidth={7} />
          <path d="M-5.4,97 L-8.6,97" stroke="#161A24" strokeWidth={4.4} />
          <path d="M5.4,97 L8.6,97" stroke="#161A24" strokeWidth={4.4} />
        </g>
      )}
      <g transform={`translate(0 ${13.5 + rig.drop + breath}) rotate(${rig.head})`}><Hair style={a.hair ?? 'short'} color={hair} back /></g>
      {raised ? null : arm(left, sl, 'l')}
      <path d={`M-3,${shoulderY - 1.6} C-8,${shoulderY - 1} -11.4,${shoulderY + 1} -11,${shoulderY + 6} L-9,61 C-9,63.4 9,63.4 9,61 L11,${shoulderY + 6} C11.4,${shoulderY + 1} 8,${shoulderY - 1} 3,${shoulderY - 1.6}Z`} fill={color} />
      <path d={`M-3.2,${shoulderY - 1.8} L0,${shoulderY + 5.4} L3.2,${shoulderY - 1.8}Z`} fill={a.outfit === 'suit' ? '#F4F6FA' : skin} />
      {a.outfit === 'suit' ? <path d={`M-1.1,${shoulderY + 1} L1.1,${shoulderY + 1} L1.5,${shoulderY + 14} L0,${shoulderY + 16.4} L-1.5,${shoulderY + 14}Z`} fill={shade(color, 0.45)} /> : null}
      <rect x={-2.7} y={19 + rig.drop} width={5.4} height={8.6} rx={2.6} fill={shade(skin, -0.13)} />
      <g transform={`translate(0 ${13.5 + rig.drop + breath}) rotate(${rig.head + (speaking ? Math.sin(t * 5.2) * 1.4 : 0)})`}>
        <circle cx={-7.7} cy={0.8} r={1.7} fill={shade(skin, -0.08)} />
        <circle cx={7.7} cy={0.8} r={1.7} fill={shade(skin, -0.08)} />
        <path d="M-7.6,-2.4 C-7.6,-11.4 7.6,-11.4 7.6,-2.4 L7.4,2 C6.8,6.8 3.2,9.2 0,9.2 C-3.2,9.2 -6.8,6.8 -7.4,2Z" fill={skin} />
        {[-3, 3].map((x) => <ellipse key={x} cx={x} cy={-0.2} rx={0.85} ry={1.1 * blink} fill="#1D2230" />)}
        {[-1, 1].map((d) => <path key={d} d={`M${d * 1.7},${-3.1 - (rig.mood < 0 ? -rig.mood * 1 : 0)} L${d * 4.4},${-3.2 + (rig.mood < 0 ? -rig.mood * 0.7 : 0)}`} stroke={shade(hair, -0.1)} strokeWidth={0.75} strokeLinecap="round" fill="none" />)}
        <path d="M0,0.4 L0.7,2.4 L-0.3,2.6" stroke={shade(skin, -0.28)} strokeWidth={0.5} fill="none" strokeLinecap="round" />
        {mouth ? <ellipse cx={0} cy={5} rx={1.7} ry={mouth} fill="#7A2E33" /> : <path d={`M-2.3,${4.9 - smile * 0.25} Q0,${4.9 + smile} 2.3,${4.9 - smile * 0.25}`} stroke="#8E3B40" strokeWidth={0.8} fill="none" strokeLinecap="round" />}
        <Hair style={a.hair ?? 'short'} color={hair} />
        {a.glasses ? <g stroke="#1D2230" strokeWidth={0.5} fill="rgba(255,255,255,0.14)"><rect x={-5.2} y={-2} width={4.2} height={3.4} rx={1.3} /><rect x={1} y={-2} width={4.2} height={3.4} rx={1.3} /><path d="M-1,-0.6 L1,-0.6" /></g> : null}
        {a.headset ? <g fill="none" stroke="#1D2230" strokeLinecap="round"><path d="M-8,0 C-8.4,-12.6 8.4,-12.6 8,0" strokeWidth={1.1} /><path d="M-8,2.6 C-8,6 -5.4,6.6 -3,6.4" strokeWidth={0.7} /><rect x={-9.4} y={-1.6} width={2.8} height={4.8} rx={1.3} fill="#1D2230" stroke="none" /><rect x={6.6} y={-1.6} width={2.8} height={4.8} rx={1.3} fill="#1D2230" stroke="none" /></g> : null}
      </g>
      {raised ? arm(left, sl, 'l') : null}
      {pose === 'phone' ? <rect x={right.h[0] - 1.6} y={right.h[1] - 4.6} width={3.2} height={7.4} rx={0.9} fill="#1D2230" transform={`rotate(-14 ${right.h[0]} ${right.h[1]})`} /> : null}
      {arm(right, sr, 'r')}
    </g>
  );
};

const Desk: React.FC<{accent: string}> = ({accent}) => (
  <g>
    <rect x={-30} y={58} width={60} height={3.2} rx={1.4} fill="#C99B6D" />
    <rect x={-27} y={61.2} width={2.8} height={37} rx={1} fill="#8A6544" />
    <rect x={24.2} y={61.2} width={2.8} height={37} rx={1} fill="#8A6544" />
    <path d="M-10.5,42 h21 a1.4,1.4 0 0 1 1.4,1.4 v13 h-23.8 v-13 a1.4,1.4 0 0 1 1.4,-1.4Z" fill="#3A4356" />
    <circle cx={0} cy={49.4} r={1.7} fill={accent} />
    <rect x={-14.4} y={56.2} width={28.8} height={1.9} rx={0.9} fill="#525D75" />
    <path d="M18,58 v-4.6 h4.2 v4.6Z" fill="#F4F6FA" /><path d="M22.2,54.4 a1.5,1.5 0 0 1 0,2.8" stroke="#F4F6FA" strokeWidth={0.7} fill="none" />
  </g>
);

const ICONS: Record<ExIconName, string> = {
  phone: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z',
  missed: 'M23 1l-6 6M17 1l6 6M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  alert: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01',
  check: 'M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3',
  chart: 'M3 3v18h18M18 17V9M13 17V5M8 17v-3',
  growth: 'M23 6l-9.5 9.5-5-5L1 18M17 6h6v6',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  chat: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12h3M2 12h3M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  money: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z',
  heart: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z',
};
const TONE = {good: '#2FBF8F', bad: '#F0645A', info: '#4C8DF6'} as const;

/** One beat of the story: people, what they say, and the icons around them. */
export const ExScene: React.FC<{s: ExSceneScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const t = frame / fps;
  const u = Math.min(width, height) / 100;
  const portrait = height > width;
  const hasText = !!(s.title || s.subtitle);
  const beside = hasText && !portrait && s.side !== 'top';
  const people = s.side ?? 'right';
  const area = beside ? {x: people === 'left' ? width * 0.03 : width * 0.42, w: width * 0.55} : {x: width * 0.04, w: width * 0.92};
  const floor = height * (portrait ? 0.86 : 0.88);
  const scale = (height * (portrait ? 0.4 : hasText && !beside ? 0.58 : 0.7) / 100) * (s.scale ?? 1);
  const tone = s.tone ? TONE[s.tone] : theme.accent;
  const colors = [theme.accent, theme.accent2 ?? '#5B8DEF', '#F2A65A', '#8E7CF0'];
  const enter = (d: number, dur = 0.7) => interpolate(t, [d, d + dur], [0, 1], {...clamp, easing: out});
  const blob = enter(0.05, 1);
  const place = (i: number, x?: number) => area.x + area.w * (x ?? (i + 0.5) / s.actors.length);
  const text = enter(0.3, 0.9);
  return (
    <AbsoluteFill>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        <ellipse cx={area.x + area.w / 2} cy={floor - scale * 47} rx={area.w * 0.47 * blob} ry={scale * 47 * blob} fill={tone} opacity={0.15} />
        <ellipse cx={area.x + area.w / 2} cy={floor} rx={area.w * 0.5 * blob} ry={scale * 3.4} fill={theme.text} opacity={0.09} />
        {s.actors.map((a, i) => {
          const k = enter(a.at ?? 0.15 + i * 0.18, 0.75);
          if (k <= 0) return null;
          const from = a.enter === 'left' ? -1 : a.enter === 'right' ? 1 : 0;
          const x = place(i, a.x) + from * (1 - k) * width * 0.35;
          const flip = a.face === 'left' ? -1 : 1;
          const step = from && k < 1 ? Math.abs(Math.sin(k * Math.PI * 4)) * -1.6 : 0;
          return (
            <g key={i} opacity={Math.min(1, k * 2)} transform={`translate(${x} ${floor - scale * 98 + (from ? step * scale : (1 - k) * 6 * scale)}) scale(${scale * flip} ${scale})`}>
              <Figure a={a} t={t} seed={i + 1} color={a.color ?? colors[i % colors.length]} />
              {a.desk ? <Desk accent={theme.accent} /> : null}
            </g>
          );
        })}
      </svg>
      {(s.icons ?? []).map((ic, i) => {
        const k = enter(ic.at ?? 0.7 + i * 0.22, 0.6);
        const size = (ic.size ?? 1) * 10 * u;
        const c = ic.tone ? TONE[ic.tone] : tone;
        const shake = ic.tone === 'bad' ? Math.sin(t * 22 + i) * Math.max(0, Math.sin(t * 2.2 + i)) * 5 : 0;
        return (
          <div key={i} style={{position: 'absolute', left: area.x + area.w * ic.x - size / 2, top: height * ic.y - size / 2 + Math.sin(t * 1.6 + i * 1.9) * 0.9 * u, width: size, textAlign: 'center', opacity: k, transform: `scale(${0.4 + 0.6 * k}) rotate(${shake}deg)`}}>
            <div style={{width: size, height: size, borderRadius: size * 0.3, background: theme.background2, border: `${0.2 * u}px solid ${c}77`, boxShadow: `0 ${1 * u}px ${3 * u}px rgba(0,0,0,0.22)`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              <svg width={size * 0.54} height={size * 0.54} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[ic.icon]} /></svg>
            </div>
            {ic.label ? <div style={{position: 'absolute', left: '50%', top: size + 0.9 * u, transform: 'translateX(-50%)', whiteSpace: 'nowrap', fontFamily: theme.font, fontWeight: 600, fontSize: 2.1 * u, color: theme.text}}>{ic.label}</div> : null}
          </div>
        );
      })}
      {s.actors.flatMap((a, i) => (a.say ?? []).map((line, j) => {
        const k = enter(line.at, 0.45) * (1 - interpolate(t, [line.at + (line.for ?? 2.4), line.at + (line.for ?? 2.4) + 0.25], [0, 1], clamp));
        if (k <= 0) return null;
        const x = place(i, a.x);
        const right = x > area.x + area.w * 0.6;
        return (
          <div key={`${i}-${j}`} style={{position: 'absolute', left: right ? undefined : x + scale * 9, right: right ? width - x + scale * 9 : undefined, bottom: height - floor + scale * 88, maxWidth: Math.min(area.w * 0.52, 46 * u), padding: `${1.5 * u}px ${2.4 * u}px`, borderRadius: 2.4 * u, borderBottomLeftRadius: right ? 2.4 * u : 0.4 * u, borderBottomRightRadius: right ? 0.4 * u : 2.4 * u, background: '#FFFFFF', color: '#1D2433', fontFamily: theme.font, fontWeight: 600, fontSize: 2.6 * u, lineHeight: 1.3, boxShadow: `0 ${1 * u}px ${3.4 * u}px rgba(0,0,0,0.24)`, opacity: Math.min(1, k * 1.5), transform: `scale(${0.6 + 0.4 * k})`, transformOrigin: right ? '100% 100%' : '0 100%'}}>{line.text}</div>
        );
      }))}
      {hasText ? (
        <div style={{position: 'absolute', opacity: text, transform: `translateY(${(1 - text) * 2.4 * u}px)`, ...(beside ? {top: 0, bottom: 0, width: width * 0.34, [people === 'left' ? 'right' : 'left']: width * 0.065, display: 'flex', flexDirection: 'column', justifyContent: 'center'} : {top: portrait ? height * 0.09 : 6 * u, left: 7 * u, right: 7 * u, textAlign: 'center'})}}>
          {s.title ? <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: (portrait ? 7.4 : 5.8) * u, lineHeight: 1.1, letterSpacing: -0.13 * u, color: theme.text}}>{s.title}</div> : null}
          {s.subtitle ? <div style={{fontFamily: theme.font, fontSize: 2.6 * u, lineHeight: 1.45, color: theme.muted, marginTop: 1.8 * u, opacity: inOut(clamp01((t - 0.7) / 0.6))}}>{s.subtitle}</div> : null}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
