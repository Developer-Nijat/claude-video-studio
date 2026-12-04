// "OmniCloud" contact-centre promo scenes: bold sans headlines that rise out of a mask, real web app
// recordings in a tilted window, channel icons that converge into one inbox, and an end card whose last
// frames return to the bare backdrop so the video loops without a seam. Every scene draws its own
// opaque backdrop (light or dark), so slide transitions never show two scenes through each other.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {OcChannel, OcEndScene, OcHookScene, OcScreenScene, OcWordScene, Theme} from '../types';
import {Screen, camAt} from './Promo';

export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
export const ease = Easing.bezier(0.45, 0, 0.2, 1);
export const TEAL = '#02797f';
// OmniCloud CRM info colour, a light third glow beside the two teal brand tones.
export const CYAN = '#00cfe8';

export type Tone = 'light' | 'dark';

export const useUnits = () => {
  const {width, height} = useVideoConfig();
  return {width, height, u: Math.min(width, height) / 100, portrait: height > width * 1.2};
};

export const brandGradient = (theme: Theme, deg = 100) => `linear-gradient(${deg}deg, ${theme.accent}, ${theme.accent2 ?? theme.accent})`;

export const colors = (theme: Theme, tone: Tone) =>
  tone === 'dark'
    ? {bg: '#0b1618', ink: '#FFFFFF', muted: '#9DB3B6', card: 'rgba(255,255,255,0.07)', line: 'rgba(255,255,255,0.12)', dot: 'rgba(255,255,255,0.06)'}
    : {bg: theme.background, ink: theme.text, muted: theme.muted, card: '#FFFFFF', line: '#ebe9f1', dot: 'rgba(67,64,75,0.07)'};

/** Static backdrop (no drift, so the last frame of the end card matches the first frame of the hook). */
export const OcBackdrop: React.FC<{tone: Tone}> = ({tone}) => {
  const theme = useContext(ThemeContext);
  const {width, height, u} = useUnits();
  const c = colors(theme, tone);
  const blob = (x: number, y: number, r: number, col: string, a: number) => (
    <div style={{position: 'absolute', left: x * width - r, top: y * height - r, width: 2 * r, height: 2 * r, borderRadius: '50%', background: col, opacity: a, filter: `blur(${r * 0.45}px)`}} />
  );
  return (
    <AbsoluteFill style={{background: c.bg, overflow: 'hidden'}}>
      <AbsoluteFill style={{backgroundImage: `radial-gradient(${c.dot} ${0.14 * u}px, transparent ${0.16 * u}px)`, backgroundSize: `${2.6 * u}px ${2.6 * u}px`}} />
      {blob(0.06, 0.1, 22 * u, theme.accent, tone === 'dark' ? 0.16 : 0.13)}
      {blob(0.96, 0.92, 26 * u, theme.accent2 ?? theme.accent, tone === 'dark' ? 0.2 : 0.11)}
      {blob(0.88, 0.04, 16 * u, CYAN, tone === 'dark' ? 0.14 : 0.1)}
    </AbsoluteFill>
  );
};

// ---- channel icons ----------------------------------------------------------------------------

export const CHANNEL_BG: Record<OcChannel, string> = {
  phone: TEAL,
  whatsapp: '#25D366',
  instagram: 'linear-gradient(45deg, #F58529, #DD2A7B 55%, #8134AF)',
  facebook: '#1877F2',
  telegram: '#229ED9',
  tiktok: '#111111',
  email: '#4b465c',
  web: '#045c61',
};

const Glyph: React.FC<{ch: OcChannel}> = ({ch}) => {
  switch (ch) {
    case 'phone':
      return <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />;
    case 'whatsapp':
      return <><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /><path d="M9 10.5c.5 1.6 1.9 3 3.5 3.5l1.2-1.1 1.8.8-.4 1.6c-3.4.2-6.4-2.8-6.2-6.2l1.6-.4.8 1.8z" strokeWidth="1.4" /></>;
    case 'instagram':
      return <><rect x="2.5" y="2.5" width="19" height="19" rx="5" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.4" cy="6.6" r="0.6" fill="#fff" /></>;
    case 'facebook':
      return <path d="M17 2.5h-3a5 5 0 0 0-5 5v3H6v4h3v7.5h4v-7.5h3l1-4h-4v-3a1 1 0 0 1 1-1h3z" />;
    case 'telegram':
      return <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>;
    case 'tiktok':
      return <path d="M9 12a4 4 0 1 0 4 4V2.5a5 5 0 0 0 5 5" />;
    case 'web':
      return <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>;
    case 'email':
      return <><rect x="2" y="4" width="20" height="16" rx="2.5" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></>;
    default:
      return null;
  }
};

