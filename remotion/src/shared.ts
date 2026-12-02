import React from 'react';
import {Spec, Theme, defaultTheme} from './types';

export const ThemeContext = React.createContext<Theme>(defaultTheme);

export const sec = (s: number, fps: number) => Math.max(1, Math.round(s * fps));

/** Total frames: scene durations minus transition overlaps (same rule as tools/studio/compose.py). */
export const totalFrames = (spec: Spec): number => {
  let total = 0;
  spec.scenes.forEach((s, i) => {
    total += sec(s.duration, spec.fps);
    if (i > 0 && s.transition && s.transition.type !== 'none') {
      total -= sec(s.transition.duration ?? 0.5, spec.fps);
    }
  });
  return Math.max(1, total);
};
