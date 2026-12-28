// Call track scenes: one phone call drawn as a multitrack timeline (screens, microphone, system sound).
// Flat graphite backdrop, no glow; colour carries meaning: theme.accent = recording, theme.accent2 = on hold,
// SENT = safely on the server. Shared helpers live here; window scenes are in CallTrackScreen.tsx and the
// diagrams in CallTrackDiagrams.tsx. Every scene lays itself out for 16:9 and 9:16.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {CtEndScene, CtHookScene, CtKeep, CtNameScene, CtStrip, CtTrack, CtWordsScene, Theme} from '../types';
import {Screen} from './Promo';

export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
export const ease = Easing.bezier(0.3, 0, 0.1, 1);
export const SENT = '#2FB8A6';
export const WIDE = {fontVariationSettings: "'wdth' 112"} as const; // wider headlines where the font has a width axis
const TABULAR = {fontVariantNumeric: 'tabular-nums'} as const;

export interface Box {x: number; y: number; w: number; h: number}
export interface Layout {width: number; height: number; u: number; portrait: boolean; margin: number; title: Box & {size: number}; stage: Box; strip: Box}

/** Title, stage and strip boxes. Portrait keeps clear of the platform UI (bottom quarter, right edge). */
export const useLayout = (withStrip: boolean): Layout => {
  const {width, height} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const portrait = height > width * 1.2;
  const h = height / u;
  const w = width / u;
  const box = (x: number, y: number, bw: number, bh: number): Box => ({x: x * u, y: y * u, w: bw * u, h: bh * u});
  if (portrait) {
    const bottom = h * 0.79;
    const strip = box(6, bottom - 29, w - 18, 29);
    const top = 47;
    return {width, height, u, portrait, margin: 6 * u, title: {...box(6, 19, w - 12, 27), size: 8.6 * u}, stage: box(5, top, w - 10, (withStrip ? bottom - 32 : bottom) - top), strip};
  }
  const strip = box(6, h - 21.5, w - 12, 17.5);
  return {width, height, u, portrait, margin: 6 * u, title: {...box(6, 6, w - 12, 12), size: 5.8 * u}, stage: box(6, 20, w - 12, (withStrip ? h - 25 : h - 6) - 20), strip};
};

/** #RRGGBB -> rgba(). */
export const tint = (hex: string, a: number): string => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const mix = (a: string, b: string, p: number): string => {
  const x = parseInt(a.replace('#', ''), 16);
  const y = parseInt(b.replace('#', ''), 16);
  const c = (s: number): number => Math.round(((x >> s) & 255) * (1 - p) + ((y >> s) & 255) * p);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
};
const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Colour of everything that is on hold. */
export const holdColor = (theme: Theme): string => theme.accent2 ?? theme.accent;

export const useIn = (delay: number, dur = 0.5): number => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delay * fps, fps, config: {damping: 200}, durationInFrames: Math.max(1, Math.round(dur * fps))});
};

/** Fades the last `s` seconds of a scene to the bare backdrop. */
export const useOut = (s = 0.5): number => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  return interpolate(frame, [durationInFrames - s * fps, durationInFrames - 1], [1, 0], clamp);
};

export const timecode = (t: number): string => {
  const s = Math.max(0, Math.floor(t));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':');
};

/** Flat graphite with faint vertical ruler lines. Static, so joined scenes and fades stay still. */
export const Backdrop: React.FC = () => {
  const theme = useContext(ThemeContext);
  const {width, height} = useVideoConfig();
  const step = Math.min(width, height) * 0.12;
  return (
    <AbsoluteFill style={{background: `linear-gradient(180deg, ${theme.background2} 0%, ${theme.background} 70%)`}}>
      <AbsoluteFill style={{backgroundImage: `linear-gradient(90deg, ${tint(theme.text, 0.035)} 1px, transparent 1px)`, backgroundSize: `${step}px 100%`}} />
    </AbsoluteFill>
  );
};

