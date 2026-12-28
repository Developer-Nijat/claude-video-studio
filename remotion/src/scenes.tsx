import React, {useContext} from 'react';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Sequence,
  random,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {ThemeContext} from './shared';
import {Device, EndCard, Statement} from './components/Promo';
import {PgClip, PgEnd, PgHook, PgScore, PgWall} from './components/Playground';
import {Thumb} from './components/Thumbnail';
import {AzBoard, AzBrowse, AzFinish, AzCover, AzEnd, AzHook, AzPulse} from './components/Terrace';
import {LnCover, LnEnd, LnHook, LnLines, LnLogo, LnShot} from './components/Lens';
import {RyCard, RyClip, RyDesk, RyEnd, RyTables, RyTv} from './components/Rally';
import {DcEnd, DcGraph, DcHook, DcLines, DcMorph, DcQuote, DcScreen, DcYear} from './components/Documentary';
import {GdChapter, GdCover, GdEnd, GdFeature, GdStep, GdStore} from './components/Guide';
import {SpEnd, SpEvent, SpOpen, SpSite, SpStats, SpTalk, SpTimeline, SpVoice} from './components/Pulse';
import {OcEnd, OcHook, OcScreen, OcWord} from './components/Omni';
import {Oc360, OcFlow, OcHandoff, OcLifecycle} from './components/OmniDiagrams';
import {EmEnd, EmOpen, EmScreen, EmSplit, EmSteps, EmWord} from './components/Route';
import {CrEnd, CrHook, CrScreen, CrStats} from './components/ControlRoom';
import {CdEditor, CdShell} from './components/Code';
import {DtLines, DtMap, DtRace} from './components/Data';
import {FtBehind, FtTrack, PhDepth} from './components/Footage';
import {ExScene} from './components/Story';
import {CnDevice, CnLayers, CnLogo, CnTitle} from './components/Cinematic';
import {CrAiCall, CrFlow, CrFunnel, CrOutcomes, CrTypes} from './components/ControlRoomDiagrams';
import {CrBroadcast, CrChapterOverlay, CrProgressive, CrScreenWide, CrStatusLimits} from './components/ControlRoomDemo';
import {CtEnd, CtHook, CtName, CtWords} from './components/CallTrack';
import {CtHold, CtOutage, CtSources} from './components/CallTrackDiagrams';
import {CtBadge, CtScreen} from './components/CallTrackScreen';
import {BriefChapter, BriefContact, BriefPane, BriefPrinciples, BriefPulse, BriefRoadmap, BriefStats, BriefTerminal} from './components/Briefing';
import {
  BulletsScene,
  ChartScene,
  CrChapter,
  ImageScene,
  KineticScene,
  LogoScene,
  LowerThirdScene,
  OutroScene,
  Scene,
  SlideshowScene,
  SnowScene,
  TextScene,
  TitleScene,
  VideoScene,
} from './types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// 1 unit = 1% of the shorter frame side, so layouts work in 16:9, 9:16 and 1:1.
// Vertical video is viewed on phones: everything is 25% larger there.
const useUnit = () => {
  const {width, height} = useVideoConfig();
  return (Math.min(width, height) / 100) * (height > width * 1.2 ? 1.25 : 1);
};
const usePortrait = () => {
  const {width, height} = useVideoConfig();
  return height > width * 1.2;
};

const useIn = (delaySec = 0, damping = 200) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: frame - delaySec * fps, fps, config: {damping}});
};

