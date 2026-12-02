// Composition spec. Mirrors the JSON written to projects/<p>/compositions/<name>.json and validated by
// tools/studio/compose.py. Durations are in seconds; file paths are relative to the project folder
// (which is the Remotion public dir during rendering).

export type TransitionSpec = {
  type: 'fade' | 'slide' | 'wipe' | 'none';
  duration?: number;
  direction?: 'from-left' | 'from-right' | 'from-top' | 'from-bottom';
};

export type Theme = {
  background: string; // base colour
  background2: string; // second gradient colour
  accent: string;
  accent2?: string; // optional second brand colour (gradients run accent -> accent2)
  text: string;
  muted: string;
  font: string;
  headingFont: string;
  label?: string; // briefing scenes: small HUD text top-left, e.g. "ACME · PRESENTATION"
  stripe?: string[]; // briefing scenes: colours of the top stripe and the bars mark (1-3 colours)
  trace?: boolean; // briefing scenes: false hides the scrolling pulse line at the bottom
};

type Base = {duration: number; transition?: TransitionSpec; background?: string};

export type TitleScene = Base & {
  type: 'title';
  title: string;
  subtitle?: string;
  style?: 'fade-up' | 'scale' | 'typewriter';
  align?: 'center' | 'left';
};
export type KineticScene = Base & {type: 'kinetic'; text: string; emphasis?: string[]};
export type TextScene = Base & {type: 'text'; text: string; size?: number};
export type LowerThirdScene = Base & {
  type: 'lowerThird';
  name: string;
  role?: string;
  position?: 'left' | 'right';
};
export type LogoScene = Base & {type: 'logo'; file: string; tagline?: string; style?: 'scale' | 'reveal'};
export type SlideshowScene = Base & {
  type: 'slideshow';
  images: string[];
  captions?: string[];
  kenBurns?: boolean;
  fit?: 'cover' | 'contain';
};
export type ImageScene = Base & {type: 'image'; file: string; caption?: string; kenBurns?: boolean; fit?: 'cover' | 'contain'};
export type ChartScene = Base & {
  type: 'chart';
  kind?: 'bar' | 'line';
  title?: string;
  unit?: string;
  data: {label: string; value: number}[];
};
export type BulletsScene = Base & {type: 'bullets'; title?: string; items: string[]};
export type OutroScene = Base & {type: 'outro'; title?: string; cta?: string; logo?: string; handles?: string[]};
export type VideoScene = Base & {
  type: 'video';
  file: string;
  start?: number;
  muted?: boolean;
  fit?: 'cover' | 'contain';
  caption?: string;
  volume?: number;
};

// Falling snow, designed as a seamless loop of `duration` seconds (use with transparent: true and a
// looping video overlay in an edit plan).
export type SnowScene = Base & {type: 'snow'; count?: number; size?: number; speed?: number; opacity?: number};

// App promo: a screen recording in a phone frame, with a camera (zoom/pan keyframes), caption and note.
export type DeviceScene = Base & {
  type: 'device';
  file: string;
  start?: number; // source seconds
  rate?: number; // playback speed
  parts?: {start: number; duration: number; rate?: number}[]; // several source ranges played back to back
  cam?: {t: number; zoom: number; x: number; y: number}[]; // t = scene seconds, x/y = focus on the screen (0..1)
  caption?: string;
  emphasis?: string[];
  eyebrow?: string;
  note?: string;
  side?: 'left' | 'right'; // phone position in landscape layouts
  enter?: boolean; // phone rises in
  captionSize?: number; // caption size in units (1% of the short side); default 4.6 landscape, 6.2 portrait
  aspect?: number; // screen width / height of the recording (default 9/16; 1080x2400 phones: 0.45)
  frame?: 'phone' | 'browser'; // browser: a desktop window (landscape recording, caption above, cam zooms inside the window)
  url?: string; // address bar text of the browser frame
};
export type StatementScene = Base & {type: 'statement'; title: string; subtitle?: string; emphasis?: string[]; chips?: string[]; icon?: 'lock'};
export type EndCardScene = Base & {type: 'endcard'; name: string; icon?: string; tagline?: string; cta?: string};

// "Situation briefing" scenes (components/Briefing.tsx): official presentations.
type BriefBase = Base & {tag?: string}; // tag = top-right HUD text, e.g. "02 / 05"
export type BriefTerminalScene = BriefBase & {
  type: 'terminal';
  lines: {text: string; at: number; tone?: 'ok' | 'err' | 'warn' | 'muted'; speed?: number}[]; // typed mono lines
  title: string; // big heading after titleAt seconds (line breaks allowed)
  subtitle?: string;
  titleAt?: number;
};
export type BriefPulseScene = BriefBase & {type: 'pulse'; name: string; tagline?: string; subtitle?: string};
export type BriefChapterScene = BriefBase & {type: 'chapter'; index: string; title: string; subtitle?: string};
export type BriefStatsScene = BriefBase & {
  type: 'stats';
  eyebrow?: string;
  title?: string;
  items: {value: number; label: string; suffix?: string; prefix?: string; decimals?: number; note?: string; count?: boolean}[];
  highlight?: number; // index of the item drawn in the accent colour
  note?: string;
};
export type BriefPaneScene = BriefBase & {
  type: 'pane';
  file: string;
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  cam?: {t: number; zoom: number; x: number; y: number}[];
  aspect?: number; // recording width / height (default 2160/1216)
  side?: 'left' | 'right'; // where the pane sits; text goes on the other side
  size?: number; // pane width as a fraction of the frame width (default 0.66)
  tilt?: number; // degrees (default 11), eases toward flatter over the scene
  eyebrow?: string;
  title: string;
  titleSize?: number;
  body?: string;
  chips?: string[];
  callouts?: {t: number; x: number; y: number; label: string; dx?: number; dy?: number; dur?: number}[]; // x/y on the recording 0..1
  note?: string;
};
export type BriefPrinciplesScene = BriefBase & {
  type: 'principles';
  eyebrow?: string;
  title: string;
  items: {title: string; text?: string}[];
  layout?: 'columns' | 'list';
  stagger?: number;
};
export type BriefRoadmapScene = BriefBase & {
  type: 'roadmap';
  eyebrow?: string;
  title: string;
  stages: {name: string; status: string; state: 'done' | 'wait' | 'plan'; text?: string}[];
};
export type BriefContactScene = BriefBase & {type: 'contact'; name: string; tagline?: string; lead?: string; email?: string; disclaimer?: string; credit?: string};

export type Scene =
  | BriefTerminalScene
  | BriefPulseScene
  | BriefChapterScene
  | BriefStatsScene
  | BriefPaneScene
  | BriefPrinciplesScene
  | BriefRoadmapScene
  | BriefContactScene
  | DeviceScene
  | StatementScene
  | EndCardScene
  | SnowScene
  | TitleScene
  | KineticScene
  | TextScene
  | LowerThirdScene
  | LogoScene
  | SlideshowScene
  | ImageScene
  | ChartScene
  | BulletsScene
  | OutroScene
  | VideoScene;

export type Spec = {
  width: number;
  height: number;
  fps: number;
  transparent?: boolean;
  theme: Theme;
  scenes: Scene[];
  music?: {file: string; volume?: number; fadeIn?: number; fadeOut?: number};
};

export const defaultTheme: Theme = {
  background: '#0B1F1D',
  background2: '#123D38',
  accent: '#E8B53A',
  text: '#FFFFFF',
  muted: '#B9CBC7',
  font: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  headingFont: "'Segoe UI Semibold', 'Helvetica Neue', Arial, sans-serif",
};