/** Headline: words cut in one after another. With `emphasis`, those words are full white and the rest steps back. */
export const Headline: React.FC<{text: string; emphasis?: string[]; size: number; delay?: number; align?: 'left' | 'center'; instant?: boolean}> = ({text, emphasis = [], size, delay = 0.1, align = 'left', instant = false}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const marked = new Set(emphasis.map((w) => w.toLocaleLowerCase('az')));
  const words = text.split(' ');
  return (
    <div style={{fontFamily: theme.headingFont, ...WIDE, fontWeight: 650, fontSize: size, lineHeight: 1.06, letterSpacing: -0.02 * size, textAlign: align, textWrap: 'balance', color: theme.text}}>
      {words.map((w, i) => {
        const p = instant ? 1 : interpolate(frame, [(delay + i * 0.055) * fps, (delay + i * 0.055 + 0.22) * fps], [0, 1], {...clamp, easing: ease});
        const bare = w.replace(/[.,!?:;]+$/, '').toLocaleLowerCase('az');
        return (
          <React.Fragment key={i}>
            <span style={{display: 'inline-block', opacity: p, transform: `translateY(${(1 - p) * 0.22 * size}px)`, color: marked.size && !marked.has(bare) ? theme.muted : theme.text}}>{w}</span>
            {i < words.length - 1 ? ' ' : ''}
          </React.Fragment>
        );
      })}
    </div>
  );
};

/** The on-screen status badge: dark plate, dot and text, drawn like the desktop badge but larger. */
export const StatusBadge: React.FC<{text: string; hold?: boolean; size: number}> = ({text, hold = false, size}) => {
  const theme = useContext(ThemeContext);
  return (
    <div style={{display: 'inline-flex', alignItems: 'center', gap: size * 0.45, height: size * 1.75, padding: `0 ${size * 0.65}px`, background: '#1C1C1C', color: '#EBEBEB', fontFamily: "'Segoe UI', sans-serif", fontSize: size, whiteSpace: 'nowrap', boxShadow: `0 0 0 1px ${tint('#FFFFFF', 0.12)}`}}>
      <span style={{width: size * 0.66, height: size * 0.66, borderRadius: '50%', background: hold ? holdColor(theme) : theme.accent, flex: 'none'}} />
      {text}
    </div>
  );
};

export type Segment = {from: number; to: number; screen: boolean; audio: boolean; hold?: boolean};

export const keeps = (keep: CtKeep): {screen: boolean; audio: boolean} => ({screen: keep === 'all' || keep === 'screen', audio: keep === 'all' || keep === 'audio'});

/** 0..1 loudness of a speaker at call second t: operator and customer take turns. */
export const loudness = (kind: CtTrack['kind'], t: number): number => {
  const turn = hash(Math.floor(t / 2.7)) > 0.5;
  const speaking = kind === 'mic' ? turn : !turn;
  const syllable = 0.45 + 0.55 * Math.abs(Math.sin(t * 4.1 + (kind === 'mic' ? 0 : 1.7)));
  return speaking ? syllable : 0.07;
};

interface LanesProps {
  width: number;
  laneH: number;
  gap: number;
  tracks: CtTrack[];
  segments: Segment[]; // media time
  t0: number; // media second at the left edge
  span: number;
  now: number; // playhead, media time
  fresh?: boolean; // the newest seconds are drawn in the recording colour
}

