// "Lens" scenes: a calm, technical look for desktop tools. Deep navy field with a faint dot grid,
// real screenshots in a thin desktop window, a slow camera inside the window and a "lens" spotlight
// that dims everything except the element being talked about (sky-blue glow, mono label chips).
// The hook drifts port numbers and process names past a moving magnifying lens; the logo scene draws
// the product's lens mark; the end card shows version and link. Captions (spec.captions) are drawn by
// <LnCaptions> over the whole timeline.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, interpolate, random, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {LnCaption, LnEndScene, LnFocusKey, LnHookScene, LnLinesScene, LnLogoScene, LnShotScene, Theme} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);
const c01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

const useL = () => {
  const {width, height, fps} = useVideoConfig();
  const frame = useCurrentFrame();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  return {width, height, fps, frame, t: frame / fps, portrait, u};
};
const monoOf = (theme: Theme) => theme.mono ?? "'Cascadia Mono', Consolas, monospace";
const violet = (theme: Theme) => theme.accent2 ?? '#A78BFA';

// ---------------------------------------------------------------------------------------------
// Backdrop: navy gradient, two slow light pools and a dot grid that fades out toward the edges.

export const LnField: React.FC<{seed?: number; grid?: number}> = ({seed = 1, grid = 1}) => {
  const theme = useContext(ThemeContext);
  const {t, width, height, u} = useL();
  const m = Math.max(width, height);
  const gx = width * (0.5 + 0.2 * Math.sin(t * 0.11 + seed));
  const gy = height * (0.32 + 0.08 * Math.cos(t * 0.09 + seed * 1.7));
  const vx = width * (0.85 + 0.05 * Math.cos(t * 0.1 + seed));
  const vy = height * (0.9 + 0.04 * Math.sin(t * 0.12 + seed));
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: [
            `radial-gradient(circle at ${gx}px ${gy}px, ${theme.accent}16 0px, transparent ${m * 0.42}px)`,
            `radial-gradient(circle at ${vx}px ${vy}px, ${violet(theme)}12 0px, transparent ${m * 0.38}px)`,
            `linear-gradient(165deg, ${theme.background2} 0%, ${theme.background} 72%)`,
          ].join(', '),
        }}
      />
      <AbsoluteFill
        style={{
          opacity: grid,
          backgroundImage: `radial-gradient(${theme.text}17 1px, transparent 1.6px)`,
          backgroundSize: `${2.5 * u}px ${2.5 * u}px`,
          maskImage: 'radial-gradient(ellipse at 50% 45%, black 20%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 45%, black 20%, transparent 78%)',
        }}
      />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// The product mark (geometry of src-tauri/icons/app-icon.svg), drawn in stages.

