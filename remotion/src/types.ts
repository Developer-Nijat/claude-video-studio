// Composition spec. Mirrors the JSON written to projects/<p>/compositions/<name>.json and validated by
// tools/studio/compose.py. Durations are in seconds; file paths are relative to the project folder
// (which is the Remotion public dir during rendering).

export type TransitionSpec = {
  type: 'fade' | 'slide' | 'wipe' | 'bubble' | 'sweep' | 'iris' | 'focus' | 'lightsweep' | 'none';
  duration?: number;
  direction?: 'from-left' | 'from-right' | 'from-top' | 'from-bottom';
  x?: number; // bubble / iris: centre of the growing circle (0..1 of the frame)
  y?: number;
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
  chapters?: string[]; // guide scenes: chapter names on the top rail
  logo?: string; // guide scenes: small icon next to the label on the top rail
  mono?: string; // lens scenes: monospace font for labels and chips
  fontFiles?: {family: string; file: string; weight?: string; style?: string}[]; // web fonts inside the project, loaded before rendering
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
  captionTop?: number; // portrait: caption distance from the top as a fraction of the height (default 0.075)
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

// "Playground" scenes (components/Playground.tsx): playful consumer-app promos.
export type PgMedia = {
  file: string;
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  cropTop?: number; // fraction of the recording height hidden at the top (default 0.045: status bar)
  cropBottom?: number;
  label?: string; // wall: sticker under the screen
};
type PgBase = Base & {seed?: number}; // seed varies the floating background bubbles
export type PgHookScene = PgBase & {
  type: 'pgHook';
  bubbles?: {text: string; side: 'in' | 'out'; at: number}[]; // a mini chat (typing dots, then text)
  title: string;
  titleAt?: number; // seconds; default 2.2
  titleSize?: number;
  emphasis?: string[];
  eyebrow?: string;
  subtitle?: string;
};
export type PgClipScene = PgBase & PgMedia & {
  type: 'pgClip';
  aspect?: number; // recording width / height (default 1080/2424)
  title?: string;
  titleSize?: number;
  subtitle?: string; // landscape only
  label?: string; // sticker above the title
  emphasis?: string[];
  index?: string; // badge on the screen corner, e.g. "01"
  emoji?: string;
  side?: 'left' | 'right'; // landscape: where the screen sits
  tilt?: number;
};
export type PgWallScene = PgBase & {
  type: 'pgWall';
  items: PgMedia[]; // 2-4 recordings
  aspect?: number;
  title: string;
  titleSize?: number;
  emphasis?: string[];
  eyebrow?: string;
  stagger?: number;
  note?: string;
};
export type PgScoreScene = PgBase & {
  type: 'pgScore';
  score: number;
  max?: number;
  title: string;
  eyebrow?: string;
  emphasis?: string[];
  verdict?: string;
  bars: {label: string; value: number}[]; // values 0..100
  chipsTitle?: string;
  chips?: string[];
  countDuration?: number;
};
export type PgEndScene = PgBase & {type: 'pgEnd'; name: string; icon?: string; tagline?: string; cta?: string; note?: string};

// "Sprint Pulse" scenes (components/Pulse.tsx): editorial brand promos, paper/ink grounds and a hand-drawn thread.
// Theme: background = ink, text = paper, muted = muted text on ink, background2 = muted text on paper,
// accent = thread on ink, accent2 = thread on paper, headingFont = serif, font = sans.
export type SpTone = 'ink' | 'paper';
type SpBase = Base & {tone?: SpTone};
export type SpOpenScene = SpBase & {
  type: 'spOpen';
  lines: string[]; // headline rows (serif)
  linesPortrait?: string[]; // other row breaks for portrait
  circle?: string; // phrase inside a row that the thread circles (set in italic)
  italic?: string[]; // other words set in italic
  eyebrow?: string;
  subtitle?: string;
  index?: string; // label in the margin ring, default "(01)"
  size?: number; // headline size in units
};
export type SpTimelineScene = SpBase & {type: 'spTimeline'; eyebrow?: string; title: string; items: {year: string; text: string}[]};
export type SpStatsScene = SpBase & {
  type: 'spStats';
  eyebrow?: string;
  title?: string;
  items: {value?: number; text?: string; prefix?: string; suffix?: string; decimals?: number; label: string}[];
  note?: string;
};
export type SpSiteScene = SpBase & {
  type: 'spSite';
  file: string;
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  cam?: {t: number; zoom: number; x: number; y: number}[]; // x/y = focus on the recording 0..1
  aspect?: number; // recording width / height (default 2160/1216)
  portraitAspect?: number; // window width / height in portrait (default 0.82, the recording is cropped)
  size?: number; // landscape window width as a fraction of the frame (default 0.6)
  side?: 'left' | 'right';
  url?: string;
  eyebrow?: string;
  title: string;
  titleSize?: number;
  body?: string;
  chips?: string[];
};
export type SpVoiceScene = SpBase & {
  type: 'spVoice';
  eyebrow?: string;
  title: string;
  titleSize?: number;
  body?: string;
  dialog?: {who: string; text: string; at: number; side?: 'user' | 'ai'}[];
  note?: string;
};
export type SpEventScene = SpBase & {
  type: 'spEvent';
  badge?: string;
  eyebrow?: string;
  name: string;
  nameSize?: number;
  kicker?: string;
  numeral?: string; // big outlined numeral drawn on the side
  facts?: {label: string; value: string}[];
  theme?: string;
};
export type SpTalkScene = SpBase & {type: 'spTalk'; eyebrow?: string; time: string; stage?: string; kicker?: string; title: string; titleSize?: number; speaker: string; role?: string};
export type SpEndScene = SpBase & {type: 'spEnd'; logo: string; tagline?: string; cta?: string; url?: string; seal?: string};

// Cover image rendered as a still by `studio thumbnail` (components/Thumbnail.tsx).
export type ThumbScene = Base & {
  type: 'thumb';
  file: string; // frame image inside the project
  title: string;
  subtitle?: string;
  emphasis?: string[]; // words drawn in the accent colour
  badge?: string; // small pill above the title
  logo?: string;
  layout?: 'left' | 'bottom' | 'center';
  titleSize?: number; // units (1% of the short side)
  uppercase?: boolean; // default true
  zoom?: number; // default 1.06
  focusX?: number; // 0..1, what stays in frame when cropping
  focusY?: number;
  saturate?: number;
  lang?: string; // BCP 47 code for language-aware uppercase, e.g. 'az'
};

// "Guide" scenes (components/Guide.tsx): step-by-step app tutorials on a paper ground.
// Theme: background/background2 = paper, text = ink, accent = product colour, accent2 = second app colour
// (app "wa"), chapters = rail chapter names, label + logo = rail product label.
export type GdRail = {chapter: number; step?: number; steps?: number; counter?: string; from?: number};
export type GdRedact = {
  x: number; y: number; w: number; h: number; // fractions of the full recording (before cropTop)
  from?: number; to?: number; // source-recording seconds
  fill?: string; // solid patch colour; without it the area is blurred
  blur?: number; tint?: string; radius?: number;
  text?: string; sub?: string; color?: string; subColor?: string; size?: number; weight?: number; pad?: number; align?: 'left' | 'center';
  avatar?: string; // colour of an initial-letter avatar before the text
};
export type GdMedia = {
  file: string;
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  cropTop?: number;
  cropBottom?: number;
  cam?: {t: number; zoom: number; x: number; y: number}[]; // scene seconds; x/y = focus on the full recording 0..1
  taps?: {t: number; x: number; y: number; rate?: number}[]; // source seconds
  marks?: {from: number; to: number; x: number; y: number; w: number; h: number; radius?: number; rate?: number}[]; // outline boxes, source seconds
  redact?: GdRedact[];
};
type GdBase = Base & {seed?: number; rail?: GdRail};
export type GdCoverScene = GdBase & {type: 'gdCover'; title: string; emphasis?: string[]; eyebrow?: string; subtitle?: string; icon?: string; showChapters?: boolean};
export type GdChapterScene = GdBase & {type: 'gdChapter'; index: number; title: string; emphasis?: string[]; subtitle?: string; app?: string};
export type GdFeatureScene = GdBase & GdMedia & {type: 'gdFeature'; title: string; emphasis?: string[]; eyebrow?: string; body?: string; note?: string; app?: string; aspect?: number; side?: 'left' | 'right'; enter?: boolean};
export type GdStepScene = GdBase & GdMedia & {type: 'gdStep'; badge?: string; app?: string; appLabel?: string; title: string; emphasis?: string[]; body?: string; note?: string; aspect?: number; side?: 'left' | 'right'; enter?: boolean};
export type GdStoreScene = GdBase & {type: 'gdStore'; title: string; emphasis?: string[]; name: string; query?: string; placeholder?: string; icon?: string; developer?: string; installLabel: string; openLabel?: string; steps?: string[]};
export type GdEndScene = GdBase & {type: 'gdEnd'; name: string; icon?: string; tagline?: string; cta?: string; note?: string; qr?: string; qrLabel?: string};


// "Lens" scenes (components/Lens.tsx): calm technical promos for desktop tools with real screenshots.
// Theme: background / background2 = navy field, accent = glow and lens, accent2 = violet pool, mono = label font.
export type LnFocusKey = {
  t: number; // scene seconds: the spotlight moves to this box
  x: number; y: number; w: number; h: number; // box in screenshot pixels
  off?: boolean; // fade the spotlight out
  shape?: 'rect' | 'lens';
  label?: string; // mono chip next to the box
  labelPos?: 'below' | 'above' | 'right';
  pulse?: boolean; // expanding rings (buttons)
  move?: number; // seconds to travel here (default scene `move`, 0.85)
  dim?: number; // darkness outside the box, 0..1 (default 0.62)
};
export type LnHookScene = Base & {type: 'lnHook'; tokens?: string[]; count?: number; seed?: number; magnify?: number; lens?: {t: number; x: number; y: number}[]};
export type LnLogoScene = Base & {type: 'lnLogo'; title: string; tagline?: string};
export type LnShotScene = Base & {
  type: 'lnShot';
  file: string; // screenshot inside the project
  imageWidth?: number; imageHeight?: number; // pixels (default 1440 x 900)
  cam?: {t: number; zoom: number; x: number; y: number}[]; // x/y = focus on the screenshot 0..1
  focus?: LnFocusKey[];
  move?: number;
  label?: string; // module chip above the window
  index?: string;
  windowTitle?: string;
  size?: number; // landscape window width as a fraction of the frame (default 0.74)
  offsetY?: number; // landscape: units below centre
  portraitAspect?: number; // portrait viewport width / height (default 0.95)
  top?: number; // portrait: window top as a fraction of the height (default 0.2)
  margin?: number; // portrait side margin in units
  enter?: boolean;
  seed?: number;
};
export type LnLinesScene = Base & {type: 'lnLines'; lines: string[]; at?: number[]; size?: number};
export type LnEndScene = Base & {type: 'lnEnd'; name?: string; meta?: string; url?: string};
export type LnCoverScene = Base & {
  type: 'lnCover';
  file: string; // screenshot shown in the window
  imageWidth?: number; imageHeight?: number;
  target: {x: number; y: number}; // lens centre in screenshot pixels
  name: string; // product name next to the mark
  title: string;
  emphasis?: string[];
  titleSize?: number;
  chips?: string[];
  chip?: string; // mono label above the lens
  windowWidth?: number; windowX?: number; windowY?: number; tilt?: number; lensRadius?: number; magnify?: number;
  lensAt?: {x: number; y: number}; textTop?: number; fadeTo?: number; // portrait layout
};
export type LnCaption = {start: number; end: number; text: string};

// "Terrace" scenes (components/Terrace.tsx): football fan promos with club crests.
export type AzHookScene = Base & {type: 'azHook'; title: string; emphasis?: string[]; logos: string[]; rows?: number; speed?: number; titleSize?: number};
export type AzPulseScene = Base & {type: 'azPulse'; items: {file: string; name: string; at: number}[]; line?: string; lineAt?: number; emphasis?: string[]};
export type AzBoardScene = Base & {type: 'azBoard'; title: string; emphasis?: string[]; rows: {file: string; name: string}[]; votes: {row: number; at: number}[]; note?: string; top?: number};
export type AzCoverScene = Base & {type: 'azCover'; logo: string; name: string; title: string; emphasis?: string[]; sub?: string; url: string; logos: string[]; titleSize?: number; note?: string};
export type AzBrowseScene = Base & {type: 'azBrowse'; file: string; url: string; typed?: boolean; typeAt?: number; typeDur?: number; loadAt?: number; start?: number; parts?: {start: number; duration: number}[]; cam?: {t: number; zoom: number; x: number; y: number}[]; aspect?: number; caption?: string; emphasis?: string[]; captionTop?: number; note?: string; logo?: string};
export type AzFinishScene = Base & {type: 'azFinish'; logo: string; name: string; title: string; emphasis?: string[]; url: string; button: string; sub?: string; note?: string; logos: string[]};
export type AzEndScene = Base & {type: 'azEnd'; logo: string; name: string; question: string; emphasis?: string[]; url: string; sub?: string; note?: string};

export type Scene =
  | DcHookScene
  | DcYearScene
  | DcGraphScene
  | DcMorphScene
  | DcScreenScene
  | DcLinesScene
  | DcQuoteScene
  | DcEndScene
  | RyClipScene
  | RyDeskScene
  | RyCardScene
  | RyTablesScene
  | RyTvScene
  | RyEndScene
  | AzHookScene
  | AzPulseScene
  | AzBoardScene
  | AzEndScene
  | AzFinishScene
  | AzBrowseScene
  | AzCoverScene
  | LnCoverScene
  | LnHookScene
  | LnLogoScene
  | LnShotScene
  | LnLinesScene
  | LnEndScene
  | GdCoverScene
  | GdChapterScene
  | GdFeatureScene
  | GdStepScene
  | GdStoreScene
  | GdEndScene
  | SpOpenScene
  | SpTimelineScene
  | SpStatsScene
  | SpSiteScene
  | SpVoiceScene
  | SpEventScene
  | SpTalkScene
  | SpEndScene
  | ThumbScene
  | PgHookScene
  | PgClipScene
  | PgWallScene
  | PgScoreScene
  | PgEndScene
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

// "Documentary" scenes (components/Documentary.tsx): cinematic profile films. Dark navy field, film grain,
// 2.39:1 letterbox in landscape, floating screens with a rim light, focus-pull text.
// Theme: background = near black, background2 = navy glow, accent = electric blue, accent2 = cyan, mono = label font.
export type DcMedia = {
  file: string; // video or image (png/jpg/webp) inside the project
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  cropTop?: number; // fraction of the recording height hidden at the top
  cropBottom?: number;
  pan?: number; // images: scroll this fraction of the image height over the scene (tall screenshots)
};
type DcBase = Base & {letterbox?: boolean; seed?: number; textScale?: number};
export type DcHookScene = DcBase & {type: 'dcHook'; lines: string[]; flash?: string[]; flashAt?: number; typeSpeed?: number};
export type DcYearScene = DcBase & {type: 'dcYear'; year: number; from?: number; place?: string; lines: string[]; em?: string[]};
export type DcGraphScene = DcBase & {
  type: 'dcGraph';
  eyebrow?: string;
  title?: string;
  nodes: {year: string; title: string; note?: string}[];
  diagram?: string[]; // chips that build up under the graph, e.g. UI, API, Services, Events, Team
};
export type DcMorphScene = DcBase & {type: 'dcMorph'; from: string | string[]; to: string | string[]; caption?: string; fromLabel?: string; toLabel?: string; morphAt?: number};
export type DcScreenScene = DcBase & DcMedia & {
  type: 'dcScreen';
  title: string;
  eyebrow?: string;
  subtitle?: string;
  frame?: 'phone' | 'browser' | 'flat';
  aspect?: number; // media width / height after crop (default: phone 1080/2400, browser 2160/1216)
  url?: string; // browser frame address bar
  side?: 'left' | 'right'; // landscape: where the screen sits
  tilt?: number; // degrees of Y rotation
};
export type DcLinesScene = DcBase & {type: 'dcLines'; lines: string[]; em?: string[]; eyebrow?: string; align?: 'center' | 'left'; backdrop?: DcMedia; size?: number};
export type DcQuoteScene = DcBase & {type: 'dcQuote'; text: string; by?: string; em?: string[]};
export type DcEndScene = DcBase & {type: 'dcEnd'; name: string; role: string; platforms: string; tagline: string; url: string};

// "Rally" arcade game promos (components/Rally.tsx)
export type RyCaption = {title: string; sub?: string; icon?: string; tone?: 'blue' | 'red'; size?: number; low?: boolean};
type RyBase = Base & {stripes?: boolean}; // stripes: red / yellow / blue swipe at the start of the scene
export type RyClipScene = RyBase & {type: 'ryClip'; file: string; start?: number; rate?: number; volume?: number; caption?: RyCaption; captionAt?: number; logo?: string; logoAt?: number; tagline?: string};
export type RyDeskScene = RyBase & {type: 'ryDesk'; file: string; note: string; more?: string; noteAt?: number; moreAt?: number; keyAt?: number; pressAt?: number};
export type RyCardScene = RyBase & {type: 'ryCard'; file: string; aspect: number; start?: number; rate?: number; caption: RyCaption; captionAt?: number};
export type RyTablesScene = RyBase & {type: 'ryTables'; title: string; items: {file: string; label: string; start?: number}[]};
export type RyTvScene = RyBase & {type: 'ryTv'; file: string; start?: number; phones: string[]; caption: RyCaption};
export type RyEndScene = RyBase & {type: 'ryEnd'; name: string; spin: string; backdrop: string; chips: string[]; cta: string; url?: string; note?: string};

export type Spec = {
  width: number;
  height: number;
  fps: number;
  transparent?: boolean;
  theme: Theme;
  scenes: Scene[];
  music?: {file: string; volume?: number; fadeIn?: number; fadeOut?: number};
  // narration (compose.py --fit from `studio voiceover`): starts at `delay` s, skips `trim` s of the file;
  // music is multiplied by `duck` while a region (composition seconds) is spoken
  voiceover?: {file: string; delay?: number; trim?: number; volume?: number; duck?: number; regions?: [number, number][]};
  sfxTracks?: {file: string; at: number; volume?: number}[]; // filled by compose.py from "sfx"
  beats?: number[]; // beat times in seconds (filled by compose.py from "beatSync")
  beatPulse?: number; // 0..1: zoom bump + accent flash on every beat (needs beats)
  captions?: LnCaption[]; // subtitle track in composition seconds (drawn on top of every scene)
  captionStyle?: 'words'; // word-by-word highlighted captions (components/Terrace.tsx)
  captionBottom?: number; // caption distance from the bottom as a fraction of the height
  lang?: string; // text language (compose.py sets 'az' for Azerbaijani): correct uppercase rules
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