/** The tracks themselves: clips for screens, voice bars for audio. Drawn up to the playhead. */
export const Lanes: React.FC<LanesProps> = ({width, laneH, gap, tracks, segments, t0, span, now, fresh = true}) => {
  const theme = useContext(ThemeContext);
  const px = width / span;
  const x = (t: number): number => (t - t0) * px;
  const ink = (t: number, hold?: boolean): string => {
    const base = hold ? holdColor(theme) : theme.text;
    return fresh ? mix(theme.accent, base.startsWith('#') ? base : '#EBEBEB', Math.min(1, Math.max(0, (now - t) / 1.6))) : base;
  };
  const cell = 2;
  // slim bars: tall lanes must not get coarse ones
  const dt = span / Math.max(Math.min(130, Math.round(width / 5)), Math.round(width / (laneH * 0.17)));
  return (
    <svg width={width} height={tracks.length * (laneH + gap) - gap} style={{display: 'block', overflow: 'hidden'}}>
      {tracks.map((tr, li) => {
        const y = li * (laneH + gap);
        const marks: React.ReactNode[] = [];
        segments.forEach((sg, si) => {
          const a = Math.max(sg.from, t0, 0);
          const b = Math.min(sg.to, now, t0 + span);
          if (b <= a) return;
          if (tr.kind === 'screen') {
            for (let c = Math.floor(a / cell); c * cell < b; c++) {
              const ca = Math.max(a, c * cell);
              const cb = Math.min(b, (c + 1) * cell);
              const w = Math.max(0, x(cb) - x(ca) - 1.5);
              if (w <= 0) continue;
              if (!sg.screen) {
                marks.push(<rect key={`${si}b${c}`} x={x(ca)} y={y + 1} width={w} height={laneH - 2} fill="#000000" stroke={tint(holdColor(theme), 0.55)} strokeWidth={1} />);
                continue;
              }
              const col = ink(ca, sg.hold);
              marks.push(<rect key={`${si}c${c}`} x={x(ca)} y={y} width={w} height={laneH} fill={col} opacity={0.2} />);
              // a few "page" marks inside the thumbnail, clipped to what is already recorded
              const full = cell * px;
              [0.12, 0.42, 0.68].forEach((f, k) => {
                const mx = x(c * cell) + f * full;
                const mw = Math.min((0.12 + 0.16 * hash(c * 7 + k + li * 31)) * full, x(cb) - mx - 2);
                if (mx >= x(ca) && mw > 0) marks.push(<rect key={`${si}m${c}${k}`} x={mx} y={y + laneH * (0.24 + 0.42 * hash(c * 3 + k * 5 + li))} width={mw} height={Math.max(1.5, laneH * 0.11)} fill={col} opacity={0.75} />);
              });
            }
            return;
          }
          if (!sg.audio) {
            marks.push(<rect key={`${si}s`} x={x(a)} y={y + laneH / 2 - 1} width={x(b) - x(a)} height={2} fill={holdColor(theme)} opacity={0.8} />);
            return;
          }
          for (let k = Math.ceil(a / dt); k * dt < b; k++) {
            const t = k * dt;
            const hgt = Math.max(2, laneH * (0.08 + 0.92 * loudness(tr.kind, t) * (0.35 + 0.65 * hash(k * 1.7 + li * 13))));
            marks.push(<rect key={`${si}w${k}`} x={x(t)} y={y + (laneH - hgt) / 2} width={dt * px * 0.55} height={hgt} fill={ink(t, sg.hold)} />);
          }
        });
        return (
          <g key={li}>
            <rect x={0} y={y} width={width} height={laneH} fill={tint(theme.text, 0.05)} />
            {marks}
          </g>
        );
      })}
    </svg>
  );
};

/** Call as segments: the hold changes what is kept; keep "none" leaves the tracks empty for the hold. */
const stripSegments = (s: CtStrip): Segment[] => {
  const end = s.end ?? Number.MAX_SAFE_INTEGER;
  if (!s.hold) return [{from: 0, to: end, screen: true, audio: true}];
  const {from, to, keep} = s.hold;
  return [
    {from: 0, to: from, screen: true, audio: true},
    ...(keep === 'none' ? [] : [{from, to, ...keeps(keep), hold: true}]),
    {from: to, to: end, screen: true, audio: true},
  ];
};

