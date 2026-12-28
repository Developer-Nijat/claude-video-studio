// Contact-centre explainer diagrams: animated schemes drawn between the real CRM recordings (Omni.tsx).
// OcFlow: channels -> hub -> AI / operator; Oc360: customer card fed by data sources on a ring;
// OcLifecycle: a ticket travels its status steps while an SLA ring closes; OcHandoff: one hand-off rule
// fires and the chat moves from the AI to an operator. Same backdrop, type and palette as the oc* scenes.
import React, {useContext} from 'react';
import {AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {Oc360Scene, OcChannel, OcFlowScene, OcHandoffScene, OcIconName, OcLifecycleScene} from '../types';
import {CHANNEL_BG, ChannelIcon, MaskWords, OcBackdrop, Pill, Tone, brandGradient, clamp, colors, ease, useUnits} from './Omni';

const GREEN = '#28c76f';

const ICON_PATHS: Record<OcIconName, React.ReactNode> = {
  bot: <><rect x="3.5" y="8" width="17" height="12" rx="3" /><path d="M12 8V4.5M9 4.5h6" /><circle cx="9" cy="14" r="1.1" /><circle cx="15" cy="14" r="1.1" /></>,
  headset: <><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="2.5" y="14" width="4.5" height="6.5" rx="2" /><rect x="17" y="14" width="4.5" height="6.5" rx="2" /><path d="M19 20.5c0 1.4-1.6 2-3.5 2H13" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  ticket: <><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z" /><path d="M13 6v2M13 11v2M13 16v2" /></>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />,
  megaphone: <><path d="M3 11v3a1 1 0 0 0 1 1h3l7 4.5V5.5L7 10H4a1 1 0 0 0-1 1z" /><path d="M17.5 8.5a5 5 0 0 1 0 8" /></>,
  plug: <><path d="M9 2.5v5M15 2.5v5M6 7.5h12v4a6 6 0 0 1-12 0z" /><path d="M12 17.5v4" /></>,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z" />,
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  mood: <><circle cx="12" cy="12" r="9" /><path d="M8 16.5a5 5 0 0 1 8 0" /><path d="M9 9.5h.01M15 9.5h.01" strokeWidth="2.6" /></>,
  text: <path d="M4 7V5h16v2M9 19h6M12 5v14" />,
  hash: <path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18" />,
  check: <path d="M5 12.5 10 17 19 7" />,
};

const Icon: React.FC<{name: OcIconName; size: number; color: string; stroke?: number}> = ({name, size, color, stroke = 2}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    {ICON_PATHS[name]}
  </svg>
);

/** Flat colour of a channel (the Instagram gradient as its pink) for dots and lines. */
const dotColor = (ch: OcChannel) => (ch === 'instagram' ? '#DD2A7B' : CHANNEL_BG[ch]);

type Pt = {x: number; y: number};
const bez = (a: Pt, b: Pt, c: Pt, d: Pt, t: number): Pt => {
  const m = 1 - t;
  return {x: m * m * m * a.x + 3 * m * m * t * b.x + 3 * m * t * t * c.x + t * t * t * d.x, y: m * m * m * a.y + 3 * m * m * t * b.y + 3 * m * t * t * c.y + t * t * t * d.y};
};
/** Horizontal S-curve from a to d. */
const sCurve = (a: Pt, d: Pt): [Pt, Pt, Pt, Pt] => [a, {x: a.x + (d.x - a.x) * 0.55, y: a.y}, {x: a.x + (d.x - a.x) * 0.45, y: d.y}, d];
const pathD = ([a, b, c, d]: [Pt, Pt, Pt, Pt]) => `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`;

/** Eyebrow pill + masked headline, used at the top of every diagram. */
const Head: React.FC<{s: {title: string; emphasis?: string[]; eyebrow?: string}; tone: Tone; align?: 'left' | 'center'; size?: number}> = ({s, tone, align = 'left', size}) => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  const c = colors(theme, tone);
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: align === 'center' ? 'center' : 'flex-start'}}>
      {s.eyebrow ? <Pill text={s.eyebrow} tone={tone} size={1.6 * u} delay={0.1} /> : null}
      <MaskWords text={s.title} em={s.emphasis} size={size ?? 5.6 * u} color={c.ink} delay={0.2} align={align} />
    </div>
  );
};

