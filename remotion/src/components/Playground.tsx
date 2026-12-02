// "Playground" scenes: a lively, warm app-promo style built for playful consumer apps.
// Chat bubbles, sticker captions, tilted floating screens (no phone bezel), a wall of screens
// playing together, an animated score counter and a store end card. Layout adapts to portrait
// (caption on top, screen below) and landscape (screen on one side, caption on the other).
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {PgClipScene, PgEndScene, PgHookScene, PgScoreScene, PgWallScene, PgMedia} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);

const useLayout = () => {
  const {width, height} = useVideoConfig();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  return {width, height, portrait, u};
};

const grad = (a: string, b: string, deg = 120) => `linear-gradient(${deg}deg, ${a}, ${b})`;

/** Deterministic pseudo random in [0,1). */
const rnd = (i: number, salt = 1) => {
  const x = Math.sin(i * 127.1 * salt + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Warm backdrop: deep gradient, drifting glow blobs and slowly floating chat bubbles. */
export const PgBackdrop: React.FC<{seed?: number; dim?: number}> = ({seed = 1, dim = 0}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useLayout();
  const t = frame / fps;
  const m = Math.max(width, height);
  const blob = (cx: number, cy: number, r: number, color: string, ph: number) => {
    const x = cx + Math.sin(t * 0.4 + ph) * width * 0.07;
    const y = cy + Math.cos(t * 0.33 + ph) * height * 0.06;
    return `radial-gradient(circle at ${x}px ${y}px, ${color} 0px, transparent ${r}px)`;
  };
  const bubbles = [];
  for (let i = 0; i < 9; i++) {
    const r1 = rnd(i, seed), r2 = rnd(i, seed + 3), r3 = rnd(i, seed + 7);
    const size = (5 + r1 * 9) * u;
    const speed = 0.025 + r2 * 0.04;
    const y = ((1.1 - ((t * speed + r3) % 1.25)) * height);
    const x = (0.04 + r2 * 0.92) * width + Math.sin(t * 0.8 + i) * 1.5 * u;
    const tailLeft = i % 2 === 0;
    bubbles.push(
      <div key={i} style={{position: 'absolute', left: x, top: y, width: size * 1.6, height: size, borderRadius: size * 0.5,
        [tailLeft ? 'borderBottomLeftRadius' : 'borderBottomRightRadius']: size * 0.12,
        background: i % 3 === 0 ? `${theme.accent}26` : 'rgba(255,255,255,0.05)', border: `1px solid rgba(255,255,255,${0.05 + r1 * 0.05})`}} />,
    );
  }
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: [
        blob(width * 0.15, height * 0.2, m * 0.55, `${theme.accent}40`, seed),
        blob(width * 0.9, height * 0.85, m * 0.5, `${theme.accent2 ?? theme.accent}33`, seed + 2),
        blob(width * 0.8, height * 0.1, m * 0.35, `${theme.background2}`, seed + 4),
        grad(theme.background, theme.background2, 160),
      ].join(', ')}} />
      {bubbles}
      <AbsoluteFill style={{backgroundImage: 'radial-gradient(rgba(255,255,255,0.07) 1px, transparent 1.4px)', backgroundSize: `${3.2 * u}px ${3.2 * u}px`, opacity: 0.6}} />
      {dim ? <AbsoluteFill style={{background: `rgba(0,0,0,${dim})`}} /> : null}
    </AbsoluteFill>
  );
};

