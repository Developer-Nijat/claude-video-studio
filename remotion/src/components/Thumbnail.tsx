// Thumbnail / cover image (rendered as a still by `studio thumbnail`): a real frame from the footage,
// full bleed, with a big heading, accent words, an optional badge and logo. Readable at phone size.
import React, {useContext} from 'react';
import {AbsoluteFill, Img, staticFile, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {ThumbScene} from '../types';

const words = (text: string) => text.split(/(\s+)/);

export const Thumb: React.FC<{s: ThumbScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {width, height} = useVideoConfig();
  const portrait = height > width * 1.2;
  const u = Math.min(width, height) / 100;
  const layout = s.layout ?? (portrait ? 'bottom' : 'left');
  const em = new Set((s.emphasis ?? []).map((w) => w.toLowerCase()));
  const size = (s.titleSize ?? (portrait ? 11 : 13)) * u;
  const zoom = s.zoom ?? 1.06;
  const fx = (s.focusX ?? 0.5) * 100;
  const fy = (s.focusY ?? 0.5) * 100;
  const shade =
    layout === 'left'
      ? 'linear-gradient(90deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.55) 42%, rgba(0,0,0,0) 72%)'
      : layout === 'bottom'
        ? 'linear-gradient(0deg, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.6) 45%, rgba(0,0,0,0) 75%)'
        : 'radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.25) 70%)';
  const box: React.CSSProperties =
    layout === 'left'
      ? {left: 6 * u, top: 0, bottom: 0, width: '58%', justifyContent: 'center', alignItems: 'flex-start', textAlign: 'left'}
      : layout === 'bottom'
        ? {left: 6 * u, right: 6 * u, bottom: (portrait ? 30 : 9) * u, justifyContent: 'flex-end', alignItems: 'center', textAlign: 'center'}
        : {left: 6 * u, right: 6 * u, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', textAlign: 'center'};
  return (
    <AbsoluteFill style={{backgroundColor: theme.background, overflow: 'hidden'}}>
      <Img
        src={staticFile(s.file)}
        style={{width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${fx}% ${fy}%`, transform: `scale(${zoom})`, transformOrigin: `${fx}% ${fy}%`, filter: `saturate(${s.saturate ?? 1.15}) contrast(1.05)`}}
      />
      <AbsoluteFill style={{background: shade}} />
      {/* lang drives language-aware uppercase (Azerbaijani i -> İ) */}
      <div lang={s.lang} style={{position: 'absolute', display: 'flex', flexDirection: 'column', gap: 2.2 * u, ...box}}>
        {s.badge ? (
          <div style={{alignSelf: layout === 'left' ? 'flex-start' : 'center', background: theme.accent, color: theme.background, fontFamily: theme.headingFont, fontWeight: 800, fontSize: 3.4 * u, padding: `${0.8 * u}px ${2 * u}px`, borderRadius: 1.4 * u, letterSpacing: 0.05 * u, textTransform: 'uppercase', boxShadow: `0 ${0.6 * u}px ${2 * u}px rgba(0,0,0,0.45)`}}>
            {s.badge}
          </div>
        ) : null}
        <div style={{fontFamily: theme.headingFont, fontWeight: 900, fontSize: size, lineHeight: 1.02, color: theme.text, letterSpacing: -0.02 * size, textTransform: s.uppercase === false ? 'none' : 'uppercase', WebkitTextStroke: `${0.12 * u}px rgba(0,0,0,0.6)`, textShadow: `0 ${0.5 * u}px ${2.4 * u}px rgba(0,0,0,0.75)`, whiteSpace: 'pre-wrap'}}>
          {words(s.title).map((w, i) => (
            <span key={i} style={{color: em.has(w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')) ? theme.accent : undefined}}>
              {w}
            </span>
          ))}
        </div>
        {s.subtitle ? (
          <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: size * 0.34, color: theme.text, opacity: 0.92, textShadow: `0 ${0.3 * u}px ${1.4 * u}px rgba(0,0,0,0.8)`}}>{s.subtitle}</div>
        ) : null}
      </div>
      {s.logo ? (
        <Img src={staticFile(s.logo)} style={{position: 'absolute', right: 4 * u, top: 4 * u, width: (portrait ? 16 : 11) * u, filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.5))'}} />
      ) : null}
    </AbsoluteFill>
  );
};