/** White card with an icon badge, a label and an optional sub line. */
const NodeCard: React.FC<{x: number; y: number; w: number; icon: OcIconName; label: string; sub?: string; p: number; glow?: number; tone: Tone; accent?: string}> = ({x, y, w, icon, label, sub, p, glow = 0, tone, accent}) => {
  const theme = useContext(ThemeContext);
  const {u} = useUnits();
  const c = colors(theme, tone);
  const col = accent ?? theme.accent;
  return (
    <div style={{position: 'absolute', left: x - w / 2, top: y - 5.5 * u, width: w, height: 11 * u, borderRadius: 2 * u, background: c.card, border: `1px solid ${c.line}`, display: 'flex', alignItems: 'center', gap: 1.8 * u, padding: `0 ${2 * u}px`, boxSizing: 'border-box', opacity: p, transform: `scale(${0.9 + 0.1 * p})`, boxShadow: `0 ${1.6 * u}px ${4 * u}px rgba(43,40,51,0.10), 0 0 0 ${0.5 * u * glow}px ${col}55`}}>
      <div style={{width: 6.6 * u, height: 6.6 * u, borderRadius: 1.6 * u, background: col, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
        <Icon name={icon} size={3.8 * u} color="#FFFFFF" />
      </div>
      <div style={{display: 'flex', flexDirection: 'column', minWidth: 0}}>
        <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.5 * u, color: c.ink, whiteSpace: 'nowrap'}}>{label}</div>
        {sub ? <div style={{fontFamily: theme.font, fontSize: 1.6 * u, color: c.muted, marginTop: 0.3 * u, whiteSpace: 'nowrap'}}>{sub}</div> : null}
      </div>
    </div>
  );
};

// ---- OcFlow ---------------------------------------------------------------------------------------

const FLOW_CHANNELS: OcChannel[] = ['phone', 'whatsapp', 'instagram', 'facebook', 'telegram', 'tiktok', 'web', 'email'];

