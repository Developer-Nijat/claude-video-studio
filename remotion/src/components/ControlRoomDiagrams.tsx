// Control room explainer cards: one AI call and its result, AI outcomes branching to board stages, cases
// moving between pipelines by rules, campaign types, and a call funnel. Same backdrop and helpers as
// ControlRoom.tsx; every label comes from the spec (the product's own vocabulary and demo numbers).
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {CrAiCallScene, CrFlowScene, CrFunnelScene, CrOutcomesScene, CrTypesScene} from '../types';
import {Backdrop, Card, Eyebrow, Headline, Icon, MONO, Wave, clamp, ease, fmtNum, tint, toneColor, useUnits} from './ControlRoom';

const Head: React.FC<{eyebrow?: string; title: string; emphasis?: string[]}> = ({eyebrow, title, emphasis}) => {
  const {u} = useUnits();
  return (
    <div style={{position: 'absolute', left: 6 * u, right: 6 * u, top: 5.5 * u}}>
      <Eyebrow text={eyebrow} />
      <Headline title={title} emphasis={emphasis} size={4.8 * u} delay={0.2} />
    </div>
  );
};

const mmss = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** One AI call: the call card talks (waveform, timer), then the result card fills fact by fact. */
export const CrAiCall: React.FC<{s: CrAiCallScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const top = 24 * u;
  const ph = height - top - 7 * u;
  const lw = width * 0.36;
  const lx = 6 * u;
  const rx = lx + lw + 3 * u;
  const rw = width - rx - 6 * u;
  const callIn = spring({frame: frame - 0.3 * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
  const talkEnd = 3.6;
  const talking = t > 0.9 && t < talkEnd;
  const amp = talking ? interpolate(t, [0.9, 1.3, talkEnd - 0.3, talkEnd], [0, 1, 1, 0], clamp) : 0;
  const secs = (s.seconds ?? 120) * interpolate(t, [0.9, talkEnd], [0, 1], clamp);
  const done = interpolate(t, [talkEnd, talkEnd + 0.4], [0, 1], clamp);
  const ring = (t * 1.2) % 1;
  const resIn = spring({frame: frame - 0.6 * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
  const factsAt = talkEnd + 0.2;
  const summaryAt = factsAt + s.facts.length * 0.4 + 0.2;
  const summary = s.summary ?? '';
  const typed = Math.round(summary.length * interpolate(t, [summaryAt, summaryAt + 1.6], [0, 1], clamp));
  const stageIn = spring({frame: frame - (summaryAt + 1.7) * fps, fps, config: {damping: 16, stiffness: 120}});
  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      <Card glow={talking ? 0.8 : 0.25} style={{position: 'absolute', left: lx, top, width: lw, height: ph, padding: 3 * u, opacity: callIn, transform: `translateY(${(1 - callIn) * 2 * u}px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'}}>
        <div style={{position: 'absolute', left: 3 * u, top: 3 * u, fontFamily: MONO, fontSize: 1.4 * u, letterSpacing: 0.1 * u, color: theme.muted}}>AI zəng</div>
        <div style={{position: 'relative', width: 13 * u, height: 13 * u}}>
          {talking ? [0, 0.5].map((o) => {
            const r = (ring + o) % 1;
            return <div key={o} style={{position: 'absolute', inset: 0, borderRadius: '50%', border: `2px solid ${theme.accent}`, transform: `scale(${1 + r * 0.6})`, opacity: 1 - r}} />;
          }) : null}
          <div style={{position: 'absolute', inset: 0, borderRadius: '50%', background: `linear-gradient(135deg, ${theme.accent}, ${theme.accent2 ?? theme.accent})`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            <Icon name="ai" size={6.4 * u} color="#FFFFFF" />
          </div>
        </div>
        <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 3.4 * u, color: theme.text, marginTop: 2.2 * u}}>{s.customer}</div>
        {s.sub ? <div style={{fontFamily: MONO, fontSize: 1.45 * u, color: theme.muted, marginTop: 0.7 * u}}>{s.sub}</div> : null}
        <div style={{marginTop: 2.6 * u}}><Wave width={lw - 8 * u} height={8 * u} bars={44} amp={amp} seed={2} /></div>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.2 * u, marginTop: 2 * u}}>
          {done > 0 ? <Icon name="check" size={2.2 * u} color={theme.accent} stroke={2.8} /> : <div style={{width: 1 * u, height: 1 * u, borderRadius: '50%', background: '#F87171'}} />}
          <div style={{fontFamily: MONO, fontSize: 2 * u, color: theme.text}}>{mmss(secs)}</div>
        </div>
      </Card>
      <Card style={{position: 'absolute', left: rx, top, width: rw, height: ph, padding: `${3 * u}px ${3.4 * u}px`, opacity: resIn, transform: `translateY(${(1 - resIn) * 2 * u}px)`}}>
        <div style={{fontFamily: MONO, fontSize: 1.4 * u, letterSpacing: 0.1 * u, color: theme.muted}}>Nəticə</div>
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 3 * u, rowGap: 2 * u, marginTop: 2.4 * u}}>
          {s.facts.map((f, k) => {
            const p = spring({frame: frame - (factsAt + k * 0.4) * fps, fps, config: {damping: 15, stiffness: 140}});
            const c = toneColor(f.tone, theme.text);
            return (
              <div key={k} style={{opacity: Math.min(1, p), transform: `scale(${0.92 + 0.08 * Math.min(1, p)})`, transformOrigin: 'left center'}}>
                <div style={{fontFamily: MONO, fontSize: 1.35 * u, color: theme.muted, marginBottom: 0.7 * u}}>{f.label}</div>
                <div style={{display: 'inline-block', fontFamily: theme.font, fontWeight: 600, fontSize: 2.4 * u, color: c, padding: `${0.5 * u}px ${1.3 * u}px`, borderRadius: 0.8 * u, background: f.tone ? tint(c, 0.13) : 'transparent', border: f.tone ? `1px solid ${tint(c, 0.4)}` : 'none', marginLeft: f.tone ? 0 : 0}}>{f.value}</div>
              </div>
            );
          })}
        </div>
        {summary ? (
          <div style={{marginTop: 3 * u, paddingTop: 2.2 * u, borderTop: `1px solid ${tint(theme.text, 0.12)}`, opacity: t > summaryAt - 0.1 ? 1 : 0}}>
            <div style={{fontFamily: MONO, fontSize: 1.35 * u, color: theme.muted, marginBottom: 1 * u}}>Zəngin xülasəsi</div>
            <div style={{fontFamily: theme.font, fontSize: 2.4 * u, lineHeight: 1.4, color: theme.text, minHeight: 7 * u}}>
              {summary.slice(0, typed)}
              {typed < summary.length ? <span style={{color: theme.accent}}>|</span> : null}
            </div>
          </div>
        ) : null}
        {s.stage ? (
          <div style={{position: 'absolute', left: 3.4 * u, bottom: 3 * u, display: 'flex', alignItems: 'center', gap: 1.2 * u, opacity: Math.min(1, stageIn), transform: `translateX(${(1 - Math.min(1, stageIn)) * -3 * u}px)`}}>
            <div style={{fontFamily: MONO, fontSize: 1.4 * u, color: theme.muted}}>Mərhələ</div>
            <div style={{fontFamily: theme.font, fontSize: 1.9 * u, color: theme.muted}}>→</div>
            <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.2 * u, color: '#06201E', background: theme.accent, padding: `${0.5 * u}px ${1.4 * u}px`, borderRadius: 0.8 * u}}>{s.stage}</div>
          </div>
        ) : null}
      </Card>
    </AbsoluteFill>
  );
};

/** Point on a quadratic Bézier. */
const qPoint = (a: [number, number], c: [number, number], b: [number, number], p: number): [number, number] => {
  const m = 1 - p;
  return [m * m * a[0] + 2 * m * p * c[0] + p * p * b[0], m * m * a[1] + 2 * m * p * c[1] + p * p * b[1]];
};

/** One AI call node on the left; each result branches to its board stage on the right. */
export const CrOutcomes: React.FC<{s: CrOutcomesScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const n = s.items.length;
  const areaTop = 25 * u;
  const areaH = height - areaTop - 6 * u;
  const src: [number, number] = [width * 0.22, areaTop + areaH / 2];
  const ix = width * 0.56;
  const iw = width - ix - 6 * u;
  const ih = Math.min(10.5 * u, (areaH - (n - 1) * 1.6 * u) / n);
  const rowY = (k: number) => areaTop + (areaH - (n * ih + (n - 1) * 1.6 * u)) / 2 + k * (ih + 1.6 * u) + ih / 2;
  const srcIn = spring({frame: frame - 0.4 * fps, fps, config: {damping: 14, stiffness: 120}});
  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {s.items.map((it, k) => {
          const b: [number, number] = [ix - 1 * u, rowY(k)];
          const a: [number, number] = [src[0] + 9 * u, src[1]];
          const c: [number, number] = [(a[0] + b[0]) / 2, b[1]];
          const draw = interpolate(t, [0.9 + k * 0.18, 1.6 + k * 0.18], [0, 1], {...clamp, easing: ease});
          const col = toneColor(it.tone, theme.accent);
          const pts = Array.from({length: 25}, (_, i) => qPoint(a, c, b, (i / 24) * draw));
          const dotP = ((t - 1.8 - k * 0.37) / 1.6) % 1;
          const dot = t > 1.8 + k * 0.37 ? qPoint(a, c, b, dotP < 0 ? dotP + 1 : dotP) : null;
          return (
            <g key={k}>
              <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={tint(col, 0.55)} strokeWidth={2} />
              {dot ? <circle cx={dot[0]} cy={dot[1]} r={0.55 * u} fill={col} /> : null}
            </g>
          );
        })}
      </svg>
      <div style={{position: 'absolute', left: src[0] - 9 * u, top: src[1] - 9 * u, width: 18 * u, height: 18 * u, borderRadius: '50%', background: `linear-gradient(135deg, ${theme.accent}, ${theme.accent2 ?? theme.accent})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', transform: `scale(${srcIn})`, boxShadow: `0 0 ${4 * u}px ${tint(theme.accent, 0.4)}`}}>
        <Icon name="ai" size={5.4 * u} color="#FFFFFF" />
        <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.1 * u, color: '#FFFFFF', marginTop: 0.6 * u}}>{s.source}</div>
      </div>
      {s.sourceSub ? <div style={{position: 'absolute', left: src[0] - 14 * u, width: 28 * u, top: src[1] + 10.5 * u, textAlign: 'center', fontFamily: MONO, fontSize: 1.4 * u, color: theme.muted, opacity: srcIn}}>{s.sourceSub}</div> : null}
      {s.items.map((it, k) => {
        const p = spring({frame: frame - (1.4 + k * 0.18) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.5 * fps)});
        const col = toneColor(it.tone, theme.accent);
        return (
          <Card key={k} style={{position: 'absolute', left: ix, top: rowY(k) - ih / 2, width: iw, height: ih, display: 'flex', alignItems: 'center', gap: 1.8 * u, padding: `0 ${2.4 * u}px`, opacity: p, transform: `translateX(${(1 - p) * 3 * u}px)`, borderLeft: `${0.5 * u}px solid ${col}`}}>
            <div style={{flex: 1}}>
              <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.5 * u, color: theme.text}}>{it.label}</div>
              {it.sub ? <div style={{fontFamily: theme.font, fontSize: 1.7 * u, color: theme.muted, marginTop: 0.4 * u}}>{it.sub}</div> : null}
            </div>
            {it.value ? <div style={{fontFamily: MONO, fontSize: 2.2 * u, color: col}}>{it.value}</div> : null}
          </Card>
        );
      })}
    </AbsoluteFill>
  );
};