export const ChannelIcon: React.FC<{ch: OcChannel; size: number}> = ({ch, size}) => (
  <div style={{width: size, height: size, borderRadius: size * 0.3, background: CHANNEL_BG[ch], display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 ${size * 0.12}px ${size * 0.3}px rgba(0,0,0,0.18)`}}>
    <svg width={size * 0.54} height={size * 0.54} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <Glyph ch={ch} />
    </svg>
  </div>
);

// ---- type ---------------------------------------------------------------------------------------

/** Words rise out of a mask one after another; `em` words carry the logo gradient. */
export const MaskWords: React.FC<{text: string; em?: string[]; size: number; color: string; delay?: number; stagger?: number; align?: 'left' | 'center'}> = ({text, em = [], size, color, delay = 0.15, stagger = 0.06, align = 'left'}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const norm = (w: string) => w.toLocaleLowerCase('az').replace(/[.,!?:]/g, '');
  const emSet = new Set(em.map(norm));
  let i = 0;
  const lines = text.split('\n');
  return (
    <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: size, lineHeight: 1.08, letterSpacing: -0.015 * size, color, textAlign: align}}>
      {lines.map((line, li) => (
        <div key={li} style={{display: 'flex', flexWrap: 'wrap', justifyContent: align === 'center' ? 'center' : 'flex-start'}}>
          {line.split(' ').map((w, wi) => {
            const p = spring({frame: frame - (delay + i++ * stagger) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.55)});
            const inner: React.CSSProperties = {display: 'inline-block', transform: `translateY(${(1 - p) * 105}%)`};
            if (emSet.has(norm(w))) Object.assign(inner, {backgroundImage: brandGradient(theme), WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent'});
            return (
              <span key={wi} style={{display: 'inline-block', overflow: 'hidden', paddingBottom: '0.12em', marginBottom: '-0.12em', marginRight: '0.24em'}}>
                <span style={inner}>{w}</span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

export const Pill: React.FC<{text: string; channel?: OcChannel; tone: Tone; size: number; delay?: number}> = ({text, channel, tone, size, delay = 0}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const c = colors(theme, tone);
  const p = spring({frame: frame - delay * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.5)});
  return (
    <div style={{display: 'inline-flex', alignItems: 'center', gap: size * 0.6, padding: `${size * 0.45}px ${size * 0.95}px ${size * 0.45}px ${size * 0.45}px`, borderRadius: size * 2, background: c.card, border: `1px solid ${c.line}`, opacity: p, transform: `translateY(${(1 - p) * size}px)`, marginBottom: size * 1.4}}>
      {channel ? <ChannelIcon ch={channel} size={size * 1.9} /> : <div style={{width: size * 0.7, height: size * 0.7, borderRadius: '50%', background: brandGradient(theme)}} />}
      <span style={{fontFamily: theme.font, fontWeight: 600, fontSize: size, letterSpacing: size * 0.04, color: c.muted}}>{text}</span>
    </div>
  );
};

// ---- scenes -------------------------------------------------------------------------------------

const DEFAULT_CHANNELS: OcChannel[] = ['phone', 'whatsapp', 'instagram', 'facebook', 'telegram', 'tiktok', 'email'];

/** Channel icons fly in from every side and settle in one inbox window; the headline rises below. */
export const OcHook: React.FC<{s: OcHookScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const chans = s.channels && s.channels.length ? s.channels : DEFAULT_CHANNELS;
  const winW = 64 * u;
  const winH = 25 * u;
  const cx = width / 2;
  const cy = height * 0.37;
  const win = spring({frame: frame - 0.1 * fps, fps, config: {damping: 16, stiffness: 110}});
  const icon = 7.2 * u;
  const gap = (winW - 8 * u - chans.length * icon) / Math.max(1, chans.length - 1);
  const rowY = cy - winH / 2 + 7.5 * u;
  const lines = interpolate(frame, [1.55 * fps, 2.2 * fps], [0, 1], {...clamp, easing: ease});
  const glow = interpolate(frame, [1.4 * fps, 1.9 * fps, 2.6 * fps], [0, 1, 0.35], clamp);
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      {/* inbox window */}
      <div style={{position: 'absolute', left: cx - winW / 2, top: cy - winH / 2, width: winW, height: winH, borderRadius: 2.2 * u, background: c.card, border: `1px solid ${c.line}`, boxShadow: `0 ${2.4 * u}px ${6 * u}px rgba(43,40,51,${0.1 + 0.12 * glow})`, opacity: win, transform: `scale(${0.92 + 0.08 * win})`, overflow: 'hidden'}}>
        <div style={{height: 0.55 * u, background: brandGradient(theme)}} />
        {[0, 1, 2].map((k) => (
          <div key={k} style={{position: 'absolute', left: 4 * u, top: winH * 0.56 + k * 3 * u, height: 1.3 * u, borderRadius: u, width: (winW - 8 * u) * [0.72, 0.56, 0.38][k] * lines, background: k === 0 ? `${TEAL}33` : c.line}} />
        ))}
      </div>
      {/* icons: from a ring around the frame into the window row */}
      {chans.map((ch, i) => {
        const p = spring({frame: frame - (0.2 + i * 0.11) * fps, fps, config: {damping: 15, mass: 0.8, stiffness: 95}});
        const a = (i / chans.length) * Math.PI * 2 - Math.PI / 2;
        const sx = cx + Math.cos(a) * width * 0.56;
        const sy = cy + Math.sin(a) * height * 0.62;
        const tx = cx - winW / 2 + 4 * u + i * (icon + gap) + icon / 2;
        const x = sx + (tx - sx) * p;
        const y = sy + (rowY - sy) * p;
        const op = interpolate(frame, [(0.2 + i * 0.11) * fps, (0.35 + i * 0.11) * fps], [0, 1], clamp);
        return (
          <div key={ch} style={{position: 'absolute', left: x - icon / 2, top: y - icon / 2, opacity: op, transform: `rotate(${(1 - p) * (i % 2 ? 24 : -24)}deg) scale(${0.8 + 0.2 * p})`}}>
            <ChannelIcon ch={ch} size={icon} />
          </div>
        );
      })}
      <div style={{position: 'absolute', left: 8 * u, right: 8 * u, top: cy + winH / 2 + 6 * u, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        {s.eyebrow ? <Pill text={s.eyebrow} tone={tone} size={1.6 * u} delay={1.7} /> : null}
        <MaskWords text={s.title} em={s.emphasis} size={7.2 * u} color={c.ink} delay={1.85} align="center" />
      </div>
    </AbsoluteFill>
  );
};

/** A recording in a slightly tilted window on one side, the headline on the other. */
export const OcScreen: React.FC<{s: OcScreenScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const right = (s.side ?? 'right') === 'right';
  const aspect = s.aspect ?? 2160 / 1216;
  const margin = 7 * u;
  const sw = width * 0.58;
  const bar = 2.6 * u;
  const sh = sw / aspect;
  const winH = sh + bar;
  const left = right ? width - sw - margin : margin;
  const top = (height - winH) / 2;
  const enter = spring({frame, fps, config: {damping: 18, mass: 0.9, stiffness: 85}});
  // The outer edge recedes (the window turns toward the headline) so it never leaves the frame.
  const tilt = interpolate(frame, [0, durationInFrames], [6, 2.5], {...clamp, easing: ease}) * (right ? 1 : -1);
  const cam = camAt(s.cam, t);
  const titleW = width - sw - margin - 11 * u;
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      <div style={{position: 'absolute', inset: 0, perspective: 2600}}>
        <div style={{position: 'absolute', left, top, width: sw, height: winH, borderRadius: 1.4 * u, overflow: 'hidden', background: '#FFFFFF', transformOrigin: right ? '0% 50%' : '100% 50%', transform: `translateX(${(1 - enter) * (right ? 1 : -1) * width * 0.35}px) rotateY(${tilt}deg)`, boxShadow: `0 ${3 * u}px ${8 * u}px rgba(0,0,0,${tone === 'dark' ? 0.55 : 0.18}), 0 0 0 1px ${c.line}`}}>
          <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: tone === 'dark' ? '#132326' : '#F3F2F7', borderBottom: `1px solid ${c.line}`, display: 'flex', alignItems: 'center', paddingLeft: 1.2 * u, gap: 0.7 * u}}>
            {[0, 1, 2].map((k) => <div key={k} style={{width: 0.8 * u, height: 0.8 * u, borderRadius: '50%', background: tone === 'dark' ? 'rgba(255,255,255,0.22)' : '#D6D4DE'}} />)}
            <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: 0.32 * u, background: brandGradient(theme)}} />
          </div>
          <div style={{position: 'absolute', left: 0, top: bar, width: sw, height: sh, overflow: 'hidden'}}>
            <div style={{position: 'absolute', inset: 0, transformOrigin: `${cam.x * 100}% ${cam.y * 100}%`, transform: `scale(${cam.zoom})`}}>
              <Screen s={s} />
              {(s.pulse ?? []).map((p, i) => <Rings key={i} t={t - p.t} x={p.x * sw} y={p.y * sh} u={u} />)}
            </div>
          </div>
        </div>
      </div>
      <div style={{position: 'absolute', top: 0, bottom: 0, width: titleW, ...(right ? {left: 6 * u} : {right: 6 * u}), display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start'}}>
        {s.eyebrow ? <Pill text={s.eyebrow} channel={s.channel} tone={tone} size={1.55 * u} delay={0.2} /> : null}
        <MaskWords text={s.title} em={s.emphasis} size={6 * u} color={c.ink} delay={0.3} />
      </div>
      {s.note ? <div style={{position: 'absolute', left: 6 * u, bottom: 3.5 * u, fontFamily: theme.font, fontSize: 1.45 * u, color: c.muted, opacity: 0.8}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

/** Three expanding rings (an incoming call ringing), drawn on the recording so they follow the camera. */
const Rings: React.FC<{t: number; x: number; y: number; u: number}> = ({t, x, y, u}) => {
  const theme = useContext(ThemeContext);
  if (t < 0 || t > 2.6) return null;
  return (
    <>
      {[0, 0.4, 0.8].map((d) => {
        const p = (t - d) / 1.4;
        if (p < 0 || p > 1) return null;
        const r = 2 * u + p * 9 * u;
        return <div key={d} style={{position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', border: `${0.45 * u}px solid ${d === 0.4 ? (theme.accent2 ?? theme.accent) : theme.accent}`, opacity: (1 - p) * 0.9}} />;
      })}
    </>
  );
};

/** One short line, full frame: a beat between screens. */
export const OcWord: React.FC<{s: OcWordScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {u} = useUnits();
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const line = interpolate(frame, [0.35 * fps, 0.9 * fps], [0, 1], {...clamp, easing: ease});
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column'}}>
        <MaskWords text={s.text} em={s.emphasis} size={10 * u} color={c.ink} delay={0.05} stagger={0.08} align="center" />
        <div style={{width: 26 * u * line, height: 0.6 * u, borderRadius: u, background: brandGradient(theme), marginTop: 2.4 * u}} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Logo, product name, event facts. The last 0.7 s fade back to the bare backdrop (loop seam). */
export const OcEnd: React.FC<{s: OcEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, u} = useUnits();
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const logoIn = spring({frame: frame - 0.1 * fps, fps, config: {damping: 14, stiffness: 90}});
  const out = interpolate(frame, [durationInFrames - Math.round(0.7 * fps), durationInFrames - 1], [1, 0], clamp);
  const factIn = (k: number) => spring({frame: frame - (1.1 + k * 0.15) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(fps * 0.5)});
  const rule = interpolate(frame, [0.8 * fps, 1.4 * fps], [0, 1], {...clamp, easing: ease});
  const note = s.note ? <div style={{position: 'absolute', right: 4 * u, bottom: 3 * u, fontFamily: theme.font, fontSize: 1.45 * u, color: c.muted, opacity: 0.85 * out}}>{s.note}</div> : null;
  if (s.layout === 'center') {
    // Logo lockup in the middle, the name and tagline under it, the partner logo below a hairline.
    const partnerIn = factIn(2);
    return (
      <AbsoluteFill>
        <OcBackdrop tone={tone} />
        <AbsoluteFill style={{opacity: out, flexDirection: 'column', alignItems: 'center', justifyContent: 'center'}}>
          <Img src={staticFile(s.logo)} style={{height: 26 * u, maxWidth: width * 0.5, objectFit: 'contain', transform: `scale(${0.88 + 0.12 * logoIn})`, opacity: logoIn}} />
          <div style={{marginTop: 2.6 * u}}>
            <MaskWords text={s.name} size={5 * u} color={theme.accent2 ?? c.ink} delay={0.45} em={s.emphasis} align="center" />
          </div>
          {s.tagline ? <div style={{fontFamily: theme.font, fontSize: 2.5 * u, color: c.muted, marginTop: 1.4 * u, opacity: factIn(0), transform: `translateY(${(1 - factIn(0)) * u}px)`}}>{s.tagline}</div> : null}
        </AbsoluteFill>
        {s.partnerLogo ? (
          <div style={{position: 'absolute', left: 0, right: 0, bottom: 8 * u, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: out}}>
            <div style={{width: 22 * u * rule, height: 1, background: c.line, marginBottom: 2.6 * u}} />
            {s.partnerLabel ? <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 1.5 * u, letterSpacing: 0.06 * u, color: c.muted, marginBottom: 1 * u, opacity: partnerIn}}>{s.partnerLabel}</div> : null}
            <Img src={staticFile(s.partnerLogo)} style={{height: 7.5 * u, objectFit: 'contain', opacity: partnerIn, transform: `translateY(${(1 - partnerIn) * u}px)`}} />
          </div>
        ) : null}
        {note}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      <AbsoluteFill style={{opacity: out, flexDirection: 'row', alignItems: 'center', padding: `0 ${8 * u}px`, gap: 7 * u}}>
        <div style={{width: width * 0.3, display: 'flex', justifyContent: 'center'}}>
          <Img src={staticFile(s.logo)} style={{height: 38 * u, maxWidth: '86%', objectFit: 'contain', transform: `scale(${0.85 + 0.15 * logoIn})`, opacity: logoIn}} />
        </div>
        <div style={{flex: 1, display: 'flex', flexDirection: 'column'}}>
          <MaskWords text={s.name} size={6.4 * u} color={c.ink} delay={0.35} em={s.emphasis} />
          {s.tagline ? <div style={{fontFamily: theme.font, fontSize: 2.4 * u, color: c.muted, marginTop: 1.2 * u, opacity: factIn(0)}}>{s.tagline}</div> : null}
          <div style={{width: 30 * u * rule, height: 0.45 * u, borderRadius: u, background: brandGradient(theme), margin: `${3 * u}px 0`}} />
          {s.event ? <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 3.1 * u, color: c.ink, opacity: factIn(0), transform: `translateY(${(1 - factIn(0)) * u}px)`}}>{s.event}</div> : null}
          <div style={{display: 'flex', gap: 5 * u, marginTop: 2.2 * u}}>
            {(s.facts ?? []).map((f, k) => (
              <div key={k} style={{opacity: factIn(k + 1), transform: `translateY(${(1 - factIn(k + 1)) * u}px)`}}>
                <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 1.6 * u, letterSpacing: 0.05 * u, color: c.muted}}>{f.label}</div>
                <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 3.6 * u, color: c.ink}}>{f.value}</div>
              </div>
            ))}
          </div>
          {s.partnerLogo ? <Img src={staticFile(s.partnerLogo)} style={{height: 9 * u, objectFit: 'contain', alignSelf: 'flex-start', marginTop: 2.5 * u, opacity: factIn(3)}} /> : null}
        </div>
      </AbsoluteFill>
      {note}
    </AbsoluteFill>
  );
};
