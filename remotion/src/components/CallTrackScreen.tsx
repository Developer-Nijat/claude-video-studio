// Call track scenes with an app recording: a flat window (whole page, at most a 1.0 -> 1.04 push) with the
// status badge in its corner, and the "badge is on the screen but not in the recording" comparison.
import React, {useContext} from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {CtBadgeScene, CtBadgeState, CtScreenScene} from '../types';
import {Backdrop, Box, Headline, StatusBadge, Strip, clamp, tint, useIn, useLayout} from './CallTrack';
import {Screen} from './Promo';

/** The badge state shown at scene second t, or null before the first one. */
const badgeAt = (badge: CtBadgeState[] | undefined, t: number): CtBadgeState | null =>
  [...(badge ?? [])].sort((a, b) => a.at - b.at).reduce<CtBadgeState | null>((cur, b) => (b.at <= t ? b : cur), null);

interface WindowProps {
  s: CtScreenScene | CtBadgeScene;
  box: Box; // the window, bar included
  bar: number;
  label?: string;
  badge?: CtBadgeState | null;
  badgeSize: number;
  push?: number;
}

const AppWindow: React.FC<WindowProps> = ({s, box, bar, label, badge, badgeSize, push = 1}) => {
  const theme = useContext(ThemeContext);
  return (
    <div style={{position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, background: '#2C2C2C', boxShadow: `0 0 0 1px ${tint(theme.text, 0.2)}, 0 ${bar * 0.6}px ${bar * 1.6}px rgba(0,0,0,0.45)`}}>
      <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bar, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: bar * 0.45, fontFamily: theme.font, fontSize: bar * 0.42, color: theme.muted}}>{label}</div>
      <div style={{position: 'absolute', left: 0, top: bar, width: box.w, height: box.h - bar, overflow: 'hidden', background: '#FFFFFF'}}>
        <div style={{position: 'absolute', inset: 0, transform: `scale(${push})`}}><Screen s={s} /></div>
      </div>
      {badge ? <div style={{position: 'absolute', left: 0, top: 0}}><StatusBadge text={badge.text} hold={badge.hold} size={badgeSize} /></div> : null}
    </div>
  );
};

/** Largest window with the recording's aspect inside `area`, centred in it. */
const fit = (area: Box, aspect: number, bar: number): Box => {
  const w = Math.min(area.w, (area.h - bar) * aspect);
  const h = w / aspect + bar;
  return {x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h};
};

