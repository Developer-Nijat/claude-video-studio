// Call track diagrams: what goes into one recording (CtSources), what each hold setting keeps (CtHold) and
// what happens while the server is away (CtOutage). Same tracks and colours as the strip in CallTrack.tsx.
import React, {useContext} from 'react';
import {AbsoluteFill, interpolate, interpolateColors, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {CtHoldScene, CtKeep, CtOutageScene, CtSourcesScene, CtTrack} from '../types';
import {Backdrop, Box, Headline, Lanes, MiniPage, SENT, Segment, StatusBadge, Strip, clamp, ease, holdColor, keeps, loudness, tint, useIn, useLayout} from './CallTrack';

type Pt = {x: number; y: number};
/** Cubic with flat ends; `vertical` leaves downwards. */
const link = (a: Pt, b: Pt, vertical: boolean): {d: string; at: (p: number) => Pt} => {
  const c1 = vertical ? {x: a.x, y: (a.y + b.y) / 2} : {x: (a.x + b.x) / 2, y: a.y};
  const c2 = vertical ? {x: b.x, y: (a.y + b.y) / 2} : {x: (a.x + b.x) / 2, y: b.y};
  const at = (p: number): Pt => {
    const q = 1 - p;
    const f = (k: 'x' | 'y'): number => q ** 3 * a[k] + 3 * q * q * p * c1[k] + 3 * q * p * p * c2[k] + p ** 3 * b[k];
    return {x: f('x'), y: f('y')};
  };
  return {d: `M${a.x} ${a.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`, at};
};

const MicGlyph: React.FC<{size: number; color: string}> = ({size, color}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
);
const SpeakerGlyph: React.FC<{size: number; color: string}> = ({size, color}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></svg>
);

/** One source: a small live screen or an audio input with its level. */
const SourceNode: React.FC<{tr: CtTrack; box: Box; index: number; fs: number}> = ({tr, box, index, fs}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = frame / fps;
  const visH = box.h - fs * 1.7;
  const bars = 22;
  return (
    <div style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, fontFamily: theme.font}}>
      <div style={{position: 'relative', height: visH, boxShadow: `0 0 0 1px ${tint(theme.text, 0.25)}`, background: '#1D1D1D', overflow: 'hidden'}}>
        {tr.kind === 'screen' ? (
          <MiniPage w={box.w} h={visH} light={index % 2 === 0} cursor={index === 0 ? {x: 0.5 + 0.24 * Math.sin(t * 1.3), y: 0.52 + 0.22 * Math.sin(t * 1.9 + 1)} : undefined} />
        ) : (
          <div style={{display: 'flex', alignItems: 'center', height: '100%', gap: visH * 0.12, padding: `0 ${visH * 0.18}px`}}>
            {tr.kind === 'mic' ? <MicGlyph size={visH * 0.46} color={theme.text} /> : <SpeakerGlyph size={visH * 0.46} color={theme.text} />}
            <div style={{flex: 1, display: 'flex', alignItems: 'center', height: '100%', gap: 2}}>
              {Array.from({length: bars}, (_, i) => {
                const v = loudness(tr.kind, t + i * 0.12) * (0.35 + 0.65 * Math.abs(Math.sin(i * 2.3 + t * 3)));
                return <div key={i} style={{flex: 1, height: `${Math.max(4, v * 78)}%`, background: theme.text}} />;
              })}
            </div>
          </div>
        )}
      </div>
      <div style={{marginTop: fs * 0.35, fontSize: fs, color: tint(theme.text, 0.85), whiteSpace: 'nowrap'}}>{tr.label}</div>
    </div>
  );
};

