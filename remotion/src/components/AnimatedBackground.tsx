import React, {useContext} from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';

// Slow drifting gradient blobs on the theme background. Deterministic (frame based).
export const AnimatedBackground: React.FC = () => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const t = frame / fps;
  const blob = (cx: number, cy: number, r: number, color: string, phase: number) => {
    const x = cx + Math.sin(t * 0.35 + phase) * width * 0.08;
    const y = cy + Math.cos(t * 0.28 + phase) * height * 0.08;
    return `radial-gradient(circle at ${x}px ${y}px, ${color} 0px, transparent ${r}px)`;
  };
  const m = Math.max(width, height);
  return (
    <AbsoluteFill
      style={{
        background: [
          blob(width * 0.2, height * 0.25, m * 0.55, theme.background2, 0),
          blob(width * 0.85, height * 0.8, m * 0.5, theme.background2, 2),
          blob(width * 0.75, height * 0.15, m * 0.35, `${theme.accent}22`, 4),
          theme.background,
        ].join(', '),
      }}
    />
  );
};
