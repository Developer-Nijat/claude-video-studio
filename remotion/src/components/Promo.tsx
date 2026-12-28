// App promo scenes: real screen recordings in a phone frame with a camera (zoom/pan), captions,
// a statement card and an end card. Layout adapts: 16:9 puts the phone beside the caption,
// portrait puts the caption above the phone.
import React, {useContext} from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {ThemeContext} from '../shared';
import {DeviceScene, EndCardScene, StatementScene} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.45, 0, 0.2, 1);

const useLayout = () => {
  const {width, height} = useVideoConfig();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  return {width, height, portrait, u};
};

const gradient = (a: string, b: string, deg = 100) => `linear-gradient(${deg}deg, ${a}, ${b})`;

/** Fade in at the start, fade out over the last frames (used for captions on hard cuts). */
const useInOut = (inDelay = 0, outFrames = 7) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const pin = spring({frame: frame - inDelay * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.6)});
  const pout = interpolate(frame, [durationInFrames - outFrames, durationInFrames], [1, 0], clamp);
  return {pin, pout};
};

/** Words rise and fade in one after another. Words in `em` get the brand gradient. */
const RisingWords: React.FC<{text: string; em?: string[]; delay?: number; stagger?: number; size: number; weight?: number; align?: 'left' | 'center'}> = ({text, em = [], delay = 0.1, stagger = 0.05, size, weight = 700, align = 'left'}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const words = text.split(' ');
  const norm = (w: string) => w.toLocaleLowerCase().replace(/[.,!?:]/g, '');
  const emSet = new Set(em.map(norm));
  return (
    <div style={{fontFamily: theme.headingFont, fontWeight: weight, fontSize: size, lineHeight: 1.12, letterSpacing: -0.02 * size, color: theme.text, textAlign: align, display: 'flex', flexWrap: 'wrap', justifyContent: align === 'center' ? 'center' : 'flex-start'}}>
      {words.map((w, i) => {
        const p = spring({frame: frame - (delay + i * stagger) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.7)});
        const isEm = emSet.has(norm(w));
        const style: React.CSSProperties = {
          display: 'inline-block', marginRight: '0.26em', opacity: p, transform: `translateY(${(1 - p) * 0.45 * size}px)`,
          paddingBottom: '0.08em',
        };
        if (isEm) {
          Object.assign(style, {backgroundImage: gradient(theme.accent, theme.accent2 ?? theme.accent), WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent'});
        }
        return <span key={i} style={style}>{w}</span>;
      })}
    </div>
  );
};

const Eyebrow: React.FC<{text: string; size: number; delay?: number}> = ({text, size, delay = 0}) => {
  const theme = useContext(ThemeContext);
  const {pin} = useInOut(delay);
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: size * 0.7, opacity: pin, transform: `translateX(${(1 - pin) * -size}px)`, marginBottom: size * 1.1}}>
      <div style={{width: size * 2.4 * pin, height: Math.max(3, size * 0.16), borderRadius: size, background: gradient(theme.accent, theme.accent2 ?? theme.accent)}} />
      <div style={{fontFamily: theme.font, fontWeight: 700, fontSize: size, letterSpacing: size * 0.16, textTransform: 'uppercase', color: theme.muted}}>{text}</div>
    </div>
  );
};

type Cam = {t: number; zoom: number; x: number; y: number};

