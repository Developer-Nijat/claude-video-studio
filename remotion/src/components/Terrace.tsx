// "Terrace" scenes (az*): a football fan look for supporter and voting apps. Deep navy field with
// green floodlight pools and diagonal pitch stripes, heavy sans type, club crests as the main
// imagery. The hook runs rows of crests past the headline, the pulse scene pops three crests one by
// one, the board shows how a live ranking MOVES (equal start, a +1 lands, rows swap: no data), the end
// card carries the call to action. AzCaptions draws word-by-word highlighted subtitles.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {AzBoardScene, AzBrowseScene, AzCoverScene, AzFinishScene, AzEndScene, AzHookScene, AzPulseScene, LnCaption} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);
const c01 = (v: number) => Math.min(1, Math.max(0, v));
const pop = (p: number) => 1 + 0.9 * Math.sin(c01(p) * Math.PI) * (1 - c01(p)) * 1.6; // overshoot bump

const useA = () => {
  const {width, height, fps} = useVideoConfig();
  const frame = useCurrentFrame();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  return {width, height, fps, frame, t: frame / fps, portrait, u};
};

const heavy = (theme: {headingFont: string}) => theme.headingFont;

// Backdrop: navy gradient, two green light pools, faint diagonal pitch stripes.
export const AzField: React.FC<{seed?: number; dim?: number}> = ({seed = 1, dim = 1}) => {
  const theme = useContext(ThemeContext);
  const {t, width, height} = useA();
  const m = Math.max(width, height);
  const gx = width * (0.2 + 0.1 * Math.sin(t * 0.4 + seed));
  const gy = height * (0.18 + 0.05 * Math.cos(t * 0.3 + seed));
  const hx = width * (0.85 + 0.06 * Math.cos(t * 0.35 + seed));
  const hy = height * (0.85 + 0.04 * Math.sin(t * 0.3 + seed));
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: [
        `radial-gradient(circle at ${gx}px ${gy}px, ${theme.accent}${dim > 0.5 ? '30' : '18'} 0px, transparent ${m * 0.46}px)`,
        `radial-gradient(circle at ${hx}px ${hy}px, ${theme.accent}1E 0px, transparent ${m * 0.4}px)`,
        `linear-gradient(170deg, ${theme.background2} 0%, ${theme.background} 70%)`].join(', ')}} />
      <AbsoluteFill style={{backgroundImage: `repeating-linear-gradient(115deg, ${theme.text}06 0px, ${theme.text}06 ${width * 0.07}px, transparent ${width * 0.07}px, transparent ${width * 0.14}px)`}} />
    </AbsoluteFill>
  );
};

const Crest: React.FC<{file: string; size: number; style?: React.CSSProperties}> = ({file, size, style}) => (
  <Img src={staticFile(file)} style={{width: size, height: size, objectFit: 'contain', filter: 'drop-shadow(0 0.6vh 1.6vh rgba(0,0,0,0.55))', ...style}} />
);

const words = (text: string, em: string[], accent: string, boost = 1) =>
  text.split(' ').map((w, i, arr) => {
    const hit = em.includes(w.toLowerCase().replace(/[?.!,]/g, ''));
    return <span key={i} style={{color: hit ? accent : undefined, fontSize: hit ? `${boost}em` : undefined}}>{w}{i < arr.length - 1 ? ' ' : ''}</span>;
  });

// ---------------------------------------------------------------------------------------------
// Hook: crest rows sprint past (opposite directions), headline fully visible from the first frames.