/** App recording in a window beside (side) or under (wide, portrait) the headline. */
export const CtScreen: React.FC<{s: CtScreenScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const l = useLayout(!!s.strip);
  const {u, portrait} = l;
  const enter = useIn(0.05, 0.6);
  const push = interpolate(frame, [0, durationInFrames], [1, 1.04], clamp);
  const aspect = s.aspect ?? 2160 / 1216;
  const bar = (portrait ? 5 : 3.4) * u;
  const wide = !portrait && s.layout === 'wide';
  const side = !portrait && !wide;
  const left = s.side === 'left';
  const bottom = l.stage.y + l.stage.h;
  let area: Box;
  let title: Box & {size: number};
  if (side) {
    const top = 6 * u;
    const w = Math.min(l.width * 0.645, (bottom - top - bar) * aspect);
    area = {x: left ? l.margin : l.width - l.margin - w, y: top, w, h: bottom - top};
    title = {x: left ? area.x + w + 4 * u : l.margin, y: top, w: l.width - 2 * l.margin - w - 4 * u, h: area.h, size: 5.2 * u};
  } else {
    area = wide ? {...l.stage, y: 17 * u, h: bottom - 17 * u} : l.stage;
    title = l.title;
  }
  const win = fit(area, aspect, bar);
  const points = s.points ?? [];
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', inset: 0, opacity: enter, transform: `translateY(${(1 - enter) * 3 * u}px)`}}>
        <AppWindow s={s} box={win} bar={bar} label={s.label} badge={badgeAt(s.badge, frame / fps)} badgeSize={(portrait ? 2.9 : 1.95) * u} push={push} />
      </div>
      <div style={{position: 'absolute', left: title.x, top: title.y, width: title.w, height: side ? title.h : undefined, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
        <Headline text={s.title} emphasis={s.emphasis} size={title.size} delay={0.2} />
        {side && points.length ? (
          <div style={{marginTop: 3 * u}}>
            {points.map((pt, i) => {
              const p = interpolate(frame, [(1 + i * 0.7) * fps, (1.4 + i * 0.7) * fps], [0, 1], clamp);
              return (
                <div key={i} style={{display: 'flex', gap: 1.4 * u, padding: `${1.1 * u}px 0`, opacity: p, fontFamily: theme.font, fontSize: 2.5 * u, lineHeight: 1.25, color: tint(theme.text, 0.86)}}>
                  <span style={{width: 0.45 * u, flex: 'none', background: theme.text, transform: `scaleY(${p})`}} />
                  {pt}
                </div>
              );
            })}
          </div>
        ) : null}
        {s.note && side ? <div style={{marginTop: 2.4 * u, fontFamily: theme.font, fontSize: 1.6 * u, color: theme.muted}}>{s.note}</div> : null}
      </div>
      {s.strip ? <Strip s={s.strip} box={l.strip} /> : null}
    </AbsoluteFill>
  );
};

/** The same second twice: the operator's screen carries the badge, the recording does not. */
export const CtBadge: React.FC<{s: CtBadgeScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const l = useLayout(!!s.strip);
  const {u, portrait, stage} = l;
  const t = frame / fps;
  const aspect = s.aspect ?? 2160 / 1216;
  const bar = (portrait ? 4 : 3) * u;
  const cap = (portrait ? 5 : 4.6) * u;
  const gap = (portrait ? 2 : 4) * u;
  const cell = (i: number): Box => (portrait
    ? {x: stage.x, y: stage.y + i * ((stage.h + gap) / 2), w: stage.w, h: (stage.h - gap) / 2 - cap}
    : {x: stage.x + i * ((stage.w + gap) / 2), y: stage.y, w: (stage.w - gap) / 2, h: stage.h - cap});
  const a = fit(cell(0), aspect, bar);
  const b = fit(cell(1), aspect, bar);
  const inA = useIn(0.1, 0.6);
  const inB = useIn(0.5, 0.6);
  const size = (portrait ? 2.9 : 2.3) * u;
  const badge = badgeAt(s.badge, t);
  const ghost = interpolate(t, [1.6, 2.1], [0, 1], clamp);
  const caption = (text: string, box: Box, p: number): React.ReactNode => (
    <div style={{position: 'absolute', left: box.x, top: box.y + box.h + 1.3 * u, width: box.w, fontFamily: theme.font, fontSize: (portrait ? 3.2 : 2.4) * u, color: tint(theme.text, 0.85), opacity: p}}>{text}</div>
  );
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: l.title.x, top: l.title.y, width: l.title.w}}><Headline text={s.title} emphasis={s.emphasis} size={l.title.size} /></div>
      <div style={{opacity: inA}}>
        <AppWindow s={s} box={a} bar={bar} badge={badge} badgeSize={size} />
        {caption(s.left, a, inA)}
      </div>
      <div style={{opacity: inB}}>
        <AppWindow s={s} box={b} bar={bar} badgeSize={size} />
        <div style={{position: 'absolute', left: b.x, top: b.y, opacity: ghost, outline: `2px dashed ${tint(theme.text, 0.75)}`, outlineOffset: 0.5 * u}}>
          <div style={{visibility: 'hidden'}}><StatusBadge text={s.badge[0].text} size={size} /></div>
        </div>
        {caption(s.right, b, inB)}
      </div>
      {s.strip ? <Strip s={s.strip} box={l.strip} /> : null}
    </AbsoluteFill>
  );
};