/** A screen recording cropped to the app area, one or more source ranges back to back. */
const Footage: React.FC<{m: PgMedia; w: number; h: number; sceneDur: number}> = ({m, w, h, sceneDur}) => {
  const {fps} = useVideoConfig();
  const top = m.cropTop ?? 0.045;
  const vh = h / (1 - top - (m.cropBottom ?? 0));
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

/** Rounded floating screen with a glow, a thin rim and a soft shadow. */
const ScreenCard: React.FC<{m: PgMedia; w: number; h: number; sceneDur: number; radius: number; glow?: string}> = ({m, w, h, sceneDur, radius, glow}) => {
  const {u} = useLayout();
  return (
    <div style={{position: 'relative', width: w, height: h}}>
      {glow ? <div style={{position: 'absolute', inset: -w * 0.12, borderRadius: '45%', background: `radial-gradient(closest-side, ${glow}, transparent)`, filter: `blur(${3 * u}px)`, opacity: 0.8}} /> : null}
      <div style={{position: 'absolute', inset: 0, borderRadius: radius, overflow: 'hidden', background: '#0E1013',
        boxShadow: `0 ${2.2 * u}px ${6 * u}px rgba(0,0,0,0.55), 0 0 0 ${Math.max(2, 0.35 * u)}px rgba(255,255,255,0.16)`}}>
        <Footage m={m} w={w} h={h} sceneDur={sceneDur} />
      </div>
    </div>
  );
};

/** Sticker: a chat-bubble shaped label that pops in with a little overshoot. */
const Sticker: React.FC<{text: string; size: number; delay?: number; tail?: 'left' | 'right'; tone?: 'brand' | 'light' | 'dark'; rotate?: number}> = ({text, size, delay = 0, tail = 'left', tone = 'brand', rotate = -3}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame: frame - delay * fps, fps, config: {damping: 11, stiffness: 160, mass: 0.7}});
  const bg = tone === 'brand' ? grad(theme.accent, theme.accent2 ?? theme.accent) : tone === 'light' ? '#FFFFFF' : 'rgba(20,10,18,0.85)';
  const fg = tone === 'dark' ? '#FFFFFF' : '#1B0B14';
  return (
    <div style={{display: 'inline-block', transform: `scale(${p}) rotate(${rotate * p}deg)`, transformOrigin: tail === 'left' ? '0% 100%' : '100% 100%'}}>
      <div style={{position: 'relative', padding: `${size * 0.32}px ${size * 0.62}px`, borderRadius: size * 0.7,
        [tail === 'left' ? 'borderBottomLeftRadius' : 'borderBottomRightRadius']: size * 0.12,
        background: bg, color: fg, fontFamily: theme.headingFont, fontWeight: 700, fontSize: size, lineHeight: 1.1, whiteSpace: 'nowrap',
        boxShadow: `0 ${size * 0.18}px ${size * 0.5}px rgba(0,0,0,0.35)`}}>
        {text}
      </div>
    </div>
  );
};

/** Words that bounce up one after another; `em` words get the brand gradient. */
const BounceWords: React.FC<{text: string; em?: string[]; size: number; delay?: number; stagger?: number; align?: 'left' | 'center'; color?: string}> = ({text, em = [], size, delay = 0, stagger = 0.06, align = 'left', color}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const norm = (w: string) => w.toLocaleLowerCase('az').replace(/[.,!?:]/g, '');
  const emSet = new Set(em.flatMap((e) => e.split(' ')).map(norm));
  const lines = text.split('\n');
  let idx = 0;
  return (
    <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: size, lineHeight: 1.08, letterSpacing: -0.015 * size, color: color ?? theme.text, textAlign: align}}>
      {lines.map((line, li) => (
        <div key={li} style={{display: 'flex', flexWrap: 'wrap', justifyContent: align === 'center' ? 'center' : 'flex-start'}}>
          {line.split(' ').map((w, wi) => {
            const i = idx++;
            const p = spring({frame: frame - (delay + i * stagger) * fps, fps, config: {damping: 12, stiffness: 170, mass: 0.6}});
            const isEm = emSet.has(norm(w));
            const st: React.CSSProperties = {display: 'inline-block', marginRight: '0.24em', paddingBottom: '0.06em', opacity: Math.min(1, p * 1.4),
              transform: `translateY(${(1 - p) * 0.6 * size}px) scale(${0.7 + 0.3 * p})`};
            if (isEm) Object.assign(st, {backgroundImage: grad(theme.accent, theme.accent2 ?? theme.accent, 90), WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent'});
            return <span key={wi} style={st}>{w}</span>;
          })}
        </div>
      ))}
    </div>
  );
};

const useOut = (frames = 6) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return interpolate(frame, [durationInFrames - frames, durationInFrames], [1, 0], clamp);
};

// ---------------------------------------------------------------------------------------------
// Hook: a mini chat plays out (typing dots, then bubbles), then the headline bounces in.