/** Screens, microphone and system sound flow into one recording. */
export const CtSources: React.FC<{s: CtSourcesScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const l = useLayout(!!s.strip);
  const {u, portrait, stage} = l;
  const n = s.sources.length;
  const fs = (portrait ? 3 : 1.9) * u;
  const t = frame / fps;
  const gap = 2 * u;
  // landscape: two columns of sources on the left; portrait: two columns on top
  const cols = 2;
  const rows = Math.ceil(n / cols);
  const srcW = portrait ? stage.w : stage.w * 0.47;
  const srcH = portrait ? stage.h * 0.56 : stage.h;
  const cw = (srcW - gap) / cols;
  const ch = (srcH - gap * (rows - 1)) / rows;
  const node = (i: number): Box => ({x: stage.x + (i % cols) * (cw + gap), y: stage.y + Math.floor(i / cols) * (ch + gap), w: cw, h: ch});
  const card: Box = portrait
    ? {x: stage.x, y: stage.y + stage.h * 0.68, w: stage.w, h: stage.h * 0.32}
    : {x: stage.x + stage.w * 0.61, y: stage.y + stage.h * 0.12, w: stage.w * 0.39, h: stage.h * 0.76};
  const inlet: Pt = portrait ? {x: card.x + card.w / 2, y: card.y} : {x: card.x, y: card.y + card.h / 2};
  const cardIn = useIn(1.3, 0.6);
  const pad = 2 * u;
  const laneGap = 0.6 * u;
  const head = fs * 1.5 + (s.result.sub ? fs * 1.35 : 0) + 1.4 * u;
  const laneH = (card.h - 2 * pad - head - laneGap * (n - 1)) / n;
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: l.title.x, top: l.title.y, width: l.title.w}}><Headline text={s.title} emphasis={s.emphasis} size={l.title.size} /></div>
      <svg width={l.width} height={l.height} style={{position: 'absolute', inset: 0}}>
        {s.sources.map((_, i) => {
          const b = node(i);
          const from: Pt = portrait ? {x: b.x + b.w / 2, y: stage.y + srcH + 0.5 * u} : {x: stage.x + srcW + 1.2 * u, y: b.y + (b.h - fs * 1.7) / 2 + (i % cols === 0 ? -1.8 : 1.8) * u};
          const path = link(from, inlet, portrait);
          const p = interpolate(t, [0.8 + i * 0.12, 1.5 + i * 0.12], [0, 1], {...clamp, easing: ease});
          return (
            <g key={i}>
              <path d={path.d} fill="none" stroke={tint(theme.text, 0.4)} strokeWidth={Math.max(1.5, 0.2 * u)} pathLength={1} strokeDasharray={`${p} 1`} />
              {t > 1.6 ? [0, 0.5].map((o) => {
                const pt = path.at((t * 0.75 + o + i * 0.17) % 1);
                return <rect key={o} x={pt.x - 0.55 * u} y={pt.y - 0.55 * u} width={1.1 * u} height={1.1 * u} fill={theme.accent} />;
              }) : null}
            </g>
          );
        })}
      </svg>
      {s.sources.map((tr, i) => {
        const p = interpolate(t, [0.25 + i * 0.13, 0.65 + i * 0.13], [0, 1], {...clamp, easing: ease});
        return <div key={i} style={{opacity: p, transform: `translateY(${(1 - p) * 2 * u}px)`}}><SourceNode tr={tr} box={node(i)} index={i} fs={fs} /></div>;
      })}
      <div style={{position: 'absolute', left: card.x, top: card.y, width: card.w, height: card.h, padding: pad, background: '#1D1D1D', boxShadow: `0 0 0 1px ${tint(theme.text, 0.3)}`, opacity: cardIn, fontFamily: theme.font}}>
        <div style={{height: head}}>
          <div style={{fontSize: fs * 1.2, lineHeight: 1.25, fontWeight: 650, color: theme.text}}>{s.result.label}</div>
          {s.result.sub ? <div style={{fontSize: fs * 0.95, lineHeight: 1.35, color: theme.muted}}>{s.result.sub}</div> : null}
        </div>
        <Lanes width={card.w - 2 * pad} laneH={laneH} gap={laneGap} tracks={s.sources} segments={[{from: 0, to: 999, screen: true, audio: true}]} t0={0} span={Math.max(8, s.duration * 1.25)} now={Math.max(0, t - 1.7) * 1.25} />
      </div>
      {s.note ? <div style={{position: 'absolute', left: stage.x, top: stage.y + stage.h + 1 * u, fontFamily: theme.font, fontSize: fs * 0.9, color: theme.muted}}>{s.note}</div> : null}
      {s.strip ? <Strip s={s.strip} box={l.strip} /> : null}
    </AbsoluteFill>
  );
};