export const LensMark: React.FC<{size: number; ring?: number; handle?: number; nodes?: number; tile?: number; glow?: number}> = ({
  size, ring = 1, handle = 1, nodes = 1, tile = 0, glow = 0,
}) => {
  const theme = useContext(ThemeContext);
  const circ = 2 * Math.PI * 232;
  const hl = Math.hypot(178, 178);
  const node = (cx: number, cy: number, k: number) => {
    const p = c01(nodes * 3 - k);
    const s = easeOut(p);
    return <circle cx={cx} cy={cy} r={34 * s} />;
  };
  const lineP = c01(nodes * 1.6 - 0.6);
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" style={{overflow: 'visible', filter: glow ? `drop-shadow(0 0 ${size * 0.06 * glow}px ${theme.accent}88)` : undefined}}>
      <defs>
        <linearGradient id="lnbg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#151F32" />
          <stop offset="1" stopColor="#0B1020" />
        </linearGradient>
        <linearGradient id="lnring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7DD3FC" />
          <stop offset="1" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <g opacity={tile}>
        <rect x="32" y="32" width="960" height="960" rx="216" fill="url(#lnbg)" />
        <rect x="32" y="32" width="960" height="960" rx="216" fill="none" stroke="#1E2A44" strokeWidth="12" />
      </g>
      <circle cx="452" cy="452" r="232" fill="none" stroke="url(#lnring)" strokeWidth="64" strokeLinecap="round"
        strokeDasharray={circ} strokeDashoffset={circ * (1 - ring)} transform="rotate(-135 452 452)" opacity={ring > 0 ? 1 : 0} />
      <line x1="622" y1="622" x2="800" y2="800" stroke="url(#lnring)" strokeWidth="84" strokeLinecap="round"
        strokeDasharray={hl} strokeDashoffset={hl * (1 - handle)} opacity={handle > 0.01 ? 1 : 0} />
      <g stroke="#34D399" strokeWidth="18" strokeLinecap="round" opacity={lineP}>
        <line x1="452" y1="372" x2={lerp(452, 372, lineP)} y2={lerp(372, 512, lineP)} />
        <line x1="452" y1="372" x2={lerp(452, 532, lineP)} y2={lerp(372, 512, lineP)} />
        <line x1="372" y1="512" x2={lerp(372, 532, lineP)} y2="512" />
      </g>
      <g fill="#34D399">
        {node(452, 372, 0)}
        {node(372, 512, 1)}
        {node(532, 512, 2)}
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------------------------
// Hook: port numbers, protocols, process names and small app glyphs drift by in three depths; a
// magnifying lens glides over them and whatever passes under it is enlarged and lit.

const GLYPHS = ['window', 'gear', 'globe', 'folder', 'terminal'] as const;
const Glyph: React.FC<{kind: (typeof GLYPHS)[number]; size: number; color: string}> = ({kind, size, color}) => {
  const sw = 1.6;
  const common = {width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: sw, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const};
  if (kind === 'window') return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2" /><line x1="3" y1="8.5" x2="21" y2="8.5" /><circle cx="6" cy="6.3" r="0.6" /><circle cx="8.3" cy="6.3" r="0.6" /></svg>;
  if (kind === 'gear') return <svg {...common}><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9" /></svg>;
  if (kind === 'globe') return <svg {...common}><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><line x1="3" y1="12" x2="21" y2="12" /></svg>;
  if (kind === 'folder') return <svg {...common}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>;
  return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 10l3 2.5L7 15M12 15h5" /></svg>;
};

type Token = {text?: string; glyph?: (typeof GLYPHS)[number]; x0: number; y: number; depth: number; speed: number; mono: boolean};

const useTokens = (s: LnHookScene): Token[] => {
  const words = s.tokens ?? [':443', ':53', ':135', ':445', ':1900', ':5353', ':49664', 'TCP', 'UDP', 'LISTENING', 'ESTABLISHED',
    'svchost.exe', 'msedgewebview2.exe', 'explorer.exe', 'SearchHost.exe', 'nvcontainer.exe', ':5040', ':7680', 'UDPv6', 'PID 1940'];
  const n = s.count ?? 54;
  const out: Token[] = [];
  for (let i = 0; i < n; i++) {
    const r = (k: string) => random(`ln${i}${k}${s.seed ?? 1}`);
    const isGlyph = r('g') < 0.22;
    const depth = 0.25 + 0.75 * r('d');
    out.push({
      text: isGlyph ? undefined : words[Math.floor(r('w') * words.length)],
      glyph: isGlyph ? GLYPHS[Math.floor(r('k') * GLYPHS.length)] : undefined,
      x0: r('x'), y: 0.04 + 0.92 * r('y'), depth, speed: 0.6 + 0.8 * r('s'), mono: true,
    });
  }
  return out;
};

const TokenLayer: React.FC<{tokens: Token[]; lit?: boolean}> = ({tokens, lit}) => {
  const theme = useContext(ThemeContext);
  const {t, width, height, u, portrait} = useL();
  const appear = interpolate(t, [0, 1.4], [0, 1], clamp);
  return (
    <AbsoluteFill>
      {tokens.map((k, i) => {
        const fs = (portrait ? 2.3 : 1.25 + k.depth * 1.15) * u * (portrait ? 0.7 + k.depth * 0.6 : 1);
        const span = 1.3;
        const x = (((k.x0 - t * 0.012 * k.speed * (0.4 + k.depth)) % span) + span) % span - 0.15;
        const y = k.y + Math.sin(t * 0.35 * k.speed + i) * 0.006;
        const op = lit ? 1 : (0.12 + 0.42 * k.depth) * appear;
        const color = lit ? (k.glyph ? theme.accent : theme.text) : k.depth > 0.75 ? theme.muted : `${theme.muted}`;
        const blur = !lit && k.depth < 0.45 ? (0.45 - k.depth) * 0.5 * u : 0;
        return (
          <div key={i} style={{position: 'absolute', left: x * width, top: y * height, opacity: op, filter: blur ? `blur(${blur}px)` : undefined,
            fontFamily: monoOf(theme), fontSize: fs, color, whiteSpace: 'nowrap', letterSpacing: 0.02 * fs,
            textShadow: lit ? `0 0 ${0.8 * u}px ${theme.accent}AA` : undefined}}>
            {k.glyph ? <Glyph kind={k.glyph} size={fs * 1.6} color={lit ? theme.accent : theme.muted} /> : k.text}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const pathAt = (keys: {t: number; x: number; y: number}[], t: number) => {
  if (t <= keys[0].t) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b.t) {
      const p = easeInOut((t - a.t) / (b.t - a.t));
      return {t, x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p)};
    }
  }
  return keys[keys.length - 1];
};

export const LnHook: React.FC<{s: LnHookScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, width, height, u, portrait} = useL();
  const tokens = useTokens(s);
  const keys = s.lens ?? [
    {t: 0.6, x: -0.15, y: 0.62},
    {t: 3.4, x: 0.34, y: 0.4},
    {t: 5.8, x: 0.64, y: 0.58},
    {t: Math.max(6.6, s.duration - 0.9), x: 0.5, y: 0.47},
  ];
  const c = pathAt(keys, t);
  const cx = c.x * width;
  const cy = c.y * height;
  const R = (portrait ? 19 : 12.5) * u * interpolate(t, [s.duration - 1.6, s.duration], [1, 1.25], {...clamp, easing: easeInOut});
  const mag = s.magnify ?? 1.55;
  const ang = Math.PI / 4;
  const hx1 = cx + Math.cos(ang) * R * 1.02;
  const hy1 = cy + Math.sin(ang) * R * 1.02;
  const hx2 = cx + Math.cos(ang) * R * 1.75;
  const hy2 = cy + Math.sin(ang) * R * 1.75;
  const vis = interpolate(t, [0.4, 1.2], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <LnField seed={s.seed ?? 2} grid={0.6} />
      <TokenLayer tokens={tokens} />
      <AbsoluteFill style={{clipPath: `circle(${R * 0.96}px at ${cx}px ${cy}px)`, opacity: vis}}>
        <AbsoluteFill style={{background: `radial-gradient(circle at ${cx}px ${cy}px, ${theme.background2}CC 0px, ${theme.background}B3 ${R}px)`}} />
        <AbsoluteFill style={{transform: `scale(${mag})`, transformOrigin: `${cx}px ${cy}px`}}>
          <TokenLayer tokens={tokens} lit />
        </AbsoluteFill>
        <AbsoluteFill style={{background: `radial-gradient(circle at ${cx - R * 0.35}px ${cy - R * 0.4}px, #FFFFFF14 0px, transparent ${R * 0.8}px)`}} />
      </AbsoluteFill>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0, opacity: vis, overflow: 'visible', filter: `drop-shadow(0 0 ${1.2 * u}px ${theme.accent}66)`}}>
        <circle cx={cx} cy={cy} r={R} fill="none" stroke={theme.accent} strokeWidth={0.75 * u} />
        <line x1={hx1} y1={hy1} x2={hx2} y2={hy2} stroke={theme.accent} strokeWidth={1.25 * u} strokeLinecap="round" />
      </svg>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Logo reveal: ring draws, handle extends, network nodes connect, tile settles in, title and tagline.

export const LnLogo: React.FC<{s: LnLogoScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, portrait} = useL();
  const ring = easeInOut(c01((t - 0.2) / 1.1));
  const handle = easeOut(c01((t - 1.0) / 0.5));
  const nodes = c01((t - 1.3) / 0.9);
  const tile = easeOut(c01((t - 1.8) / 0.8));
  const size = (portrait ? 34 : 24) * u;
  const titleP = easeOut(c01((t - 2.0) / 0.9));
  const tagP = easeOut(c01((t - 2.8) / 0.9));
  const fs = (portrait ? 11 : 8.2) * u;
  return (
    <AbsoluteFill>
      <LnField seed={3} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 2.2 * u}}>
        <div style={{transform: `scale(${lerp(1.12, 1, tile)})`}}>
          <LensMark size={size} ring={ring} handle={handle} nodes={nodes} tile={tile} glow={1 - tile * 0.6} />
        </div>
        <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: fs, color: theme.text, letterSpacing: -0.01 * fs,
          opacity: titleP, transform: `translateY(${(1 - titleP) * 2 * u}px)`}}>
          {s.title}
        </div>
        {s.tagline ? (
          <div style={{fontFamily: theme.font, fontSize: (portrait ? 3.9 : 2.7) * u, color: theme.muted, opacity: tagP, textAlign: 'center',
            maxWidth: portrait ? 80 * u : 120 * u, lineHeight: 1.35, transform: `translateY(${(1 - tagP) * 1.5 * u}px)`}}>
            {s.tagline}
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Screenshot in a desktop window, with a camera and the lens spotlight.

type Cam = {t: number; zoom: number; x: number; y: number};
const camAt = (keys: Cam[] | undefined, t: number): Cam => {
  if (!keys || keys.length === 0) return {t, zoom: 1, x: 0.5, y: 0.5};
  if (t <= keys[0].t) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b.t) {
      const p = easeInOut((t - a.t) / Math.max(0.001, b.t - a.t));
      return {t, zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom), p)), x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p)};
    }
  }
  return keys[keys.length - 1];
};