/** Pipelines left to right; rule labels on the arrows; a case chip travels along. */
export const CrFlow: React.FC<{s: CrFlowScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const n = s.stages.length;
  const gx = 6 * u;
  const arrowW = 24 * u;
  const bw = (width - 2 * gx - (n - 1) * arrowW) / n;
  const bh = 26 * u;
  const by = 29 * u + (height - 29 * u - 8 * u - bh) / 2;
  const cy = by + bh / 2;
  const bx = (k: number) => gx + k * (bw + arrowW);
  const hop = 1.4;
  const start = 1.6;
  const pos = interpolate(t, [start, start + (n - 1) * hop], [0, n - 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const chipX = bx(Math.floor(pos)) + bw / 2 + (pos % 1) * (bw + arrowW);
  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      {s.stages.map((st, k) => {
        const p = spring({frame: frame - (0.45 + k * 0.2) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.55 * fps)});
        const here = Math.abs(pos - k) < 0.35 && t > start - 0.2;
        return (
          <Card key={k} glow={here ? 1 : 0} style={{position: 'absolute', left: bx(k), top: by, width: bw, height: bh, padding: 2.6 * u, opacity: p, transform: `translateY(${(1 - p) * 2 * u}px)`, display: 'flex', flexDirection: 'column', overflow: 'hidden', overflowWrap: 'anywhere'}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 1 * u}}>
              <Icon name={st.ai ? 'ai' : 'phone'} size={2.4 * u} color={theme.accent} />
              {st.ai ? <div style={{fontFamily: MONO, fontSize: 1.2 * u, color: '#06201E', background: theme.accent, borderRadius: 0.5 * u, padding: `${0.15 * u}px ${0.6 * u}px`}}>AI</div> : null}
            </div>
            <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 3.2 * u, color: theme.text, marginTop: 1.6 * u, lineHeight: 1.1}}>{st.label}</div>
            {st.sub ? <div style={{fontFamily: theme.font, fontSize: 1.8 * u, color: theme.muted, marginTop: 0.8 * u, lineHeight: 1.3}}>{st.sub}</div> : null}
            <div style={{flex: 1}} />
            {st.value ? <div style={{fontFamily: MONO, fontSize: 2 * u, color: theme.accent}}>{st.value}</div> : null}
          </Card>
        );
      })}
      {Array.from({length: n - 1}, (_, k) => {
        const x0 = bx(k) + bw + 1.2 * u;
        const x1 = bx(k + 1) - 1.2 * u;
        const d = interpolate(t, [0.9 + k * 0.25, 1.4 + k * 0.25], [0, 1], {...clamp, easing: ease});
        const link = s.links?.[k];
        return (
          <React.Fragment key={k}>
            <div style={{position: 'absolute', left: x0, top: cy - 1, width: (x1 - x0) * d, height: 2, background: tint(theme.accent, 0.7)}} />
            <div style={{position: 'absolute', left: x1 - 1.2 * u, top: cy - 0.8 * u, width: 0, height: 0, borderTop: `${0.8 * u}px solid transparent`, borderBottom: `${0.8 * u}px solid transparent`, borderLeft: `${1.2 * u}px solid ${tint(theme.accent, 0.7)}`, opacity: d > 0.95 ? 1 : 0}} />
            {link ? (
              <div style={{position: 'absolute', left: x0 - 2 * u, width: x1 - x0 + 4 * u, top: cy - 6.8 * u, textAlign: 'center', opacity: d}}>
                <div style={{fontFamily: MONO, fontSize: 1.45 * u, color: theme.accent}}>{link.label}</div>
                {link.sub ? <div style={{fontFamily: theme.font, fontSize: 1.5 * u, color: theme.muted, marginTop: 0.4 * u, lineHeight: 1.25}}>{link.sub}</div> : null}
              </div>
            ) : null}
          </React.Fragment>
        );
      })}
      {s.token && t > start - 0.3 ? (
        <div style={{position: 'absolute', left: chipX - 5.5 * u, top: by + bh + 2 * u, width: 11 * u, textAlign: 'center', fontFamily: MONO, fontSize: 1.5 * u, color: '#06201E', background: theme.accent, borderRadius: 2 * u, padding: `${0.5 * u}px 0`, opacity: interpolate(t, [start - 0.3, start], [0, 1], clamp)}}>
          {s.token}
        </div>
      ) : null}
      {s.note ? <div style={{position: 'absolute', left: gx, bottom: 4 * u, fontFamily: MONO, fontSize: 1.3 * u, color: theme.muted}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

/** Campaign types as a row of cards, the first lit. */
export const CrTypes: React.FC<{s: CrTypesScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const n = s.items.length;
  const gx = 6 * u;
  const gap = 2 * u;
  const cw = (width - 2 * gx - (n - 1) * gap) / n;
  const ch = s.items.some((it) => it.sub) ? 32 * u : 25 * u;
  const cy = 24 * u + (height - 24 * u - 8 * u - ch) / 2;
  const sweep = interpolate(frame / fps, [1.6, 1.6 + n * 0.45], [0, n], clamp);
  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      {s.items.map((it, k) => {
        const p = spring({frame: frame - (0.45 + k * 0.15) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.55 * fps)});
        const lit = Math.max(0, 1 - Math.abs(sweep - k - 0.5) * 1.6);
        const first = k === 0 ? interpolate(sweep, [n - 0.2, n], [0, 1], clamp) : 0;
        const glow = Math.max(lit, first);
        return (
          <Card key={k} glow={glow} style={{position: 'absolute', left: gx + k * (cw + gap), top: cy, width: cw, height: ch, padding: 2.6 * u, opacity: p, transform: `translateY(${(1 - p) * 2.5 * u}px)`}}>
            <div style={{width: 7 * u, height: 7 * u, borderRadius: 1.6 * u, background: tint(theme.accent, 0.12 + 0.3 * glow), display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              <Icon name={it.icon} size={3.6 * u} color={theme.accent} />
            </div>
            <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 2.9 * u, color: theme.text, marginTop: 3 * u, lineHeight: 1.15}}>{it.label}</div>
            {it.sub ? <div style={{fontFamily: theme.font, fontSize: 1.85 * u, color: theme.muted, marginTop: 1.2 * u, lineHeight: 1.35}}>{it.sub}</div> : null}
          </Card>
        );
      })}
      {s.note ? <div style={{position: 'absolute', left: gx, bottom: 4 * u, fontFamily: MONO, fontSize: 1.3 * u, color: theme.muted}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

/** Call funnel: bars grow to their share of the first, an aside stat on the right. */
export const CrFunnel: React.FC<{s: CrFunnelScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const gx = 6 * u;
  const areaW = s.aside ? width * 0.6 : width - 2 * gx;
  const n = s.items.length;
  const rowH = Math.min(13 * u, (height - 27 * u - 8 * u) / n);
  const top = Math.max(27 * u, (height - n * rowH) / 2 + 5 * u);
  const max = Math.max(Number.EPSILON, ...s.items.map((it) => it.value));
  const asideIn = spring({frame: frame - (0.8 + n * 0.3) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      {s.items.map((it, k) => {
        const d = 0.6 + k * 0.3;
        const g = interpolate(t, [d, d + 1.1], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
        const col = toneColor(it.tone, theme.accent);
        const w = Math.max(2 * u, areaW * (it.value / max) * g);
        return (
          <div key={k} style={{position: 'absolute', left: gx, top: top + k * rowH, width: areaW, opacity: interpolate(t, [d - 0.2, d], [0, 1], clamp)}}>
            <div style={{display: 'flex', justifyContent: 'space-between', fontFamily: theme.font, fontSize: 2.2 * u, color: tint(theme.text, 0.85), marginBottom: 0.9 * u}}>
              <span>{it.label}</span>
              <span style={{fontFamily: MONO, color: col}}>{it.display ?? fmtNum(it.value * g)}</span>
            </div>
            <div style={{height: 3.6 * u, borderRadius: 1 * u, background: tint(theme.text, 0.06)}}>
              <div style={{width: w, height: '100%', borderRadius: 1 * u, background: `linear-gradient(90deg, ${tint(col, 0.55)}, ${col})`}} />
            </div>
          </div>
        );
      })}
      {s.aside ? (
        <Card glow={asideIn} style={{position: 'absolute', left: gx + areaW + 5 * u, right: gx, top, height: n * rowH - 3 * u, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', opacity: asideIn}}>
          <Icon name="clock" size={4.4 * u} color={theme.accent} />
          <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 7.4 * u, color: theme.text, marginTop: 1.6 * u, fontVariantNumeric: 'tabular-nums'}}>{s.aside.value}</div>
          <div style={{fontFamily: theme.font, fontSize: 2.2 * u, color: theme.muted, marginTop: 0.6 * u, textAlign: 'center'}}>{s.aside.label}</div>
        </Card>
      ) : null}
      {s.note ? <div style={{position: 'absolute', left: gx, bottom: 4 * u, fontFamily: MONO, fontSize: 1.3 * u, color: theme.muted}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};
