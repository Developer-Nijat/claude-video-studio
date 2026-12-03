import React from 'react';
import {AbsoluteFill, Audio, Easing, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {TransitionSeries, linearTiming, TransitionPresentation, TransitionPresentationComponentProps} from '@remotion/transitions';
import {fade} from '@remotion/transitions/fade';
import {slide} from '@remotion/transitions/slide';
import {wipe} from '@remotion/transitions/wipe';
import {Spec, Scene, defaultTheme} from './types';
import {AnimatedBackground} from './components/AnimatedBackground';
import {SceneView} from './scenes';
import {ThemeContext, sec, totalFrames} from './shared';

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

// Different presentations have different prop types; TransitionSeries accepts any of them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const presentation = (t: NonNullable<Scene['transition']>): TransitionPresentation<any> => {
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

export const Timeline: React.FC<Spec> = (spec) => {
  const {fps} = useVideoConfig();
  const frame = useCurrentFrame();
  const theme = {...defaultTheme, ...(spec.theme ?? {})};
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
          presentation={presentation(t)}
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
    <ThemeContext.Provider value={theme}>
      <AbsoluteFill lang={spec.lang} style={{backgroundColor: spec.transparent ? 'transparent' : theme.background}}>
        {spec.transparent ? null : <AnimatedBackground />}
        <AbsoluteFill style={{transform: pulse ? `scale(${1 + 0.018 * pulse})` : undefined}}>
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
  );
};