/** Timeline strip: ruler, tracks, playhead and the recording clock. Pure function of the call clock. */
export const Strip: React.FC<{s: CtStrip; box: Box; appear?: boolean}> = ({s, box, appear = false}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {durationInFrames, width, height} = useVideoConfig();
  const enter = useIn(0.15, 0.6);
  const u = Math.min(width, height) / 100;
  const portrait = height > width * 1.2;
  const clock = s.from + ((s.to - s.from) * frame) / durationInFrames; // not - 1: joined strips must agree frame by frame
  const now = Math.min(clock, s.end ?? clock);
  const span = s.span ?? (portrait ? 22 : 40);
  const t0 = Math.max(0, now - span * 0.72);
  const labelW = (portrait ? 19 : 14) * u;
  const ruler = (portrait ? 4.6 : 3.6) * u;
  const gap = 0.45 * u;
  const n = s.tracks.length;
  const laneH = Math.min((box.h - ruler - gap * n) / n, (portrait ? 6 : 4.2) * u);
  const lw = box.w - labelW;
  const live = clock >= 0 && (s.end === undefined || clock < s.end);
  const onHold = s.hold !== undefined && clock >= s.hold.from && clock < s.hold.to;
  const tone = onHold ? holdColor(theme) : theme.accent;
  const fs = (portrait ? 2.7 : 1.75) * u;
  const px = lw / span;
  const ticks = Array.from({length: Math.ceil(span / 5) + 2}, (_, i) => (Math.floor(t0 / 5) + i) * 5).filter((t) => t >= t0 && t <= t0 + span - 2);
  const off = s.offline;
  return (
    <div style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, opacity: appear ? enter : 1, transform: appear ? `translateY(${(1 - enter) * 3 * u}px)` : undefined, fontFamily: theme.font}}>
      <div style={{position: 'absolute', left: 0, top: 0, height: ruler, width: labelW, display: 'flex', alignItems: 'center', gap: 0.8 * u, fontSize: fs, color: live ? theme.text : theme.muted, fontWeight: 600, ...TABULAR}}>
        <span style={{width: fs * 0.62, height: fs * 0.62, borderRadius: '50%', background: live ? tone : 'transparent', boxShadow: live ? undefined : `inset 0 0 0 1.5px ${theme.muted}`, opacity: live ? 0.55 + 0.45 * Math.cos(clock * Math.PI * 2) ** 2 : 1}} />
        {timecode(now)}
      </div>
      <div style={{position: 'absolute', left: labelW, top: 0, width: lw, height: ruler, overflow: 'hidden'}}>
        {ticks.map((t) => (
          <div key={t} style={{position: 'absolute', left: (t - t0) * px, top: ruler * 0.2, height: ruler * 0.8, borderLeft: `1px solid ${tint(theme.text, 0.25)}`, paddingLeft: 0.5 * u, fontSize: fs * 0.82, color: theme.muted, ...TABULAR}}>{timecode(t).slice(3)}</div>
        ))}
        {off && clock > off.from ? (
          <div style={{position: 'absolute', left: (off.from - t0) * px, width: (Math.min(clock, off.to) - off.from) * px, bottom: 0, height: 0.7 * u, background: `repeating-linear-gradient(115deg, ${tint(theme.text, 0.55)} 0 ${0.35 * u}px, transparent ${0.35 * u}px ${0.8 * u}px)`}} />
        ) : null}
      </div>
      {s.tracks.map((t, i) => (
        <div key={i} style={{position: 'absolute', left: 0, top: ruler + gap + i * (laneH + gap), height: laneH, display: 'flex', alignItems: 'center', fontSize: fs, color: tint(theme.text, 0.72)}}>{t.label}</div>
      ))}
      <div style={{position: 'absolute', left: labelW, top: ruler + gap}}>
        <Lanes width={lw} laneH={laneH} gap={gap} tracks={s.tracks} segments={stripSegments(s)} t0={t0} span={span} now={now} fresh={live} />
      </div>
      {clock >= 0 ? <div style={{position: 'absolute', left: labelW + (now - t0) * px - 1, top: ruler * 0.35, width: Math.max(2, 0.22 * u), height: ruler * 0.65 + gap + n * (laneH + gap), background: tone}} /> : null}
    </div>
  );
};