export const OcFlow: React.FC<{s: OcFlowScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const chans = s.channels && s.channels.length ? s.channels : FLOW_CHANNELS;
  const icon = 6 * u;
  const top = 26 * u;
  const step = (height - top - 8 * u - icon) / Math.max(1, chans.length - 1);
  const hub = {x: width * 0.46, y: height * 0.6};
  const hubR = 7.5 * u;
  const nodeW = 34 * u;
  const aiN = {x: width * 0.8, y: height * 0.43};
  const opN = {x: width * 0.8, y: height * 0.8};
  const iconPos = chans.map((_, i) => ({x: 9 * u + icon / 2, y: top + icon / 2 + i * step}));
  const inPaths = iconPos.map((p) => sCurve({x: p.x + icon / 2 + 1.2 * u, y: p.y}, {x: hub.x - hubR, y: hub.y}));
  const aiPath = sCurve({x: hub.x + hubR, y: hub.y}, {x: aiN.x - nodeW / 2, y: aiN.y});
  const opPath = sCurve({x: hub.x + hubR, y: hub.y}, {x: opN.x - nodeW / 2, y: opN.y});
  const hubIn = spring({frame: frame - 0.45 * fps, fps, config: {damping: 14, stiffness: 110}});
  const lineIn = (d: number) => interpolate(t, [d, d + 0.7], [0, 1], {...clamp, easing: ease});
  const nodeIn = (d: number) => spring({frame: frame - d * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.5 * fps)});
  // messages: leg 1 along the channel curve, leg 2 along a branch
  const every = Math.max(2, s.operatorEvery ?? 3);
  const end = durationInFrames / fps;
  const dots: {ch: number; t0: number; op: boolean}[] = [];
  // stride 3 visits every channel only if it shares no factor with the channel count
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const stride = [3, 5, 7, 1].find((k) => gcd(k, chans.length) === 1) ?? 1;
  for (let k = 0, t0 = 1.25; t0 < end - 1.6; k++, t0 += 0.2) dots.push({ch: (k * stride) % chans.length, t0, op: k % every === every - 1});
  const L1 = 0.8;
  const L2 = 0.7;
  const recent = (op: boolean) => dots.reduce((g, d) => {
    const a = t - (d.t0 + L1 + L2);
    return d.op === op && a >= 0 && a < 0.35 ? Math.max(g, 1 - a / 0.35) : g;
  }, 0);
  const hubPulse = dots.reduce((g, d) => {
    const a = t - (d.t0 + L1);
    return a >= 0 && a < 0.3 ? Math.max(g, 1 - a / 0.3) : g;
  }, 0);
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      <div style={{position: 'absolute', left: 8 * u, right: 8 * u, top: 5 * u}}>
        <Head s={s} tone={tone} align="center" />
      </div>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {inPaths.map((p, i) => (
          <path key={i} d={pathD(p)} pathLength={1} fill="none" stroke={dotColor(chans[i])} strokeOpacity={0.35} strokeWidth={0.32 * u} strokeDasharray={1} strokeDashoffset={1 - lineIn(0.35 + i * 0.05)} />
        ))}
        {[aiPath, opPath].map((p, i) => (
          <path key={i} d={pathD(p)} pathLength={1} fill="none" stroke={theme.accent} strokeOpacity={0.45} strokeWidth={0.42 * u} strokeDasharray={1} strokeDashoffset={1 - lineIn(0.95 + i * 0.12)} />
        ))}
        {dots.map((d, i) => {
          const a = (t - d.t0) / L1;
          const b = (t - d.t0 - L1) / L2;
          let pt: Pt | null = null;
          if (a >= 0 && a < 1) pt = bez(...inPaths[d.ch], ease(a));
          else if (a >= 1 && b < 1) pt = bez(...(d.op ? opPath : aiPath), ease(Math.max(0, b)));
          if (!pt) return null;
          const col = a < 1 ? dotColor(chans[d.ch]) : theme.accent;
          return <circle key={i} cx={pt.x} cy={pt.y} r={0.75 * u} fill={col} stroke="#FFFFFF" strokeWidth={0.25 * u} />;
        })}
      </svg>
      {chans.map((ch, i) => {
        const p = spring({frame: frame - (0.1 + i * 0.05) * fps, fps, config: {damping: 14, stiffness: 120}});
        return (
          <div key={ch} style={{position: 'absolute', left: iconPos[i].x - icon / 2, top: iconPos[i].y - icon / 2, opacity: p, transform: `scale(${0.6 + 0.4 * p})`}}>
            <ChannelIcon ch={ch} size={icon} />
          </div>
        );
      })}
      {/* hub */}
      <div style={{position: 'absolute', left: hub.x - hubR, top: hub.y - hubR, width: 2 * hubR, height: 2 * hubR, borderRadius: '50%', background: c.card, border: `${0.5 * u}px solid ${theme.accent}`, boxShadow: `0 0 0 ${(0.6 + 1.6 * hubPulse) * u}px ${theme.accent}22, 0 ${2 * u}px ${5 * u}px rgba(43,40,51,0.14)`, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: hubIn, transform: `scale(${0.7 + 0.3 * hubIn + 0.04 * hubPulse})`}}>
        {s.logo ? <Img src={staticFile(s.logo)} style={{width: hubR * 1.25, height: hubR * 1.25, objectFit: 'contain'}} /> : <Icon name="chat" size={hubR} color={theme.accent} />}
      </div>
      {s.hubLabel ? <div style={{position: 'absolute', left: hub.x - 20 * u, width: 40 * u, top: hub.y + hubR + 1.4 * u, textAlign: 'center', fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.2 * u, color: c.ink, opacity: hubIn}}>{s.hubLabel}</div> : null}
      <NodeCard x={aiN.x} y={aiN.y} w={nodeW} icon="bot" label={s.ai.label} sub={s.ai.sub} p={nodeIn(1.45)} glow={recent(false)} tone={tone} />
      <NodeCard x={opN.x} y={opN.y} w={nodeW} icon="headset" label={s.operator.label} sub={s.operator.sub} p={nodeIn(1.6)} glow={recent(true)} tone={tone} accent={theme.accent2} />
    </AbsoluteFill>
  );
};