const Center: React.FC<{children: React.ReactNode; align?: 'center' | 'left'; pad?: number}> = ({children, align = 'center', pad = 8}) => {
  const u = useUnit();
  return (
    <AbsoluteFill
      style={{
        justifyContent: 'center',
        alignItems: align === 'center' ? 'center' : 'flex-start',
        padding: `0 ${pad * u}px`,
        textAlign: align,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const Title: React.FC<{s: TitleScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = useIn(0.1);
  const p2 = useIn(0.45);
  const bar = useIn(0.3);
  const style = s.style ?? 'fade-up';
  let title: React.ReactNode = s.title;
  if (style === 'typewriter') {
    const n = Math.floor(Math.max(0, frame - 0.1 * fps) / (fps * 0.045));
    title = (
      <>
        {s.title.slice(0, n)}
        <span style={{opacity: frame % fps < fps / 2 ? 1 : 0, color: theme.accent}}>|</span>
      </>
    );
  }
  const transform = style === 'scale' ? `scale(${0.85 + 0.15 * p})` : style === 'fade-up' ? `translateY(${(1 - p) * 6 * u}px)` : 'none';
  return (
    <Center align={s.align}>
      <div
        style={{
          fontFamily: theme.headingFont,
          fontSize: 9 * u,
          fontWeight: 700,
          color: theme.text,
          lineHeight: 1.1,
          opacity: style === 'typewriter' ? 1 : p,
          transform,
        }}
      >
        {title}
      </div>
      <div style={{height: 0.8 * u, width: `${bar * 22}%`, background: theme.accent, margin: `${3 * u}px 0`, borderRadius: u}} />
      {s.subtitle ? (
        <div
          style={{
            fontFamily: theme.font,
            fontSize: 4 * u,
            color: theme.muted,
            opacity: p2,
            transform: `translateY(${(1 - p2) * 3 * u}px)`,
          }}
        >
          {s.subtitle}
        </div>
      ) : null}
    </Center>
  );
};

const Kinetic: React.FC<{s: KineticScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // one row per sentence (or explicit \n) so lines never break mid-phrase
  const lines = s.text.split(/\n|(?<=[.!?])\s+/).map((l) => l.split(/\s+/).filter(Boolean)).filter((l) => l.length);
  const words = lines.flat();
  const per = (s.duration * fps * 0.65) / Math.max(1, words.length);
  const emph = new Set((s.emphasis ?? []).map((w) => w.toLowerCase().replace(/[.,!?]/g, '')));
  let idx = -1;
  return (
    <Center>
      {lines.map((line, li) => (
      <div key={li} style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: `${1.2 * u}px ${2.2 * u}px`, maxWidth: '92%', marginBottom: 1.5 * u}}>
        {line.map((w) => {
          idx += 1;
          const i = idx;
          const p = spring({frame: frame - i * per, fps, config: {damping: 14, mass: 0.6}});
          const isEm = emph.has(w.toLowerCase().replace(/[.,!?]/g, ''));
          return (
            <span
              key={i}
              style={{
                fontFamily: theme.headingFont,
                fontWeight: 800,
                fontSize: (isEm ? 10 : 8) * u,
                color: isEm ? theme.accent : theme.text,
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                transform: `translateY(${(1 - p) * 4 * u}px) scale(${0.6 + 0.4 * p})`,
                display: 'inline-block',
              }}
            >
              {w}
            </span>
          );
        })}
      </div>
      ))}
    </Center>
  );
};

const TextCard: React.FC<{s: TextScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const p = useIn(0.1);
  return (
    <Center>
      <div style={{fontFamily: theme.headingFont, fontSize: (s.size ?? 6) * u, color: theme.text, opacity: p, maxWidth: '85%', lineHeight: 1.25, whiteSpace: 'pre-line'}}>
        {s.text}
      </div>
    </Center>
  );
};

const LowerThird: React.FC<{s: LowerThirdScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const pin = spring({frame, fps, config: {damping: 18}});
  const text = spring({frame: frame - 0.25 * fps, fps, config: {damping: 200}});
  const out = interpolate(frame, [durationInFrames - 0.5 * fps, durationInFrames], [0, 1], clamp);
  const right = s.position === 'right';
  const portrait = usePortrait();
  const slide = (1 - pin + out) * 110;
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: right ? 'flex-end' : 'flex-start', padding: `0 ${6 * u}px ${portrait ? 34 * u : 12 * u}px`}}>
      <div style={{display: 'flex', flexDirection: right ? 'row-reverse' : 'row', transform: `translateX(${right ? slide : -slide}%)`}}>
        <div style={{width: 1.2 * u, background: theme.accent, borderRadius: u * 0.3}} />
        <div style={{background: `${theme.background}E6`, padding: `${1.6 * u}px ${3 * u}px`, borderRadius: u * 0.6, margin: `0 ${0.8 * u}px`}}>
          <div style={{fontFamily: theme.headingFont, fontSize: 4.6 * u, color: theme.text, fontWeight: 700, opacity: text, whiteSpace: 'nowrap'}}>{s.name}</div>
          {s.role ? (
            <div style={{fontFamily: theme.font, fontSize: 3 * u, color: theme.accent, opacity: text, whiteSpace: 'nowrap'}}>{s.role}</div>
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Logo: React.FC<{s: LogoScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame, fps, config: {damping: 12, mass: 0.8}});
  const tag = useIn(0.6);
  const reveal = interpolate(frame, [0, 0.9 * fps], [0, 75], clamp);
  return (
    <Center>
      <Img
        src={staticFile(s.file)}
        style={{
          height: 30 * u,
          objectFit: 'contain',
          transform: s.style === 'reveal' ? 'none' : `scale(${0.5 + 0.5 * p})`,
          opacity: s.style === 'reveal' ? 1 : interpolate(p, [0, 0.4], [0, 1], clamp),
          clipPath: s.style === 'reveal' ? `circle(${reveal}% at 50% 50%)` : undefined,
          filter: `drop-shadow(0 0 ${3 * u * tag}px ${theme.accent}66)`,
        }}
      />
      {s.tagline ? (
        <div style={{fontFamily: theme.font, fontSize: 4 * u, color: theme.muted, marginTop: 4 * u, opacity: tag, letterSpacing: 0.3 * u}}>
          {s.tagline}
        </div>
      ) : null}
    </Center>
  );
};

const KenBurns: React.FC<{file: string; seconds: number; index: number; kenBurns: boolean; fit: 'cover' | 'contain'}> = ({file, seconds, index, kenBurns, fit}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = interpolate(frame, [0, seconds * fps], [0, 1], clamp);
  const dir = index % 2 === 0 ? 1 : -1;
  const scale = kenBurns ? 1.04 + 0.1 * t : 1;
  const tx = kenBurns ? dir * (t - 0.5) * 3 : 0;
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <Img src={staticFile(file)} style={{width: '100%', height: '100%', objectFit: fit, transform: `scale(${scale}) translateX(${tx}%)`}} />
    </AbsoluteFill>
  );
};