/** Voice waveform across the frame, scrolling to the left under a fixed centre. */
const BigWave: React.FC<{width: number; height: number; color: string; bars?: number}> = ({width, height, color, bars: n = 110}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const slot = width / n;
  const shift = (frame / fps) * 14;
  const base = Math.floor(shift);
  return (
    <svg width={width} height={height} style={{display: 'block'}}>
      {Array.from({length: n + 1}, (_, i) => {
        const k = base + i;
        const edge = Math.sin((Math.PI * Math.min(n, Math.max(0, i))) / n) ** 0.6;
        const h = Math.max(3, height * edge * Math.max(loudness('mic', k / 14), 0.8 * loudness('system', k / 14)) * (0.3 + 0.7 * hash(k * 1.7)));
        return <rect key={k} x={(i - (shift - base)) * slot} y={(height - h) / 2} width={slot * 0.5} height={h} fill={color} />;
      })}
    </svg>
  );
};

/** "You hear the call. What was on the screen?" A waveform opens into a window that stays blurred until the end. */
export const CtHook: React.FC<{s: CtHookScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, height, u, portrait} = useLayout(false);
  const at = s.switchAt ?? s.duration * 0.42;
  const open = interpolate(frame, [at * fps, (at + 0.7) * fps], [0, 1], {...clamp, easing: ease});
  const clear = interpolate(frame, [durationInFrames - 1.3 * fps, durationInFrames - 0.5 * fps], [1, 0], clamp);
  const aspect = s.aspect ?? 2160 / 1216;
  const winW = portrait ? width - 8 * u : Math.min(width * 0.68, height * 0.58 * aspect);
  const winH = winW / aspect;
  const cy = portrait ? height * 0.5 : height * 0.55;
  const waveH = interpolate(open, [0, 1], [(portrait ? 46 : 38) * u, (portrait ? 12 : 9) * u]);
  const waveY = interpolate(open, [0, 1], [cy - waveH / 2, cy + winH / 2 + 2 * u]);
  const size = (portrait ? 10 : 8.4) * u;
  const textTop = portrait ? height * 0.13 : height * 0.1;
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: (width - winW) / 2, top: cy - (winH * open) / 2, width: winW, height: winH * open, overflow: 'hidden', background: '#0B0B0B', boxShadow: open > 0 ? `0 0 0 1px ${tint(theme.text, 0.2)}` : undefined}}>
        <div style={{position: 'absolute', left: 0, top: (winH * open - winH) / 2, width: winW, height: winH, filter: `blur(${2.6 * u * clear}px) brightness(${1 - 0.45 * clear})`, transform: `scale(${1 + 0.06 * clear})`}}>
          {s.file ? <Screen s={{file: s.file, start: s.start, rate: s.rate, parts: s.parts, duration: s.duration}} /> : <MiniPage w={winW} h={winH} light />}
        </div>
      </div>
      <div style={{position: 'absolute', left: portrait ? 0 : (width - winW) / 2 * open, top: waveY}}>
        <BigWave width={portrait ? width : interpolate(open, [0, 1], [width, winW])} height={waveH} color={theme.text} bars={portrait ? 64 : 110} />
      </div>
      <div style={{position: 'absolute', left: 6 * u, right: 6 * u, top: textTop, opacity: interpolate(open, [0, 0.35], [1, 0], clamp)}}>
        <Headline text={s.lines[0]} size={size} align="center" instant />
      </div>
      <div style={{position: 'absolute', left: 6 * u, right: 6 * u, top: textTop}}>
        <Headline text={s.lines[1]} emphasis={s.emphasis} size={size} align="center" delay={at + 0.25} />
      </div>
    </AbsoluteFill>
  );
};

