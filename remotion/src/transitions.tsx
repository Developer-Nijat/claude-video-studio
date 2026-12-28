// Cinematic scene changes. `expand` / `shrink` tie two scenes together through one rectangle (a card or a
// button becomes the next scene, or the scene folds back into a card); the others are fast camera moves that
// look best with the composition's motionBlur on.
import React, {useId} from 'react';
import {AbsoluteFill, Easing, useVideoConfig} from 'remotion';
import type {TransitionPresentation, TransitionPresentationComponentProps} from '@remotion/transitions';
import type {TransitionSpec} from './types';

type Rect = [number, number, number, number]; // x, y, w, h as fractions of the frame
type Props = {rect: Rect; radius: number; direction: NonNullable<TransitionSpec['direction']>};
type P = TransitionPresentationComponentProps<Props>;

const glide = Easing.bezier(0.7, 0, 0.18, 1);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/** The scene that owns the rectangle: zooms so that the rectangle lands on `to`. */
const Zoomed: React.FC<{rect: Rect; to: Rect; dim: number; blur: number; children: React.ReactNode}> = ({rect, to, dim, blur, children}) => {
  const {width, height} = useVideoConfig();
  const k = Math.max(to[2] / rect[2], to[3] / rect[3]);
  const x = (to[0] + to[2] / 2 - (rect[0] + rect[2] / 2) * k) * width;
  const y = (to[1] + to[3] / 2 - (rect[1] + rect[3] / 2) * k) * height;
  return <AbsoluteFill style={{transformOrigin: '0 0', transform: `translate(${x}px, ${y}px) scale(${k})`, filter: `brightness(${1 - dim}) blur(${blur / k}px)`}}>{children}</AbsoluteFill>;
};

/** The scene that lives inside the rectangle while it grows or shrinks. */
const Inside: React.FC<{at: Rect; radius: number; opacity: number; children: React.ReactNode}> = ({at, radius, opacity, children}) => {
  const {width, height} = useVideoConfig();
  const k = Math.max(at[2], at[3]); // cover the rectangle without stretching
  return (
    <div style={{position: 'absolute', left: at[0] * width, top: at[1] * height, width: at[2] * width, height: at[3] * height, borderRadius: radius, overflow: 'hidden', opacity, boxShadow: `0 ${height * 0.02}px ${height * 0.07}px rgba(0,0,0,0.4)`}}>
      <div style={{position: 'absolute', width, height, left: ((at[2] - k) * width) / 2, top: ((at[3] - k) * height) / 2, transformOrigin: '0 0', transform: `scale(${k})`}}>{children}</div>
    </div>
  );
};

const FULL: Rect = [0, 0, 1, 1];
const between = (a: Rect, b: Rect, k: number): Rect => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k), mix(a[3], b[3], k)];

const Expand: React.FC<P> = ({children, presentationDirection, presentationProgress, passedProps: {rect, radius}}) => {
  const p = glide(presentationProgress);
  const at = between(rect, FULL, p);
  if (presentationDirection === 'exiting') return <Zoomed rect={rect} to={at} dim={0.35 * p} blur={14 * p}>{children}</Zoomed>;
  return <Inside at={at} radius={radius * (1 - ramp(p, 0.75, 1))} opacity={ramp(presentationProgress, 0.02, 0.3)}>{children}</Inside>;
};

const Shrink: React.FC<P> = ({children, presentationDirection, presentationProgress, passedProps: {rect, radius}}) => {
  const p = glide(presentationProgress);
  const at = between(FULL, rect, p);
  // the leaving scene must stay on top of the one it folds into
  if (presentationDirection === 'exiting') return <AbsoluteFill style={{zIndex: 2}}><Inside at={at} radius={radius * ramp(p, 0, 0.25)} opacity={1 - ramp(presentationProgress, 0.7, 0.98)}>{children}</Inside></AbsoluteFill>;
  return <Zoomed rect={rect} to={at} dim={0.35 * (1 - p)} blur={14 * (1 - p)}>{children}</Zoomed>;
};

const VECTOR = {'from-left': [-1, 0], 'from-right': [1, 0], 'from-top': [0, -1], 'from-bottom': [0, 1]} as const;

/** Whip pan: the camera snaps sideways; the picture smears along the move. */
const Whip: React.FC<P> = ({children, presentationDirection, presentationProgress, passedProps: {direction}}) => {
  const {width, height} = useVideoConfig();
  const id = `whip${useId().replace(/\W/g, '')}`;
  const p = glide(presentationProgress);
  const speed = Math.max(0, (glide(Math.min(1, presentationProgress + 0.02)) - glide(Math.max(0, presentationProgress - 0.02))) / 0.04);
  const [dx, dy] = VECTOR[direction];
  const shift = presentationDirection === 'exiting' ? -p : 1 - p;
  const smear = Math.min(1, speed / 2.6) * width * 0.022;
  return (
    <AbsoluteFill>
      <svg width="0" height="0" style={{position: 'absolute'}}>
        <filter id={id} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={dx ? `${smear} 0` : `0 ${smear}`} edgeMode="duplicate" /></filter>
      </svg>
      <AbsoluteFill style={{transform: `translate(${dx * shift * width}px, ${dy * shift * height}px)`, filter: smear > 0.4 ? `url(#${id})` : undefined}}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Punch through: the old scene rushes past the camera, the next one arrives from the depth. */
const ZoomBlur: React.FC<P> = ({children, presentationDirection, presentationProgress}) => {
  const p = glide(presentationProgress);
  if (presentationDirection === 'exiting') return <AbsoluteFill style={{transform: `scale(${1 + 1.1 * p})`, opacity: 1 - ramp(p, 0.35, 0.7), filter: `blur(${p * 22}px)`}}>{children}</AbsoluteFill>;
  return <AbsoluteFill style={{transform: `scale(${0.62 + 0.38 * p})`, opacity: ramp(p, 0.25, 0.6), filter: `blur(${(1 - p) * 16}px)`}}>{children}</AbsoluteFill>;
};

/** The two scenes are neighbouring faces of a slowly turning block. */
const Turn: React.FC<P> = ({children, presentationDirection, presentationProgress, passedProps: {direction}}) => {
  const {width, height} = useVideoConfig();
  const p = Easing.bezier(0.65, 0, 0.3, 1)(presentationProgress);
  const [dx, dy] = VECTOR[direction];
  const deg = 90 * (presentationDirection === 'exiting' ? -p : 1 - p);
  const half = (dx ? width : height) / 2;
  const rot = dx ? `rotateY(${dx * deg}deg)` : `rotateX(${-dy * deg}deg)`;
  const back = Math.sin(Math.PI * p) * half * 0.35;
  return (
    <AbsoluteFill style={{perspective: width * 1.4}}>
      <AbsoluteFill style={{transform: `translateZ(${-half - back}px) ${rot} translateZ(${half}px)`, backfaceVisibility: 'hidden', filter: `brightness(${1 - Math.abs(deg) / 160})`}}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

const VIEWS = {expand: Expand, shrink: Shrink, whip: Whip, zoomblur: ZoomBlur, turn: Turn};

/** The cinematic presentation of a transition spec, or null when it is one of the classic types. */
export const cinematic = (t: TransitionSpec): TransitionPresentation<Props> | null => {
  if (!(t.type in VIEWS)) return null;
  return {component: VIEWS[t.type as keyof typeof VIEWS], props: {rect: t.rect ?? [0.35, 0.35, 0.3, 0.3], radius: t.radius ?? 28, direction: t.direction ?? 'from-right'}};
};
