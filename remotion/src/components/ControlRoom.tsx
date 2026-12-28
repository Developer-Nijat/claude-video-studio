// Control room scenes for call-centre and operations promos: a dark control-room backdrop (static, so fades and loops stay
// still), a voice waveform as the recurring motif, flat full-page recordings in a monitor frame and
// counters. Diagram scenes live in ControlRoomDiagrams.tsx and share the helpers exported here.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {CrEndScene, CrHookScene, CrIconName, CrScreenScene, CrStatsScene, CrTone} from '../types';
import {Screen} from './Promo';

export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
export const ease = Easing.bezier(0.4, 0, 0.15, 1);
export const MONO = "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace";

export const useUnits = (): {width: number; height: number; u: number} => {
  const {width, height} = useVideoConfig();
  return {width, height, u: Math.min(width, height) / 100};
};

/** #RRGGBB or #RGB -> rgba(). */
export const tint = (hex: string, a: number): string => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export const useIn = (delay: number, dur = 0.55): number => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delay * fps, fps, config: {damping: 200}, durationInFrames: Math.max(1, Math.round(dur * fps))});
};

export const TONES: Record<CrTone, string> = {good: '#34D399', warn: '#FBBF24', bad: '#F87171', info: '#60A5FA', muted: '#94A3B8'};
export const toneColor = (tone: CrTone | undefined, fallback: string): string => (tone ? TONES[tone] : fallback);

/** 1234567.8 -> "1 234 567,8" (Azerbaijani grouping and decimal comma). */
export const fmtNum = (v: number, decimals = 0): string => {
  const fixed = Math.abs(v).toFixed(decimals);
  const [int, dec] = fixed.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const negative = v < 0 && Number(fixed) !== 0; // no "-0" early in a count-up
  return (negative ? '-' : '') + grouped + (dec ? ',' + dec : '');
};

/** Control-room backdrop: deep gradient, a faint dot grid and two soft glows. Static. */
export const Backdrop: React.FC = () => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  return (
    <AbsoluteFill style={{background: `radial-gradient(120% 90% at 12% 0%, ${theme.background2} 0%, ${theme.background} 58%)`}}>
      <AbsoluteFill style={{backgroundImage: `radial-gradient(${tint(theme.text, 0.07)} 1px, transparent 1.3px)`, backgroundSize: `${3.2 * u}px ${3.2 * u}px`}} />
      <AbsoluteFill style={{background: `radial-gradient(45% 40% at 92% 100%, ${tint(theme.accent, 0.13)} 0%, transparent 70%)`}} />
      <AbsoluteFill style={{background: `radial-gradient(35% 30% at 0% 100%, ${tint(theme.accent2 ?? theme.accent, 0.08)} 0%, transparent 70%)`}} />
    </AbsoluteFill>
  );
};

interface WaveProps {
  width: number;
  height: number;
  bars?: number;
  amp?: number; // 0..1 loudness
  color?: string;
  seed?: number;
  gap?: number; // share of a bar slot left empty
}

/** Mirrored voice waveform. Deterministic in the frame, so renders repeat exactly. */
export const Wave: React.FC<WaveProps> = ({width, height, bars = 64, amp = 1, color, seed = 1, gap = 0.45}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const slot = width / bars;
  const bw = Math.max(1, slot * (1 - gap));
  return (
    <div style={{position: 'relative', width, height}}>
      {Array.from({length: bars}, (_, i) => {
        const env = Math.pow(Math.sin((Math.PI * (i + 0.5)) / bars), 0.7);
        const n = 0.5 + 0.5 * Math.sin(t * 7.1 + i * 0.73 + seed) * Math.sin(t * 3.7 + i * 1.31 + seed * 2.1);
        const syll = 0.55 + 0.45 * Math.abs(Math.sin(t * 2.3 + seed + i * 0.05));
        const h = Math.max(bw, height * (0.06 + 0.94 * amp * env * n * syll));
        return <div key={i} style={{position: 'absolute', left: i * slot + (slot - bw) / 2, top: (height - h) / 2, width: bw, height: h, borderRadius: bw / 2, background: color ?? theme.accent, opacity: 0.35 + 0.65 * env}} />;
      })}
    </div>
  );
};