// ---- Oc360 ----------------------------------------------------------------------------------------

export const Oc360: React.FC<{s: Oc360Scene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const ctr = {x: width * 0.66, y: height * 0.52};
  const R = 31 * u;
  const n = Math.max(1, s.nodes.length);
  const node = 9 * u;
  const cardIn = spring({frame: frame - 0.3 * fps, fps, config: {damping: 15, stiffness: 100}});
  const arrive = (i: number) => 1.5 + i * 0.32 + 0.55;
  const filled = s.nodes.filter((_, i) => t >= arrive(i)).length;
  const ringP = interpolate(t, s.nodes.map((_, i) => arrive(i)).flatMap((a) => [a, a + 0.25]), s.nodes.flatMap((_, i) => [i / n, (i + 1) / n]), clamp);
  const pulse = s.nodes.reduce((g, _, i) => {
    const a = t - arrive(i);
    return a >= 0 && a < 0.4 ? Math.max(g, 1 - a / 0.4) : g;
  }, 0);
  const pos = s.nodes.map((_, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return {x: ctr.x + Math.cos(a) * R * 1.12, y: ctr.y + Math.sin(a) * R};
  });
  const initials = s.name.split(' ').map((w) => w[0]).join('').slice(0, 2);
  const av = 9 * u;
  const ringR = av / 2 + 1.1 * u;
  const circ = 2 * Math.PI * ringR;
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      <div style={{position: 'absolute', left: 8 * u, top: 0, bottom: 0, width: width * 0.3, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
        <Head s={s} tone={tone} />
      </div>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        <ellipse cx={ctr.x} cy={ctr.y} rx={R * 1.12} ry={R} fill="none" stroke={c.line} strokeWidth={0.2 * u} strokeDasharray={`${0.6 * u} ${0.8 * u}`} opacity={cardIn} />
        {pos.map((p, i) => {
          const l = interpolate(t, [0.9 + i * 0.08, 1.5 + i * 0.08], [0, 1], {...clamp, easing: ease});
          return <line key={i} x1={ctr.x} y1={ctr.y} x2={ctr.x + (p.x - ctr.x) * l} y2={ctr.y + (p.y - ctr.y) * l} stroke={theme.accent} strokeOpacity={0.3} strokeWidth={0.3 * u} />;
        })}
        {pos.map((p, i) => {
          const a = (t - (1.5 + i * 0.32)) / 0.55;
          if (a < 0 || a >= 1) return null;
          const e = ease(a);
          return <circle key={i} cx={p.x + (ctr.x - p.x) * e} cy={p.y + (ctr.y - p.y) * e} r={0.8 * u} fill={theme.accent} stroke="#FFFFFF" strokeWidth={0.25 * u} />;
        })}
      </svg>
      {s.nodes.map((nd, i) => {
        const p = spring({frame: frame - (0.7 + i * 0.08) * fps, fps, config: {damping: 14, stiffness: 120}});
        const lit = t >= 1.5 + i * 0.32 && t < arrive(i) + 0.3;
        return (
          <div key={i} style={{position: 'absolute', left: pos[i].x - 12 * u, top: pos[i].y - node / 2, width: 24 * u, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: p, transform: `scale(${0.7 + 0.3 * p})`}}>
            <div style={{width: node, height: node, borderRadius: '50%', background: lit ? theme.accent : c.card, border: `${0.35 * u}px solid ${theme.accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 ${1.2 * u}px ${3 * u}px rgba(43,40,51,0.12)`}}>
              <Icon name={nd.icon} size={4.2 * u} color={lit ? '#FFFFFF' : theme.accent} />
            </div>
            <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.1 * u, color: c.ink, marginTop: 1 * u, whiteSpace: 'nowrap'}}>{nd.label}</div>
            {nd.value ? <div style={{fontFamily: theme.font, fontSize: 1.6 * u, color: c.muted, whiteSpace: 'nowrap'}}>{nd.value}</div> : null}
          </div>
        );
      })}
      {/* customer card */}
      <div style={{position: 'absolute', left: ctr.x - 13 * u, top: ctr.y - 11 * u, width: 26 * u, height: 22 * u, borderRadius: 2.4 * u, background: c.card, border: `1px solid ${c.line}`, boxShadow: `0 ${2 * u}px ${6 * u}px rgba(43,40,51,${0.12 + 0.1 * pulse})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', opacity: cardIn, transform: `scale(${0.8 + 0.2 * cardIn + 0.03 * pulse})`}}>
        <div style={{position: 'relative', width: 2 * ringR + 0.6 * u, height: 2 * ringR + 0.6 * u, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          <svg width={2 * ringR + 0.6 * u} height={2 * ringR + 0.6 * u} style={{position: 'absolute', inset: 0, transform: 'rotate(-90deg)'}}>
            <circle cx={ringR + 0.3 * u} cy={ringR + 0.3 * u} r={ringR} fill="none" stroke={c.line} strokeWidth={0.5 * u} />
            <circle cx={ringR + 0.3 * u} cy={ringR + 0.3 * u} r={ringR} fill="none" stroke={theme.accent} strokeWidth={0.5 * u} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - ringP)} />
          </svg>
          <div style={{width: av, height: av, borderRadius: '50%', background: brandGradient(theme, 135), color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: theme.headingFont, fontWeight: 700, fontSize: 3.4 * u}}>{initials}</div>
        </div>
        <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.4 * u, color: c.ink, marginTop: 1.2 * u}}>{s.name}</div>
        {s.sub ? <div style={{fontFamily: theme.font, fontSize: 1.5 * u, color: c.muted, marginTop: 0.3 * u}}>{s.sub}</div> : null}
        <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 1.5 * u, color: theme.accent, marginTop: 0.8 * u}}>{filled} / {n}</div>
      </div>
    </AbsoluteFill>
  );
};

// ---- OcLifecycle ----------------------------------------------------------------------------------

export const OcLifecycle: React.FC<{s: OcLifecycleScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const n = s.steps.length;
  const x0 = 12 * u;
  const x1 = width - 12 * u;
  const y = height * 0.58;
  const gap = (x1 - x0) / Math.max(1, n - 1);
  const stepAt = (i: number) => 0.9 + i * 0.62;
  // one step: interpolate() needs two input points
  const prog = n < 2 ? (t >= stepAt(0) ? 1 : 0) : interpolate(t, s.steps.map((_, i) => stepAt(i)), s.steps.map((_, i) => i / (n - 1)), {...clamp, easing: ease});
  const lineIn = interpolate(t, [0.3, 0.9], [0, 1], {...clamp, easing: ease});
  const done = t >= stepAt(n - 1);
  const slaP = interpolate(t, [stepAt(0), stepAt(Math.max(1, n - 1))], [0, 0.72], clamp);
  const slaR = 6.4 * u;
  const circ = 2 * Math.PI * slaR;
  const slaCol = done ? GREEN : theme.accent;
  const doneP = spring({frame: frame - stepAt(n - 1) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.4 * fps)});
  const chipX = x0 + (x1 - x0) * prog;
  const stars = Math.max(0, Math.min(5, s.rating ?? 5));
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      <div style={{position: 'absolute', left: 8 * u, top: 9 * u, width: width * 0.6}}>
        <Head s={s} tone={tone} />
      </div>
      {s.sla ? (
        <div style={{position: 'absolute', right: 12 * u, top: 10 * u, display: 'flex', alignItems: 'center', gap: 2 * u, opacity: lineIn}}>
          <div style={{position: 'relative', width: 2 * slaR + u, height: 2 * slaR + u}}>
            <svg width={2 * slaR + u} height={2 * slaR + u} style={{transform: 'rotate(-90deg)'}}>
              <circle cx={slaR + 0.5 * u} cy={slaR + 0.5 * u} r={slaR} fill="none" stroke={c.line} strokeWidth={0.9 * u} />
              <circle cx={slaR + 0.5 * u} cy={slaR + 0.5 * u} r={slaR} fill="none" stroke={slaCol} strokeWidth={0.9 * u} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - slaP)} />
            </svg>
            <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              {done ? <div style={{transform: `scale(${doneP})`}}><Icon name="check" size={5 * u} color={GREEN} stroke={2.6} /></div> : <Icon name="clock" size={4.4 * u} color={theme.accent} />}
            </div>
          </div>
          <div>
            <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.8 * u, color: c.ink}}>{s.sla.label}</div>
            <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 1.8 * u, color: GREEN, opacity: doneP}}>{s.sla.done}</div>
          </div>
        </div>
      ) : null}
      {/* track */}
      <div style={{position: 'absolute', left: x0, top: y - 0.4 * u, width: (x1 - x0) * lineIn, height: 0.8 * u, borderRadius: u, background: c.line}} />
      <div style={{position: 'absolute', left: x0, top: y - 0.4 * u, width: (x1 - x0) * prog, height: 0.8 * u, borderRadius: u, background: brandGradient(theme)}} />
      {s.steps.map((st, i) => {
        const x = x0 + i * gap;
        const on = spring({frame: frame - stepAt(i) * fps, fps, config: {damping: 13, stiffness: 140}});
        const appear = interpolate(t, [0.4 + i * 0.08, 0.7 + i * 0.08], [0, 1], clamp);
        const last = i === n - 1;
        const col = last && done ? GREEN : theme.accent;
        return (
          <div key={i} style={{position: 'absolute', left: x - 12 * u, top: y - 3.2 * u, width: 24 * u, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: appear}}>
            <div style={{width: 6.4 * u, height: 6.4 * u, borderRadius: '50%', background: on > 0.02 ? col : c.card, border: `${0.45 * u}px solid ${on > 0.02 ? col : c.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${0.85 + 0.15 * on})`, boxShadow: `0 ${u}px ${2.5 * u}px rgba(43,40,51,0.12)`}}>
              {on > 0.02 ? <div style={{transform: `scale(${on})`}}><Icon name="check" size={3.4 * u} color="#FFFFFF" stroke={2.6} /></div> : <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.2 * u, color: c.muted}}>{i + 1}</div>}
            </div>
            <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.3 * u, color: on > 0.02 ? c.ink : c.muted, marginTop: 1.6 * u, whiteSpace: 'nowrap'}}>{st}</div>
            {last && stars ? (
              <div style={{display: 'flex', gap: 0.4 * u, marginTop: 0.8 * u}}>
                {Array.from({length: 5}, (_, k) => {
                  const sp = spring({frame: frame - (stepAt(i) + 0.15 + k * 0.08) * fps, fps, config: {damping: 12, stiffness: 160}});
                  return <div key={k} style={{transform: `scale(${0.6 + 0.4 * sp})`}}><svg width={2.6 * u} height={2.6 * u} viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" fill={k < stars && sp > 0.05 ? '#FF9F43' : c.line} /></svg></div>;
                })}
              </div>
            ) : null}
          </div>
        );
      })}
      {s.ticket ? (
        <div style={{position: 'absolute', left: chipX - 9 * u, top: y - 11.5 * u, width: 18 * u, display: 'flex', justifyContent: 'center', opacity: lineIn}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 0.8 * u, padding: `${0.8 * u}px ${1.4 * u}px`, borderRadius: 1.4 * u, background: c.card, border: `1px solid ${c.line}`, boxShadow: `0 ${u}px ${3 * u}px rgba(43,40,51,0.14)`}}>
            <Icon name="ticket" size={2.4 * u} color={theme.accent} />
            <span style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 1.9 * u, color: c.ink}}>{s.ticket}</span>
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ---- OcHandoff ------------------------------------------------------------------------------------

export const OcHandoff: React.FC<{s: OcHandoffScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const tone: Tone = s.tone ?? 'light';
  const c = colors(theme, tone);
  const y = height * 0.62;
  const bubble = {x: 8 * u, w: 38 * u};
  const ai = {x: width * 0.43, r: 6.5 * u};
  const rulesX = width * 0.6;
  const ruleW = 33 * u;
  const ruleH = 7.4 * u;
  const ruleGap = 1.8 * u;
  const rules = s.rules;
  const rTop = y - (rules.length * ruleH + (rules.length - 1) * ruleGap) / 2;
  const ruleY = (i: number) => rTop + i * (ruleH + ruleGap) + ruleH / 2;
  const hit = Math.max(0, rules.findIndex((r) => r.hit));
  const op = {x: width - 8 * u - 15 * u, w: 30 * u};
  const bubbleIn = spring({frame: frame - 0.5 * fps, fps, config: {damping: 15, stiffness: 120}});
  const aiIn = spring({frame: frame - 0.7 * fps, fps, config: {damping: 14, stiffness: 120}});
  const tA = 1.3; // message leaves the bubble
  const tB = tA + 0.6; // reaches the AI
  const tC = tB + 0.5 + rules.length * 0.25; // rules checked
  const tD = tC + 0.7; // reaches the operator
  const leg = (a: number, b: number) => interpolate(t, [a, b], [0, 1], {...clamp, easing: ease});
  const p1 = leg(tA, tB);
  const p2 = leg(tB + 0.1, tC - 0.2);
  const p3 = leg(tC, tD);
  const opIn = spring({frame: frame - (tC - 0.2) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.4 * fps)});
  const doneIn = spring({frame: frame - tD * fps, fps, config: {damping: 13, stiffness: 140}});
  const aiPulse = interpolate(t, [tB, tB + 0.25, tB + 0.6], [0, 1, 0], clamp);
  const a0 = {x: bubble.x + bubble.w, y};
  const a1 = {x: ai.x - ai.r, y};
  const b0 = {x: ai.x + ai.r, y};
  const b1 = {x: rulesX - ruleW / 2, y: ruleY(hit)};
  const c0 = {x: rulesX + ruleW / 2, y: ruleY(hit)};
  const c1 = {x: op.x - op.w / 2, y};
  const segs: [Pt, Pt, Pt, Pt][] = [sCurve(a0, a1), sCurve(b0, b1), sCurve(c0, c1)];
  const dot = (() => {
    if (t < tA || t >= tD + 0.1) return null;
    if (p1 < 1) return bez(...segs[0], p1);
    if (p2 < 1) return bez(...segs[1], p2);
    return bez(...segs[2], Math.min(1, p3));
  })();
  return (
    <AbsoluteFill>
      <OcBackdrop tone={tone} />
      <div style={{position: 'absolute', left: 8 * u, top: 9 * u, width: width * 0.72}}>
        <Head s={s} tone={tone} />
      </div>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {segs.map((sg, i) => (
          <path key={i} d={pathD(sg)} pathLength={1} fill="none" stroke={theme.accent} strokeOpacity={0.35} strokeWidth={0.35 * u} strokeDasharray={1} strokeDashoffset={1 - [p1, p2, p3][i]} />
        ))}
        {rules.map((_, i) => (i === hit ? null : <path key={`g${i}`} d={pathD(sCurve(b0, {x: rulesX - ruleW / 2, y: ruleY(i)}))} fill="none" stroke={c.line} strokeWidth={0.25 * u} strokeDasharray={`${0.5 * u} ${0.6 * u}`} opacity={aiIn} />))}
        {dot ? <circle cx={dot.x} cy={dot.y} r={0.9 * u} fill={theme.accent} stroke="#FFFFFF" strokeWidth={0.3 * u} /> : null}
      </svg>
      {/* customer bubble */}
      <div style={{position: 'absolute', left: bubble.x, top: y - 5 * u, width: bubble.w, display: 'flex', alignItems: 'flex-end', gap: 1.2 * u, opacity: bubbleIn, transform: `translateY(${(1 - bubbleIn) * 2 * u}px)`}}>
        <div style={{width: 5.4 * u, height: 5.4 * u, borderRadius: '50%', background: '#25D366', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}><Icon name="user" size={3 * u} color="#FFFFFF" /></div>
        <div style={{display: 'flex', flexDirection: 'column'}}>
          {s.customer ? <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 1.5 * u, color: c.muted, marginBottom: 0.5 * u}}>{s.customer}</div> : null}
          <div style={{padding: `${1.3 * u}px ${1.8 * u}px`, borderRadius: `${2 * u}px ${2 * u}px ${2 * u}px ${0.4 * u}px`, background: c.card, border: `1px solid ${c.line}`, boxShadow: `0 ${u}px ${3 * u}px rgba(43,40,51,0.10)`, fontFamily: theme.font, fontSize: 2.5 * u, color: c.ink}}>{s.message}</div>
        </div>
      </div>
      {/* AI */}
      <div style={{position: 'absolute', left: ai.x - ai.r, top: y - ai.r, width: 2 * ai.r, height: 2 * ai.r, borderRadius: '50%', background: theme.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: aiIn, transform: `scale(${0.7 + 0.3 * aiIn + 0.08 * aiPulse})`, boxShadow: `0 0 0 ${(0.6 + 1.6 * aiPulse) * u}px ${theme.accent}26`}}>
        <Icon name="bot" size={6 * u} color="#FFFFFF" />
      </div>
      {s.aiLabel ? <div style={{position: 'absolute', left: ai.x - 12 * u, width: 24 * u, top: y + ai.r + 1.4 * u, textAlign: 'center', fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.2 * u, color: c.ink, opacity: aiIn}}>{s.aiLabel}</div> : null}
      {/* rules */}
      {rules.map((r, i) => {
        const appear = spring({frame: frame - (0.85 + i * 0.1) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.4 * fps)});
        const check = t >= tB + 0.3 + i * 0.25;
        const fire = i === hit && check;
        const col = fire ? theme.accent : c.line;
        return (
          <div key={i} style={{position: 'absolute', left: rulesX - ruleW / 2, top: ruleY(i) - ruleH / 2, width: ruleW, height: ruleH, borderRadius: 1.6 * u, background: fire ? `${theme.accent}12` : c.card, border: `${fire ? 0.3 * u : 1}px solid ${col}`, display: 'flex', alignItems: 'center', gap: 1.4 * u, padding: `0 ${1.6 * u}px`, boxSizing: 'border-box', opacity: appear * (check && !fire ? 0.55 : 1), transform: `translateX(${(1 - appear) * 2 * u}px) scale(${fire ? 1.03 : 1})`}}>
            <Icon name={r.icon ?? 'text'} size={3 * u} color={fire ? theme.accent : c.muted} />
            <div style={{flex: 1, minWidth: 0}}>
              <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2 * u, color: c.ink, whiteSpace: 'nowrap'}}>{r.label}</div>
              {r.detail ? <div style={{fontFamily: theme.font, fontSize: 1.5 * u, color: c.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{r.detail}</div> : null}
            </div>
            {fire ? <Icon name="check" size={3 * u} color={theme.accent} stroke={2.8} /> : null}
          </div>
        );
      })}
      {/* operator */}
      <div style={{position: 'absolute', left: op.x - op.w / 2, top: y - 7 * u, width: op.w, borderRadius: 2 * u, background: c.card, border: `1px solid ${c.line}`, padding: `${1.8 * u}px ${2 * u}px`, boxSizing: 'border-box', opacity: opIn, transform: `scale(${0.9 + 0.1 * opIn})`, boxShadow: `0 ${1.6 * u}px ${4 * u}px rgba(43,40,51,0.12), 0 0 0 ${0.5 * u * doneIn}px ${theme.accent2 ?? theme.accent}44`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.6 * u}}>
          <div style={{width: 6.4 * u, height: 6.4 * u, borderRadius: 1.6 * u, background: theme.accent2 ?? theme.accent, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><Icon name="headset" size={3.8 * u} color="#FFFFFF" /></div>
          <div>
            <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: 2.4 * u, color: c.ink}}>{s.operator.label}</div>
            {s.operator.sub ? <div style={{fontFamily: theme.font, fontSize: 1.6 * u, color: c.muted}}>{s.operator.sub}</div> : null}
          </div>
        </div>
        {s.operator.status ? (
          <div style={{display: 'inline-flex', alignItems: 'center', gap: 0.6 * u, marginTop: 1.4 * u, padding: `${0.5 * u}px ${1.2 * u}px`, borderRadius: 2 * u, background: `${GREEN}1f`, color: GREEN, fontFamily: theme.font, fontWeight: 700, fontSize: 1.6 * u, opacity: doneIn, transform: `scale(${0.8 + 0.2 * doneIn})`}}>
            <Icon name="check" size={1.8 * u} color={GREEN} stroke={3} />{s.operator.status}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