const focusAt = (keys: LnFocusKey[] | undefined, t: number, move: number) => {
  if (!keys || keys.length === 0) return null;
  let i = -1;
  keys.forEach((k, j) => {
    if (t >= k.t) i = j;
  });
  if (i < 0) return null;
  const cur = keys[i];
  const prev = i > 0 ? keys[i - 1] : {...cur, off: true};
  let p = easeInOut(c01((t - cur.t) / (cur.move ?? move)));
  let a = prev.off ? cur : prev;
  let b = cur.off ? prev : cur;
  let on = lerp(prev.off ? 0 : 1, cur.off ? 0 : 1, p);
  let shape = (b.shape ?? 'rect') as 'rect' | 'lens';
  if (!prev.off && !cur.off && (prev.shape ?? 'rect') !== (cur.shape ?? 'rect')) {
    // different shapes: fade the old box out, then the new one in (no balloon morph)
    const first = p < 0.5;
    a = b = first ? prev : cur;
    shape = ((first ? prev.shape : cur.shape) ?? 'rect') as 'rect' | 'lens';
    on = first ? 1 - p * 2 : p * 2 - 1;
    p = 1;
  }
  const pad = 6;
  return {
    x: lerp(a.x, b.x, p) - pad, y: lerp(a.y, b.y, p) - pad, w: lerp(a.w, b.w, p) + pad * 2, h: lerp(a.h, b.h, p) + pad * 2,
    on, shape, label: cur.off ? undefined : cur.label,
    labelPos: cur.labelPos ?? 'below', labelP: cur.off ? 0 : easeOut(c01((t - cur.t - (cur.move ?? move) * 0.55) / 0.5)),
    pulse: !cur.off && !!cur.pulse, since: t - cur.t, dim: cur.dim ?? 0.62,
  };
};