const Toggle: React.FC<{on: number; label: string; fs: number}> = ({on, label, fs}) => {
  const theme = useContext(ThemeContext);
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: fs * 0.7, fontFamily: theme.font, fontSize: fs, color: interpolateColors(on, [0, 1], [theme.muted, theme.text])}}>
      <div style={{position: 'relative', width: fs * 2.3, height: fs * 1.25, borderRadius: fs, background: interpolateColors(on, [0, 1], ['#3A3A3A', '#EBEBEB'])}}>
        <div style={{position: 'absolute', top: fs * 0.16, left: fs * (0.16 + 1.05 * on), width: fs * 0.93, height: fs * 0.93, borderRadius: '50%', background: interpolateColors(on, [0, 1], ['#8A8A8A', '#141414'])}} />
      </div>
      {label}
    </div>
  );
};

const HOLD = {from: 8, to: 17, wall0: 3.5, wall1: 25, span: 27};

/** Recorded material of a call with a hold at HOLD.from..HOLD.to (wall clock), on the media clock. */
const holdSegments = (keep: CtKeep): Segment[] => (keep === 'none'
  ? [{from: 0, to: HOLD.from, screen: true, audio: true}, {from: HOLD.from, to: 999, screen: true, audio: true}]
  : [
      {from: 0, to: HOLD.from, screen: true, audio: true},
      {from: HOLD.from, to: HOLD.to, ...keeps(keep), hold: true},
      {from: HOLD.to, to: 999, screen: true, audio: true},
    ]);

