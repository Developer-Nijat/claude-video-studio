import React from 'react';
import {Composition, CalculateMetadataFunction} from 'remotion';
import {Timeline} from './Timeline';
import {Spec, defaultTheme} from './types';
import {totalFrames} from './shared';

const calculateMetadata: CalculateMetadataFunction<Spec> = ({props}) => ({
  durationInFrames: totalFrames(props),
  fps: props.fps,
  width: props.width,
  height: props.height,
});

const demo: Spec = {
  width: 1920,
  height: 1080,
  fps: 30,
  theme: defaultTheme,
  scenes: [
    {type: 'title', title: 'Video Studio', subtitle: 'Motion graphics with Remotion', duration: 3},
    {type: 'kinetic', text: 'Edit real footage. Add motion. Ship it.', duration: 3, transition: {type: 'fade', duration: 0.5}},
  ],
};

export const Root: React.FC = () => (
  <Composition
    id="Timeline"
    component={Timeline}
    defaultProps={demo}
    calculateMetadata={calculateMetadata}
    durationInFrames={totalFrames(demo)}
    fps={30}
    width={1920}
    height={1080}
  />
);