export const camAt = (cams: Cam[] | undefined, t: number): Cam => {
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

export const Screen: React.FC<{s: Pick<DeviceScene, 'file' | 'start' | 'rate' | 'parts' | 'duration'>}> = ({s}) => {
  const {fps} = useVideoConfig();
  const parts = s.parts && s.parts.length ? s.parts : [{start: s.start ?? 0, rate: s.rate, duration: s.duration}];
  let from = 0;
  return (
    <AbsoluteFill>
      {parts.map((p, i) => {
        const dur = Math.max(1, Math.round(p.duration * fps));
        const el = (
          <Sequence key={i} from={from} durationInFrames={i === parts.length - 1 ? undefined : dur} layout="none">
            <OffthreadVideo
              src={staticFile(s.file)}
              trimBefore={Math.round((p.start ?? 0) * fps)}
              playbackRate={p.rate ?? 1}
              muted
              style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'}}
            />
          </Sequence>
        );
        from += dur;
        return el;
      })}
    </AbsoluteFill>
  );
};

/** Desktop web app in a browser window: caption above, the camera zooms inside the window. */
const Browser: React.FC<{s: DeviceScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const aspect = s.aspect ?? 16 / 9;
  const sw = portrait ? width * 0.94 : width * 0.68;
  const sh = sw / aspect;
  const bar = Math.max(26, sw * 0.032);
  const winH = sh + bar;
  const left = (width - sw) / 2;
  const top = portrait ? height * 0.42 : height * 0.245;
  const c = camAt(s.cam, t);
  const enter = s.enter ? spring({frame, fps, config: {damping: 18, mass: 0.9, stiffness: 90}}) : 1;
  const enterY = (1 - enter) * height * 0.45;
  const glowA = 0.45 + 0.08 * Math.sin(t * 1.3);
  const capSize = (s.captionSize ?? (portrait ? 6.2 : 4.3)) * u;
  const eyeSize = (s.captionSize ? s.captionSize * 0.36 : portrait ? 2.6 : 1.6) * u;
  const {pin, pout} = useInOut(0.05);
  const dot = bar * 0.26;
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: left - sw * 0.12, top: top - winH * 0.08 + enterY, width: sw * 1.24, height: winH * 1.16, borderRadius: '50%', background: `radial-gradient(closest-side, ${theme.accent}${Math.round(glowA * 110).toString(16).padStart(2, '0')}, ${theme.accent2 ?? theme.accent}30 60%, transparent 100%)`, filter: `blur(${5 * u}px)`, opacity: enter}} />
      <div style={{position: 'absolute', left, top: top + enterY, width: sw, height: winH, borderRadius: bar * 0.38, overflow: 'hidden', background: '#FFFFFF', boxShadow: `0 ${2.5 * u}px ${7 * u}px rgba(0,0,0,0.55), 0 0 0 ${Math.max(1, u * 0.1)}px rgba(255,255,255,0.14)`}}>
        {/* window chrome */}
        <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: 'linear-gradient(180deg, #EEF1F6, #E3E7EE)', borderBottom: '1px solid #D5DAE3', display: 'flex', alignItems: 'center', paddingLeft: bar * 0.45}}>
          {['#FF5F57', '#FEBC2E', '#28C840'].map((col) => (
            <div key={col} style={{width: dot, height: dot, borderRadius: '50%', background: col, marginRight: dot * 0.75}} />
          ))}
          {s.url ? (
            <div style={{position: 'absolute', left: '50%', transform: 'translateX(-50%)', height: bar * 0.62, minWidth: sw * 0.32, padding: `0 ${bar * 0.5}px`, borderRadius: bar, background: '#FFFFFF', border: '1px solid #D5DAE3', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: bar * 0.2, fontFamily: theme.font, fontSize: bar * 0.34, color: '#4B5563'}}>
              <svg width={bar * 0.3} height={bar * 0.3} viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2.4"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
              {s.url}
            </div>
          ) : null}
        </div>
        <div style={{position: 'absolute', left: 0, top: bar, width: sw, height: sh, overflow: 'hidden', background: '#FFFFFF'}}>
          <div style={{position: 'absolute', inset: 0, transformOrigin: `${c.x * 100}% ${c.y * 100}%`, transform: `scale(${c.zoom})`}}>
            <Screen s={s} />
          </div>
        </div>
      </div>
      {s.caption ? (
        <div style={{position: 'absolute', left: 8 * u, right: 8 * u, top: portrait ? height * 0.1 : height * 0.055, opacity: pout, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
          {s.eyebrow ? <Eyebrow text={s.eyebrow} size={eyeSize} /> : null}
          <RisingWords text={s.caption} em={s.emphasis} size={capSize} align="center" />
        </div>
      ) : null}
      {s.note ? (
        <div style={{position: 'absolute', right: width * 0.02, bottom: height * 0.012, fontFamily: theme.font, fontSize: 1.35 * u, color: theme.muted, opacity: 0.7 * pin * pout}}>{s.note}</div>
      ) : null}
    </AbsoluteFill>
  );
};

export const Device: React.FC<{s: DeviceScene}> = ({s}) => {
  if (s.frame === 'browser') return <Browser s={s} />;
  return <PhoneDevice s={s} />;
};

