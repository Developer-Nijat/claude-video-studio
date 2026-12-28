// "Guide" scenes: a calm, paper-coloured step-by-step tutorial look for app how-to videos.
// A chapter rail runs along the top, each step gets a big numbered badge coloured by the app
// it happens in, and the phone screen shows the real recording with tap ripples, outline marks,
// a following camera and redaction patches (blur or a replacement label) for private data.
// Layout adapts to portrait (caption on top, phone below) and landscape (phone left, text right).
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {GdChapterScene, GdCoverScene, GdEndScene, GdFeatureScene, GdMedia, GdRail, GdStepScene, GdStoreScene} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);

const useLayout = () => {
  const {width, height} = useVideoConfig();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  return {width, height, portrait, u};
};

const useT = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return {t: frame / fps, frame, fps};
};

/** Colour of an app tag: "wa" (messenger green), "cw" (accent) or any CSS colour. */
const useAppColor = () => {
  const theme = useContext(ThemeContext);
  return (app?: string) => (app === 'wa' ? theme.accent2 ?? '#128C4A' : app === 'cw' || !app ? theme.accent : app);
};

// ---------------------------------------------------------------------------------------------
// Backdrop: warm paper, a faint dot grid, a margin rule and two soft colour pools.

const Paper: React.FC<{seed?: number}> = ({seed = 1}) => {
  const theme = useContext(ThemeContext);
  const {t} = useT();
  const {width, height, u} = useLayout();
  const m = Math.max(width, height);
  const x1 = width * (0.12 + 0.05 * Math.sin(t * 0.3 + seed));
  const y1 = height * (0.2 + 0.04 * Math.cos(t * 0.25 + seed));
  const x2 = width * (0.9 + 0.04 * Math.cos(t * 0.28 + seed * 2));
  const y2 = height * (0.86 + 0.03 * Math.sin(t * 0.31 + seed));
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: [
        `radial-gradient(circle at ${x1}px ${y1}px, ${theme.accent}1F 0px, transparent ${m * 0.42}px)`,
        `radial-gradient(circle at ${x2}px ${y2}px, ${theme.accent2 ?? theme.accent}1C 0px, transparent ${m * 0.4}px)`,
        `linear-gradient(170deg, ${theme.background}, ${theme.background2})`,
      ].join(', ')}} />
      <AbsoluteFill style={{backgroundImage: `radial-gradient(${theme.text}14 1px, transparent 1.5px)`, backgroundSize: `${2.6 * u}px ${2.6 * u}px`}} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Top rail: product label on the left, chapter segments filling up, and the step counter.

