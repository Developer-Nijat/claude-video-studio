import React from 'react';
import {AbsoluteFill, Audio, Easing, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {TransitionSeries, linearTiming, TransitionPresentation, TransitionPresentationComponentProps} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {slide} from '@remotion/transitions/slide';
import {wipe} from '@remotion/transitions/wipe';
import {Spec, Scene, defaultTheme} from './types';
import {AnimatedBackground} from './components/AnimatedBackground';
import {SceneView} from './scenes';
import {MotionContext, ThemeContext, sec, totalFrames} from './shared';
import {ShaderBackdrop} from './components/ShaderBackdrop';
import {cinematic} from './transitions';
import {LnCaptions} from './components/Lens';
import {AzCaptions} from './components/Terrace';

// Bubble: the next scene grows out of a circle (a chat bubble popping open); the old one sinks back.
type BubbleProps = {x: number; y: number};
const bubbleEase = Easing.bezier(0.65, 0, 0.35, 1);
const BubbleComp: React.FC<TransitionPresentationComponentProps<BubbleProps>> = ({children, presentationDirection, presentationProgress, passedProps}) => {
  const p = bubbleEase(presentationProgress);
  if (presentationDirection === 'exiting') {
    return <AbsoluteFill style={{transform: `scale(${1 - 0.08 * p})`, filter: `brightness(${1 - 0.45 * p})`}}>{children}</AbsoluteFill>;
  }
  return (
    <AbsoluteFill style={{clipPath: `circle(${p * 125}% at ${passedProps.x * 100}% ${passedProps.y * 100}%)`}}>{children}</AbsoluteFill>
  );
};
const bubble = (x: number, y: number): TransitionPresentation<BubbleProps> => ({component: BubbleComp, props: {x, y}});

// Sweep: the next scene is revealed behind a slanted edge that runs left to right, marked by a thin accent line.
type SweepProps = {color: string};
const SweepComp: React.FC<TransitionPresentationComponentProps<SweepProps>> = ({children, presentationDirection, presentationProgress, passedProps}) => {
  const p = bubbleEase(presentationProgress);
  if (presentationDirection === 'exiting') {
    return <AbsoluteFill style={{transform: `translateX(${-4 * p}%)`}}>{children}</AbsoluteFill>;
  }
  const x = -15 + p * 130; // edge position in percent (top of the slant)
  const slant = 12;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{clipPath: `polygon(0% 0%, ${x}% 0%, ${x - slant}% 100%, 0% 100%)`}}>{children}</AbsoluteFill>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none'}}>
        <line x1={x} y1={0} x2={x - slant} y2={100} stroke={passedProps.color} strokeWidth={4} vectorEffect="non-scaling-stroke" opacity={p > 0 && p < 1 ? 1 : 0} />
      </svg>
    </AbsoluteFill>
  );
};


// Iris: the next scene opens out of a lens-shaped circle with a glowing accent rim; the old scene
// pushes forward and softens, as if the camera passes through the lens.
type IrisProps = {x: number; y: number; color: string};
const IrisComp: React.FC<TransitionPresentationComponentProps<IrisProps>> = ({children, presentationDirection, presentationProgress, passedProps}) => {
  const {width, height} = useVideoConfig();
  const p = bubbleEase(presentationProgress);
  if (presentationDirection === 'exiting') {
    return <AbsoluteFill style={{transform: `scale(${1 + 0.07 * p})`, filter: `brightness(${1 - 0.55 * p}) blur(${p * 5}px)`}}>{children}</AbsoluteFill>;
  }
  const cx = passedProps.x * width;
  const cy = passedProps.y * height;
  const rMax = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
  const r = p * rMax;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{clipPath: `circle(${r}px at ${cx}px ${cy}px)`}}>{children}</AbsoluteFill>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible'}}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={passedProps.color} strokeWidth={Math.min(width, height) * 0.006}
          opacity={Math.sin(Math.PI * p) * 0.9} style={{filter: `drop-shadow(0 0 ${Math.min(width, height) * 0.012}px ${passedProps.color})`}} />
      </svg>
    </AbsoluteFill>
  );
};