/** The same call with a hold, replayed once per setting: the tracks show what each one keeps. */
export const CtHold: React.FC<{s: CtHoldScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const l = useLayout(false);
  const {u, portrait, stage} = l;
  const intro = 0.7;
  const n = s.modes.length;
  const each = (s.duration - intro - 0.3) / n;
  const t = frame / fps - intro;
  const mi = Math.min(n - 1, Math.max(0, Math.floor(t / each)));
  const mode = s.modes[mi];
  const prev = s.modes[Math.max(0, mi - 1)];
  const local = Math.max(0, t - mi * each);
  const wall = interpolate(local, [0, each * 0.92], [HOLD.wall0, HOLD.wall1], clamp);
  const holding = wall >= HOLD.from && wall < HOLD.to;
  const cut = mode.keep === 'none';
  const media = cut ? Math.min(wall, HOLD.from) + Math.max(0, wall - HOLD.to) : wall;
  const flip = interpolate(local, [0, 0.3], [0, 1], {...clamp, easing: ease});
  const on = (k: 'screen' | 'audio'): number => {
    const a = Number(keeps(prev.keep)[k]);
    return a + (Number(keeps(mode.keep)[k]) - a) * flip;
  };
  const enter = useIn(0.15, 0.6);
  const fs = (portrait ? 3.4 : 2.3) * u;
  const listW = portrait ? stage.w : 48 * u;
  const area: Box = portrait ? {x: stage.x, y: stage.y + 3 * u, w: stage.w - 10 * u, h: 58 * u} : {x: stage.x + listW + 5 * u, y: stage.y + 2 * u, w: stage.w - listW - 5 * u, h: stage.h - 4 * u};
  const labelW = (portrait ? 20 : 15) * u;
  const lw = area.w - labelW;
  const px = lw / HOLD.span;
  const gap = 1 * u;
  const topBar = 7 * u;
  const laneH = (area.h - topBar - gap * (s.tracks.length - 1)) / s.tracks.length;
  const zoneTo = cut ? HOLD.from : Math.min(wall, HOLD.to);
  const badgeText = holding && mode.badge ? mode.badge : 'Recording';
  const lanesH = s.tracks.length * (laneH + gap) - gap;
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: l.title.x, top: l.title.y, width: l.title.w}}><Headline text={s.title} emphasis={s.emphasis} size={l.title.size} /></div>
      <div style={{position: 'absolute', left: area.x, top: area.y, width: area.w, height: area.h, opacity: enter}}>
        <div style={{position: 'absolute', left: 0, top: 0}}><StatusBadge text={badgeText} hold={holding && !!mode.badge} size={(portrait ? 2.7 : 1.95) * u} /></div>
        {s.tracks.map((tr, i) => (
          <div key={i} style={{position: 'absolute', left: 0, top: topBar + i * (laneH + gap), height: laneH, display: 'flex', alignItems: 'center', fontFamily: theme.font, fontSize: (portrait ? 2.7 : 1.9) * u, color: tint(theme.text, 0.75)}}>{tr.label}</div>
        ))}
        {!cut && wall > HOLD.from ? (
          <div style={{position: 'absolute', left: labelW + HOLD.from * px, top: topBar - 3.4 * u, width: (zoneTo - HOLD.from) * px, height: lanesH + 3.4 * u, background: tint(holdColor(theme), 0.1), borderTop: `${0.35 * u}px solid ${holdColor(theme)}`}} />
        ) : null}
        <div style={{position: 'absolute', left: labelW, top: topBar}}>
          <Lanes width={lw} laneH={laneH} gap={gap} tracks={s.tracks} segments={holdSegments(mode.keep)} t0={0} span={HOLD.span} now={media} />
        </div>
        {cut && wall >= HOLD.from ? <div style={{position: 'absolute', left: labelW + HOLD.from * px - 0.2 * u, top: topBar - 3.4 * u, width: 0.4 * u, height: lanesH + 3.4 * u, background: holdColor(theme)}} /> : null}
        {s.holdLabel && wall >= HOLD.from ? (
          <div style={{position: 'absolute', left: labelW + HOLD.from * px + 1 * u, top: topBar - 3 * u, fontFamily: theme.font, fontWeight: 600, fontSize: (portrait ? 2.5 : 1.75) * u, lineHeight: 1.3, color: holdColor(theme), whiteSpace: 'nowrap'}}>{s.holdLabel}</div>
        ) : null}
        <div style={{position: 'absolute', left: labelW + media * px, top: topBar - 1.2 * u, width: Math.max(2, 0.3 * u), height: lanesH + 2.4 * u, background: holding ? holdColor(theme) : theme.accent}} />
      </div>
      {portrait ? (
        <div style={{position: 'absolute', left: stage.x, top: area.y + area.h + 5 * u, width: stage.w, opacity: enter}}>
          <div style={{fontFamily: theme.headingFont, fontWeight: 650, fontSize: 7.6 * u, lineHeight: 1.1, color: theme.text, opacity: flip}}>{mode.label}</div>
          <div style={{display: 'flex', gap: 7 * u, marginTop: 3.6 * u}}>
            <Toggle on={on('screen')} label={s.switches[0]} fs={fs * 1.1} />
            <Toggle on={on('audio')} label={s.switches[1]} fs={fs * 1.1} />
          </div>
        </div>
      ) : (
        <div style={{position: 'absolute', left: stage.x, top: stage.y + 2 * u, width: listW, opacity: enter}}>
          <div style={{display: 'flex', flexDirection: 'column', gap: 1.8 * u, paddingBottom: 3.4 * u}}>
            <Toggle on={on('screen')} label={s.switches[0]} fs={fs * 1.12} />
            <Toggle on={on('audio')} label={s.switches[1]} fs={fs * 1.12} />
          </div>
          {s.modes.map((m, i) => {
            const active = i === mi;
            return (
              <div key={i} style={{position: 'relative', padding: `${1.7 * u}px 0 ${1.7 * u}px ${2.2 * u}px`, borderTop: `1px solid ${tint(theme.text, 0.14)}`, fontFamily: theme.font, opacity: active ? 1 : 0.42}}>
                {active ? <div style={{position: 'absolute', left: 0, top: 0, width: 0.5 * u, height: `${interpolate(local, [0, each], [0, 100], clamp)}%`, background: theme.text}} /> : null}
                <div style={{fontSize: fs * 1.24, fontWeight: 650, color: theme.text}}>{m.label}</div>
                {m.sub ? <div style={{marginTop: 0.4 * u, fontSize: fs * 0.86, lineHeight: 1.3, color: theme.muted}}>{m.sub}</div> : null}
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};

/** Server goes away: recording goes on, files wait on the computer; it returns and they leave one by one. */
export const CtOutage: React.FC<{s: CtOutageScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const l = useLayout(!!s.strip);
  const {u, portrait, stage} = l;
  const t = frame / fps;
  const off = s.offAt ?? s.duration * 0.25;
  const back = s.backAt ?? s.duration * 0.65;
  const down = t >= off && t < back;
  const L = s.labels ?? {};
  const files = 3;
  const born = (i: number): number => off + 0.5 + (i * (back - off - 1)) / files;
  const leave = (i: number): number => back + 0.6 + i * 0.45;
  const fs = (portrait ? 3.1 : 2.2) * u;
  const nodeW = (portrait ? 36 : 53) * u;
  const nodeH = (portrait ? 26 : 32) * u;
  const y = stage.y + (portrait ? 2 : 1) * u;
  const inset = (portrait ? 1 : 12) * u;
  const pc: Box = {x: stage.x + inset, y, w: nodeW, h: nodeH};
  const srvW = (portrait ? 26 : 34) * u;
  const srv: Box = {x: stage.x + stage.w - srvW - (portrait ? 11 * u : inset), y, w: srvW, h: nodeH};
  const a: Pt = {x: pc.x + pc.w + 1.5 * u, y: y + nodeH / 2};
  const b: Pt = {x: srv.x - 1.5 * u, y: a.y};
  const mid = (a.x + b.x) / 2;
  const broken = interpolate(t, [off, off + 0.25, back, back + 0.3], [0, 1, 1, 0], {...clamp, easing: ease});
  const gapX = broken * Math.min(9 * u, (b.x - a.x) * 0.3);
  const arrived = Array.from({length: files}, (_, i) => t >= leave(i) + 0.8).filter(Boolean).length;
  const chipW = (portrait ? 11.5 : 13) * u;
  const chipH = (portrait ? 6.4 : 6) * u;
  const chipY = y + nodeH + (portrait ? 9 : 6.4) * u;
  const swap = interpolate(t, [back - 0.05, back + 0.2], [0, 1], clamp);
  const lineCol = tint(theme.text, down ? 0.35 : 0.6);
  const caption = (text: string | undefined, box: Box, color: string, dot?: string): React.ReactNode => (text ? (
    <div style={{position: 'absolute', left: box.x, top: box.y + box.h + 1.1 * u, width: 'max-content', display: 'flex', alignItems: 'center', gap: 0.9 * u, fontFamily: theme.font, fontSize: fs, color, whiteSpace: 'nowrap'}}>
      {dot ? <span style={{width: fs * 0.6, height: fs * 0.6, borderRadius: '50%', background: dot}} /> : null}{text}
    </div>
  ) : null);
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: l.title.x, top: l.title.y, width: l.title.w}}>
        <div style={{opacity: 1 - swap}}><Headline text={s.title} emphasis={s.emphasis} size={l.title.size} /></div>
        <div style={{position: 'absolute', left: 0, top: 0, right: 0}}><Headline text={s.title2} emphasis={s.emphasis} size={l.title.size} delay={back + 0.15} /></div>
      </div>
      {/* computer */}
      <div style={{position: 'absolute', left: pc.x, top: pc.y, width: pc.w, height: pc.h, boxShadow: `0 0 0 ${0.35 * u}px ${tint(theme.text, 0.55)}`, overflow: 'hidden'}}>
        <MiniPage w={pc.w} h={pc.h} light cursor={{x: 0.5 + 0.22 * Math.sin(t * 1.4), y: 0.55 + 0.2 * Math.sin(t * 2.1)}} />
        <div style={{position: 'absolute', left: 0, top: 0}}><StatusBadge text="Recording" size={(portrait ? 2.4 : 1.7) * u} /></div>
      </div>
      {caption(L.recording ?? s.pc, pc, theme.text, theme.accent)}
      {/* server */}
      <div style={{position: 'absolute', left: srv.x, top: srv.y, width: srv.w, height: srv.h, display: 'flex', flexDirection: 'column', gap: 1.2 * u}}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{flex: 1, display: 'flex', alignItems: 'center', padding: `0 ${1.8 * u}px`, gap: 1 * u, background: arrived > i ? tint(SENT, 0.28) : '#2A2A2A', boxShadow: `0 0 0 1px ${arrived > i ? SENT : tint(theme.text, down ? 0.14 : 0.3)}`}}>
            <span style={{width: 1.3 * u, height: 1.3 * u, borderRadius: '50%', background: down ? '#4A4A4A' : SENT}} />
            <span style={{flex: 1, height: 0.5 * u, background: tint(theme.text, down ? 0.1 : 0.3)}} />
          </div>
        ))}
      </div>
      {caption(down ? L.offline ?? s.server : arrived === files && L.sent ? L.sent : L.online ?? s.server, srv, down ? theme.muted : t > back ? SENT : theme.text)}
      <svg width={l.width} height={l.height} style={{position: 'absolute', inset: 0}}>
        <line x1={a.x} y1={a.y} x2={mid - gapX / 2} y2={a.y} stroke={lineCol} strokeWidth={0.35 * u} />
        <line x1={mid + gapX / 2} y1={a.y} x2={b.x} y2={a.y} stroke={lineCol} strokeWidth={0.35 * u} />
        {broken > 0.5 ? [mid - gapX / 2, mid + gapX / 2].map((x) => <line key={x} x1={x} x2={x} y1={a.y - 1.6 * u} y2={a.y + 1.6 * u} stroke={theme.text} strokeWidth={0.35 * u} />) : null}
        {!down && t < off ? [0, 0.33, 0.66].map((o) => {
          const p = (t * 0.6 + o) % 1;
          return <rect key={o} x={a.x + (b.x - a.x) * p - 0.6 * u} y={a.y - 0.6 * u} width={1.2 * u} height={1.2 * u} fill={theme.text} />;
        }) : null}
      </svg>
      {/* finished recordings waiting on the computer, then leaving */}
      {t > off + 0.4 ? <div style={{position: 'absolute', left: pc.x, top: chipY + chipH + 1.1 * u, fontFamily: theme.font, fontSize: fs * 0.9, color: theme.muted, opacity: interpolate(t, [off + 0.4, off + 0.8, leave(files - 1), leave(files - 1) + 0.4], [0, 1, 1, 0], clamp)}}>{L.queue}</div> : null}
      {Array.from({length: files}, (_, i) => {
        const p = interpolate(t, [born(i), born(i) + 0.35], [0, 1], {...clamp, easing: ease});
        const go = interpolate(t, [leave(i), leave(i) + 0.85], [0, 1], {...clamp, easing: ease});
        if (p <= 0 || go >= 1) return null;
        const home: Pt = {x: pc.x + i * (chipW + 1.2 * u), y: chipY};
        const path = link({x: home.x + chipW / 2, y: home.y + chipH / 2}, {x: srv.x + srv.w / 2, y: srv.y + (srv.h * (i + 0.5)) / 3}, false);
        const pt = path.at(go);
        const col = go > 0 ? SENT : theme.text;
        return (
          <div key={i} style={{position: 'absolute', left: pt.x - chipW / 2, top: pt.y - chipH / 2, width: chipW, height: chipH, opacity: p * (go > 0.85 ? (1 - go) / 0.15 : 1), transform: `scale(${1 - 0.35 * go}) translateY(${(1 - p) * -2 * u}px)`, background: '#2A2A2A', boxShadow: `0 0 0 1px ${col}`, display: 'flex', alignItems: 'center', padding: `0 ${0.9 * u}px`}}>
            <Lanes width={chipW - 1.8 * u} laneH={chipH * 0.3} gap={chipH * 0.1} tracks={[{label: '', kind: 'screen'}, {label: '', kind: 'mic'}]} segments={[{from: 0, to: 99, screen: true, audio: true}]} t0={i * 20} span={8} now={99} fresh={false} />
          </div>
        );
      })}
      {s.strip ? <Strip s={s.strip} box={l.strip} /> : null}
    </AbsoluteFill>
  );
};