/** Schematic app page: header, side menu, rows. Stands in where no recording is given. */
export const MiniPage: React.FC<{w: number; h: number; light?: boolean; cursor?: {x: number; y: number}}> = ({w, h, light = false, cursor}) => {
  const theme = useContext(ThemeContext);
  const ink = light ? '#2B2B2B' : theme.text;
  return (
    <svg width={w} height={h} viewBox="0 0 160 90" preserveAspectRatio="none" style={{display: 'block', background: light ? '#F3F3F3' : '#262626'}}>
      <rect x={0} y={0} width={160} height={8} fill={ink} opacity={0.12} />
      <rect x={0} y={8} width={26} height={82} fill={ink} opacity={0.07} />
      {[16, 24, 32, 40, 48].map((y, i) => <rect key={y} x={4} y={y} width={12 + 5 * hash(i)} height={2.4} fill={ink} opacity={0.3} />)}
      <rect x={34} y={16} width={46} height={5} fill={ink} opacity={0.55} />
      {[30, 41, 52, 63, 74].map((y, i) => (
        <g key={y}>
          <rect x={34} y={y} width={118} height={8} fill={ink} opacity={0.07} />
          <rect x={38} y={y + 2.8} width={22 + 18 * hash(i + 9)} height={2.4} fill={ink} opacity={0.45} />
          <rect x={92} y={y + 2.8} width={12 + 14 * hash(i + 21)} height={2.4} fill={ink} opacity={0.25} />
        </g>
      ))}
      {cursor ? <path d="M0 0 L0 9.5 L2.6 7.2 L4.4 11 L6 10.2 L4.2 6.6 L7.6 6.4 Z" transform={`translate(${cursor.x * 160} ${cursor.y * 90})`} fill={light ? '#111111' : '#FFFFFF'} stroke={light ? '#FFFFFF' : '#111111'} strokeWidth={0.5} /> : null}
    </svg>
  );
};

/** Product name; the strip arrives with it. */
export const CtName: React.FC<{s: CtNameScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const l = useLayout(!!s.strip);
  const {u, portrait} = l;
  const tag = useIn(0.7, 0.6);
  const bottom = s.strip ? l.strip.y : l.height;
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: l.margin, right: l.margin, top: 0, height: bottom, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
        <Headline text={s.name} size={(portrait ? 11 : 10.4) * u} delay={0.1} />
        {s.tagline ? <div style={{fontFamily: theme.font, fontSize: (portrait ? 4.6 : 3.6) * u, color: tint(theme.text, 0.8), marginTop: 2.6 * u, opacity: tag}}>{s.tagline}</div> : null}
      </div>
      {s.strip ? <Strip s={s.strip} box={l.strip} appear /> : null}
    </AbsoluteFill>
  );
};

/** Short phrases laid out as clips on tracks; the playhead passes and each clip lights up. */
export const CtWords: React.FC<{s: CtWordsScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const l = useLayout(!!s.strip);
  const {u, portrait, width} = l;
  const n = s.items.length;
  const gap = 1.6 * u;
  const roomTop = s.title ? l.title.y + l.title.size * (portrait ? 3 : 2) : 8 * u;
  const roomBottom = (s.strip ? l.strip.y : l.height * (portrait ? 0.8 : 1)) - 5 * u;
  const rowH = Math.min((portrait ? 17 : 17.5) * u, (roomBottom - roomTop + gap) / n - gap);
  const top = roomTop + (s.title ? 0 : (roomBottom - roomTop - n * (rowH + gap) + gap) / 2);
  const head = interpolate(frame, [0.2 * fps, durationInFrames - 0.8 * fps], [l.margin, width - l.margin], clamp);
  const area = width - 2 * l.margin;
  return (
    <AbsoluteFill>
      <Backdrop />
      {s.title ? <div style={{position: 'absolute', left: l.title.x, top: l.title.y, width: l.title.w}}><Headline text={s.title} size={l.title.size} /></div> : null}
      {s.items.map((it, i) => {
        const x = l.margin + (portrait ? 0 : (area * 0.3 * i) / Math.max(1, n - 1));
        const w = portrait ? area : area * 0.7;
        const p = interpolate(frame, [(0.1 + i * 0.16) * fps, (0.6 + i * 0.16) * fps], [0, 1], {...clamp, easing: ease});
        const lit = interpolate(head, [x + w * 0.1 * i, x + w * 0.1 * i + 12 * u], [0, 1], clamp);
        return (
          <div key={i} style={{position: 'absolute', left: 0, right: 0, top: top + i * (rowH + gap), height: rowH, background: tint(theme.text, 0.035)}}>
            <div style={{position: 'absolute', left: x, width: w * p, height: rowH, overflow: 'hidden', background: mix(theme.background2, '#EBEBEB', 0.06 + 0.86 * lit), display: 'flex', alignItems: 'center'}}>
              <div style={{paddingLeft: 3 * u, whiteSpace: 'nowrap', fontFamily: theme.headingFont, ...WIDE, fontWeight: 650, fontSize: Math.min((portrait ? 6 : 6.4) * u, rowH * 0.5), letterSpacing: -0.1 * u, color: lit > 0.5 ? '#141414' : theme.text}}>{it}</div>
            </div>
          </div>
        );
      })}
      <div style={{position: 'absolute', left: head, top: top - 3 * u, width: Math.max(2, 0.25 * u), height: n * (rowH + gap) + 6 * u - gap, background: theme.accent}} />
      {s.strip ? <Strip s={s.strip} box={l.strip} /> : null}
    </AbsoluteFill>
  );
};

