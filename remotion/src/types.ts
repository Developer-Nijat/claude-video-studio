// Composition spec. Mirrors the JSON written to projects/<p>/compositions/<name>.json and validated by
// tools/studio/compose.py. Durations are in seconds; file paths are relative to the project folder
// (which is the Remotion public dir during rendering).

export type TransitionSpec = {
  type: 'fade' | 'slide' | 'wipe' | 'bubble' | 'sweep' | 'none';
  duration?: number;
  direction?: 'from-left' | 'from-right' | 'from-top' | 'from-bottom';
  x?: number; // bubble: centre of the growing circle (0..1 of the frame)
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

// "OmniCloud" contact-centre promo scenes (components/Omni.tsx): bold sans, every scene draws its own
// backdrop (light or dark) with the logo gradient (theme.accent -> accent2) as the brand accent.
export type OcChannel = 'phone' | 'whatsapp' | 'instagram' | 'facebook' | 'telegram' | 'tiktok' | 'email' | 'web';
type OcBase = Base & {tone?: 'light' | 'dark'};
export type OcHookScene = OcBase & {type: 'ocHook'; title: string; emphasis?: string[]; eyebrow?: string; channels?: OcChannel[]};
export type OcScreenScene = OcBase & {
  type: 'ocScreen';
  file: string;
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  cam?: {t: number; zoom: number; x: number; y: number}[]; // t = scene seconds, x/y = focus on the recording 0..1
  aspect?: number; // recording width / height (default 2160/1216)
  title: string;
  emphasis?: string[];
  eyebrow?: string;
  channel?: OcChannel; // icon in the eyebrow pill
  side?: 'left' | 'right'; // window side (default right)
  pulse?: {t: number; x: number; y: number}[]; // ringing rings at scene second t, x/y on the recording 0..1
  note?: string;
};
export type OcWordScene = OcBase & {type: 'ocWord'; text: string; emphasis?: string[]};
export type OcEndScene = OcBase & {
  type: 'ocEnd';
  logo: string;
  name: string;
  emphasis?: string[]; // words of `name` in the brand gradient
  tagline?: string;
  partnerLogo?: string;
  partnerLabel?: string; // small caption above the partner logo (center layout)
  layout?: 'split' | 'center'; // split: logo left, text right (default); center: stacked lockup
  event?: string;
  facts?: {label: string; value: string}[];
  note?: string;
};

// OmniCloud explainer diagrams (components/OmniDiagrams.tsx), same backdrop and type as the oc* scenes.
type OcHead = OcBase & {title: string; emphasis?: string[]; eyebrow?: string};
export type OcIconName = 'bot' | 'headset' | 'user' | 'ticket' | 'star' | 'megaphone' | 'plug' | 'chat' | 'phone' | 'clock' | 'mood' | 'text' | 'hash' | 'check';
/** Messages flow from the channel icons into the hub, then on to the AI or the operator node. */
export type OcFlowScene = OcHead & {
  type: 'ocFlow';
  channels?: OcChannel[];
  logo?: string; // hub icon (project file)
  hubLabel?: string;
  ai: {label: string; sub?: string};
  operator: {label: string; sub?: string};
  operatorEvery?: number; // every n-th message goes to the operator (default 3)
};
/** Customer card in the centre, data sources on a ring around it feed the card. */
export type Oc360Scene = OcHead & {
  type: 'oc360';
  name: string;
  sub?: string;
  nodes: {label: string; icon: OcIconName; value?: string}[];
};
/** A ticket travels along its status steps; an SLA ring closes in time. */
export type OcLifecycleScene = OcHead & {
  type: 'ocLifecycle';
  steps: string[];
  ticket?: string; // chip that rides the line, e.g. "#100000725"
  sla?: {label: string; done: string};
  rating?: number; // stars filled at the last step (0..5)
};
/** A customer message reaches the AI, one hand-off rule fires, the chat moves to an operator. */
export type OcHandoffScene = OcHead & {
  type: 'ocHandoff';
  message: string;
  customer?: string;
  aiLabel?: string;
  rules: {label: string; detail?: string; icon?: OcIconName; hit?: boolean}[];
  operator: {label: string; sub?: string; status?: string};
};

// "EMS route" HR-platform promo scenes (components/Route.tsx): ruled paper, flat full-page recordings,
// ledger notes, and one route line along the bottom whose marker travels from stop to stop.
/** at = index of the current stop (-1: no marker yet), from = the stop the marker starts the scene on. */
export type EmRail = {stops: string[]; at: number; from?: number};
type EmBase = Base & {rail?: EmRail};
export type EmOpenScene = EmBase & {type: 'emOpen'; lines: string[]; subtitle?: string; brand?: string; brandSub?: string};
export type EmScreenScene = EmBase & {
  type: 'emScreen';
  file: string;
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  aspect?: number; // recording width / height (default 2160/1216)
  title: string;
  index?: string; // mono line above the title, e.g. "03 / DAVAMİYYƏT"
  side?: 'left' | 'right'; // screen side (default left)
  notes?: string[]; // ledger lines beside the screen, ticked one after another
  note?: string; // small mono remark in the corner
};
/** Payroll picture: `from` gives up its `parts` into the `tray`, `to` remains. */
export type EmSplitScene = EmBase & {type: 'emSplit'; title: string; index?: string; from: string; parts: string[]; tray: string; to: string; note?: string};
/** Request life: `items` listed under `source`, a `token` rides the `steps`, `results` get ticked. */
export type EmStepsScene = EmBase & {type: 'emSteps'; title: string; index?: string; source: string; items: string[]; steps: string[]; token?: string; resultsTitle?: string; results?: string[]};
export type EmWordScene = EmBase & {type: 'emWord'; words: string[]};
export type EmEndScene = EmBase & {type: 'emEnd'; name: string; tagline?: string; logo?: string; url?: string};

// Control room scenes for call-centre and operations promos (components/ControlRoom.tsx, ControlRoomDiagrams.tsx): a dark control-room
// backdrop, voice waveforms, flat full-page recordings in a monitor frame and data cards. Headlines take
// `emphasis` words (drawn in the accent), labels are monospace.
// Chapter card drawn over the first ~1.8 s of a cr* scene (components/ControlRoomDemo.tsx); "ai" marks the add-on chapter.
export type CrChapter = {index: string; title: string; sub?: string; ai?: boolean};
type CrHead = Base & {title: string; emphasis?: string[]; eyebrow?: string; chapter?: CrChapter};
export type CrIconName = 'ai' | 'phone' | 'progressive' | 'auto' | 'sms' | 'users' | 'upload' | 'chart' | 'route' | 'check' | 'clock' | 'mic';
export type CrTone = 'good' | 'warn' | 'bad' | 'info' | 'muted';
export type CrHookScene = CrHead & {type: 'crHook'; subtitle?: string; brand?: string};
export type CrScreenScene = CrHead & {
  type: 'crScreen';
  file: string;
  start?: number;
  rate?: number;
  parts?: {start: number; duration: number; rate?: number}[];
  aspect?: number; // recording width / height (default 2160/1216)
  side?: 'left' | 'right'; // screen side (default right)
  points?: string[]; // short lines under the headline, revealed one by one
  label?: string; // monitor bar label, e.g. "Kampaniyalar"
  brand?: string; // product name on the right of the monitor bar, e.g. "Acme CRM" (omitted: none)
  note?: string; // small remark under the screen
  layout?: 'default' | 'wide'; // wide: title band on top, the recording as large as fits (narrated demos)
};
export type CrAiCallScene = CrHead & {
  type: 'crAiCall';
  customer: string;
  sub?: string; // e.g. "CIF 4207754 · İstehlak krediti"
  seconds?: number; // call length shown by the timer
  facts: {label: string; value: string; tone?: CrTone}[]; // result chips, built one by one
  summary?: string; // AI call summary, typed
  stage?: string; // board column the case lands in
};
export type CrOutcomesScene = CrHead & {
  type: 'crOutcomes';
  source: string; // centre node label, e.g. "AI zəng"
  sourceSub?: string;
  items: {label: string; sub?: string; value?: string; tone?: CrTone}[]; // 2..6 branches
};
export type CrFlowScene = CrHead & {
  type: 'crFlow';
  stages: {label: string; value?: string; sub?: string; ai?: boolean}[]; // 2..4 boxes, left to right
  links?: {label: string; sub?: string}[]; // stages.length - 1 labels on the arrows
  token?: string; // chip that travels from the first stage to the last, e.g. a case number
  note?: string;
};
export type CrStatsScene = CrHead & {
  type: 'crStats';
  items: {value: number; decimals?: number; prefix?: string; suffix?: string; label: string; accent?: boolean}[]; // 2..6
  note?: string;
};
export type CrTypesScene = CrHead & {type: 'crTypes'; items: {label: string; sub?: string; icon: CrIconName}[]; note?: string};
export type CrFunnelScene = CrHead & {
  type: 'crFunnel';
  items: {label: string; value: number; display?: string; tone?: CrTone}[]; // 2..5 bars, widest first
  aside?: {value: string; label: string};
  note?: string;
};
export type CrProgressiveLabel = 'dialing' | 'noAnswer' | 'busy' | 'answered' | 'free' | 'talking';
// Progressive dialing simulation: more parallel calls than operators, answered calls go to a free operator.
export type CrProgressiveScene = CrHead & {
  type: 'crProgressive';
  operators: {label: string}[]; // 1..6 operator cards
  lines?: number; // parallel calls, 4..16 (default 12)
  labels?: Partial<Record<CrProgressiveLabel, string>>; // status words (Azerbaijani defaults)
  counter?: string; // e.g. "12 zəng · 4 operator"
  source?: string; // auto-dialer node label (default "Auto dialer")
};
// Automatic call: a recorded message goes out to many customers, a counter counts them.
export type CrBroadcastScene = CrHead & {
  type: 'crBroadcast';
  message: string; // the voice message text
  count: number; // final counter value
  countLabel?: string; // e.g. "müştəri məlumatlandırıldı"
  tag?: string; // pill next to the counter, e.g. "Operator: 0"
  source?: string; // message card label (default "Səsli mesaj")
};
// Operator status control: one day's status timeline, a break limit that returns the operator to Ready,
// and a status that needs manager approval.
export type CrStatusLimitsScene = CrHead & {
  type: 'crStatusLimits';
  statuses: {label: string; tone?: CrTone; minutes?: number}[]; // 2..10 timeline segments, left to right
  limit: {label: string; minutes: number; ready?: string; toast?: string}; // e.g. Fasilə, 15
  approval: {label: string; by: string; approved?: string}; // e.g. Nahar, "Menecer təsdiqi"
  operator?: string; // name shown on the timeline row
};
export type CrEndScene = Base & {type: 'crEnd'; logo?: string; name: string; tagline?: string; partnerLogo?: string; note?: string};

// Call track scenes (components/CallTrack*.tsx): one call drawn as a multitrack timeline (screens, microphone,
// system sound). theme.accent = recording, theme.accent2 = on hold. Every scene works in 16:9 and 9:16.
export type CtTrackKind = 'screen' | 'mic' | 'system';
export type CtTrack = {label: string; kind: CtTrackKind};
export type CtKeep = 'all' | 'screen' | 'audio' | 'none'; // what is recorded while the call is on hold
// Timeline strip at the bottom. It is a pure function of the call clock, so consecutive scenes that share the
// same strip and chain `to` -> `from` join without a jump.
export type CtStrip = {
  tracks: CtTrack[]; // 1..4
  from: number; // call clock (s) at the scene start; negative = before the call
  to: number; // call clock at the scene end
  span?: number; // seconds visible (default 40)
  end?: number; // the call ends here
  hold?: {from: number; to: number; keep: CtKeep};
  offline?: {from: number; to: number}; // server away: hatched mark on the ruler, the tracks go on
};
export type CtBadgeState = {at: number; text: string; hold?: boolean}; // scene second -> badge text
type CtBase = Base & {strip?: CtStrip};
type CtRecording = {file: string; start?: number; rate?: number; parts?: {start: number; duration: number; rate?: number}[]; aspect?: number};
export type CtHookScene = CtBase & Partial<CtRecording> & {type: 'ctHook'; lines: string[]; emphasis?: string[]; switchAt?: number};
export type CtNameScene = CtBase & {type: 'ctName'; name: string; tagline?: string};
export type CtScreenScene = CtBase & CtRecording & {
  type: 'ctScreen';
  title: string;
  emphasis?: string[];
  points?: string[]; // short lines under the title (side layout)
  badge?: CtBadgeState[]; // on-screen status badge in the window corner
  label?: string; // window bar text
  layout?: 'side' | 'wide'; // side: title beside the window (default); wide: title above, larger window
  side?: 'left' | 'right'; // window side (default right)
  note?: string;
};
export type CtSourcesScene = CtBase & {type: 'ctSources'; title: string; emphasis?: string[]; sources: CtTrack[]; result: {label: string; sub?: string}; note?: string};
export type CtHoldScene = Base & {
  type: 'ctHold';
  title: string;
  emphasis?: string[];
  tracks: CtTrack[];
  switches: string[]; // two labels: record screen, record audio
  holdLabel?: string;
  modes: {label: string; keep: CtKeep; badge?: string; sub?: string}[]; // shown one after another
};
export type CtBadgeScene = CtBase & CtRecording & {type: 'ctBadge'; title: string; emphasis?: string[]; left: string; right: string; badge: CtBadgeState[]};
export type CtOutageScene = CtBase & {
  type: 'ctOutage';
  title: string; // while the server is away
  title2: string; // after it is back
  emphasis?: string[];
  pc: string;
  server: string;
  labels?: Partial<Record<'online' | 'offline' | 'recording' | 'queue' | 'sent', string>>;
  offAt?: number;
  backAt?: number;
};
export type CtWordsScene = CtBase & {type: 'ctWords'; title?: string; items: string[]};
export type CtEndScene = Base & {type: 'ctEnd'; logo?: string; name: string; tagline?: string; partnerLogo?: string; note?: string};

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

export type Scene =
  | CtHookScene
  | CtNameScene
  | CtScreenScene
  | CtSourcesScene
  | CtHoldScene
  | CtBadgeScene
  | CtOutageScene
  | CtWordsScene
  | CtEndScene
  | CrHookScene
  | CrScreenScene
  | CrAiCallScene
  | CrOutcomesScene
  | CrFlowScene
  | CrStatsScene
  | CrTypesScene
  | CrFunnelScene
  | CrProgressiveScene
  | CrBroadcastScene
  | CrStatusLimitsScene
  | CrEndScene
  | EmOpenScene
  | EmScreenScene
  | EmSplitScene
  | EmStepsScene
  | EmWordScene
  | EmEndScene
  | OcHookScene
  | OcScreenScene
  | OcWordScene
  | OcEndScene
  | OcFlowScene
  | Oc360Scene
  | OcLifecycleScene
  | OcHandoffScene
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