/** Title with `emphasis` words in the accent, rising out of a mask. */
export const Headline: React.FC<{title: string; emphasis?: string[]; size: number; delay?: number; align?: 'left' | 'center'; maxWidth?: number}> = ({title, emphasis = [], size, delay = 0.15, align = 'left', maxWidth}) => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  const p = useIn(delay, 0.7);
  const marked = new Set(emphasis.map((w) => w.toLocaleLowerCase('az')));
  const words = title.split(' ');
  return (
    <div style={{overflow: 'hidden', paddingBottom: 0.6 * u, maxWidth, textAlign: align}}>
      <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: size, lineHeight: 1.08, letterSpacing: -0.03 * size, color: theme.text, transform: `translateY(${(1 - p) * 110}%)`}}>
        {words.map((w, i) => {
          const bare = w.replace(/[.,!?:;]+$/, '').toLocaleLowerCase('az');
          return (
            <span key={i} style={{color: marked.has(bare) ? theme.accent : undefined}}>
              {w}
              {i < words.length - 1 ? ' ' : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
};

/** Mono label with a short accent rule in front. */
export const Eyebrow: React.FC<{text?: string; delay?: number}> = ({text, delay = 0.05}) => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  const p = useIn(delay, 0.5);
  if (!text) return null;
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 1.1 * u, opacity: p, marginBottom: 1.6 * u}}>
      <div style={{width: 3.2 * u * p, height: 2, background: theme.accent}} />
      <div style={{fontFamily: MONO, fontSize: 1.55 * u, letterSpacing: 0.08 * u, color: theme.accent}}>{text}</div>
    </div>
  );
};

const ICON_PATHS: Record<CrIconName, string> = {
  ai: 'M9 3v2M15 3v2M9 19v2M15 19v2M3 9h2M3 15h2M19 9h2M19 15h2M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 9h6v6H9z',
  phone: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z',
  progressive: 'M15.05 5A5 5 0 0 1 19 8.95M15.05 1A9 9 0 0 1 23 8.94M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z',
  auto: 'M11 5 6 9H2v6h4l5 4V5zM19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07',
  sms: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  chart: 'M18 20V10M12 20V4M6 20v-6',
  route: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  check: 'M20 6 9 17l-5-5',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8',
};

export const Icon: React.FC<{name: CrIconName; size: number; color: string; stroke?: number}> = ({name, size, color, stroke = 2}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <path d={ICON_PATHS[name]} />
  </svg>
);

/** Rounded dark card with a hairline border; `glow` lights the border in the accent. */
export const Card: React.FC<{style?: React.CSSProperties; glow?: number; children?: React.ReactNode}> = ({style, glow = 0, children}) => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  return (
    <div style={{borderRadius: 1.4 * u, background: tint(theme.background2, 0.85), border: `1.5px solid ${glow > 0 ? tint(theme.accent, 0.35 + 0.5 * glow) : tint(theme.text, 0.12)}`, boxShadow: glow > 0 ? `0 0 ${3 * u * glow}px ${tint(theme.accent, 0.25 * glow)}` : `0 ${1.2 * u}px ${3 * u}px rgba(0,0,0,0.35)`, boxSizing: 'border-box', ...style}}>
      {children}
    </div>
  );
};