const Caption: React.FC<{text: string}> = ({text}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const p = useIn(0.3);
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 7 * u}}>
      <div style={{fontFamily: theme.headingFont, fontSize: 4 * u, color: theme.text, background: `${theme.background}CC`, padding: `${1.2 * u}px ${3 * u}px`, borderRadius: u, opacity: p, maxWidth: '85%', textAlign: 'center'}}>
        {text}
      </div>
    </AbsoluteFill>
  );
};

const Slideshow: React.FC<{s: SlideshowScene}> = ({s}) => {
  const {fps} = useVideoConfig();
  const n = Math.max(1, s.images.length);
  const per = s.duration / n;
  const xf = Math.min(0.6, per / 3);
  return (
    <AbsoluteFill>
      {s.images.map((file, i) => {
        const from = Math.round(i * per * fps);
        const dur = Math.round((per + (i < n - 1 ? xf : 0)) * fps);
        return (
          <Sequence key={i} from={from} durationInFrames={dur}>
            <FadeIn seconds={i === 0 ? 0 : xf}>
              <KenBurns file={file} seconds={per + xf} index={i} kenBurns={s.kenBurns ?? true} fit={s.fit ?? 'cover'} />
              {s.captions?.[i] ? <Caption text={s.captions[i]} /> : null}
            </FadeIn>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

const FadeIn: React.FC<{seconds: number; children: React.ReactNode}> = ({seconds, children}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const o = seconds <= 0 ? 1 : interpolate(frame, [0, seconds * fps], [0, 1], clamp);
  return <AbsoluteFill style={{opacity: o}}>{children}</AbsoluteFill>;
};

const ImageView: React.FC<{s: ImageScene}> = ({s}) => (
  <AbsoluteFill>
    <KenBurns file={s.file} seconds={s.duration} index={0} kenBurns={s.kenBurns ?? true} fit={s.fit ?? 'cover'} />
    {s.caption ? <Caption text={s.caption} /> : null}
  </AbsoluteFill>
);

const Chart: React.FC<{s: ChartScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const max = Math.max(...s.data.map((d) => d.value), 1);
  const W = width * 0.8;
  const H = height * 0.55;
  const titleP = useIn(0);
  // Count-up labels use the data's own precision (12 stays "12", 3.5 stays "3.5").
  const decimals = Math.max(0, ...s.data.map((d) => (String(d.value).split('.')[1] ?? '').length));
  const fmt = (v: number) => `${v.toFixed(Math.min(decimals, 2))}${s.unit ?? ''}`;
  if ((s.kind ?? 'bar') === 'line') {
    const pts = s.data.map((d, i) => [(i / Math.max(1, s.data.length - 1)) * W, H - (d.value / max) * H * 0.9]);
    const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
    const len = pts.reduce((acc, p, i) => (i ? acc + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
    const draw = interpolate(frame, [0.3 * fps, (0.3 + s.duration * 0.55) * fps], [len, 0], clamp);
    return (
      <Center>
        {s.title ? <div style={{fontFamily: theme.headingFont, fontSize: 5 * u, color: theme.text, opacity: titleP, marginBottom: 4 * u}}>{s.title}</div> : null}
        <svg width={W} height={H + 6 * u} style={{overflow: 'visible'}}>
          <line x1={0} y1={H} x2={W} y2={H} stroke={theme.muted} strokeWidth={0.2 * u} opacity={0.5} />
          <path d={path} fill="none" stroke={theme.accent} strokeWidth={0.8 * u} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={len} strokeDashoffset={draw} />
          {pts.map(([x, y], i) => {
            const shown = interpolate(draw, [len * (1 - i / Math.max(1, pts.length - 1)) - 1, len * (1 - i / Math.max(1, pts.length - 1))], [1, 0], clamp);
            return (
              <g key={i} opacity={shown}>
                <circle cx={x} cy={y} r={1.1 * u} fill={theme.accent} />
                <text x={x} y={y - 2.5 * u} fill={theme.text} fontSize={2.8 * u} textAnchor="middle" fontFamily={theme.font}>{fmt(s.data[i].value)}</text>
                <text x={x} y={H + 4.5 * u} fill={theme.muted} fontSize={2.6 * u} textAnchor="middle" fontFamily={theme.font}>{s.data[i].label}</text>
              </g>
            );
          })}
        </svg>
      </Center>
    );
  }
  const n = s.data.length;
  const gap = W * 0.04;
  const bw = (W - gap * (n - 1)) / n;
  return (
    <Center>
      {s.title ? <div style={{fontFamily: theme.headingFont, fontSize: 5 * u, color: theme.text, opacity: titleP, marginBottom: 4 * u}}>{s.title}</div> : null}
      <svg width={W} height={H + 6 * u} style={{overflow: 'visible'}}>
        {s.data.map((d, i) => {
          const p = spring({frame: frame - (0.3 + i * 0.12) * fps, fps, config: {damping: 200}});
          const h = (d.value / max) * H * 0.9 * p;
          const x = i * (bw + gap);
          return (
            <g key={i}>
              <rect x={x} y={H - h} width={bw} height={h} rx={0.6 * u} fill={i === s.data.findIndex((q) => q.value === max) ? theme.accent : theme.background2} stroke={theme.accent} strokeWidth={0.15 * u} />
              <text x={x + bw / 2} y={H - h - 1.5 * u} fill={theme.text} fontSize={3 * u} textAnchor="middle" fontFamily={theme.headingFont} opacity={p}>{fmt(d.value * p)}</text>
              <text x={x + bw / 2} y={H + 4.5 * u} fill={theme.muted} fontSize={2.6 * u} textAnchor="middle" fontFamily={theme.font}>{d.label}</text>
            </g>
          );
        })}
      </svg>
    </Center>
  );
};

const Bullets: React.FC<{s: BulletsScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const head = useIn(0);
  const step = Math.min(0.6, (s.duration * 0.6) / Math.max(1, s.items.length));
  return (
    <Center align="left" pad={10}>
      {s.title ? <div style={{fontFamily: theme.headingFont, fontSize: 6.5 * u, color: theme.text, opacity: head, marginBottom: 4 * u}}>{s.title}</div> : null}
      {s.items.map((it, i) => {
        const p = spring({frame: frame - (0.35 + i * step) * fps, fps, config: {damping: 200}});
        return (
          <div key={i} style={{display: 'flex', alignItems: 'center', gap: 2.4 * u, marginBottom: 2.2 * u, opacity: p, transform: `translateX(${(1 - p) * 5 * u}px)`}}>
            <div style={{width: 3.6 * u, height: 3.6 * u, borderRadius: '50%', background: theme.accent, color: theme.background, fontSize: 2.6 * u, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: theme.headingFont, flexShrink: 0}}>
              {'✓'}
            </div>
            <div style={{fontFamily: theme.font, fontSize: 4.2 * u, color: theme.text}}>{it}</div>
          </div>
        );
      })}
    </Center>
  );
};

const Outro: React.FC<{s: OutroScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const u = useUnit();
  const p = useIn(0.1);
  const p2 = useIn(0.5);
  const p3 = useIn(0.8);
  return (
    <Center>
      {s.logo ? <Img src={staticFile(s.logo)} style={{height: 16 * u, objectFit: 'contain', opacity: p, transform: `scale(${0.8 + 0.2 * p})`, marginBottom: 4 * u}} /> : null}
      {s.title ? <div style={{fontFamily: theme.headingFont, fontSize: 7 * u, color: theme.text, opacity: p}}>{s.title}</div> : null}
      {s.cta ? (
        <div style={{marginTop: 4 * u, fontFamily: theme.headingFont, fontSize: 4 * u, color: theme.background, background: theme.accent, padding: `${1.4 * u}px ${4 * u}px`, borderRadius: 4 * u, opacity: p2, transform: `scale(${0.9 + 0.1 * p2})`}}>
          {s.cta}
        </div>
      ) : null}
      {s.handles?.length ? (
        <div style={{marginTop: 4 * u, fontFamily: theme.font, fontSize: 3.2 * u, color: theme.muted, opacity: p3, display: 'flex', gap: 4 * u, flexWrap: 'wrap', justifyContent: 'center'}}>
          {s.handles.map((h, i) => <span key={i}>{h}</span>)}
        </div>
      ) : null}
    </Center>
  );
};

const VideoView: React.FC<{s: VideoScene}> = ({s}) => {
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill style={{backgroundColor: 'black'}}>
      <OffthreadVideo
        src={staticFile(s.file)}
        startFrom={Math.round((s.start ?? 0) * fps)}
        muted={s.muted ?? false}
        volume={s.volume ?? 1}
        style={{width: '100%', height: '100%', objectFit: s.fit ?? 'cover'}}
      />
      {s.caption ? <Caption text={s.caption} /> : null}
    </AbsoluteFill>
  );
};

// Seamless snowfall: every flake falls a whole number of "spans" and sways a whole number of periods
// per scene duration, so frame N equals frame 0 and the rendered clip can be looped forever.
const Snow: React.FC<{s: SnowScene}> = ({s}) => {
  const frame = useCurrentFrame();
  const {width, height, durationInFrames} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const n = s.count ?? 140;
  const p = frame / durationInFrames; // 0..1 over the loop
  const span = height * 1.1;
  const flakes = [];
  for (let i = 0; i < n; i++) {
    const depth = random(`d${i}`); // 0 far .. 1 near
    const size = (0.25 + depth * 0.75) * (s.size ?? 1) * 1.1 * u;
    const laps = 1 + Math.floor(depth * 2.999 * (s.speed ?? 1)); // whole laps per loop: near flakes fall faster
    const y = ((random(`y${i}`) + p * laps) % 1) * span - height * 0.05;
    const swayN = 1 + Math.floor(random(`w${i}`) * 3); // whole sway periods per loop
    const x = random(`x${i}`) * width + Math.sin(2 * Math.PI * (p * swayN + random(`ph${i}`))) * (1 + depth * 2) * u;
    const op = (0.35 + depth * 0.6) * (s.opacity ?? 1);
    flakes.push(
      <div
        key={i}
        style={{
          position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,1) 0%, rgba(255,255,255,0.85) 45%, rgba(255,255,255,0) 72%)',
          opacity: op, filter: depth < 0.35 ? `blur(${(0.35 - depth) * 4}px)` : undefined,
        }}
      />,
    );
  }
  return <AbsoluteFill>{flakes}</AbsoluteFill>;
};

export const SceneView: React.FC<{scene: Scene; transparent: boolean}> = ({scene, transparent}) => {
  const bg = scene.background && !transparent ? <AbsoluteFill style={{background: scene.background}} /> : null;
  let body: React.ReactNode;
  switch (scene.type) {
    case 'title': body = <Title s={scene} />; break;
    case 'kinetic': body = <Kinetic s={scene} />; break;
    case 'text': body = <TextCard s={scene} />; break;
    case 'lowerThird': body = <LowerThird s={scene} />; break;
    case 'logo': body = <Logo s={scene} />; break;
    case 'slideshow': body = <Slideshow s={scene} />; break;
    case 'image': body = <ImageView s={scene} />; break;
    case 'chart': body = <Chart s={scene} />; break;
    case 'bullets': body = <Bullets s={scene} />; break;
    case 'outro': body = <Outro s={scene} />; break;
    case 'video': body = <VideoView s={scene} />; break;
    case 'snow': body = <Snow s={scene} />; break;
    case 'device': body = <Device s={scene} />; break;
    case 'statement': body = <Statement s={scene} />; break;
    case 'endcard': body = <EndCard s={scene} />; break;
    case 'terminal': body = <BriefTerminal s={scene} />; break;
    case 'pulse': body = <BriefPulse s={scene} />; break;
    case 'chapter': body = <BriefChapter s={scene} />; break;
    case 'stats': body = <BriefStats s={scene} />; break;
    case 'pane': body = <BriefPane s={scene} />; break;
    case 'principles': body = <BriefPrinciples s={scene} />; break;
    case 'roadmap': body = <BriefRoadmap s={scene} />; break;
    case 'contact': body = <BriefContact s={scene} />; break;
    case 'pgHook': body = <PgHook s={scene} />; break;
    case 'pgClip': body = <PgClip s={scene} />; break;
    case 'pgWall': body = <PgWall s={scene} />; break;
    case 'pgScore': body = <PgScore s={scene} />; break;
    case 'pgEnd': body = <PgEnd s={scene} />; break;
    case 'thumb': body = <Thumb s={scene} />; break;
    case 'spOpen': body = <SpOpen s={scene} />; break;
    case 'spTimeline': body = <SpTimeline s={scene} />; break;
    case 'spStats': body = <SpStats s={scene} />; break;
    case 'spSite': body = <SpSite s={scene} />; break;
    case 'spVoice': body = <SpVoice s={scene} />; break;
    case 'spEvent': body = <SpEvent s={scene} />; break;
    case 'spTalk': body = <SpTalk s={scene} />; break;
    case 'spEnd': body = <SpEnd s={scene} />; break;
    case 'ocHook': body = <OcHook s={scene} />; break;
    case 'ocScreen': body = <OcScreen s={scene} />; break;
    case 'ocWord': body = <OcWord s={scene} />; break;
    case 'ocEnd': body = <OcEnd s={scene} />; break;
    case 'ocFlow': body = <OcFlow s={scene} />; break;
    case 'oc360': body = <Oc360 s={scene} />; break;
    case 'ocLifecycle': body = <OcLifecycle s={scene} />; break;
    case 'ocHandoff': body = <OcHandoff s={scene} />; break;
    case 'crHook': body = <CrHook s={scene} />; break;
    case 'crScreen': body = scene.layout === 'wide' ? <CrScreenWide s={scene} /> : <CrScreen s={scene} />; break;
    case 'crStats': body = <CrStats s={scene} />; break;
    case 'crEnd': body = <CrEnd s={scene} />; break;
    case 'crAiCall': body = <CrAiCall s={scene} />; break;
    case 'crOutcomes': body = <CrOutcomes s={scene} />; break;
    case 'crFlow': body = <CrFlow s={scene} />; break;
    case 'crTypes': body = <CrTypes s={scene} />; break;
    case 'crFunnel': body = <CrFunnel s={scene} />; break;
    case 'crProgressive': body = <CrProgressive s={scene} />; break;
    case 'crBroadcast': body = <CrBroadcast s={scene} />; break;
    case 'crStatusLimits': body = <CrStatusLimits s={scene} />; break;
    case 'ctHook': body = <CtHook s={scene} />; break;
    case 'ctName': body = <CtName s={scene} />; break;
    case 'ctScreen': body = <CtScreen s={scene} />; break;
    case 'ctSources': body = <CtSources s={scene} />; break;
    case 'ctHold': body = <CtHold s={scene} />; break;
    case 'ctBadge': body = <CtBadge s={scene} />; break;
    case 'ctOutage': body = <CtOutage s={scene} />; break;
    case 'ctWords': body = <CtWords s={scene} />; break;
    case 'ctEnd': body = <CtEnd s={scene} />; break;
    case 'cnDevice': body = <CnDevice s={scene} />; break;
    case 'cnLayers': body = <CnLayers s={scene} />; break;
    case 'cnLogo': body = <CnLogo s={scene} />; break;
    case 'cnTitle': body = <CnTitle s={scene} />; break;
    case 'phDepth': body = <PhDepth s={scene} />; break;
    case 'ftBehind': body = <FtBehind s={scene} />; break;
    case 'ftTrack': body = <FtTrack s={scene} />; break;
    case 'cdEditor': body = <CdEditor s={scene} />; break;
    case 'cdShell': body = <CdShell s={scene} />; break;
    case 'dtRace': body = <DtRace s={scene} />; break;
    case 'dtLines': body = <DtLines s={scene} />; break;
    case 'dtMap': body = <DtMap s={scene} />; break;
    case 'exScene': body = <ExScene s={scene} />; break;
    case 'emOpen': body = <EmOpen s={scene} />; break;
    case 'emScreen': body = <EmScreen s={scene} />; break;
    case 'emSplit': body = <EmSplit s={scene} />; break;
    case 'emSteps': body = <EmSteps s={scene} />; break;
    case 'emWord': body = <EmWord s={scene} />; break;
    case 'emEnd': body = <EmEnd s={scene} />; break;
    case 'gdCover': body = <GdCover s={scene} />; break;
    case 'gdChapter': body = <GdChapter s={scene} />; break;
    case 'gdFeature': body = <GdFeature s={scene} />; break;
    case 'gdStep': body = <GdStep s={scene} />; break;
    case 'gdStore': body = <GdStore s={scene} />; break;
    case 'gdEnd': body = <GdEnd s={scene} />; break;
    case 'lnHook': body = <LnHook s={scene} />; break;
    case 'lnLogo': body = <LnLogo s={scene} />; break;
    case 'lnShot': body = <LnShot s={scene} />; break;
    case 'lnLines': body = <LnLines s={scene} />; break;
    case 'lnEnd': body = <LnEnd s={scene} />; break;
    case 'lnCover': body = <LnCover s={scene} />; break;
    case 'dcHook': body = <DcHook s={scene} />; break;
    case 'dcYear': body = <DcYear s={scene} />; break;
    case 'dcGraph': body = <DcGraph s={scene} />; break;
    case 'dcMorph': body = <DcMorph s={scene} />; break;
    case 'dcScreen': body = <DcScreen s={scene} />; break;
    case 'dcLines': body = <DcLines s={scene} />; break;
    case 'dcQuote': body = <DcQuote s={scene} />; break;
    case 'dcEnd': body = <DcEnd s={scene} />; break;
    case 'azHook': body = <AzHook s={scene} />; break;
    case 'azPulse': body = <AzPulse s={scene} />; break;
    case 'azBoard': body = <AzBoard s={scene} />; break;
    case 'azCover': body = <AzCover s={scene} />; break;
    case 'azBrowse': body = <AzBrowse s={scene} />; break;
    case 'azFinish': body = <AzFinish s={scene} />; break;
    case 'azEnd': body = <AzEnd s={scene} />; break;
    case 'ryClip': body = <RyClip s={scene} />; break;
    case 'ryDesk': body = <RyDesk s={scene} />; break;
    case 'ryCard': body = <RyCard s={scene} />; break;
    case 'ryTables': body = <RyTables s={scene} />; break;
    case 'ryTv': body = <RyTv s={scene} />; break;
    case 'ryEnd': body = <RyEnd s={scene} />; break;
    default: body = null;
  }
  // cr* scenes may open with a chapter card drawn over their first seconds.
  const chapter = (scene as {chapter?: CrChapter}).chapter;
  return (
    <AbsoluteFill>
      {bg}
      {body}
      {chapter ? <CrChapterOverlay c={chapter} /> : null}
    </AbsoluteFill>
  );
};