/** Logo, product name and maker logo; the playhead reaches the end of the line. Last 0.5 s fade out. */
export const CtEnd: React.FC<{s: CtEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u, portrait, margin} = useLayout(false);
  const logo = useIn(0.15, 0.7);
  const tag = useIn(1.0, 0.6);
  const plate = useIn(1.4, 0.6);
  const out = useOut(0.5);
  const line = interpolate(frame, [0.2 * fps, 1.8 * fps], [0, 1], {...clamp, easing: ease});
  const lineY = height * (portrait ? 0.6 : 0.665);
  const lineX = portrait ? 14 * u : margin; // portrait: clear of the platform buttons on the right
  const w = width - 2 * lineX;
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{opacity: out}}>
        <div style={{position: 'absolute', left: margin, right: margin, top: 0, height: lineY, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6 * u}}>
          {s.logo ? <Img src={staticFile(s.logo)} style={{height: (portrait ? 24 : 20) * u, opacity: logo, transform: `translateY(${(1 - logo) * 2 * u}px)`}} /> : null}
          <div style={{marginTop: 3 * u}}><Headline text={s.name} size={(portrait ? 7.8 : 8) * u} align="center" delay={0.4} /></div>
          {s.tagline ? <div style={{fontFamily: theme.font, fontSize: (portrait ? 4.2 : 3) * u, color: tint(theme.text, 0.8), marginTop: 2 * u, textAlign: 'center', opacity: tag}}>{s.tagline}</div> : null}
        </div>
        <div style={{position: 'absolute', left: lineX, top: lineY, width: w * line, height: 2, background: tint(theme.text, 0.35)}} />
        <div style={{position: 'absolute', left: lineX + w * line, top: lineY - 1.6 * u, width: Math.max(2, 0.25 * u), height: 3.2 * u, background: theme.accent}} />
        {s.partnerLogo ? (
          <div style={{position: 'absolute', left: 0, right: 0, top: lineY + 6 * u, display: 'flex', justifyContent: 'center', opacity: plate}}>
            <div style={{background: '#FFFFFF', padding: `${1.3 * u}px ${2.4 * u}px`}}><Img src={staticFile(s.partnerLogo)} style={{height: (portrait ? 8 : 6.4) * u, display: 'block'}} /></div>
          </div>
        ) : null}
        {s.note ? <div style={{position: 'absolute', left: 0, right: 0, top: lineY + (portrait ? 24 : 20) * u, textAlign: 'center', fontFamily: theme.font, fontSize: (portrait ? 2.8 : 1.7) * u, color: theme.muted, opacity: plate}}>{s.note}</div> : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