/** Opening: a call starts, the AI's voice draws a waveform, the headline rises under it. */
export const CrHook: React.FC<{s: CrHookScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const pill = useIn(0.15, 0.5);
  const amp = interpolate(t, [0.5, 1.4], [0.08, 1], {...clamp, easing: ease});
  const sub = useIn(1.5, 0.6);
  const ww = width * 0.72;
  const secs = Math.max(0, Math.floor(t - 0.4));
  const ring = 1 + 0.5 * ((t * 1.4) % 1);
  return (
    <AbsoluteFill>
      <Backdrop />
      {s.brand ? <div style={{position: 'absolute', left: 6 * u, top: 5 * u, fontFamily: MONO, fontSize: 1.5 * u, letterSpacing: 0.1 * u, color: theme.muted, opacity: pill}}>{s.brand}</div> : null}
      <div style={{position: 'absolute', left: 0, right: 0, top: height * 0.17, display: 'flex', justifyContent: 'center', opacity: pill, transform: `translateY(${(1 - pill) * u}px)`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.2 * u, padding: `${0.9 * u}px ${1.8 * u}px`, borderRadius: 4 * u, border: `1.5px solid ${tint(theme.accent, 0.5)}`, background: tint(theme.accent, 0.08)}}>
          <div style={{position: 'relative', width: 1.2 * u, height: 1.2 * u}}>
            <div style={{position: 'absolute', inset: 0, borderRadius: '50%', background: theme.accent}} />
            <div style={{position: 'absolute', inset: 0, borderRadius: '50%', border: `2px solid ${theme.accent}`, transform: `scale(${ring * 1.6})`, opacity: 2 - ring * 1.3}} />
          </div>
          <div style={{fontFamily: MONO, fontSize: 1.7 * u, color: theme.text}}>{s.eyebrow ?? 'AI'}</div>
          <div style={{fontFamily: MONO, fontSize: 1.7 * u, color: theme.accent}}>{`00:${String(secs).padStart(2, '0')}`}</div>
        </div>
      </div>
      <div style={{position: 'absolute', left: (width - ww) / 2, top: height * 0.27}}>
        <Wave width={ww} height={18 * u} bars={88} amp={amp} />
      </div>
      <div style={{position: 'absolute', left: 8 * u, right: 8 * u, top: height * 0.52}}>
        <Headline title={s.title} emphasis={s.emphasis} size={7.6 * u} delay={0.75} align="center" />
        {s.subtitle ? <div style={{textAlign: 'center', fontFamily: theme.font, fontSize: 2.7 * u, color: theme.muted, marginTop: 2.4 * u, opacity: sub, transform: `translateY(${(1 - sub) * u}px)`}}>{s.subtitle}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

/** A recording flat and whole in a monitor frame, the headline and points beside it. */
export const CrScreen: React.FC<{s: CrScreenScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const aspect = s.aspect ?? 2160 / 1216;
  const left = s.side === 'left';
  const margin = 5.5 * u;
  const bar = 3.4 * u;
  const sw = Math.min(width * 0.62, ((height - 2 * margin - 4 * u) - bar) * aspect);
  const sh = sw / aspect;
  const winH = sh + bar;
  const sx = left ? margin : width - margin - sw;
  const sy = (height - winH) / 2 - 0.6 * u;
  const colW = Math.max(0, width - sw - 2 * margin - 5 * u);
  const colX = left ? sx + sw + 5 * u : margin;
  const enter = spring({frame: frame - 0.05 * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.7 * fps)});
  const push = interpolate(frame, [0, Math.max(1, s.duration * fps)], [1, 1.03], clamp);
  const points = s.points ?? [];
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: sx, top: sy, width: sw, height: winH, opacity: enter, transform: `translateX(${(1 - enter) * (left ? -1 : 1) * 4 * u}px)`}}>
        <Card glow={0.55} style={{position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 1.2 * u}}>
          <div style={{height: bar, display: 'flex', alignItems: 'center', gap: 1 * u, padding: `0 ${1.6 * u}px`, borderBottom: `1px solid ${tint(theme.text, 0.1)}`}}>
            <div style={{width: 0.9 * u, height: 0.9 * u, borderRadius: '50%', background: theme.accent}} />
            <div style={{fontFamily: MONO, fontSize: 1.3 * u, color: theme.text}}>{s.label ?? s.eyebrow ?? ''}</div>
            <div style={{flex: 1}} />
            {s.brand ? <div style={{fontFamily: MONO, fontSize: 1.2 * u, color: theme.muted}}>{s.brand}</div> : null}
          </div>
          <div style={{position: 'absolute', left: 0, top: bar, width: sw, height: sh, overflow: 'hidden', background: '#FFFFFF'}}>
            <div style={{position: 'absolute', inset: 0, transform: `scale(${push})`, transformOrigin: '50% 50%'}}>
              <Screen s={s} />
            </div>
          </div>
        </Card>
        {s.note ? <div style={{position: 'absolute', top: winH + 1.2 * u, [left ? 'left' : 'right']: 0, fontFamily: MONO, fontSize: 1.2 * u, color: theme.muted}}>{s.note}</div> : null}
      </div>
      <div style={{position: 'absolute', left: colX, width: colW, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
        <Eyebrow text={s.eyebrow} delay={0.15} />
        <Headline title={s.title} emphasis={s.emphasis} size={4.6 * u} delay={0.25} />
        <div style={{marginTop: 2.6 * u}}>
          {points.map((pt, k) => {
            const p = spring({frame: frame - (0.9 + k * 0.55) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
            return (
              <div key={k} style={{display: 'flex', alignItems: 'flex-start', gap: 1.3 * u, padding: `${1.1 * u}px 0`, borderTop: `1px solid ${tint(theme.text, 0.1)}`, opacity: p, transform: `translateX(${(1 - p) * (left ? 1 : -1) * 2 * u}px)`}}>
                <div style={{marginTop: 0.35 * u}}><Icon name="check" size={2 * u} color={theme.accent} stroke={2.6} /></div>
                <div style={{fontFamily: theme.font, fontSize: 2.15 * u, lineHeight: 1.3, color: tint(theme.text, 0.88)}}>{pt}</div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Counters on cards; `accent` items get the lit border. Values count up one after another. */
export const CrStats: React.FC<{s: CrStatsScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const n = s.items.length;
  const cols = n <= 3 ? n : n === 4 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const gx = 6 * u;
  const gap = 2 * u;
  const top = 25 * u;
  const cw = (width - 2 * gx - (cols - 1) * gap) / cols;
  const ch = Math.min(22 * u, (height - top - 9 * u - (rows - 1) * gap) / rows);
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: gx, top: 6 * u, right: gx}}>
        <Eyebrow text={s.eyebrow} />
        <Headline title={s.title} emphasis={s.emphasis} size={5 * u} delay={0.2} />
      </div>
      {s.items.map((it, k) => {
        const c = k % cols;
        const r = Math.floor(k / cols);
        const d = 0.5 + k * 0.22;
        const p = spring({frame: frame - d * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
        const count = interpolate(frame, [d * fps, (d + 1.3) * fps], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
        const lit = it.accent ? interpolate(frame, [(d + 1.2) * fps, (d + 1.8) * fps], [0, 1], clamp) : 0;
        return (
          <Card key={k} glow={lit} style={{position: 'absolute', left: gx + c * (cw + gap), top: top + r * (ch + gap), width: cw, height: ch, padding: `${2.6 * u}px ${2.8 * u}px`, opacity: p, transform: `translateY(${(1 - p) * 2 * u}px)`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between'}}>
            <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 7.2 * u, letterSpacing: -0.2 * u, color: it.accent ? theme.accent : theme.text, fontVariantNumeric: 'tabular-nums', lineHeight: 1}}>
              {it.prefix ?? ''}{fmtNum(it.value * count, it.decimals ?? 0)}{it.suffix ?? ''}
            </div>
            <div style={{fontFamily: theme.font, fontSize: 2.3 * u, color: tint(theme.text, 0.75), lineHeight: 1.25}}>{it.label}</div>
          </Card>
        );
      })}
      {s.note ? <div style={{position: 'absolute', left: gx, bottom: 4 * u, fontFamily: MONO, fontSize: 1.3 * u, color: theme.muted}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

/** Logo lockup on the dark backdrop, the partner logo on a small light plate. The last 0.7 s fade to
 * the bare backdrop, so a looping video has no seam. */
export const CrEnd: React.FC<{s: CrEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, height, u} = useUnits();
  const logo = useIn(0.2, 0.8);
  const name = useIn(0.6, 0.7);
  const tag = useIn(1.0, 0.7);
  const plate = useIn(1.4, 0.7);
  const out = interpolate(frame, [durationInFrames - 0.7 * fps, durationInFrames - 1], [1, 0], clamp);
  const amp = interpolate(frame, [0.4 * fps, 1.4 * fps], [0, 0.55], clamp);
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{opacity: out}}>
        <div style={{position: 'absolute', left: width * 0.2, top: height * 0.6, opacity: 0.35}}>
          <Wave width={width * 0.6} height={12 * u} bars={96} amp={amp} seed={3} />
        </div>
        <div style={{position: 'absolute', left: 0, right: 0, top: height * 0.16, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
          {s.logo ? <Img src={staticFile(s.logo)} style={{height: 20 * u, opacity: logo, transform: `scale(${0.9 + 0.1 * logo})`}} /> : null}
          <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 8 * u, letterSpacing: -0.15 * u, color: theme.accent, marginTop: 1.5 * u, opacity: name, transform: `translateY(${(1 - name) * 1.5 * u}px)`}}>{s.name}</div>
          {s.tagline ? <div style={{fontFamily: theme.font, fontSize: 2.8 * u, color: tint(theme.text, 0.85), marginTop: 1.6 * u, opacity: tag}}>{s.tagline}</div> : null}
        </div>
        {s.partnerLogo ? (
          <div style={{position: 'absolute', left: 0, right: 0, bottom: 9 * u, display: 'flex', justifyContent: 'center', opacity: plate, transform: `translateY(${(1 - plate) * 1.5 * u}px)`}}>
            <div style={{background: '#FFFFFF', borderRadius: 1.2 * u, padding: `${1.1 * u}px ${2.2 * u}px`}}>
              <Img src={staticFile(s.partnerLogo)} style={{height: 6.2 * u, display: 'block'}} />
            </div>
          </div>
        ) : null}
        {s.note ? <div style={{position: 'absolute', left: 0, right: 0, bottom: 4 * u, textAlign: 'center', fontFamily: MONO, fontSize: 1.25 * u, color: theme.muted, opacity: plate}}>{s.note}</div> : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