const ChatBubble: React.FC<{text: string; side: 'in' | 'out'; at: number; size: number}> = ({text, side, at, size}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps - at;
  if (t < 0) return null;
  const typing = t < 0.38;
  const p = spring({frame: frame - at * fps, fps, config: {damping: 13, stiffness: 180, mass: 0.6}});
  const out = side === 'out';
  const dots = [0, 1, 2].map((i) => (
    <div key={i} style={{width: size * 0.32, height: size * 0.32, borderRadius: '50%', background: out ? '#1B0B14' : theme.muted,
      opacity: 0.4 + 0.6 * Math.max(0, Math.sin(t * 14 - i * 0.9)), margin: `0 ${size * 0.08}px`}} />
  ));
  return (
    <div style={{display: 'flex', justifyContent: out ? 'flex-end' : 'flex-start', marginBottom: size * 0.55}}>
      <div style={{transform: `scale(${p})`, transformOrigin: out ? '100% 100%' : '0% 100%', padding: `${size * 0.42}px ${size * 0.7}px`,
        borderRadius: size * 0.9, [out ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: size * 0.15,
        background: out ? grad(theme.accent, theme.accent2 ?? theme.accent) : 'rgba(255,255,255,0.1)', border: out ? 'none' : '1px solid rgba(255,255,255,0.12)',
        color: out ? '#1B0B14' : theme.text, fontFamily: theme.font, fontWeight: out ? 700 : 400, fontSize: size, lineHeight: 1.2, maxWidth: '82%',
        display: 'flex', alignItems: 'center', minHeight: size * 1.2}}>
        {typing ? <div style={{display: 'flex', padding: `${size * 0.1}px 0`}}>{dots}</div> : text}
      </div>
    </div>
  );
};

export const PgHook: React.FC<{s: PgHookScene}> = ({s}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const out = useOut(5);
  const titleAt = s.titleAt ?? 2.2;
  const chatFade = s.bubbles?.length ? interpolate(frame / fps, [titleAt - 0.15, titleAt + 0.25], [1, 0.0], clamp) : 0;
  const chatLift = interpolate(frame / fps, [titleAt - 0.15, titleAt + 0.35], [0, -8 * u], {...clamp, easing: easeOut});
  const bSize = (portrait ? 5.4 : 3.3) * u;
  const tSize = (s.titleSize ?? (portrait ? 10.5 : 8.2)) * u;
  return (
    <AbsoluteFill>
      <PgBackdrop seed={s.seed ?? 1} />
      {s.bubbles?.length ? (
        <div style={{position: 'absolute', left: portrait ? 7 * u : width * 0.3, right: portrait ? 7 * u : width * 0.3, top: portrait ? height * 0.3 : height * 0.2,
          opacity: chatFade * out, transform: `translateY(${chatLift}px)`}}>
          {s.bubbles.map((b, i) => <ChatBubble key={i} text={b.text} side={b.side} at={b.at} size={bSize} />)}
        </div>
      ) : null}
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', padding: `0 ${portrait ? 7 * u : width * 0.12}px`, opacity: out}}>
        {s.eyebrow ? <div style={{marginBottom: 3 * u}}><Sticker text={s.eyebrow} size={(portrait ? 4 : 2.6) * u} delay={titleAt} tone="light" /></div> : null}
        <BounceWords text={s.title} em={s.emphasis} size={tSize} delay={titleAt + 0.1} align="center" />
        {s.subtitle ? (
          <div style={{marginTop: 3 * u, opacity: interpolate(frame / fps, [titleAt + 0.6, titleAt + 1], [0, 1], clamp)}}>
            <BounceWords text={s.subtitle} size={(portrait ? 4.2 : 3) * u} delay={titleAt + 0.6} stagger={0.03} align="center" color="rgba(255,255,255,0.75)" />
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Clip: one feature. Sticker + headline + floating tilted screen with an index badge and emoji.

export const PgClip: React.FC<{s: PgClipScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut(5);
  const aspect = (s.aspect ?? 1080 / 2424) / (1 - (s.cropTop ?? 0.045) - (s.cropBottom ?? 0));
  const ch = portrait ? height * (s.title ? 0.6 : 0.7) : height * 0.84;
  const cw = ch * aspect;
  const side = s.side ?? 'right';
  const cx = portrait ? width / 2 : side === 'right' ? width * 0.7 : width * 0.3;
  const cy = portrait ? height - ch / 2 - height * 0.055 : height / 2;
  const enter = spring({frame, fps, config: {damping: 14, stiffness: 120, mass: 0.8}});
  const tilt = s.tilt ?? (side === 'right' ? 4 : -4);
  const rot = tilt * (1 - enter) * 2.2 + tilt * 0.35 + Math.sin(t * 1.1) * 0.6;
  const floatY = Math.sin(t * 1.6) * 0.5 * u;
  const zoom = 1 + 0.035 * t / Math.max(1, s.duration);
  const radius = cw * 0.075;
  const textW = portrait ? width - 14 * u : width * 0.36;
  const textX = portrait ? 7 * u : side === 'right' ? width * 0.07 : width * 0.57;
  const titleSize = (s.titleSize ?? (portrait ? 7.4 : 6.6)) * u;
  const badge = (portrait ? 9 : 8) * u;
  const emojiP = spring({frame: frame - 0.25 * fps, fps, config: {damping: 9, stiffness: 140}});
  return (
    <AbsoluteFill>
      <PgBackdrop seed={s.seed ?? 2} />
      {/* screen */}
      <div style={{position: 'absolute', left: cx - cw / 2, top: cy - ch / 2 + (1 - enter) * height * 0.35 + floatY, width: cw, height: ch,
        transform: `perspective(${200 * u}px) rotateY(${(side === 'right' ? -1 : 1) * (1 - enter) * 18}deg) rotate(${rot}deg) scale(${zoom})`, opacity: Math.min(1, enter * 2) * out}}>
        <ScreenCard m={s} w={cw} h={ch} sceneDur={s.duration} radius={radius} glow={`${theme.accent}66`} />
        {s.index ? (
          <div style={{position: 'absolute', left: side === 'right' || portrait ? -badge * 0.42 : cw - badge * 0.58, top: -badge * 0.38, width: badge, height: badge, borderRadius: '50%',
            background: grad(theme.accent, theme.accent2 ?? theme.accent), color: '#1B0B14', fontFamily: theme.headingFont, fontWeight: 700, fontSize: badge * 0.42,
            display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${spring({frame: frame - 0.15 * fps, fps, config: {damping: 10, stiffness: 160}})}) rotate(-8deg)`,
            boxShadow: `0 ${u}px ${3 * u}px rgba(0,0,0,0.45)`}}>{s.index}</div>
        ) : null}
        {s.emoji ? (
          <div style={{position: 'absolute', right: side === 'right' || portrait ? -badge * 0.55 : undefined, left: side === 'left' && !portrait ? -badge * 0.55 : undefined, bottom: ch * 0.16,
            fontSize: badge * 1.05, transform: `scale(${emojiP}) rotate(${Math.sin(t * 3) * 8}deg)`, filter: `drop-shadow(0 ${u}px ${1.5 * u}px rgba(0,0,0,0.5))`}}>{s.emoji}</div>
        ) : null}
      </div>
      {/* caption */}
      {s.title ? (
        <div style={{position: 'absolute', left: textX, width: textW, top: portrait ? height * 0.065 : 0, bottom: portrait ? undefined : 0,
          display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: portrait ? 'center' : 'flex-start', opacity: out}}>
          {s.label ? <div style={{marginBottom: (portrait ? 2.6 : 2.4) * u}}><Sticker text={s.label} size={(portrait ? 4.2 : 3.1) * u} delay={0.08} tail={portrait ? 'left' : side === 'right' ? 'left' : 'right'} /></div> : null}
          <BounceWords text={s.title} em={s.emphasis} size={titleSize} delay={0.2} align={portrait ? 'center' : 'left'} />
          {s.subtitle && !portrait ? (
            <div style={{marginTop: 2.2 * u, fontFamily: theme.font, fontSize: 2.5 * u, lineHeight: 1.35, color: theme.muted, opacity: interpolate(t, [0.6, 1.0], [0, 1], clamp)}}>{s.subtitle}</div>
          ) : null}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Wall: several screens playing at once (2-4), popping in one after another under a headline.

export const PgWall: React.FC<{s: PgWallScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut(5);
  const n = s.items.length;
  const aspect = (s.aspect ?? 1080 / 2424) / (1 - 0.045);
  // portrait: 2 columns (2x2 for 4, a row of 3 smaller for 3); landscape: one row
  const cols = portrait ? (n === 4 ? 2 : n) : n;
  const rows = Math.ceil(n / cols);
  const areaTop = portrait ? height * 0.27 : height * 0.3;
  const areaH = height - areaTop - (portrait ? height * 0.04 : height * 0.06);
  const fan = portrait && n === 3; // three screens overlap like a hand of cards
  const gap = fan ? -9 * u : (portrait ? 3.5 : 2.6) * u;
  let ch = (areaH - gap * (rows - 1)) / rows;
  let cw = ch * aspect;
  const maxW = (width - (fan ? 14 : 10) * u - gap * (cols - 1)) / cols;
  if (cw > maxW) { cw = maxW; ch = cw / aspect; }
  const gridW = cols * cw + (cols - 1) * gap;
  const gridH = rows * ch + (rows - 1) * gap;
  const x0 = (width - gridW) / 2;
  const y0 = areaTop + (areaH - gridH) / 2;
  const labelSize = (portrait ? 3.4 : 2.3) * u;
  return (
    <AbsoluteFill>
      <PgBackdrop seed={s.seed ?? 3} />
      <div style={{position: 'absolute', left: 6 * u, right: 6 * u, top: portrait ? height * 0.06 : height * 0.06, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: out}}>
        {s.eyebrow ? <div style={{marginBottom: 2 * u}}><Sticker text={s.eyebrow} size={(portrait ? 4 : 2.8) * u} tone="light" /></div> : null}
        <BounceWords text={s.title} em={s.emphasis} size={(s.titleSize ?? (portrait ? 8.6 : 6.4)) * u} delay={0.12} align="center" />
      </div>
      {s.items.map((m, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const p = spring({frame: frame - (0.25 + i * (s.stagger ?? 0.16)) * fps, fps, config: {damping: 13, stiffness: 120, mass: 0.8}});
        const tilt = fan ? (i - 1) * 7 : (i % 2 === 0 ? -1 : 1) * (2.5 + rnd(i, 5) * 2);
        const lift = fan && i !== 1 ? ch * 0.05 : 0;
        const bob = Math.sin(t * 1.4 + i * 1.3) * 0.6 * u;
        return (
          <div key={i} style={{position: 'absolute', left: x0 + c * (cw + gap), top: y0 + r * (ch + gap) + (1 - p) * height * 0.4 + bob + lift, width: cw, height: ch, zIndex: fan && i === 1 ? 2 : 1,
            transform: `rotate(${tilt * (0.4 + 0.6 * (1 - p)) }deg) scale(${0.85 + 0.15 * p})`, opacity: Math.min(1, p * 2) * out}}>
            <ScreenCard m={m} w={cw} h={ch} sceneDur={s.duration} radius={cw * 0.08} />
            {m.label ? (
              <div style={{position: 'absolute', left: 0, right: 0, bottom: -labelSize * 0.6, display: 'flex', justifyContent: 'center'}}>
                <Sticker text={m.label} size={labelSize} delay={0.45 + i * (s.stagger ?? 0.16)} tone={i % 2 ? 'light' : 'brand'} rotate={i % 2 ? 3 : -3} />
              </div>
            ) : null}
          </div>
        );
      })}
      {s.note ? <div style={{position: 'absolute', right: 2 * u, bottom: 1.2 * u, fontFamily: theme.font, fontSize: 1.5 * u, color: theme.muted, opacity: 0.7 * out}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Score: a big number counts up, the parts fill in, then a verdict sticker and chips pop.

export const PgScore: React.FC<{s: PgScoreScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, portrait, u} = useLayout();
  const t = frame / fps;
  const out = useOut(5);
  const countDur = s.countDuration ?? 1.6;
  const k = interpolate(t, [0.3, 0.3 + countDur], [0, 1], {...clamp, easing: easeOut});
  const value = Math.round(s.score * k);
  const max = s.max ?? 100;
  const numSize = (portrait ? 38 : 30) * u;
  const ring = portrait ? 62 * u : 50 * u;
  const barSize = (portrait ? 3.3 : 2.3) * u;
  const verdictAt = 0.3 + countDur;
  const pulse = 1 + 0.04 * Math.max(0, Math.sin((t - verdictAt) * 6)) * (t > verdictAt && t < verdictAt + 0.6 ? 1 : 0);
  const circ = Math.PI * 2 * (ring * 0.46);
  const left = (
    <div style={{position: 'relative', width: ring, height: ring, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${pulse})`}}>
      <svg width={ring} height={ring} style={{position: 'absolute', inset: 0, transform: 'rotate(-90deg)'}}>
        <defs><linearGradient id="pgring" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor={theme.accent} /><stop offset="100%" stopColor={theme.accent2 ?? theme.accent} /></linearGradient></defs>
        <circle cx={ring / 2} cy={ring / 2} r={ring * 0.46} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={ring * 0.05} />
        <circle cx={ring / 2} cy={ring / 2} r={ring * 0.46} fill="none" stroke="url(#pgring)" strokeWidth={ring * 0.05} strokeLinecap="round"
          strokeDasharray={`${circ * (s.score / max) * k} ${circ}`} />
      </svg>
      <div style={{textAlign: 'center'}}>
        <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: numSize * 0.62, lineHeight: 0.9, color: theme.text, fontVariantNumeric: 'tabular-nums'}}>{value}</div>
        <div style={{fontFamily: theme.font, fontSize: numSize * 0.13, color: theme.muted, marginTop: numSize * 0.03}}>/ {max}</div>
      </div>
      {s.verdict ? (
        <div style={{position: 'absolute', right: -ring * 0.06, top: ring * 0.02}}>
          <Sticker text={s.verdict} size={(portrait ? 4.6 : 3.4) * u} delay={verdictAt} tail="left" rotate={6} />
        </div>
      ) : null}
    </div>
  );
  const bars = (
    <div style={{width: portrait ? width - 16 * u : width * 0.4}}>
      {s.bars.map((b, i) => {
        const bp = interpolate(t, [0.5 + i * 0.12, 1.3 + i * 0.12], [0, 1], {...clamp, easing: easeOut});
        return (
          <div key={i} style={{marginBottom: barSize * 0.75, opacity: Math.min(1, bp * 3)}}>
            <div style={{display: 'flex', justifyContent: 'space-between', fontFamily: theme.font, fontSize: barSize, color: theme.text, marginBottom: barSize * 0.3}}>
              <span>{b.label}</span><span style={{fontFamily: theme.headingFont, fontWeight: 700, fontVariantNumeric: 'tabular-nums'}}>{Math.round(b.value * bp)}</span>
            </div>
            <div style={{height: barSize * 0.42, borderRadius: barSize, background: 'rgba(255,255,255,0.09)', overflow: 'hidden'}}>
              <div style={{width: `${b.value * bp}%`, height: '100%', borderRadius: barSize, background: grad(theme.accent, theme.accent2 ?? theme.accent, 90)}} />
            </div>
          </div>
        );
      })}
    </div>
  );
  const chips = s.chips?.length ? (
    <div style={{display: 'flex', flexWrap: 'wrap', gap: 1.4 * u, justifyContent: portrait ? 'center' : 'flex-start', marginTop: 1.5 * u, width: portrait ? width - 12 * u : width * 0.42}}>
      {s.chips.map((c, i) => {
        const cp = spring({frame: frame - (verdictAt + 0.25 + i * 0.14) * fps, fps, config: {damping: 11, stiffness: 170, mass: 0.6}});
        return (
          <div key={i} style={{transform: `scale(${cp})`, padding: `${1 * u}px ${2 * u}px`, borderRadius: 4 * u, background: 'rgba(52,211,153,0.14)', border: '1px solid rgba(52,211,153,0.5)',
            fontFamily: theme.font, fontSize: (portrait ? 3 : 2) * u, color: '#D1FAE5', whiteSpace: 'nowrap'}}>{c}</div>
        );
      })}
    </div>
  ) : null;
  const header = (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: portrait ? 'center' : 'flex-start', marginBottom: (portrait ? 3 : 2.5) * u}}>
      {s.eyebrow ? <div style={{marginBottom: 1.6 * u}}><Sticker text={s.eyebrow} size={(portrait ? 4 : 2.8) * u} tone="light" /></div> : null}
      <BounceWords text={s.title} em={s.emphasis} size={(portrait ? 8 : 6) * u} delay={0.1} align={portrait ? 'center' : 'left'} />
    </div>
  );
  return (
    <AbsoluteFill>
      <PgBackdrop seed={s.seed ?? 4} />
      {portrait ? (
        <AbsoluteFill style={{alignItems: 'center', paddingTop: height * 0.07, opacity: out}}>
          {header}
          {left}
          <div style={{height: 4 * u}} />
          {bars}
          {s.chipsTitle ? <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 3.4 * u, color: '#6EE7B7', marginTop: 1 * u, opacity: interpolate(t, [verdictAt + 0.1, verdictAt + 0.4], [0, 1], clamp)}}>{s.chipsTitle}</div> : null}
          {chips}
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: width * 0.07, opacity: out}}>
          {left}
          <div>
            {header}
            {bars}
            {s.chipsTitle ? <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.4 * u, color: '#6EE7B7', marginTop: 0.5 * u, opacity: interpolate(t, [verdictAt + 0.1, verdictAt + 0.4], [0, 1], clamp)}}>{s.chipsTitle}</div> : null}
            {chips}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// End card: icon bursts out of a chat bubble, name, tagline, a store pill and a privacy line.