const Rail: React.FC<{rail?: GdRail}> = ({rail}) => {
  const theme = useContext(ThemeContext);
  const {t} = useT();
  const {width, portrait, u} = useLayout();
  const chapters = theme.chapters ?? [];
  if (!rail || chapters.length === 0) return null;
  const active = rail.chapter - 1;
  const frac = rail.steps ? rail.step! / rail.steps : 1;
  const prevFrac = rail.steps ? Math.max(0, rail.step! - 1) / rail.steps : rail.from ?? 0;
  const grow = interpolate(t, [0.15, 0.9], [prevFrac, frac], {...clamp, easing: easeOut});
  const pad = (portrait ? 6 : 4) * u;
  const top = (portrait ? 5.2 : 3.6) * u;
  const fs = (portrait ? 2.5 : 1.55) * u;
  return (
    <div style={{position: 'absolute', left: pad, right: pad, top, display: 'flex', flexDirection: 'column', gap: 1.4 * u}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: theme.headingFont, fontSize: fs, color: theme.muted, letterSpacing: 0.06 * fs}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.2 * u}}>
          {theme.logo ? <Img src={staticFile(theme.logo)} style={{width: fs * 1.6, height: fs * 1.6, borderRadius: fs * 0.4}} /> : null}
          <span style={{fontWeight: 700, color: theme.text}}>{theme.label ?? ''}</span>
        </div>
        {rail.steps && rail.counter !== '' ? <span style={{fontWeight: 600}}>{rail.counter ?? `${rail.step} / ${rail.steps}`}</span> : null}
      </div>
      <div style={{display: 'flex', gap: 1.2 * u, width: width - pad * 2}}>
        {chapters.map((c, i) => {
          const fill = i < active ? 1 : i === active ? grow : 0;
          const on = i <= active;
          return (
            <div key={i} style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 0.9 * u}}>
              <div style={{height: 0.55 * u, borderRadius: u, background: `${theme.text}1A`, overflow: 'hidden'}}>
                <div style={{height: '100%', width: `${fill * 100}%`, borderRadius: u, background: i === 1 ? theme.accent2 ?? theme.accent : theme.accent}} />
              </div>
              <div style={{fontFamily: theme.font, fontSize: fs * 0.92, fontWeight: i === active ? 700 : 500, color: on ? theme.text : theme.muted, opacity: on ? 1 : 0.7, whiteSpace: 'nowrap'}}>
                <span style={{fontFamily: theme.headingFont, marginRight: 0.6 * u, color: on ? (i === 1 ? theme.accent2 : theme.accent) : theme.muted}}>{String(i + 1).padStart(2, '0')}</span>{c}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------------------------
// Rich text: [label] becomes a UI "key" chip, words in `emphasis` get the accent colour.

const Rich: React.FC<{text: string; color?: string; chip?: string; size: number; emphasis?: string[]; delay?: number; weight?: number; align?: 'left' | 'center'}> = ({text, color, chip, size, emphasis = [], delay = 0, weight = 700, align = 'left'}) => {
  const theme = useContext(ThemeContext);
  const {t} = useT();
  const lines = text.split('\n');
  let k = 0;
  const em = emphasis.map((e) => e.toLocaleLowerCase('az'));
  return (
    <div style={{fontFamily: theme.headingFont, fontWeight: weight, fontSize: size, color: theme.text, lineHeight: 1.22, textAlign: align}}>
      {lines.map((line, li) => {
        const tokens = line.match(/\[[^\]]+\][.,!?:;]*|[^\s[]+/g) ?? [];
        return (
          <div key={li} style={{display: 'flex', flexWrap: 'wrap', gap: `${size * 0.18}px ${size * 0.26}px`, alignItems: 'center', justifyContent: align === 'center' ? 'center' : 'flex-start', marginBottom: size * 0.12}}>
            {tokens.map((tok, i) => {
              const d = delay + (k++) * 0.045;
              const p = interpolate(t, [d, d + 0.45], [0, 1], {...clamp, easing: easeOut});
              const style: React.CSSProperties = {opacity: p, transform: `translateY(${(1 - p) * size * 0.45}px)`, display: 'inline-block'};
              if (tok.startsWith('[')) {
                const end = tok.lastIndexOf(']');
                const label = tok.slice(1, end);
                const punct = tok.slice(end + 1);
                return (
                  <span key={i} style={{...style, whiteSpace: 'nowrap'}}><span style={{display: 'inline-block', fontFamily: theme.font, fontWeight: 700, fontSize: size * 0.72, color: '#fff', background: chip ?? theme.accent,
                    padding: `${size * 0.1}px ${size * 0.34}px`, borderRadius: size * 0.22, boxShadow: `0 ${size * 0.08}px 0 ${theme.text}33`, whiteSpace: 'nowrap'}}>{label}</span>{punct}</span>
                );
              }
              const isEm = em.some((e) => tok.toLocaleLowerCase('az').replace(/[.,!?:;]/g, '') === e.replace(/[.,!?:;]/g, ''));
              return <span key={i} style={{...style, color: isEm ? color ?? theme.accent : undefined}}>{tok}</span>;
            })}
          </div>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------------------------------------
// Phone screen: recording parts spliced back to back, camera keyframes, taps, marks, redactions.

/** Source-recording time shown at scene time `t` (seconds), following the parts splice. */
const sourceTime = (m: GdMedia, t: number, sceneDur: number) => {
  const parts = m.parts && m.parts.length ? m.parts : [{start: m.start ?? 0, rate: m.rate, duration: sceneDur}];
  let acc = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (t < acc + p.duration || i === parts.length - 1) return (p.start ?? 0) + (t - acc) * (p.rate ?? 1);
    acc += p.duration;
  }
  return 0;
};

const camAt = (m: GdMedia, t: number) => {
  const keys = m.cam && m.cam.length ? m.cam : [{t: 0, zoom: 1, x: 0.5, y: 0.5}];
  if (t <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) {
      const p = easeInOut((t - a.t) / Math.max(0.001, b.t - a.t));
      return {t, zoom: a.zoom + (b.zoom - a.zoom) * p, x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p};
    }
  }
  return keys[keys.length - 1];
};

const Screen: React.FC<{m: GdMedia; w: number; h: number; sceneDur: number; tint: string}> = ({m, w, h, sceneDur, tint}) => {
  const {fps, t} = useT();
  const top = m.cropTop ?? 0.04;
  const vh = h / (1 - top - (m.cropBottom ?? 0));
  const src = sourceTime(m, t, sceneDur);
  const cam = camAt(m, t);
  const z = Math.max(1, cam.zoom);
  // keep the focus point centred, but never show past the screen edges
  const lim = (z - 1) / 2;
  const tx = Math.max(-lim * w, Math.min(lim * w, -(cam.x - 0.5) * w * z));
  const ty = Math.max(-lim * h, Math.min(lim * h, -((cam.y * vh - top * vh) / h - 0.5) * h * z));
  const parts = m.parts && m.parts.length ? m.parts : [{start: m.start ?? 0, rate: m.rate, duration: sceneDur}];
  let from = 0;
  const un = vh / 100; // 1% of the recording height
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: '#0B0D10'}}>
      <div style={{position: 'absolute', inset: 0, transform: `translate(${tx}px, ${ty}px) scale(${z})`, transformOrigin: '50% 50%'}}>
        <div style={{position: 'absolute', left: 0, top: -top * vh, width: w, height: vh}}>
          {parts.map((p, i) => {
            const dur = Math.max(1, Math.round(p.duration * fps));
            const el = (
              <Sequence key={i} from={from} durationInFrames={i === parts.length - 1 ? undefined : dur} layout="none">
                <OffthreadVideo src={staticFile(m.file)} trimBefore={Math.round((p.start ?? 0) * fps)} playbackRate={p.rate ?? 1} muted
                  style={{position: 'absolute', left: 0, top: 0, width: w, height: vh, objectFit: 'cover'}} />
              </Sequence>
            );
            from += dur;
            return el;
          })}
          {(m.redact ?? []).filter((r) => src >= (r.from ?? -1) && src < (r.to ?? 1e9)).map((r, i) => {
            const box: React.CSSProperties = {position: 'absolute', left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, borderRadius: (r.radius ?? 0) * un};
            if (!r.fill) {
              return <div key={i} style={{...box, backdropFilter: `blur(${(r.blur ?? 1.1) * un}px)`, WebkitBackdropFilter: `blur(${(r.blur ?? 1.1) * un}px)`, background: r.tint ?? 'rgba(20,24,28,0.25)'}} />;
            }
            const fs = (r.size ?? 2.2) * un;
            return (
              <div key={i} style={{...box, background: r.fill, display: 'flex', alignItems: 'center', gap: fs * 0.55, paddingLeft: (r.pad ?? 0) * w,
                justifyContent: r.align === 'center' ? 'center' : 'flex-start', boxSizing: 'border-box'}}>
                {r.avatar ? (
                  <div style={{width: fs * 1.9, height: fs * 1.9, borderRadius: '50%', background: r.avatar, color: '#fff', fontFamily: 'Segoe UI, Roboto, sans-serif', fontWeight: 700,
                    fontSize: fs * 0.95, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>{(r.text ?? '?').slice(0, 1)}</div>
                ) : null}
                <div style={{display: 'flex', flexDirection: 'column', lineHeight: 1.15}}>
                  <span style={{fontFamily: 'Segoe UI, Roboto, sans-serif', fontSize: fs, fontWeight: r.weight ?? 400, color: r.color ?? '#E9EDEF', whiteSpace: 'nowrap'}}>{r.text ?? ''}</span>
                  {r.sub ? <span style={{fontFamily: 'Segoe UI, Roboto, sans-serif', fontSize: fs * 0.62, color: r.subColor ?? '#8696A0', whiteSpace: 'nowrap'}}>{r.sub}</span> : null}
                </div>
              </div>
            );
          })}
          {(m.marks ?? []).map((k, i) => {
            const p = interpolate(src, [k.from, k.from + 0.25 * (k.rate ?? 1)], [0, 1], {...clamp, easing: easeOut}) * interpolate(src, [k.to - 0.15, k.to], [1, 0], clamp);
            if (p <= 0) return null;
            return (
              <div key={`m${i}`} style={{position: 'absolute', left: `${k.x * 100}%`, top: `${k.y * 100}%`, width: `${k.w * 100}%`, height: `${k.h * 100}%`,
                border: `${0.32 * un}px solid ${tint}`, borderRadius: (k.radius ?? 1.2) * un, opacity: p, transform: `scale(${1.08 - 0.08 * p})`,
                boxShadow: `0 0 0 ${0.9 * un}px ${tint}33, 0 0 ${2.4 * un}px ${tint}88`}} />
            );
          })}
          {(m.taps ?? []).map((k, i) => {
            const r = k.rate ?? 1; // source seconds per scene second around the tap, so the ripple keeps its real-time speed
            const d = (src - k.t) / r;
            if (d < -0.45 || d > 0.75) return null;
            const approach = interpolate(d, [-0.45, 0], [0, 1], {...clamp, easing: easeOut});
            const ring = interpolate(d, [0, 0.7], [0, 1], {...clamp, easing: easeOut});
            const dot = 4.2 * un;
            return (
              <div key={`t${i}`} style={{position: 'absolute', left: `${k.x * 100}%`, top: `${k.y * 100}%`, width: 0, height: 0}}>
                <div style={{position: 'absolute', left: -dot * 2.2, top: -dot * 2.2, width: dot * 4.4, height: dot * 4.4, borderRadius: '50%',
                  border: `${0.45 * un}px solid ${tint}`, opacity: d > 0 ? 1 - ring : 0, transform: `scale(${0.3 + ring})`}} />
                <div style={{position: 'absolute', left: -dot / 2, top: -dot / 2, width: dot, height: dot, borderRadius: '50%', background: `${tint}CC`,
                  border: `${0.35 * un}px solid #fff`, boxShadow: `0 0 ${1.6 * un}px rgba(0,0,0,0.5)`,
                  opacity: interpolate(d, [-0.45, -0.25, 0.35, 0.75], [0, 1, 1, 0], clamp), transform: `scale(${1.6 - 0.6 * approach - (d > 0 && d < 0.15 ? 0.15 : 0)})`}} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** Slim phone body (dark rim, rounded corners, soft paper shadow) around a Screen. */
const Phone: React.FC<{m: GdMedia; w: number; aspect: number; sceneDur: number; tint: string; enter?: boolean}> = ({m, w, aspect, sceneDur, tint, enter = true}) => {
  const {frame, fps} = useT();
  const {u} = useLayout();
  const top = m.cropTop ?? 0.04;
  const sh = (w / aspect) * (1 - top - (m.cropBottom ?? 0));
  const rim = w * 0.035;
  const p = enter ? spring({frame, fps, config: {damping: 16, stiffness: 110}}) : 1;
  return (
    <div style={{position: 'relative', width: w + rim * 2, height: sh + rim * 2, transform: `translateY(${(1 - p) * 6 * u}px)`, opacity: interpolate(p, [0, 0.4], [0, 1], clamp)}}>
      <div style={{position: 'absolute', inset: 0, borderRadius: w * 0.11, background: '#15171B',
        boxShadow: `0 ${3 * u}px ${7 * u}px rgba(40,30,10,0.28), 0 ${0.6 * u}px ${1.2 * u}px rgba(40,30,10,0.25), inset 0 0 0 ${0.18 * u}px #3A3D44`}} />
      <div style={{position: 'absolute', left: rim, top: rim, width: w, height: sh, borderRadius: w * 0.08, overflow: 'hidden'}}>
        <Screen m={m} w={w} h={sh} sceneDur={sceneDur} tint={tint} />
      </div>
    </div>
  );
};

const phoneHeight = (w: number, aspect: number, m: GdMedia) => (w / aspect) * (1 - (m.cropTop ?? 0.04) - (m.cropBottom ?? 0)) + w * 0.07;

// ---------------------------------------------------------------------------------------------
// Cover: icon, title, subtitle and the chapter list as numbered chips.

export const GdCover: React.FC<{s: GdCoverScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, frame, fps} = useT();
  const {width, height, portrait, u} = useLayout();
  const iconP = spring({frame: frame - 3, fps, config: {damping: 12, stiffness: 120}});
  const icon = (portrait ? 22 : 15) * u;
  const chapters = theme.chapters ?? [];
  return (
    <AbsoluteFill>
      <Paper seed={s.seed ?? 1} />
      <AbsoluteFill style={{alignItems: portrait ? 'flex-start' : 'center', justifyContent: 'center', flexDirection: portrait ? 'column' : 'row',
        padding: portrait ? `0 ${8 * u}px` : `0 ${10 * u}px`, gap: portrait ? 5 * u : 7 * u}}>
        {s.icon ? (
          <div style={{position: 'relative', width: icon, height: icon, flexShrink: 0}}>
            <div style={{position: 'absolute', inset: -icon * 0.18, borderRadius: '50%', border: `${0.4 * u}px dashed ${theme.accent}66`, transform: `rotate(${t * 20}deg) scale(${iconP})`}} />
            <Img src={staticFile(s.icon)} style={{width: icon, height: icon, borderRadius: icon * 0.24, transform: `scale(${iconP}) rotate(${(1 - iconP) * -12}deg)`,
              boxShadow: `0 ${1.6 * u}px ${4 * u}px rgba(40,30,10,0.3)`}} />
          </div>
        ) : null}
        <div style={{display: 'flex', flexDirection: 'column', gap: 2.2 * u, maxWidth: portrait ? width - 16 * u : width * 0.55}}>
          {s.eyebrow ? (
            <div style={{fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 3.1 : 2.1) * u, color: theme.accent, letterSpacing: 0.12 * u,
              opacity: interpolate(t, [0.2, 0.6], [0, 1], clamp)}}>{s.eyebrow}</div>
          ) : null}
          <Rich text={s.title} size={(portrait ? 8.4 : 6) * u} emphasis={s.emphasis} delay={0.3} />
          {s.subtitle ? (
            <div style={{fontFamily: theme.font, fontSize: (portrait ? 3.6 : 2.4) * u, color: theme.muted, lineHeight: 1.4, opacity: interpolate(t, [0.9, 1.4], [0, 1], clamp)}}>{s.subtitle}</div>
          ) : null}
          {s.showChapters !== false && chapters.length ? (
            <div style={{display: 'flex', flexDirection: portrait ? 'column' : 'row', gap: 1.4 * u, marginTop: 1.5 * u}}>
              {chapters.map((c, i) => {
                const p = spring({frame: frame - Math.round((1.2 + i * 0.18) * fps), fps, config: {damping: 14, stiffness: 140}});
                const col = i === 1 ? theme.accent2 ?? theme.accent : theme.accent;
                return (
                  <div key={i} style={{display: 'flex', alignItems: 'center', gap: 1.4 * u, transform: `translateX(${(1 - p) * -5 * u}px)`, opacity: p}}>
                    <div style={{width: (portrait ? 5.6 : 3.8) * u, height: (portrait ? 5.6 : 3.8) * u, borderRadius: '50%', background: col, color: '#fff', fontFamily: theme.headingFont, fontWeight: 700,
                      fontSize: (portrait ? 2.8 : 1.9) * u, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{i + 1}</div>
                    <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: (portrait ? 3.4 : 2.2) * u, color: theme.text}}>{c}</div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </AbsoluteFill>
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.012, background: `linear-gradient(90deg, ${theme.accent}, ${theme.accent2 ?? theme.accent})`}} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Chapter divider: a big outlined numeral draws in, the title and a one-line subtitle.

export const GdChapter: React.FC<{s: GdChapterScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t} = useT();
  const {portrait, u} = useLayout();
  const appColor = useAppColor();
  const col = s.app ? appColor(s.app) : theme.accent;
  const num = String(s.index).padStart(2, '0');
  const big = (portrait ? 44 : 34) * u;
  const draw = interpolate(t, [0.05, 1.0], [0, 1], {...clamp, easing: easeOut});
  return (
    <AbsoluteFill>
      <Paper seed={s.seed ?? 4} />
      <Rail rail={s.rail} />
      <AbsoluteFill style={{justifyContent: 'center', padding: `0 ${(portrait ? 8 : 10) * u}px`}}>
        <svg width={big * 1.25} height={big} viewBox={`0 0 ${big * 1.25} ${big}`} style={{overflow: 'visible', marginBottom: -big * 0.05}}>
          <text x={0} y={big * 0.86} fontFamily={theme.headingFont} fontWeight={700} fontSize={big} fill={interpolate(t, [0.7, 1.2], [0, 1], clamp) > 0 ? `${col}${Math.round(interpolate(t, [0.7, 1.2], [0, 0.14], clamp) * 255).toString(16).padStart(2, '0')}` : 'none'}
            stroke={col} strokeWidth={0.35 * u} strokeDasharray={big * 6} strokeDashoffset={big * 6 * (1 - draw)}>{num}</text>
        </svg>
        <Rich text={s.title} size={(portrait ? 8 : 6) * u} emphasis={s.emphasis} color={col} delay={0.35} />
        {s.subtitle ? (
          <div style={{marginTop: 2 * u, fontFamily: theme.font, fontSize: (portrait ? 3.6 : 2.4) * u, color: theme.muted, lineHeight: 1.4, maxWidth: portrait ? '100%' : '60%',
            opacity: interpolate(t, [0.8, 1.3], [0, 1], clamp)}}>{s.subtitle}</div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Caption block used by feature and step scenes.

const Caption: React.FC<{badge?: string; app?: string; appLabel?: string; eyebrow?: string; title: string; emphasis?: string[]; body?: string; note?: string; maxW: number}> = ({badge, app, appLabel, eyebrow, title, emphasis, body, note, maxW}) => {
  const theme = useContext(ThemeContext);
  const {t, frame, fps} = useT();
  const {portrait, u} = useLayout();
  const col = useAppColor()(app);
  const bp = spring({frame: frame - 2, fps, config: {damping: 11, stiffness: 150}});
  const badgeSize = (portrait ? 11 : 8) * u;
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: (portrait ? 2.2 : 1.8) * u, maxWidth: maxW}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 2 * u}}>
        {badge ? (
          <div style={{width: badgeSize, height: badgeSize, borderRadius: '50%', background: col, color: '#fff', fontFamily: theme.headingFont, fontWeight: 700, fontSize: badgeSize * 0.56,
            display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${bp})`, boxShadow: `0 ${0.8 * u}px 0 ${theme.text}26`, flexShrink: 0}}>{badge}</div>
        ) : null}
        <div style={{display: 'flex', flexDirection: 'column', gap: 0.6 * u, opacity: interpolate(t, [0.15, 0.5], [0, 1], clamp)}}>
          {appLabel ? (
            <div style={{alignSelf: 'flex-start', fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 2.6 : 1.7) * u, color: col, border: `${0.25 * u}px solid ${col}`,
              borderRadius: 3 * u, padding: `${0.3 * u}px ${1.4 * u}px`}}>{appLabel}</div>
          ) : null}
          {eyebrow ? <div style={{fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 2.7 : 1.8) * u, color: theme.muted, letterSpacing: 0.1 * u}}>{eyebrow}</div> : null}
        </div>
      </div>
      <Rich text={title} size={(portrait ? 6.4 : 5.0) * u} emphasis={emphasis} color={col} chip={col} delay={0.2} />
      {body ? <div style={{fontFamily: theme.font, fontSize: (portrait ? 3.3 : 2.2) * u, color: theme.muted, lineHeight: 1.4, opacity: interpolate(t, [0.7, 1.1], [0, 1], clamp)}}>{body}</div> : null}
      {note ? <div style={{fontFamily: theme.font, fontStyle: 'italic', fontSize: (portrait ? 2.4 : 1.6) * u, color: theme.muted, opacity: interpolate(t, [0.9, 1.3], [0, 0.85], clamp)}}>{note}</div> : null}
    </div>
  );
};

/** Shared layout of feature/step scenes: caption + phone. */
const PhoneScene: React.FC<{m: GdMedia; aspect: number; dur: number; app?: string; rail?: GdRail; seed?: number; side?: 'left' | 'right'; children: React.ReactNode; enter?: boolean}> = ({m, aspect, dur, app, rail, seed, side = 'left', children, enter}) => {
  const {width, height, portrait, u} = useLayout();
  const tint = useAppColor()(app);
  if (portrait) {
    const capTop = height * 0.135;
    const avail = height * 0.585;
    let w = width * 0.56;
    if (phoneHeight(w, aspect, m) > avail) w = w * (avail / phoneHeight(w, aspect, m));
    return (
      <AbsoluteFill>
        <Paper seed={seed} />
        <Rail rail={rail} />
        <div style={{position: 'absolute', left: 8 * u, right: 8 * u, top: capTop}}>{children}</div>
        <div style={{position: 'absolute', left: 0, right: 0, bottom: height * 0.045, display: 'flex', justifyContent: 'center'}}>
          <Phone m={m} w={w} aspect={aspect} sceneDur={dur} tint={tint} enter={enter} />
        </div>
      </AbsoluteFill>
    );
  }
  const avail = height * 0.8;
  let w = width * 0.3;
  if (phoneHeight(w, aspect, m) > avail) w = w * (avail / phoneHeight(w, aspect, m));
  const phoneLeft = side === 'left';
  return (
    <AbsoluteFill>
      <Paper seed={seed} />
      <Rail rail={rail} />
      <div style={{position: 'absolute', top: height * 0.17, bottom: height * 0.04, left: 0, right: 0, display: 'flex', flexDirection: phoneLeft ? 'row' : 'row-reverse', alignItems: 'center',
        justifyContent: 'center', gap: 8 * u, padding: `0 ${8 * u}px`}}>
        <Phone m={m} w={w} aspect={aspect} sceneDur={dur} tint={tint} enter={enter} />
        <div style={{flex: 1, maxWidth: width * 0.48}}>{children}</div>
      </div>
    </AbsoluteFill>
  );
};

export const GdFeature: React.FC<{s: GdFeatureScene}> = ({s}) => {
  const {width, portrait} = useLayout();
  return (
    <PhoneScene m={s} aspect={s.aspect ?? 1080 / 1920} dur={s.duration} app={s.app} rail={s.rail} seed={s.seed} side={s.side} enter={s.enter}>
      <Caption eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} body={s.body} note={s.note} app={s.app} maxW={portrait ? width : width * 0.48} />
    </PhoneScene>
  );
};

export const GdStep: React.FC<{s: GdStepScene}> = ({s}) => {
  const {width, portrait} = useLayout();
  return (
    <PhoneScene m={s} aspect={s.aspect ?? 576 / 1296} dur={s.duration} app={s.app} rail={s.rail} seed={s.seed} side={s.side} enter={s.enter}>
      <Caption badge={s.badge} app={s.app} appLabel={s.appLabel} title={s.title} emphasis={s.emphasis} body={s.body} note={s.note} maxW={portrait ? width : width * 0.48} />
    </PhoneScene>
  );
};

// ---------------------------------------------------------------------------------------------
// Store: a search field types the app name, a result card appears and its button gets pressed,
// next to three numbered mini steps. Drawn generically (no store UI copy).

export const GdStore: React.FC<{s: GdStoreScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, frame, fps} = useT();
  const {width, height, portrait, u} = useLayout();
  const q = s.query ?? s.name;
  const typeStart = 0.7, typeEnd = typeStart + q.length * 0.07;
  const typed = q.slice(0, Math.max(0, Math.round(interpolate(t, [typeStart, typeEnd], [0, q.length], clamp))));
  const cardP = spring({frame: frame - Math.round((typeEnd + 0.25) * fps), fps, config: {damping: 14, stiffness: 130}});
  const pressAt = typeEnd + 1.2;
  const press = interpolate(t, [pressAt, pressAt + 0.12, pressAt + 0.3], [1, 0.92, 1], clamp);
  const installed = t > pressAt + 0.15;
  const prog = interpolate(t, [pressAt + 0.15, pressAt + 1.3], [0, 1], {...clamp, easing: easeInOut});
  const activeStep = t < typeStart ? 0 : t < pressAt ? 1 : 2;
  const cardW = portrait ? width - 16 * u : width * 0.4;
  const fs = (portrait ? 3.4 : 2.1) * u;
  const steps = s.steps ?? [];
  const storePanel = (
    <div style={{width: cardW, display: 'flex', flexDirection: 'column', gap: 2 * u}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 1.6 * u, background: '#fff', borderRadius: 6 * u, padding: `${1.8 * u}px ${2.6 * u}px`,
        boxShadow: `0 ${0.8 * u}px ${2.4 * u}px rgba(40,30,10,0.14)`, border: `${0.2 * u}px solid ${activeStep === 1 ? theme.accent : 'transparent'}`}}>
        <svg width={fs * 1.2} height={fs * 1.2} viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" stroke={theme.muted} strokeWidth="2.4" fill="none" /><path d="M15.5 15.5 21 21" stroke={theme.muted} strokeWidth="2.4" strokeLinecap="round" /></svg>
        <div style={{fontFamily: theme.font, fontSize: fs, color: typed ? theme.text : theme.muted}}>{typed || (s.placeholder ?? '')}
          <span style={{opacity: Math.floor(t * 2.2) % 2 === 0 && t < pressAt ? 1 : 0, color: theme.accent}}>|</span></div>
      </div>
      <div style={{background: '#fff', borderRadius: 3.2 * u, padding: 2.6 * u, display: 'flex', alignItems: 'center', gap: 2.4 * u, transform: `translateY(${(1 - cardP) * 4 * u}px)`, opacity: cardP,
        boxShadow: `0 ${1 * u}px ${3 * u}px rgba(40,30,10,0.16)`}}>
        {s.icon ? <Img src={staticFile(s.icon)} style={{width: fs * 3.4, height: fs * 3.4, borderRadius: fs * 0.8}} /> : null}
        <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 0.4 * u}}>
          <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: fs * 1.15, color: theme.text}}>{s.name}</div>
          {s.developer ? <div style={{fontFamily: theme.font, fontSize: fs * 0.78, color: theme.muted}}>{s.developer}</div> : null}
          <div style={{height: 0.7 * u, borderRadius: u, background: `${theme.text}14`, overflow: 'hidden', marginTop: 0.8 * u, opacity: installed ? 1 : 0}}>
            <div style={{width: `${prog * 100}%`, height: '100%', background: theme.accent2 ?? theme.accent}} />
          </div>
        </div>
        <div style={{transform: `scale(${press})`, background: installed ? `${theme.accent2 ?? theme.accent}` : theme.accent, color: '#fff', fontFamily: theme.font, fontWeight: 700, fontSize: fs * 0.85,
          padding: `${1.1 * u}px ${2.6 * u}px`, borderRadius: 4 * u, whiteSpace: 'nowrap'}}>{installed && prog >= 1 ? s.openLabel ?? s.installLabel : s.installLabel}</div>
      </div>
    </div>
  );
  const list = (
    <div style={{display: 'flex', flexDirection: 'column', gap: (portrait ? 2.2 : 1.8) * u}}>
      {steps.map((st, i) => {
        const p = spring({frame: frame - Math.round((0.15 + i * 0.15) * fps), fps, config: {damping: 14, stiffness: 140}});
        const on = i <= activeStep;
        return (
          <div key={i} style={{display: 'flex', alignItems: 'center', gap: 1.8 * u, opacity: p * (on ? 1 : 0.55), transform: `translateX(${(1 - p) * -4 * u}px)`}}>
            <div style={{width: fs * 1.8, height: fs * 1.8, borderRadius: '50%', background: on ? theme.accent : `${theme.text}22`, color: '#fff', fontFamily: theme.headingFont, fontWeight: 700,
              fontSize: fs * 0.95, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>{i + 1}</div>
            <Rich text={st} size={fs * 1.15} weight={600} chip={theme.accent} />
          </div>
        );
      })}
    </div>
  );
  return (
    <AbsoluteFill>
      <Paper seed={s.seed ?? 7} />
      <Rail rail={s.rail} />
      <AbsoluteFill style={{flexDirection: portrait ? 'column' : 'row', alignItems: portrait ? 'flex-start' : 'center', justifyContent: 'center',
        padding: portrait ? `${height * 0.13}px ${8 * u}px 0` : `${height * 0.12}px ${8 * u}px 0`, gap: (portrait ? 5 : 7) * u}}>
        <div style={{display: 'flex', flexDirection: 'column', gap: 3 * u, flex: portrait ? undefined : 1}}>
          <Rich text={s.title} size={(portrait ? 7 : 4.8) * u} emphasis={s.emphasis} delay={0.1} />
          {list}
        </div>
        {storePanel}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// End card: icon on a stack of "pages", name, tagline, store pill and a quiet note.

export const GdEnd: React.FC<{s: GdEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, frame, fps} = useT();
  const {portrait, u} = useLayout();
  const iconP = spring({frame, fps, config: {damping: 12, stiffness: 110}});
  const ctaP = spring({frame: frame - Math.round(0.8 * fps), fps, config: {damping: 13, stiffness: 140}});
  const icon = (portrait ? (s.qr ? 18 : 26) : 16) * u;
  const qrP = spring({frame: frame - Math.round(1.1 * fps), fps, config: {damping: 14, stiffness: 120}});
  const qrSize = (portrait ? 30 : 24) * u;
  const qrCard = s.qr ? (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.4 * u, background: '#fff', borderRadius: 3 * u, padding: 2.2 * u,
      boxShadow: `0 ${1.2 * u}px ${3.5 * u}px rgba(40,30,10,0.18)`, transform: `scale(${qrP}) rotate(${(1 - qrP) * 6}deg)`, opacity: qrP, flexShrink: 0}}>
      <Img src={staticFile(s.qr)} style={{width: qrSize, height: qrSize, imageRendering: 'pixelated'}} />
      {s.qrLabel ? <div style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: (portrait ? 3 : 2.1) * u, color: theme.text, whiteSpace: 'nowrap'}}>{s.qrLabel}</div> : null}
    </div>
  ) : null;
  const main = (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2.4 * u}}>
      <div style={{position: 'relative', width: icon, height: icon, marginBottom: 2 * u}}>
        {[2, 1].map((k) => (
          <div key={k} style={{position: 'absolute', inset: 0, borderRadius: icon * 0.24, background: k === 2 ? theme.accent2 ?? theme.accent : theme.accent, opacity: 0.25 * iconP,
            transform: `rotate(${k * 7 * iconP}deg) translate(${k * 1.2 * u * iconP}px, ${k * 0.6 * u * iconP}px)`}} />
        ))}
        {s.icon ? <Img src={staticFile(s.icon)} style={{position: 'absolute', inset: 0, width: icon, height: icon, borderRadius: icon * 0.24, transform: `scale(${0.6 + 0.4 * iconP})`,
          boxShadow: `0 ${1.6 * u}px ${4 * u}px rgba(40,30,10,0.3)`}} /> : null}
      </div>
      <Rich text={s.name} size={(portrait ? 10 : 7) * u} delay={0.25} align="center" />
      {s.tagline ? <div style={{fontFamily: theme.font, fontSize: (portrait ? 3.6 : 2.4) * u, color: theme.muted, textAlign: 'center', lineHeight: 1.4, opacity: interpolate(t, [0.5, 0.9], [0, 1], clamp)}}>{s.tagline}</div> : null}
      {s.cta ? (
        <div style={{marginTop: 2.4 * u, transform: `scale(${ctaP})`, display: 'flex', alignItems: 'center', gap: 1.8 * u, background: theme.text, color: theme.background,
          padding: `${(portrait ? 2.2 : 1.6) * u}px ${(portrait ? 5 : 3.8) * u}px`, borderRadius: 2.4 * u, boxShadow: `0 ${0.8 * u}px 0 ${theme.accent}`}}>
          <svg width={(portrait ? 4.4 : 3.1) * u} height={(portrait ? 4.4 : 3.1) * u} viewBox="0 0 24 24"><path d="M6 3.5v17a1 1 0 0 0 1.5.86l14-8.5a1 1 0 0 0 0-1.72l-14-8.5A1 1 0 0 0 6 3.5z" fill={theme.background} /></svg>
          <span style={{fontFamily: theme.headingFont, fontWeight: 700, fontSize: (portrait ? 4.4 : 3) * u, whiteSpace: 'nowrap'}}>{s.cta}</span>
        </div>
      ) : null}
      {s.note ? <div style={{marginTop: 2 * u, fontFamily: theme.font, fontSize: (portrait ? 2.9 : 1.9) * u, color: theme.muted, textAlign: 'center', whiteSpace: 'pre-line', lineHeight: 1.45,
        opacity: interpolate(t, [1.2, 1.7], [0, 1], clamp)}}>{s.note}</div> : null}
    </div>
  );
  return (
    <AbsoluteFill>
      <Paper seed={s.seed ?? 9} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', flexDirection: portrait ? 'column' : 'row', gap: (portrait ? 4.5 : 10) * u, padding: `0 ${8 * u}px`}}>
        {main}
        {qrCard}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
