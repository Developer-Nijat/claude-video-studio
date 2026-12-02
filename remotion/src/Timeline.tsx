import React from 'react';
import {AbsoluteFill, Audio, Easing, interpolate, staticFile, useVideoConfig} from 'remotion';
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

export const Timeline: React.FC<Spec> = (spec) => {
  const {fps} = useVideoConfig();
  const theme = {...defaultTheme, ...(spec.theme ?? {})};
  const total = totalFrames(spec);
  const music = spec.music;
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
      <AbsoluteFill style={{backgroundColor: spec.transparent ? 'transparent' : theme.background}}>
        {spec.transparent ? null : <AnimatedBackground />}
        <TransitionSeries>{children}</TransitionSeries>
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
                interpolate(f, [0, fi], [0, 1], {extrapolateRight: 'clamp'}) *
                interpolate(f, [total - fo, total], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
              );
            }}
          />
        ) : null}
      </AbsoluteFill>
    </ThemeContext.Provider>
  );
};