// Focus: the old scene drifts forward out of focus while the next one pulls into focus from soft.
const FocusComp: React.FC<TransitionPresentationComponentProps<Record<string, never>>> = ({children, presentationDirection, presentationProgress}) => {
  const p = bubbleEase(presentationProgress);
  if (presentationDirection === 'exiting') {
    return <AbsoluteFill style={{transform: `scale(${1 + 0.05 * p})`, filter: `blur(${p * 14}px) brightness(${1 - 0.5 * p})`}}>{children}</AbsoluteFill>;
  }
  return <AbsoluteFill style={{opacity: Math.min(1, p * 1.6), transform: `scale(${1.04 - 0.04 * p})`, filter: `blur(${(1 - p) * 14}px)`}}>{children}</AbsoluteFill>;
};

// Light sweep: a soft diagonal band of light crosses the frame; the next scene is revealed behind it.
type LightSweepProps = {color: string};
const LightSweepComp: React.FC<TransitionPresentationComponentProps<LightSweepProps>> = ({children, presentationDirection, presentationProgress, passedProps}) => {
  const p = bubbleEase(presentationProgress);
  if (presentationDirection === 'exiting') {
    return <AbsoluteFill style={{filter: `brightness(${1 + 0.4 * Math.sin(Math.PI * p)})`}}>{children}</AbsoluteFill>;
  }
  const x = -25 + p * 150;
  const slant = 18;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{clipPath: `polygon(0% 0%, ${x}% 0%, ${x - slant}% 100%, 0% 100%)`}}>{children}</AbsoluteFill>
      <AbsoluteFill style={{pointerEvents: 'none', opacity: Math.sin(Math.PI * p),
        background: `linear-gradient(105deg, transparent ${x - 16}%, ${passedProps.color}33 ${x - 6}%, rgba(255,255,255,0.55) ${x - 1}%, ${passedProps.color}33 ${x + 4}%, transparent ${x + 12}%)`,
        mixBlendMode: 'screen'}} />
    </AbsoluteFill>
  );
};

/** Loads theme.fontFiles (web fonts inside the project) before the first frame renders. */
const useFontFiles = (files: {family: string; file: string; weight?: string; style?: string}[] | undefined) => {
  const [handle] = React.useState(() => (files && files.length ? delayRender('fonts') : null));
  React.useEffect(() => {
    if (handle === null || !files) return;
    Promise.all(
      files.map((f) => {
        const face = new FontFace(f.family, `url(${staticFile(f.file)})`, {weight: f.weight ?? '400', style: f.style ?? 'normal'});
        return face.load().then((loaded) => document.fonts.add(loaded));
      }),
    )
      .catch((e) => console.error('font load failed', e))
      .finally(() => continueRender(handle));
  }, [handle, files]);
};

// Different presentations have different prop types; TransitionSeries accepts any of them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const presentation = (t: NonNullable<Scene['transition']>, accent: string): TransitionPresentation<any> => {
  const cine = cinematic(t);
  if (cine) return cine;
  if (t.type === 'sweep') return {component: SweepComp, props: {color: accent}};
  if (t.type === 'focus') return {component: FocusComp, props: {}};
  if (t.type === 'lightsweep') return {component: LightSweepComp, props: {color: accent}};
  if (t.type === 'iris') return {component: IrisComp, props: {x: t.x ?? 0.5, y: t.y ?? 0.5, color: accent}};
  if (t.type === 'slide') return slide({direction: t.direction ?? 'from-right'});
  if (t.type === 'bubble') return bubble(t.x ?? 0.5, t.y ?? 0.5);
  if (t.type === 'wipe') return wipe({direction: t.direction ?? 'from-left'});
  return fade();
};

// Seconds since the last beat -> 1 on the beat, decaying to 0 within ~0.35 s.
const beatEnvelope = (t: number, beats: number[]): number => {
  let lo = 0;
  let hi = beats.length - 1;
  let last = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= t) {
      last = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (last < 0) return 0;
  const dt = t - beats[last];
  return dt < 0.4 ? Math.exp(-dt * 10) : 0;
};

const STILL = {subframes: 1, averaged: 1, quality: 1};