export const AzHook: React.FC<{s: AzHookScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, width, height, portrait} = useA();
  const logos = s.logos?.length ? s.logos : [];
  const rows = s.rows ?? 4;
  const rowH = height / rows;
  const size = rowH * 0.62;
  const gap = size * 0.55;
  const cycle = (size + gap) * Math.max(1, logos.length);
  const em = (s.emphasis ?? []).map((w) => w.toLowerCase());
  const a = interpolate(t, [0, 0.12], [0, 1], clamp);
  const sc = interpolate(t, [0, 0.35], [0.94, 1], {...clamp, easing: easeOut});
  const fs = (s.titleSize ?? (portrait ? 9.6 : 6.4)) * u;
  return (
    <AbsoluteFill>
      <AzField seed={3} />
      {Array.from({length: rows}).map((_, r) => {
        const dir = r % 2 === 0 ? -1 : 1;
        const speed = (s.speed ?? 1500) * (1 + (r % 3) * 0.18);
        const off = ((t * speed * dir) % cycle + cycle) % cycle;
        const reps = Math.ceil(width / cycle) + 2;
        return (
          <div key={r} style={{position: 'absolute', top: r * rowH + (rowH - size) / 2, left: 0, width: '100%', height: size, opacity: 0.5, transform: `translateX(${-cycle + off}px)`, display: 'flex', gap, filter: 'saturate(1.1)'}}>
            {Array.from({length: reps * Math.max(1, logos.length)}).map((__, i) => {
              const f = logos[(i + r * 3) % logos.length];
              return <Crest key={i} file={f} size={size} />;
            })}
          </div>
        );
      })}
      <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 50%, ${theme.background}F2 0%, ${theme.background}DD 38%, ${theme.background}66 78%, ${theme.background}33 100%)`}} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', padding: `0 ${8 * u}px`}}>
        <div style={{textAlign: 'center', fontFamily: heavy(theme), fontWeight: 900, fontSize: fs, lineHeight: 1.06, letterSpacing: -0.02 * fs, color: theme.text, opacity: a, transform: `scale(${sc})`, textShadow: '0 0.8vh 3vh rgba(0,0,0,0.6)'}}>
          {words(s.title, em, theme.accent, 1.12)}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Pulse: one crest at a time grows, holds and shrinks into a row; the closing line lands last.

export const AzPulse: React.FC<{s: AzPulseScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, width, height, portrait} = useA();
  const items = s.items;
  const big = Math.min(width * 0.5, height * 0.2);
  const small = big * 0.34;
  const lastAt = items[items.length - 1].at + 0.9;
  const lineP = easeOut(c01((t - (s.lineAt ?? lastAt)) / 0.4));
  return (
    <AbsoluteFill>
      <AzField seed={5} />
      <AbsoluteFill style={{alignItems: 'center'}}>
        {/* stage for the current crest */}
        <div style={{position: 'absolute', top: height * 0.17, width: '100%', height: big * 1.7, display: 'flex', justifyContent: 'center', alignItems: 'center'}}>
          {items.map((it, i) => {
            const p = (t - it.at) / 0.9;
            if (p < 0 || p > 1) return null;
            const grow = easeOut(c01(p / 0.4));
            const shrink = easeInOut(c01((p - 0.62) / 0.38));
            const k = (0.25 + 0.75 * grow) * (1 - 0.55 * shrink) * (1 + 0.1 * Math.sin(c01(p / 0.4) * Math.PI));
            return (
              <div key={i} style={{position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 * u, opacity: 1 - shrink * 0.6, transform: `scale(${k})`}}>
                <div style={{width: big * 1.1, height: big * 1.1, borderRadius: '50%', background: `radial-gradient(circle, ${theme.text}16 0%, ${theme.text}06 65%, transparent 100%)`, border: `${0.35 * u}px solid ${theme.accent}66`, display: 'flex', justifyContent: 'center', alignItems: 'center', boxShadow: `0 0 ${9 * u}px ${theme.accent}40`}}>
                  <Crest file={it.file} size={big * 0.8} />
                </div>
                <div style={{fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 8.6 : 6) * u, color: theme.text, letterSpacing: -0.01 * u}}>{it.name}<span style={{color: theme.accent}}>?</span></div>
              </div>
            );
          })}
        </div>
        {/* row of the crests that have been shown */}
        <div style={{position: 'absolute', top: height * 0.64, display: 'flex', gap: 3.2 * u}}>
          {items.map((it, i) => {
            const p = easeOut(c01((t - it.at - 0.55) / 0.35));
            return (
              <div key={i} style={{opacity: p, transform: `translateY(${(1 - p) * 3 * u}px) scale(${0.7 + 0.3 * p})`}}>
                <Crest file={it.file} size={small} />
              </div>
            );
          })}
        </div>
        {s.line ? (
          <div style={{position: 'absolute', top: height * 0.63, width: width - 16 * u, textAlign: 'center', fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 8.4 : 5.6) * u, lineHeight: 1.1, color: theme.text, opacity: lineP, transform: `translateY(${(1 - lineP) * 3 * u}px)`}}>
            {words(s.line, (s.emphasis ?? []).map((w) => w.toLowerCase()), theme.accent)}
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Board: how a live ranking moves. Every club starts level. Votes (+1) land one after another, the
// bars grow and the rows swap places. Illustrative only: no numbers, no percentages.

export const AzBoard: React.FC<{s: AzBoardScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, width, height, portrait} = useA();
  const rows = s.rows;
  const votes = s.votes; // [{row, at}]
  const val = rows.map((_, i) => 1 + votes.filter((v) => v.row === i).reduce((a, v) => a + easeOut(c01((t - v.at) / 0.55)) * 1.1, 0));
  const rankOf = (i: number) => val.reduce((a, vj, j) => (j === i ? a : a + 1 / (1 + Math.exp((val[i] - vj) * 5 + (j < i ? -0.001 : 0.001)))), 0);
  const rowH = (portrait ? 13.5 : 8.6) * u;
  const top = height * (s.top ?? (portrait ? 0.29 : 0.26));
  const barMaxW = width - 16 * u - rowH * 1.1 - 4 * u;
  const enter = easeOut(c01(t / 0.5));
  const maxV = Math.max(...val, 2.2);
  return (
    <AbsoluteFill>
      <AzField seed={8} />
      <div style={{position: 'absolute', top: height * 0.1, left: 8 * u, right: 8 * u, fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 7.6 : 5) * u, lineHeight: 1.08, color: theme.text, opacity: enter, transform: `translateY(${(1 - enter) * 2 * u}px)`}}>
        {words(s.title, (s.emphasis ?? []).map((w) => w.toLowerCase()), theme.accent)}
      </div>
      {rows.map((r, i) => {
        const y = top + rankOf(i) * (rowH * 1.18);
        const inP = easeOut(c01((t - 0.15 - i * 0.07) / 0.45));
        const w = barMaxW * (0.42 + 0.58 * ((val[i] - 1) / (maxV - 1 || 1))) * inP;
        const lead = rankOf(i) < 0.5;
        const bump = votes.filter((v) => v.row === i).reduce((a, v) => Math.max(a, Math.sin(c01((t - v.at) / 0.9) * Math.PI)), 0);
        return (
          <div key={i} style={{position: 'absolute', left: 8 * u, top: y, height: rowH, width: width - 16 * u, display: 'flex', alignItems: 'center', gap: 2 * u, opacity: inP}}>
            <Crest file={r.file} size={rowH * 1.05} />
            <div style={{position: 'relative', height: rowH * 0.62, width: barMaxW, borderRadius: rowH, background: `${theme.text}10`}}>
              <div style={{position: 'absolute', left: 0, top: 0, bottom: 0, width: w, borderRadius: rowH, background: `linear-gradient(90deg, ${theme.accent}CC, ${theme.accent})`, boxShadow: `0 0 ${(2 + bump * 5) * u}px ${theme.accent}${lead ? '99' : '55'}`}} />
              <div style={{position: 'absolute', left: 3 * u, top: 0, bottom: 0, display: 'flex', alignItems: 'center', fontFamily: theme.font, fontWeight: 800, fontSize: (portrait ? 4.2 : 2.9) * u, color: theme.background, mixBlendMode: 'normal'}}>{r.name}</div>
              <div style={{position: 'absolute', left: w - 2 * u, top: -rowH * 0.62 * (0.4 + bump * 0.5), transform: `translateX(-100%) scale(${0.6 + 0.4 * bump})`, opacity: bump, fontFamily: theme.font, fontWeight: 900, fontSize: 3.6 * u, color: theme.accent}}>+1</div>
            </div>
          </div>
        );
      })}
      {s.note ? <div style={{position: 'absolute', left: 8 * u, right: 8 * u, top: top + rows.length * rowH * 1.18 + 2 * u, fontFamily: theme.font, fontWeight: 600, fontSize: (portrait ? 3.1 : 2.2) * u, color: theme.muted, opacity: easeOut(c01((t - 0.8) / 0.5))}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// End card: question, big domain, logo. Everything has landed by ~1.8 s, the rest is a still hold.

export const AzEnd: React.FC<{s: AzEndScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, width, height, portrait} = useA();
  const p1 = easeOut(c01(t / 0.5));
  const p2 = easeOut(c01((t - 0.45) / 0.5));
  const p3 = easeOut(c01((t - 0.9) / 0.5));
  const p4 = easeOut(c01((t - 1.3) / 0.5));
  return (
    <AbsoluteFill>
      <AzField seed={11} />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', gap: 3.2 * u, paddingBottom: height * 0.04}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 2.2 * u, opacity: p1, transform: `scale(${0.85 + 0.15 * p1})`}}>
          <Img src={staticFile(s.logo)} style={{width: (portrait ? 17 : 10) * u, height: (portrait ? 17 : 10) * u}} />
          <span style={{fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 11 : 7) * u, color: theme.text, letterSpacing: -0.02 * u}}>{s.name}</span>
        </div>
        <div style={{width: width - 16 * u, textAlign: 'center', fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 8.8 : 5.6) * u, lineHeight: 1.08, color: theme.text, opacity: p2, transform: `translateY(${(1 - p2) * 3 * u}px)`}}>
          {words(s.question, (s.emphasis ?? []).map((w) => w.toLowerCase()), theme.accent)}
        </div>
        <div style={{opacity: p3, transform: `scale(${0.9 + 0.1 * p3})`, background: theme.accent, color: theme.background, fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 10.4 : 6.6) * u, borderRadius: 3.2 * u, padding: `${1.5 * u}px ${4.2 * u}px`, boxShadow: `0 0 ${10 * u}px ${theme.accent}55`}}>{s.url}</div>
        {s.sub ? <div style={{fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 4.2 : 2.8) * u, color: theme.muted, opacity: p4}}>{s.sub}</div> : null}
      </AbsoluteFill>
      {s.note ? <div style={{position: 'absolute', left: 6 * u, right: 6 * u, bottom: height * (portrait ? 0.2 : 0.06), textAlign: 'center', fontFamily: theme.font, fontWeight: 500, fontSize: (portrait ? 2.8 : 1.9) * u, color: `${theme.muted}`, opacity: p4 * 0.9}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Word-by-word captions (spec.captions with spec.captionStyle "words"): the line is on screen for its
// window, the word being "spoken" is highlighted (green, slightly larger) by character-weighted timing.

export const AzCaptions: React.FC<{items: LnCaption[]; bottom?: number}> = ({items, bottom}) => {
  const theme = useContext(ThemeContext);
  const {t, u, portrait, height} = useA();
  const cur = items.find((c) => t >= c.start - 0.08 && t < c.end + 0.1);
  if (!cur) return null;
  const a = Math.min(c01((t - (cur.start - 0.08)) / 0.14), c01((cur.end + 0.1 - t) / 0.14));
  const ws = cur.text.split(' ');
  const total = ws.reduce((n, w) => n + w.length + 2, 0);
  const span = Math.max(0.3, (cur.end - cur.start) * 0.92);
  let acc = 0;
  const bounds = ws.map((w) => { const s0 = acc / total; acc += w.length + 2; return [cur.start + s0 * span, cur.start + (acc / total) * span]; });
  const fs = (portrait ? 6.1 : 4) * u;
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: (bottom ?? (portrait ? 0.215 : 0.07)) * height, pointerEvents: 'none'}}>
      <div style={{maxWidth: portrait ? 88 * u : 120 * u, textAlign: 'center', fontFamily: heavy(theme), fontWeight: 900, fontSize: fs, lineHeight: 1.18, opacity: a, transform: `translateY(${(1 - a) * 0.8 * u}px)`}}>
        {ws.map((w, i) => {
          const on = t >= bounds[i][0] && t < bounds[i][1];
          const done = t >= bounds[i][1];
          const k = on ? 1 + 0.08 * Math.sin(c01((t - bounds[i][0]) / (bounds[i][1] - bounds[i][0])) * Math.PI) * 2 : 1;
          return (
            <span key={i} style={{display: 'inline-block', marginRight: 0.28 * fs, color: on ? theme.accent : theme.text, opacity: on || done ? 1 : 0.72, transform: `scale(${k})`, textShadow: `0 0.4vh 1.6vh rgba(0,0,0,0.85), 0 0 0.6vh rgba(0,0,0,0.9)`, WebkitTextStroke: `${0.12 * u}px rgba(7,23,42,0.9)`, paintOrder: 'stroke fill' as never}}>{w}</span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Cover (blog / link preview, 16:9 or any): brand + headline + domain on one side, a cluster of crests
// on the other. A still, no motion needed (but it breathes slightly).

export const AzCover: React.FC<{s: AzCoverScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, width, height, portrait} = useA();
  const em = (s.emphasis ?? []).map((w) => w.toLowerCase());
  const logos = s.logos;
  const cols = 3;
  const cell = portrait ? width * 0.3 : height * 0.27;
  const gridW = cell * cols + cell * 0.12 * (cols - 1);
  const gx = portrait ? (width - gridW) / 2 : width - gridW - width * 0.05;
  const gy = portrait ? height * 0.52 : (height - (cell * 3 + cell * 0.24)) / 2;
  return (
    <AbsoluteFill>
      <AzField seed={2} />
      <div style={{position: 'absolute', left: gx, top: gy, width: gridW, display: 'flex', flexWrap: 'wrap', gap: cell * 0.12}}>
        {logos.slice(0, 9).map((f, i) => {
          const r = Math.floor(i / cols), c = i % cols;
          const hero = i === 4;
          return (
            <div key={i} style={{width: cell, height: cell, borderRadius: cell * 0.22, background: hero ? `${theme.accent}22` : `${theme.text}0C`, border: `${0.25 * u}px solid ${hero ? theme.accent + 'AA' : theme.text + '18'}`, display: 'flex', justifyContent: 'center', alignItems: 'center',
              boxShadow: hero ? `0 0 ${6 * u}px ${theme.accent}55` : 'none', transform: `translateY(${Math.sin(t * 1.1 + r + c * 1.7) * 0.5 * u}px) scale(${hero ? 1.08 : 1})`}}>
              <Crest file={f} size={cell * 0.68} />
            </div>
          );
        })}
      </div>
      <div style={{position: 'absolute', left: width * 0.06, top: 0, bottom: 0, width: portrait ? width * 0.88 : width * 0.42, display: 'flex', flexDirection: 'column', justifyContent: portrait ? 'flex-start' : 'center', paddingTop: portrait ? height * 0.07 : 0, gap: 3 * u}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.8 * u}}>
          <Img src={staticFile(s.logo)} style={{width: 7.5 * u, height: 7.5 * u}} />
          <span style={{fontFamily: heavy(theme), fontWeight: 900, fontSize: 5.4 * u, color: theme.text}}>{s.name}</span>
        </div>
        <div style={{fontFamily: heavy(theme), fontWeight: 900, fontSize: (s.titleSize ?? (portrait ? 11 : 8.4)) * u, lineHeight: 1.04, letterSpacing: -0.025 * u, color: theme.text, textShadow: '0 0.8vh 3vh rgba(0,0,0,0.5)'}}>
          {words(s.title, em, theme.accent)}
        </div>
        {s.sub ? <div style={{fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 4.2 : 2.9) * u, color: theme.muted, lineHeight: 1.25}}>{s.sub}</div> : null}
        <div style={{alignSelf: 'flex-start', background: theme.accent, color: theme.background, fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 6 : 4.4) * u, borderRadius: 2.2 * u, padding: `${1 * u}px ${2.8 * u}px`, boxShadow: `0 0 ${8 * u}px ${theme.accent}55`}}>{s.url}</div>
      </div>
      {s.note ? <div style={{position: 'absolute', left: width * 0.06, bottom: height * 0.04, fontFamily: theme.font, fontSize: 1.7 * u, color: theme.muted, opacity: 0.85}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Browse: a phone browser window that makes "this is a website" obvious. The address bar types the
// URL (typeAt/typeDur), Enter ripples, a load bar runs, then the page recording plays inside. The
// page follows the action vertically (cam.y from the recording's clicks). Consecutive steps use
// `typed: true` so the same bar stays put and the page just keeps going.

const camY = (cams: {t: number; y: number}[] | undefined, t: number) => {
  if (!cams || !cams.length) return 0.3;
  const k = [...cams].sort((a, b) => a.t - b.t);
  if (t <= k[0].t) return k[0].y;
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].t) {
      const a = k[i - 1], b = k[i];
      const q = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return a.y + (b.y - a.y) * (q * q * (3 - 2 * q));
    }
  }
  return k[k.length - 1].y;
};

export const AzBrowse: React.FC<{s: AzBrowseScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, width, height, fps, portrait} = useA();
  const typed = s.typed ?? false;
  const typeAt = s.typeAt ?? 0.25;
  const typeDur = s.typeDur ?? 1.0;
  const enterAt = typeAt + typeDur + 0.35;
  const loadAt = typed ? 0 : s.loadAt ?? enterAt + 0.7;
  const url = s.url;
  const nChars = typed ? url.length : Math.round(url.length * c01((t - typeAt) / typeDur));
  const shown = url.slice(0, nChars);
  const caret = !typed && t < enterAt && Math.floor(t * 2.6) % 2 === 0;
  const loadP = typed ? 1 : c01((t - (enterAt + 0.05)) / 0.65);
  const win = {w: portrait ? width * 0.9 : width * 0.3, h: height * (portrait ? 0.62 : 0.86)};
  const wx = portrait ? (width - win.w) / 2 : width * 0.6;
  const wy = height * (portrait ? 0.19 : 0.07);
  const bar = (portrait ? 11 : 6.2) * u;
  const contentW = win.w;
  const aspect = s.aspect ?? 1170 / 2532;
  const pageH = contentW / aspect;
  const viewH = win.h - bar;
  const focus = camY(s.cam, Math.max(0, t - loadAt));
  const ty = -Math.min(Math.max(0, pageH - viewH), Math.max(0, focus * pageH - viewH * 0.5));
  const enter = typed ? 1 : easeOut(c01(t / 0.45));
  const parts = s.parts && s.parts.length ? s.parts : [{start: s.start ?? 0, duration: s.duration}];
  let from = Math.round(loadAt * fps);
  const rip = c01((t - enterAt) / 0.5);
  const capSize = (portrait ? 6.6 : 8.2) * u;
  const capTop = height * (s.captionTop ?? 0.105);
  const pageOn = t >= loadAt;
  const pageIn = typed ? 1 : easeOut(c01((t - loadAt) / 0.3));
  return (
    <AbsoluteFill>
      <AzField seed={4} />
      {s.caption ? (
        <div style={{position: 'absolute', ...(portrait ? {left: 6 * u, right: 6 * u, top: capTop, textAlign: 'center' as const} : {left: width * 0.06, width: width * 0.46, top: height * 0.3, textAlign: 'left' as const}), fontFamily: heavy(theme), fontWeight: 900, fontSize: capSize, lineHeight: 1.06, color: theme.text, textShadow: '0 0.6vh 2vh rgba(0,0,0,0.5)', opacity: easeOut(c01(t / 0.25)), transform: `translateY(${(1 - easeOut(c01(t / 0.3))) * 1.5 * u}px)`}}>
          {words(s.caption, (s.emphasis ?? []).map((w) => w.toLowerCase()), theme.accent)}
        </div>
      ) : null}
      <div style={{position: 'absolute', left: wx, top: wy + (1 - enter) * 4 * u, width: win.w, height: win.h, borderRadius: 3.2 * u, overflow: 'hidden', background: '#0A1B30', opacity: enter,
        boxShadow: `0 ${2.4 * u}px ${8 * u}px rgba(0,0,0,0.6), 0 0 ${9 * u}px ${theme.accent}30, 0 0 0 ${0.25 * u}px ${theme.text}26`}}>
        {/* browser bar */}
        <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: '#10263F', borderBottom: `1px solid ${theme.text}18`, display: 'flex', alignItems: 'center', padding: `0 ${2 * u}px`}}>
          <div style={{flex: 1, height: bar * 0.62, borderRadius: bar, background: '#183556', border: `${0.2 * u}px solid ${loadP < 1 || !typed && t < enterAt + 0.1 ? theme.accent + 'AA' : theme.text + '1F'}`, display: 'flex', alignItems: 'center', gap: 1.4 * u, padding: `0 ${2 * u}px`, position: 'relative', overflow: 'hidden'}}>
            <svg width={bar * 0.3} height={bar * 0.3} viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth="2.6" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            <span style={{fontFamily: theme.font, fontWeight: 700, fontSize: bar * 0.36, color: theme.text, letterSpacing: 0.01 * u}}>{shown}{caret ? <span style={{color: theme.accent}}>|</span> : null}</span>
            {rip > 0 && rip < 1 ? <div style={{position: 'absolute', right: bar * 0.32, top: '50%', width: bar * 0.9 * rip, height: bar * 0.9 * rip, marginTop: -bar * 0.45 * rip, marginRight: -bar * 0.45 * rip + bar * 0.2, borderRadius: '50%', border: `${0.3 * u}px solid ${theme.accent}`, opacity: 1 - rip}} /> : null}
            {loadP > 0 && loadP < 1 ? <div style={{position: 'absolute', left: 0, bottom: 0, height: 0.5 * u, width: `${loadP * 100}%`, background: theme.accent}} /> : null}
          </div>
        </div>
        {/* before the page loads: search suggestion row */}
        {!pageOn ? (
          <div style={{position: 'absolute', left: 0, right: 0, top: bar, bottom: 0, background: '#0A1B30', padding: 3 * u}}>
            {nChars > 2 ? (
              <div style={{display: 'flex', alignItems: 'center', gap: 2 * u, padding: `${1.6 * u}px ${2 * u}px`, borderRadius: 1.6 * u, background: `${theme.accent}18`, border: `1px solid ${theme.accent}55`}}>
                {s.logo ? <Img src={staticFile(s.logo)} style={{width: 6.5 * u, height: 6.5 * u}} /> : null}
                <div style={{fontFamily: theme.font, fontWeight: 800, fontSize: 3.6 * u, color: theme.text}}>{url}<div style={{fontWeight: 500, fontSize: 2.4 * u, color: theme.muted, marginTop: 0.4 * u}}>Sayta keç</div></div>
              </div>
            ) : null}
          </div>
        ) : null}
        {/* the page */}
        <div style={{position: 'absolute', left: 0, top: bar, width: contentW, height: viewH, overflow: 'hidden', opacity: pageOn ? pageIn : 0}}>
          <div style={{position: 'absolute', left: 0, top: ty, width: contentW, height: pageH}}>
            {parts.map((p, i) => {
              const dur = Math.max(1, Math.round(p.duration * fps));
              const el = (
                <Sequence key={i} from={from} durationInFrames={i === parts.length - 1 ? undefined : dur} layout="none">
                  <OffthreadVideo src={staticFile(s.file)} trimBefore={Math.round((p.start ?? 0) * fps)} muted style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'}} />
                </Sequence>
              );
              from += dur;
              return el;
            })}
          </div>
        </div>
      </div>
      {s.note ? <div style={{position: 'absolute', left: 6 * u, right: 6 * u, top: wy + win.h + 2.6 * u, textAlign: 'center', fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 3.4 : 2.3) * u, color: theme.muted}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Finish: the call to action as an address bar. The site address types itself into a big bar, a tap
// ripples, and a green "Səs ver" button lights up under it; a row of crests floats below. Everything
// has landed by ~2.2 s, the remaining time is a still hold.

export const AzFinish: React.FC<{s: AzFinishScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {t, u, width, height, portrait} = useA();
  const em = (s.emphasis ?? []).map((w) => w.toLowerCase());
  const p1 = easeOut(c01(t / 0.45));
  const p2 = easeOut(c01((t - 0.3) / 0.5));
  const typeP = c01((t - 0.7) / 0.9);
  const n = Math.round(s.url.length * typeP);
  const rip = c01((t - 1.75) / 0.55);
  const btn = easeOut(c01((t - 1.9) / 0.4));
  const pulse = t > 2.4 ? 1 + 0.025 * Math.sin((t - 2.4) * 5) : 1;
  const barW = portrait ? width - 14 * u : width * 0.4;
  const barH = (portrait ? 14 : 9.5) * u;
  const crestS = (portrait ? 11 : 9.5) * u;
  const body = (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: portrait ? 'center' : 'flex-start', gap: (portrait ? 3.6 : 2.6) * u}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 2 * u, opacity: p1}}>
        <Img src={staticFile(s.logo)} style={{width: (portrait ? 11 : 7) * u, height: (portrait ? 11 : 7) * u}} />
        <span style={{fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 9 : 5.8) * u, color: theme.text}}>{s.name}</span>
      </div>
      <div style={{textAlign: portrait ? 'center' : 'left', fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 11 : 8) * u, lineHeight: 1.04, letterSpacing: -0.02 * u, color: theme.text, opacity: p2, transform: `translateY(${(1 - p2) * 3 * u}px)`}}>
        {words(s.title, em, theme.accent, 1.0)}
      </div>
      <div style={{position: 'relative', width: barW, height: barH, borderRadius: barH, background: '#183556', border: `${0.35 * u}px solid ${theme.accent}`, boxShadow: `0 0 ${(4 + 3 * rip) * u}px ${theme.accent}66`, display: 'flex', alignItems: 'center', gap: 2.2 * u, padding: `0 ${3.4 * u}px`, opacity: p2, transform: `scale(${pulse})`}}>
        <svg width={barH * 0.36} height={barH * 0.36} viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth="2.6" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        <span style={{fontFamily: theme.font, fontWeight: 800, fontSize: barH * 0.42, color: theme.text}}>{s.url.slice(0, n)}{typeP < 1 || Math.floor(t * 2.6) % 2 === 0 && t < 2 ? <span style={{color: theme.accent}}>|</span> : null}</span>
        {rip > 0 && rip < 1 ? <div style={{position: 'absolute', right: barH * 0.6, top: '50%', width: barH * 1.4 * rip, height: barH * 1.4 * rip, marginTop: -barH * 0.7 * rip, marginRight: -barH * 0.7 * rip, borderRadius: '50%', border: `${0.4 * u}px solid ${theme.accent}`, opacity: 1 - rip}} /> : null}
      </div>
      <div style={{background: theme.accent, color: theme.background, fontFamily: heavy(theme), fontWeight: 900, fontSize: (portrait ? 8.4 : 5.6) * u, borderRadius: 3 * u, padding: `${1.5 * u}px ${5 * u}px`, opacity: btn, transform: `translateY(${(1 - btn) * 2 * u}px) scale(${pulse})`, boxShadow: `0 0 ${9 * u}px ${theme.accent}55`}}>{s.button}</div>
      {s.sub ? <div style={{fontFamily: theme.font, fontWeight: 700, fontSize: (portrait ? 3.8 : 2.7) * u, color: theme.muted, opacity: btn}}>{s.sub}</div> : null}
    </div>
  );
  return (
    <AbsoluteFill>
      <AzField seed={12} />
      {portrait ? (
        <AbsoluteFill style={{alignItems: 'center', justifyContent: 'flex-start', paddingTop: height * 0.135}}>{body}</AbsoluteFill>
      ) : (
        <div style={{position: 'absolute', left: width * 0.07, top: 0, bottom: 0, display: 'flex', alignItems: 'center'}}>{body}</div>
      )}
      <div style={{position: 'absolute', ...(portrait ? {left: 6 * u, right: 6 * u, top: height * 0.675, justifyContent: 'center'} : {right: width * 0.06, top: 0, bottom: 0, width: crestS * 3 + 2.4 * u * 2, alignContent: 'center', justifyContent: 'center'}), display: 'flex', flexWrap: 'wrap', gap: 2.4 * u, opacity: easeOut(c01((t - 1.2) / 0.6))}}>
        {s.logos.slice(0, portrait ? 6 : 9).map((f, i) => (
          <div key={i} style={{width: crestS, height: crestS, display: 'flex', justifyContent: 'center', alignItems: 'center', transform: `translateY(${t < 2.4 ? (1 - easeOut(c01((t - 1.2 - i * 0.07) / 0.5))) * 4 * u : Math.sin(t * 1.4 + i) * 0.35 * u}px)`}}>
            <Crest file={f} size={crestS} />
          </div>
        ))}
      </div>
      {s.note ? <div style={{position: 'absolute', left: 6 * u, right: portrait ? 6 * u : width * 0.4, bottom: height * (portrait ? 0.2 : 0.05), textAlign: portrait ? 'center' : 'left', fontFamily: theme.font, fontWeight: 500, fontSize: (portrait ? 2.8 : 1.9) * u, color: theme.muted, opacity: btn * 0.9}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};