export const LnShot: React.FC<{s: LnShotScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, width, height, u, portrait} = useL();
  const mono = monoOf(theme);
  const iw = s.imageWidth ?? 1440;
  const ih = s.imageHeight ?? 900;
  const bar = (portrait ? 4.4 : 3.1) * u; // window title bar height
  let vw: number;
  let vh: number;
  if (portrait) {
    vw = width - 2 * (s.margin ?? 5.5) * u;
    vh = vw / (s.portraitAspect ?? 0.95);
  } else {
    vw = width * (s.size ?? 0.74);
    vh = (vw * ih) / iw;
  }
  const winH = vh + bar;
  const vx = (width - vw) / 2;
  const vy = portrait ? height * (s.top ?? 0.2) : (height - winH) / 2 + (s.offsetY ?? 2.2) * u;
  // camera
  const cam = camAt(s.cam, t);
  const base = Math.max(vw / iw, vh / ih);
  const S = base * cam.zoom * (1 + 0.012 * (t / s.duration));
  let left = vw / 2 - cam.x * iw * S;
  let top = vh / 2 - cam.y * ih * S;
  left = Math.min(0, Math.max(vw - iw * S, left));
  top = Math.min(0, Math.max(vh - ih * S, top));
  // entrance
  const enter = s.enter === false ? 1 : easeOut(c01(t / 0.9));
  const f = focusAt(s.focus, t, s.move ?? 0.85);
  const k = 1 / S; // image units per screen pixel
  const radius = 10;
  const chipFs = (portrait ? 2.5 : 1.55) * u;
  return (
    <AbsoluteFill>
      <LnField seed={s.seed ?? 4} grid={0.45} />
      {/* module chip */}
      {s.label ? (
        <div style={{position: 'absolute', left: vx, top: vy - (portrait ? 7.5 : 5.2) * u, display: 'flex', alignItems: 'center', gap: 1.1 * u,
          opacity: easeOut(c01((t - 0.2) / 0.7)), transform: `translateX(${(1 - easeOut(c01((t - 0.2) / 0.7))) * -1.5 * u}px)`}}>
          <svg width={chipFs * 1.25} height={chipFs * 1.25} viewBox="0 0 24 24" style={{overflow: 'visible'}}>
            <circle cx="10" cy="10" r="6.5" fill="none" stroke={theme.accent} strokeWidth="2.6" />
            <line x1="15" y1="15" x2="20" y2="20" stroke={theme.accent} strokeWidth="3" strokeLinecap="round" />
          </svg>
          <span style={{fontFamily: mono, fontSize: chipFs, color: theme.text, letterSpacing: 0.14 * chipFs, textTransform: 'uppercase'}}>{s.label}</span>
          {s.index ? <span style={{fontFamily: mono, fontSize: chipFs * 0.9, color: theme.muted, letterSpacing: 0.1 * chipFs}}>{s.index}</span> : null}
        </div>
      ) : null}
      {/* window */}
      <div style={{position: 'absolute', left: vx, top: vy, width: vw, height: winH, borderRadius: 1.1 * u, overflow: 'hidden',
        border: `1px solid ${theme.text}1F`, background: theme.background,
        boxShadow: `0 ${3 * u}px ${8 * u}px rgba(0,0,0,0.55), 0 0 ${6 * u}px ${theme.accent}0F`,
        opacity: enter, transform: `translateY(${(1 - enter) * 3 * u}px) scale(${lerp(0.985, 1, enter)})`}}>
        <div style={{height: bar, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `0 ${1.4 * u}px`,
          background: '#0D1426', borderBottom: `1px solid ${theme.text}14`}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 0.8 * u, fontFamily: theme.font, fontSize: bar * 0.36, color: theme.muted}}>
            <LensMark size={bar * 0.55} tile={1} />
            <span>{s.windowTitle ?? ''}</span>
          </div>
          <div style={{display: 'flex', gap: 2.2 * u, alignItems: 'center'}}>
            <div style={{width: bar * 0.3, height: 1.5, background: theme.muted}} />
            <div style={{width: bar * 0.28, height: bar * 0.28, border: `1.5px solid ${theme.muted}`}} />
            <svg width={bar * 0.3} height={bar * 0.3} viewBox="0 0 10 10"><path d="M1 1L9 9M9 1L1 9" stroke={theme.muted} strokeWidth="1.2" /></svg>
          </div>
        </div>
        <div style={{position: 'relative', width: vw, height: vh, overflow: 'hidden'}}>
          <div style={{position: 'absolute', left: 0, top: 0, width: iw, height: ih, transformOrigin: '0 0', transform: `translate(${left}px, ${top}px) scale(${S})`}}>
            <Img src={staticFile(s.file)} style={{width: iw, height: ih, display: 'block'}} />
            {f ? (
              <svg width={iw} height={ih} viewBox={`0 0 ${iw} ${ih}`} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
                <defs>
                  <filter id="lnFeather" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={9 * k} /></filter>
                  <filter id="lnGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={7 * k} /></filter>
                  <mask id="lnHole" maskUnits="userSpaceOnUse" x={-iw} y={-ih} width={iw * 3} height={ih * 3}>
                    <rect x={-iw} y={-ih} width={iw * 3} height={ih * 3} fill="white" />
                    {f.shape === 'lens' ? (
                      <circle cx={f.x + f.w / 2} cy={f.y + f.h / 2} r={Math.max(f.w, f.h) / 2 + 6} fill="black" filter="url(#lnFeather)" />
                    ) : (
                      <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={radius} fill="black" filter="url(#lnFeather)" />
                    )}
                  </mask>
                </defs>
                <rect x={-iw} y={-ih} width={iw * 3} height={ih * 3} fill={`rgba(4,7,16,${f.dim * f.on})`} mask="url(#lnHole)" />
                {f.shape === 'lens' ? (
                  <g opacity={f.on}>
                    <circle cx={f.x + f.w / 2} cy={f.y + f.h / 2} r={Math.max(f.w, f.h) / 2 + 6} fill="none" stroke={theme.accent} strokeWidth={5 * k} filter="url(#lnGlow)" />
                    <circle cx={f.x + f.w / 2} cy={f.y + f.h / 2} r={Math.max(f.w, f.h) / 2 + 6} fill="none" stroke={theme.accent} strokeWidth={2.2 * k} />
                  </g>
                ) : (
                  <g opacity={f.on}>
                    <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={radius} fill="none" stroke={theme.accent} strokeWidth={6 * k} filter="url(#lnGlow)" />
                    <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={radius} fill={`${theme.accent}0D`} stroke={theme.accent} strokeWidth={2 * k} />
                  </g>
                )}
                {f.pulse
                  ? [0, 0.7].map((d, j) => {
                      const ph = ((f.since + d) % 1.4) / 1.4;
                      const r0 = Math.max(f.w, f.h) / 2;
                      return <circle key={j} cx={f.x + f.w / 2} cy={f.y + f.h / 2} r={r0 + ph * 40} fill="none" stroke={theme.accent} strokeWidth={2 * k} opacity={(1 - ph) * 0.7 * f.on} />;
                    })
                  : null}
              </svg>
            ) : null}
            {f && f.label ? (
              <div style={{position: 'absolute',
                left: f.labelPos === 'right' ? f.x + f.w / 2 + (f.shape === 'lens' ? Math.max(f.w, f.h) / 2 + 6 : f.w / 2) + 14 * k : f.x,
                top: f.labelPos === 'above' ? f.y - 10 * k : f.labelPos === 'right' ? f.y + f.h / 2 : f.y + f.h + 10 * k,
                transformOrigin: '0 0', transform: `scale(${k}) translateY(${f.labelPos === 'above' ? '-100%' : f.labelPos === 'right' ? '-50%' : '0'})`}}>
                <div style={{fontFamily: mono, fontSize: chipFs, color: theme.accent, background: 'rgba(11,16,32,0.92)', whiteSpace: 'nowrap',
                  border: `1px solid ${theme.accent}66`, borderRadius: 0.5 * u, padding: `${0.45 * u}px ${0.9 * u}px`, letterSpacing: 0.06 * chipFs,
                  boxShadow: `0 0 ${1.5 * u}px ${theme.accent}33`, opacity: f.labelP * f.on, transform: `translateY(${(1 - f.labelP) * (f.labelPos === 'above' ? 0.8 : -0.8) * u}px)`}}>
                  {f.label}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Statement lines: large rows that appear one by one, each marked by a small lens ring.

export const LnLines: React.FC<{s: LnLinesScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, portrait, width, height} = useL();
  const fs = (s.size ?? (portrait ? 8.4 : 6.6)) * u;
  const bigR = (portrait ? 46 : 38) * u;
  const rot = t * 4;
  return (
    <AbsoluteFill>
      <LnField seed={5} grid={0.35} />
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {(() => {
          const cx = portrait ? width * 0.74 : width * 0.76;
          const cy = (portrait ? height * 0.26 : height * 0.46) + Math.sin(rot * 0.02) * u;
          const a = Math.PI / 4;
          return (
            <g opacity={0.09} style={{filter: `drop-shadow(0 0 ${2 * u}px ${theme.accent})`}}>
              <circle cx={cx} cy={cy} r={bigR} fill="none" stroke={theme.accent} strokeWidth={2.6 * u} />
              <line x1={cx + Math.cos(a) * bigR * 1.04} y1={cy + Math.sin(a) * bigR * 1.04} x2={cx + Math.cos(a) * bigR * 1.7} y2={cy + Math.sin(a) * bigR * 1.7}
                stroke={theme.accent} strokeWidth={4 * u} strokeLinecap="round" />
            </g>
          );
        })()}
      </svg>
      <AbsoluteFill style={{justifyContent: 'center', paddingLeft: (portrait ? 6.5 : 14) * u, paddingBottom: portrait ? 18 * u : 4 * u}}>
        <div style={{display: 'flex', flexDirection: 'column', gap: fs * 0.42}}>
          {s.lines.map((line, i) => {
            const at = s.at?.[i] ?? 0.4 + i * 1.6;
            const p = easeOut(c01((t - at) / 0.9));
            const ringP = easeInOut(c01((t - at + 0.1) / 0.7));
            const circ = 2 * Math.PI * 9;
            return (
              <div key={i} style={{display: 'flex', alignItems: 'center', gap: fs * 0.42, opacity: c01(p * 1.4)}}>
                <svg width={fs * 0.62} height={fs * 0.62} viewBox="0 0 24 24" style={{flex: 'none', overflow: 'visible'}}>
                  <circle cx="11" cy="11" r="9" fill="none" stroke={theme.accent} strokeWidth="2.6" strokeDasharray={circ} strokeDashoffset={circ * (1 - ringP)} transform="rotate(-135 11 11)" />
                  <line x1="17.5" y1="17.5" x2={lerp(17.5, 22.5, c01(ringP * 2 - 1))} y2={lerp(17.5, 22.5, c01(ringP * 2 - 1))} stroke={theme.accent} strokeWidth="3" strokeLinecap="round" />
                </svg>
                <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: fs, color: theme.text, letterSpacing: -0.012 * fs,
                  transform: `translateX(${(1 - p) * 2.5 * u}px)`, filter: `blur(${(1 - p) * 0.6 * u}px)`, whiteSpace: 'nowrap'}}>
                  {line}
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// End card: the mark, a meta line and the project link.

export const LnEnd: React.FC<{s: LnEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, portrait} = useL();
  const mono = monoOf(theme);
  const markP = easeOut(c01((t - 0.1) / 1.0));
  const nameP = easeOut(c01((t - 0.6) / 0.8));
  const metaP = easeOut(c01((t - 1.2) / 0.8));
  const urlP = easeOut(c01((t - 1.8) / 0.8));
  const size = (portrait ? 26 : 17) * u;
  const fs = (portrait ? 2.8 : 2.5) * u;
  return (
    <AbsoluteFill>
      <LnField seed={6} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 2.6 * u, paddingBottom: portrait ? 10 * u : 0}}>
        <div style={{opacity: markP, transform: `scale(${lerp(0.9, 1, markP)})`}}>
          <LensMark size={size} tile={1} glow={0.5} />
        </div>
        {s.name ? (
          <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: (portrait ? 10 : 7) * u, color: theme.text, opacity: nameP, marginTop: -0.6 * u,
            transform: `translateY(${(1 - nameP) * 1.5 * u}px)`}}>{s.name}</div>
        ) : null}
        {s.meta ? (
          <div style={{fontFamily: mono, fontSize: fs, color: theme.muted, letterSpacing: 0.06 * fs, opacity: metaP, textAlign: 'center',
            transform: `translateY(${(1 - metaP) * 1.2 * u}px)`}}>{s.meta}</div>
        ) : null}
        {s.url ? (
          <div style={{marginTop: 1.4 * u, fontFamily: mono, fontSize: fs * 1.05, color: theme.accent, padding: `${1.1 * u}px ${2.4 * u}px`, borderRadius: 6 * u,
            border: `1px solid ${theme.accent}66`, background: `${theme.accent}10`, boxShadow: `0 0 ${3 * u}px ${theme.accent}22`,
            opacity: urlP, transform: `translateY(${(1 - urlP) * 1.2 * u}px)`}}>{s.url}</div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Caption track (spec.captions, composition seconds), drawn over every scene.

export const LnCaptions: React.FC<{items: LnCaption[]; bottom?: number}> = ({items, bottom}) => {
  const theme = useContext(ThemeContext);
  const {t, u, portrait, height} = useL();
  const cur = items.find((c) => t >= c.start - 0.12 && t < c.end + 0.12);
  if (!cur) return null;
  const a = Math.min(c01((t - (cur.start - 0.12)) / 0.18), c01((cur.end + 0.12 - t) / 0.18));
  const fs = (portrait ? 3.7 : 2.55) * u;
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: (bottom ?? (portrait ? 0.235 : 0.05)) * height, pointerEvents: 'none'}}>
      <div style={{maxWidth: portrait ? 86 * u : 140 * u, textAlign: 'center', fontFamily: theme.font, fontWeight: 600, fontSize: fs, lineHeight: 1.32, color: theme.text,
        background: 'rgba(11,16,32,0.78)', border: `1px solid ${theme.accent}2E`, borderRadius: 1.1 * u, padding: `${0.75 * u}px ${1.8 * u}px`,
        boxShadow: '0 1vh 3vh rgba(0,0,0,0.35)', opacity: a, transform: `translateY(${(1 - a) * 0.6 * u}px)`}}>
        {cur.text}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Cover still (YouTube thumbnail): headline on the left, a tilted app window on the right with the
// magnifier over one element of the screenshot (shown enlarged and lit inside the lens).

export const LnCover: React.FC<{s: import('../types').LnCoverScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {width, height, u, portrait} = useL();
  const mono = monoOf(theme);
  const iw = s.imageWidth ?? 1440;
  const ih = s.imageHeight ?? 900;
  const winW = width * (s.windowWidth ?? (portrait ? 1.55 : 0.62));
  const sc = winW / iw;
  const winH = ih * sc;
  const fx = s.target.x * sc;
  const fy = s.target.y * sc;
  // portrait: the lens lands at (lensAt.x, lensAt.y) of the frame and the window bleeds off the sides
  const winX = portrait ? width * (s.lensAt?.x ?? 0.5) - fx : width * (s.windowX ?? 0.43);
  const winY = portrait ? height * (s.lensAt?.y ?? 0.6) - fy : (height - winH) / 2 + (s.windowY ?? 0) * u;
  const R = (s.lensRadius ?? 15) * u;
  const mag = s.magnify ?? 2.1;
  const em = (s.emphasis ?? []).map((w) => w.toLowerCase());
  const fs = (s.titleSize ?? 10.5) * u;
  return (
    <AbsoluteFill>
      <LnField seed={7} />
      <div style={{position: 'absolute', left: winX, top: winY, width: winW, height: winH, perspective: 2400}}>
        <div style={{width: '100%', height: '100%', transform: portrait ? `rotate(-${s.tilt ?? 4}deg)` : `rotateY(-${s.tilt ?? 9}deg)`, transformOrigin: portrait ? `${fx}px ${fy}px` : 'left center', borderRadius: 1.2 * u,
          overflow: 'hidden', border: `1px solid ${theme.text}24`, boxShadow: `0 ${3 * u}px ${9 * u}px rgba(0,0,0,0.6), 0 0 ${8 * u}px ${theme.accent}18`, position: 'relative'}}>
          <Img src={staticFile(s.file)} style={{width: winW, height: winH, display: 'block'}} />
          <div style={{position: 'absolute', inset: 0, background: 'rgba(4,7,16,0.55)'}} />
          {/* enlarged, undimmed copy inside the lens */}
          <div style={{position: 'absolute', inset: 0, clipPath: `circle(${R}px at ${fx}px ${fy}px)`}}>
            <Img src={staticFile(s.file)} style={{position: 'absolute', left: 0, top: 0, width: winW, height: winH, transformOrigin: `${fx}px ${fy}px`, transform: `scale(${mag})`}} />
            <div style={{position: 'absolute', inset: 0, background: `radial-gradient(circle at ${fx - R * 0.4}px ${fy - R * 0.45}px, #FFFFFF1A 0px, transparent ${R}px)`}} />
          </div>
          <svg width={winW} height={winH} style={{position: 'absolute', inset: 0, overflow: 'visible', filter: `drop-shadow(0 0 ${1.6 * u}px ${theme.accent})`}}>
            <circle cx={fx} cy={fy} r={R} fill="none" stroke={theme.accent} strokeWidth={0.9 * u} />
            <line x1={fx + R * 0.72} y1={fy + R * 0.72} x2={fx + R * 1.12} y2={fy + R * 1.12} stroke={theme.accent} strokeWidth={1.6 * u} strokeLinecap="round" />
          </svg>
          {s.chip ? (
            <div style={{position: 'absolute', left: fx - R, top: fy - R - (portrait ? 7.5 : 5.2) * u, fontFamily: mono, fontSize: (portrait ? 3.2 : 2.1) * u, color: theme.accent, background: 'rgba(11,16,32,0.92)',
              border: `1px solid ${theme.accent}80`, borderRadius: 0.6 * u, padding: `${0.5 * u}px ${1.1 * u}px`, letterSpacing: 0.12 * u, whiteSpace: 'nowrap'}}>{s.chip}</div>
          ) : null}
        </div>
      </div>
      {portrait ? <AbsoluteFill style={{background: `linear-gradient(180deg, ${theme.background} 0%, ${theme.background}F2 ${(s.fadeTo ?? 0.36) * 100 - 8}%, transparent ${(s.fadeTo ?? 0.36) * 100}%)`}} /> : null}
      <div style={portrait
        ? {position: 'absolute', left: 7 * u, right: 7 * u, top: height * (s.textTop ?? 0.09), display: 'flex', flexDirection: 'column', gap: 3.2 * u}
        : {position: 'absolute', left: 6 * u, top: 0, bottom: 0, width: width * 0.42, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2.6 * u}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.4 * u}}>
          <LensMark size={(portrait ? 11 : 7.5) * u} tile={1} glow={0.5} />
          <span style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: (portrait ? 7.5 : 5) * u, color: theme.text}}>{s.name}</span>
        </div>
        <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: fs, lineHeight: 1.02, letterSpacing: -0.025 * fs, color: theme.text, textShadow: '0 0.6vh 2.4vh rgba(0,0,0,0.5)'}}>
          {s.title.split(String.fromCharCode(10)).map((line, li) => (
            <div key={li}>
              {line.split(' ').map((w, i, arr) => (
                <span key={i} style={{color: em.includes(w.toLowerCase().replace(/[?.!,]/g, '')) ? theme.accent : undefined}}>{w}{i < arr.length - 1 ? ' ' : ''}</span>
              ))}
            </div>
          ))}
        </div>
        {s.chips?.length ? (
          <div style={{display: 'flex', gap: 1.2 * u, flexWrap: 'wrap'}}>
            {s.chips.map((c, i) => (
              <span key={i} style={{fontFamily: mono, fontSize: (portrait ? 3.6 : 2.3) * u, color: theme.text, border: `1px solid ${theme.accent}66`, background: `${theme.accent}14`,
                borderRadius: 5 * u, padding: `${0.7 * u}px ${1.6 * u}px`, letterSpacing: 0.06 * u}}>{c}</span>
            ))}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