export const Timeline: React.FC<Spec> = (spec) => {
  const {fps} = useVideoConfig();
  const frame = useCurrentFrame();
  const theme = {...defaultTheme, ...(spec.theme ?? {})};
  useFontFiles(theme.fontFiles);
  const total = totalFrames(spec);
  const music = spec.music;
  const vo = spec.voiceover;
  // music gain under the narration: smooth 0.25 s ramps around each spoken block
  const duckAt = (t: number): number => {
    if (!vo || !vo.regions || vo.regions.length === 0) return 1;
    const k = 1 - (vo.duck ?? 0.3);
    let m = 0;
    for (const [a, b] of vo.regions) {
      const r = Math.min((t - (a - 0.25)) / 0.25, (b + 0.4 - t) / 0.4);
      m = Math.max(m, Math.min(1, Math.max(0, r)));
    }
    return 1 - k * m;
  };
  const pulse = spec.beats && spec.beatPulse ? spec.beatPulse * beatEnvelope(frame / fps, spec.beats) : 0;
  const children: React.ReactNode[] = [];
  spec.scenes.forEach((scene, i) => {
    const t = scene.transition;
    if (i > 0 && t && t.type !== 'none') {
      children.push(
        <TransitionSeries.Transition
          key={`t${i}`}
          presentation={presentation(t, theme.accent)}
          timing={linearTiming({durationInFrames: sec(t.duration ?? 0.5, fps)})}
        />,
      );
    }
    children.push(
      <TransitionSeries.Sequence key={`s${i}`} durationInFrames={sec(scene.duration, fps)}>
        <SceneView scene={scene} transparent={!!spec.transparent} />
      </TransitionSeries.Sequence>,
    );
  });
  return (
    <MotionContext.Provider value={spec.motion ?? STILL}>
    <ThemeContext.Provider value={theme}>
      <AbsoluteFill lang={spec.lang} style={{backgroundColor: spec.transparent ? 'transparent' : theme.background}}>
        {spec.transparent ? null : theme.backdrop ? <ShaderBackdrop {...theme.backdrop} /> : <AnimatedBackground />}
        <AbsoluteFill style={{isolation: 'isolate', transform: pulse ? `scale(${1 + 0.018 * pulse})` : undefined}}>
          <TransitionSeries>{children}</TransitionSeries>
        </AbsoluteFill>
        {pulse && !spec.transparent ? (
          <AbsoluteFill
            style={{
              pointerEvents: 'none',
              background: `radial-gradient(ellipse at center, transparent 55%, ${theme.accent} 140%)`,
              opacity: 0.5 * pulse,
            }}
          />
        ) : null}
        {spec.captions && spec.captions.length ? (spec.captionStyle === 'words' ? <AzCaptions items={spec.captions} bottom={spec.captionBottom} /> : <LnCaptions items={spec.captions} bottom={spec.captionBottom} />) : null}
        {music ? (
          <Audio
            src={staticFile(music.file)}
            loop
            volume={(f) => {
              const v = music.volume ?? 0.6;
              const fi = sec(music.fadeIn ?? 0.5, fps);
              const fo = sec(music.fadeOut ?? 1.5, fps);
              return (
                v *
                duckAt(f / fps) *
                interpolate(f, [0, fi], [0, 1], {extrapolateRight: 'clamp'}) *
                interpolate(f, [total - fo, total], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
              );
            }}
          />
        ) : null}
        {(spec.sfxTracks ?? []).map((x, i) => (
          <Sequence key={`fx${i}`} from={Math.max(0, Math.round(x.at * fps))} durationInFrames={Math.max(1, total - Math.round(x.at * fps))}>
            <Audio src={staticFile(x.file)} volume={x.volume ?? 0.5} />
          </Sequence>
        ))}
        {vo ? (
          <Sequence from={Math.max(0, Math.round((vo.delay ?? 0) * fps))}>
            <Audio src={staticFile(vo.file)} startFrom={Math.round((vo.trim ?? 0) * fps)} volume={vo.volume ?? 1} />
          </Sequence>
        ) : null}
      </AbsoluteFill>
    </ThemeContext.Provider>
    </MotionContext.Provider>
  );
};