export const PgEnd: React.FC<{s: PgEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {height, portrait, u} = useLayout();
  const t = frame / fps;
  const iconP = spring({frame, fps, config: {damping: 10, stiffness: 120, mass: 0.8}});
  const icon = (portrait ? 30 : 22) * u;
  const ctaP = spring({frame: frame - 0.9 * fps, fps, config: {damping: 12, stiffness: 150}});
  const shine = interpolate((t - 1.4) % 2.4, [0, 0.8], [-30, 130], clamp);
  const confetti = [];
  for (let i = 0; i < 18; i++) {
    const a = rnd(i, 9) * Math.PI * 2;
    const d = interpolate(t, [0.05, 1.1], [0, 1], {...clamp, easing: easeOut}) * (18 + rnd(i, 4) * 26) * u;
    const op = interpolate(t, [0.05, 0.3, 1.3, 1.9], [0, 1, 1, 0], clamp);
    const sz = (0.8 + rnd(i, 2) * 1.4) * u;
    confetti.push(<div key={i} style={{position: 'absolute', left: '50%', top: '50%', width: sz, height: sz * (i % 3 ? 1 : 2.2), borderRadius: i % 3 ? '50%' : sz * 0.2,
      background: i % 2 ? theme.accent : theme.accent2 ?? theme.accent, opacity: op, transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + d * d / (60 * u)}px) rotate(${a * 57 + t * 200}deg)`}} />);
  }
  return (
    <AbsoluteFill>
      <PgBackdrop seed={s.seed ?? 5} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', paddingBottom: height * 0.02}}>
        <div style={{position: 'relative', width: icon, height: icon, marginBottom: 4 * u}}>
          {confetti}
          {s.icon ? (
            <Img src={staticFile(s.icon)} style={{width: icon, height: icon, borderRadius: icon * 0.24, transform: `scale(${iconP}) rotate(${(1 - iconP) * -25}deg)`,
              boxShadow: `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.5), 0 0 ${8 * u}px ${theme.accent}55`}} />
          ) : null}
        </div>
        <BounceWords text={s.name} size={(portrait ? 11 : 8.5) * u} delay={0.35} align="center" />
        {s.tagline ? (
          <div style={{marginTop: 1.6 * u, maxWidth: portrait ? '84%' : '60%'}}>
            <BounceWords text={s.tagline} size={(portrait ? 4 : 3) * u} delay={0.6} stagger={0.03} align="center" color="rgba(255,255,255,0.78)" />
          </div>
        ) : null}
        {s.cta ? (
          <div style={{marginTop: 4.5 * u, transform: `scale(${ctaP})`, position: 'relative', overflow: 'hidden', borderRadius: 6 * u,
            padding: `${(portrait ? 2.4 : 1.8) * u}px ${(portrait ? 5.5 : 4.2) * u}px`, background: grad(theme.accent, theme.accent2 ?? theme.accent, 90),
            display: 'flex', alignItems: 'center', gap: 1.8 * u, boxShadow: `0 ${1.5 * u}px ${5 * u}px ${theme.accent}66`}}>
            <svg width={(portrait ? 4.4 : 3.2) * u} height={(portrait ? 4.4 : 3.2) * u} viewBox="0 0 24 24"><path d="M6 3.5v17a1 1 0 0 0 1.5.86l14-8.5a1 1 0 0 0 0-1.72l-14-8.5A1 1 0 0 0 6 3.5z" fill="#1B0B14" /></svg>
            <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: (portrait ? 4.6 : 3.3) * u, color: '#1B0B14', whiteSpace: 'nowrap'}}>{s.cta}</div>
            <div style={{position: 'absolute', top: 0, bottom: 0, left: `${shine}%`, width: '22%', background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.55), transparent)'}} />
          </div>
        ) : null}
        {s.note ? (
          <div style={{marginTop: 3.4 * u, fontFamily: theme.font, fontSize: (portrait ? 2.9 : 2.1) * u, color: theme.muted, textAlign: 'center', maxWidth: '86%', whiteSpace: 'pre-line', lineHeight: 1.45,
            opacity: interpolate(t, [1.3, 1.8], [0, 1], clamp)}}>{s.note}</div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