const PhoneDevice: React.FC<{s: DeviceScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;

  // Phone geometry (screen is 9:16 like the recordings).
  const sh = portrait ? height * 0.62 : height * 0.82;
  const sw = sh * (s.aspect ?? 9 / 16); // screen width / height of the recording
  const bez = sw * 0.035;
  const rOut = sw * 0.12;
  const cx = portrait ? width / 2 : s.side === 'left' ? width * 0.3 : width * 0.7;
  const cy = portrait ? height * 0.6 : height / 2;

  // Camera: zoom toward a focus point of the screen and pull it toward the phone centre.
  const c = camAt(s.cam, t);
  const dx = (c.x - 0.5) * sw;
  const dy = (c.y - 0.5) * sh;
  const pull = Math.min(1, Math.max(0, (c.zoom - 1) / 0.6)) * 0.75;
  const tx = dx * (1 - pull) - c.zoom * dx;
  const ty = dy * (1 - pull) - c.zoom * dy;

  // Entrance for the first phone shot.
  const enter = s.enter ? spring({frame, fps, config: {damping: 18, mass: 0.9, stiffness: 90}}) : 1;
  const enterY = (1 - enter) * height * 0.5;

  const glowA = 0.55 + 0.1 * Math.sin(t * 1.3);
  const capSize = (s.captionSize ?? (portrait ? 6.2 : 4.6)) * u;
  const eyeSize = (s.captionSize ? s.captionSize * 0.36 : portrait ? 2.6 : 1.75) * u;
  const {pin, pout} = useInOut(0.05);

  return (
    <AbsoluteFill>
      {/* brand glow behind the phone */}
      <div style={{position: 'absolute', left: cx - sw * 0.9, top: cy - sh * 0.55, width: sw * 1.8, height: sh * 1.1, borderRadius: '50%', background: `radial-gradient(closest-side, ${theme.accent}${Math.round(glowA * 120).toString(16).padStart(2, '0')}, ${theme.accent2 ?? theme.accent}33 55%, transparent 100%)`, filter: `blur(${4 * u}px)`, opacity: enter}} />
      {/* phone */}
      <div style={{position: 'absolute', left: cx - sw / 2 - bez, top: cy - sh / 2 - bez + enterY, width: sw + 2 * bez, height: sh + 2 * bez, transform: `translate(${tx}px, ${ty}px) scale(${c.zoom})`, transformOrigin: '50% 50%'}}>
        <div style={{position: 'absolute', inset: 0, borderRadius: rOut, background: 'linear-gradient(145deg, #3A3D46, #15171C 40%, #2A2D35)', boxShadow: `0 ${3 * u}px ${8 * u}px rgba(0,0,0,0.55), 0 0 0 ${Math.max(1, u * 0.12)}px rgba(255,255,255,0.10)`}} />
        <div style={{position: 'absolute', left: bez, top: bez, width: sw, height: sh, borderRadius: rOut - bez, overflow: 'hidden', background: '#0E1013'}}>
          <Screen s={s} />
          {/* subtle glass reflection */}
          <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(120deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0) 35%)'}} />
        </div>
      </div>
      {/* caption */}
      {s.caption ? (
        <div style={{position: 'absolute', opacity: pout, ...(portrait
          ? {left: 7 * u, right: 7 * u, top: height * (s.captionTop ?? 0.075)}
          : s.side === 'left' ? {left: width * 0.53, width: width * 0.4, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center'}
          : {left: width * 0.075, width: width * 0.4, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center'})}}>
          {s.eyebrow ? <Eyebrow text={s.eyebrow} size={eyeSize} /> : null}
          <RisingWords text={s.caption} em={s.emphasis} size={capSize} align={portrait ? 'left' : 'left'} />
        </div>
      ) : null}
      {s.note ? (
        <div style={{position: 'absolute', ...(portrait ? {left: '50%', transform: 'translateX(-50%)', bottom: height * 0.022, whiteSpace: 'nowrap', padding: `${0.5 * u}px ${1.6 * u}px`, borderRadius: 4 * u, background: 'rgba(14,16,19,0.82)'} : {left: width * 0.075, bottom: height * 0.05}), fontFamily: theme.font, fontSize: portrait ? 2.1 * u : 1.55 * u, color: theme.muted, opacity: 0.75 * pin * pout}}>
          {s.note}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

const LockIcon: React.FC<{size: number}> = ({size}) => {
  const theme = useContext(ThemeContext);
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <defs>
        <linearGradient id="lockg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={theme.accent} />
          <stop offset="1" stopColor={theme.accent2 ?? theme.accent} />
        </linearGradient>
      </defs>
      <rect x="9" y="21" width="30" height="21" rx="6" stroke="url(#lockg)" strokeWidth="3.2" />
      <path d="M16 21v-5a8 8 0 0 1 16 0v5" stroke="url(#lockg)" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="24" cy="31" r="2.6" fill="url(#lockg)" />
    </svg>
  );
};

export const Statement: React.FC<{s: StatementScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {portrait, u} = useLayout();
  const {pin, pout} = useInOut(0, 8);
  const size = portrait ? 9.6 * u : 8.4 * u;
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', padding: `0 ${portrait ? 7 * u : 12 * u}px`, opacity: pout}}>
      {s.icon === 'lock' ? (
        <div style={{opacity: pin, transform: `scale(${0.7 + 0.3 * pin})`, marginBottom: 3 * u}}>
          <LockIcon size={(portrait ? 16 : 12) * u} />
        </div>
      ) : null}
      <RisingWords text={s.title} em={s.emphasis} size={size} align="center" delay={0.15} />
      {s.subtitle ? (
        <div style={{marginTop: 2 * u, opacity: interpolate(frame, [0.6 * fps, 1.1 * fps], [0, 1], clamp)}}>
          <RisingWords text={s.subtitle} size={size * 0.62} weight={600} align="center" delay={0.6} stagger={0.04} />
        </div>
      ) : null}
      {s.chips?.length ? (
        <div style={{display: 'flex', gap: 2 * u, marginTop: 4 * u, flexWrap: 'wrap', justifyContent: 'center'}}>
          {s.chips.map((c, i) => {
            const p = spring({frame: frame - (1.1 + i * 0.12) * fps, fps, config: {damping: 200}});
            return (
              <div key={i} style={{opacity: p, transform: `translateY(${(1 - p) * 2 * u}px)`, padding: `${1.1 * u}px ${2.6 * u}px`, borderRadius: 10 * u, border: `${Math.max(1.5, 0.18 * u)}px solid ${theme.accent}88`, background: `${theme.accent}14`, color: theme.text, fontFamily: theme.font, fontWeight: 600, fontSize: (portrait ? 3.2 : 2.3) * u}}>
                {c}
              </div>
            );
          })}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const EndCard: React.FC<{s: EndCardScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {portrait, u} = useLayout();
  const pIcon = spring({frame, fps, config: {damping: 14, stiffness: 110}});
  const pName = spring({frame: frame - 0.3 * fps, fps, config: {damping: 200}});
  const pCta = spring({frame: frame - 0.75 * fps, fps, config: {damping: 200}});
  const iconSize = (portrait ? 26 : 22) * u;
  const nameSize = (portrait ? 10 : 10) * u;
  const shine = interpolate(frame, [1.2 * fps, 2.4 * fps], [-30, 130], clamp);
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
      <div style={{position: 'absolute', width: iconSize * 3.2, height: iconSize * 3.2, borderRadius: '50%', background: `radial-gradient(closest-side, ${theme.accent}55, ${theme.accent2 ?? theme.accent}22 60%, transparent)`, filter: `blur(${3 * u}px)`, opacity: pIcon, transform: `translateY(${-iconSize * 0.55}px)`}} />
      {s.icon ? (
        <Img src={staticFile(s.icon)} style={{width: iconSize, height: iconSize, borderRadius: iconSize * 0.23, transform: `scale(${pIcon})`, boxShadow: `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.5)`}} />
      ) : null}
      <div style={{marginTop: 3.5 * u, fontFamily: theme.headingFont, fontWeight: 700, fontSize: nameSize, letterSpacing: -0.02 * nameSize, color: theme.text, opacity: pName, transform: `translateY(${(1 - pName) * 2 * u}px)`}}>
        {s.name}
      </div>
      {s.tagline ? (
        <div style={{marginTop: 1 * u, fontFamily: theme.font, fontSize: (portrait ? 3.4 : 3) * u, color: theme.muted, opacity: pName}}>{s.tagline}</div>
      ) : null}
      {s.cta ? (
        <div style={{marginTop: 4 * u, position: 'relative', overflow: 'hidden', padding: `${(portrait ? 2 : 1.4) * u}px ${(portrait ? 5.5 : 4) * u}px`, borderRadius: 10 * u, background: gradient(theme.accent, theme.accent2 ?? theme.accent, 90), color: '#0E1013', fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 3.8 : 3.2) * u, opacity: pCta, transform: `translateY(${(1 - pCta) * 2 * u}px) scale(${0.94 + 0.06 * pCta})`}}>
          {s.cta}
          <div style={{position: 'absolute', top: 0, bottom: 0, left: `${shine}%`, width: '22%', background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.45), transparent)'}} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
