// Narrated control room demo pieces: a chapter card over the first seconds of a scene, a wide screen layout
// for large recordings, and three explainer simulations (progressive dialing, automatic call broadcast,
// operator status limits). Same backdrop and helpers as ControlRoom.tsx; every animation is frame based.
import React, {useContext, useMemo} from 'react';
import {AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {CrBroadcastScene, CrChapter, CrProgressiveLabel, CrProgressiveScene, CrScreenScene, CrStatusLimitsScene, CrTone} from '../types';
import {Backdrop, Card, Eyebrow, Headline, Icon, MONO, TONES, Wave, clamp, ease, fmtNum, tint, toneColor, useIn, useUnits} from './ControlRoom';
import {Screen} from './Promo';

const AI_GLOW = '#A78BFA';
const mmss = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const Head: React.FC<{eyebrow?: string; title: string; emphasis?: string[]}> = ({eyebrow, title, emphasis}) => {
  const {u} = useUnits();
  return (
    <div style={{position: 'absolute', left: 6 * u, right: 6 * u, top: 5.5 * u}}>
      <Eyebrow text={eyebrow} />
      <Headline title={title} emphasis={emphasis} size={4.8 * u} delay={0.2} />
    </div>
  );
};

// ---------------------------------------------------------------- chapter card

const CHAPTER_HOLD = 1.3;
const CHAPTER_OUT = 0.55;

/** Full-frame chapter card for the first ~1.85 s of a scene; it then slides up and reveals the scene. */
export const CrChapterOverlay: React.FC<{c: CrChapter}> = ({c}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const idx = useIn(0.05, 0.5);
  const title = useIn(0.18, 0.6);
  const sub = useIn(0.4, 0.6);
  if (t > CHAPTER_HOLD + CHAPTER_OUT) return null;
  const out = interpolate(t, [CHAPTER_HOLD, CHAPTER_HOLD + CHAPTER_OUT], [0, 1], {...clamp, easing: Easing.bezier(0.7, 0, 0.3, 1)});
  const glow = c.ai ? AI_GLOW : theme.accent;
  const amp = interpolate(t, [0.3, 0.8], [0, 0.8], clamp);
  return (
    <AbsoluteFill style={{transform: `translateY(${-out * 100}%)`}}>
      <Backdrop />
      <AbsoluteFill style={{background: `radial-gradient(55% 60% at 22% 50%, ${tint(glow, c.ai ? 0.22 : 0.12)} 0%, transparent 70%)`}} />
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: 0.6 * u, background: `linear-gradient(90deg, ${glow}, ${tint(glow, 0)})`}} />
      <div style={{position: 'absolute', left: 12 * u, top: height * 0.3, right: 12 * u}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 2.4 * u, opacity: idx, transform: `translateY(${(1 - idx) * 2 * u}px)`}}>
          <div style={{fontFamily: MONO, fontWeight: 300, fontSize: 13 * u, lineHeight: 1, color: glow, letterSpacing: -0.4 * u}}>{c.index}</div>
          {c.ai ? (
            <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2 * u, letterSpacing: 0.06 * u, color: AI_GLOW, padding: `${0.7 * u}px ${1.6 * u}px`, borderRadius: 3 * u, border: `1.5px solid ${tint(AI_GLOW, 0.6)}`, background: tint(AI_GLOW, 0.1)}}>əlavə imkan</div>
          ) : null}
        </div>
        <div style={{overflow: 'hidden', marginTop: 1.5 * u}}>
          <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 8.4 * u, lineHeight: 1.05, letterSpacing: -0.25 * u, color: theme.text, transform: `translateY(${(1 - title) * 110}%)`}}>{c.title}</div>
        </div>
        {c.sub ? <div style={{fontFamily: theme.font, fontSize: 2.8 * u, color: theme.muted, marginTop: 2 * u, opacity: sub, transform: `translateY(${(1 - sub) * u}px)`}}>{c.sub}</div> : null}
        <div style={{marginTop: 4 * u, opacity: 0.9}}>
          <Wave width={width * 0.32} height={5 * u} bars={44} amp={amp} color={glow} seed={c.index.length + 2} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- wide screen

/** Narrated-demo screen: eyebrow and title in one band on top, the recording as large as fits below. */
export const CrScreenWide: React.FC<{s: CrScreenScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, height, u} = useUnits();
  const aspect = s.aspect ?? 2160 / 1216;
  const band = 9.4 * u;
  const bottom = 3.2 * u;
  const bar = 3.2 * u;
  const sw = Math.min(width - 8 * u, (height - band - bottom - bar) * aspect);
  const sh = sw / aspect;
  const winH = sh + bar;
  const sx = (width - sw) / 2;
  const sy = band;
  const enter = spring({frame: frame - 0.05 * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.7 * fps)});
  const push = interpolate(frame, [0, Math.max(1, s.duration * fps)], [1, 1.03], clamp);
  const head = useIn(0.1, 0.5);
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{position: 'absolute', left: sx, right: sx, top: 0, height: band, display: 'flex', alignItems: 'center', gap: 2.4 * u}}>
        {s.eyebrow ? (
          <div style={{display: 'flex', alignItems: 'center', gap: 1.1 * u, opacity: head, flexShrink: 0}}>
            <div style={{width: 3.2 * u * head, height: 2, background: theme.accent}} />
            <div style={{fontFamily: MONO, fontSize: 1.55 * u, letterSpacing: 0.08 * u, color: theme.accent, whiteSpace: 'nowrap'}}>{s.eyebrow}</div>
          </div>
        ) : null}
        <div style={{flex: 1, minWidth: 0}}>
          <Headline title={s.title} emphasis={s.emphasis} size={3.4 * u} delay={0.2} />
        </div>
      </div>
      <div style={{position: 'absolute', left: sx, top: sy, width: sw, height: winH, opacity: enter, transform: `translateY(${(1 - enter) * 2 * u}px)`}}>
        <Card glow={0.5} style={{position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 1.1 * u}}>
          <div style={{height: bar, display: 'flex', alignItems: 'center', gap: 1 * u, padding: `0 ${1.6 * u}px`, borderBottom: `1px solid ${tint(theme.text, 0.1)}`}}>
            <div style={{width: 0.9 * u, height: 0.9 * u, borderRadius: '50%', background: theme.accent}} />
            <div style={{fontFamily: MONO, fontSize: 1.3 * u, color: theme.text}}>{s.label ?? s.eyebrow ?? ''}</div>
            <div style={{flex: 1}} />
            {s.brand ? <div style={{fontFamily: MONO, fontSize: 1.2 * u, color: theme.muted}}>{s.brand}</div> : null}
          </div>
          <div style={{position: 'absolute', left: 0, top: bar, width: sw, height: sh, overflow: 'hidden', background: '#FFFFFF'}}>
            <div style={{position: 'absolute', inset: 0, transform: `scale(${push})`, transformOrigin: '50% 50%'}}>
              <Screen s={s} />
            </div>
          </div>
        </Card>
      </div>
      {s.note ? <div style={{position: 'absolute', right: sx, bottom: 0.9 * u, fontFamily: MONO, fontSize: 1.15 * u, color: theme.muted}}>{s.note}</div> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- progressive dialing

type Outcome = 'noAnswer' | 'busy' | 'answered';
interface SimCall {
  slot: number;
  start: number;
  ringEnd: number;
  resultEnd: number;
  outcome: Outcome;
  number: string;
  op: number; // operator index for answered calls, else -1
  talkStart: number;
  talkEnd: number;
}

const PROG_LABELS: Record<CrProgressiveLabel, string> = {dialing: 'Zəng edilir', noAnswer: 'Cavab yoxdur', busy: 'Məşğul', answered: 'Cavab verdi', free: 'Boş', talking: 'Danışıqda'};
const TRAVEL = 0.7;
const RESULT_HOLD = 1.4;
const PREFIXES = ['050', '051', '055', '070', '077', '010'];

const maskedNumber = (slot: number, cycle: number): string => {
  const r = (k: string): number => Math.floor(random(`pn-${slot}-${cycle}-${k}`) * 10);
  return `${PREFIXES[Math.floor(random(`pp-${slot}-${cycle}`) * PREFIXES.length)]} ${r('a')}${r('b')}${r('c')} ** ${r('d')}${r('e')}`;
};

/** Deterministic call plan: every slot dials, rings, resolves and dials again; answered calls go to the
 * first free operator (a call that would find no free operator resolves as unanswered). */
const simulate = (lines: number, ops: number, total: number): SimCall[] => {
  const calls: SimCall[] = [];
  for (let slot = 0; slot < lines; slot++) {
    let start = 0.7 + slot * 0.14;
    for (let cycle = 0; start < total; cycle++) {
      const ringEnd = start + 1.3 + random(`pr-${slot}-${cycle}`) * 1.7;
      const roll = random(`po-${slot}-${cycle}`);
      const outcome: Outcome = roll < 0.34 ? 'answered' : roll < 0.56 ? 'busy' : 'noAnswer';
      calls.push({slot, start, ringEnd, resultEnd: ringEnd + RESULT_HOLD, outcome, number: maskedNumber(slot, cycle), op: -1, talkStart: 0, talkEnd: 0});
      start = ringEnd + RESULT_HOLD + 0.35;
    }
  }
  const freeAt = new Array<number>(ops).fill(0);
  for (const c of [...calls].sort((a, b) => a.ringEnd - b.ringEnd)) {
    if (c.outcome !== 'answered') continue;
    const arrive = c.ringEnd + TRAVEL;
    const op = freeAt.findIndex((f) => f <= arrive);
    if (op < 0) {
      c.outcome = 'noAnswer';
      continue;
    }
    c.op = op;
    c.talkStart = arrive;
    c.talkEnd = arrive + 3.2 + random(`pt-${c.slot}-${c.start.toFixed(2)}`) * 2.2;
    freeAt[op] = c.talkEnd + 0.3;
  }
  return calls;
};

const OUTCOME_TONE: Record<Outcome, CrTone> = {noAnswer: 'muted', busy: 'warn', answered: 'good'};

export const CrProgressive: React.FC<{s: CrProgressiveScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const lines = Math.max(4, Math.min(16, Math.round(s.lines ?? 12)));
  const ops = s.operators.length;
  const labels = {...PROG_LABELS, ...(s.labels ?? {})};
  const calls = useMemo(() => simulate(lines, ops, durationInFrames / fps + 1), [lines, ops, durationInFrames, fps]);

  const top = 21 * u;
  const bottomY = height - 6 * u;
  const areaH = bottomY - top;
  // auto-dialer node
  const nodeR = 6.2 * u;
  const nodeX = 6 * u + nodeR;
  const nodeY = top + areaH / 2;
  // customer chips: two columns
  const cols = 2;
  const rows = Math.ceil(lines / cols);
  const gx = 30 * u;
  const colGap = 2 * u;
  const chipW = 34 * u;
  const rowGap = 1.2 * u;
  const chipH = Math.min(11 * u, (areaH - (rows - 1) * rowGap) / rows);
  const gridH = rows * chipH + (rows - 1) * rowGap;
  const gy = top + (areaH - gridH) / 2;
  const chipPos = (slot: number): {x: number; y: number} => ({x: gx + (slot % cols) * (chipW + colGap), y: gy + Math.floor(slot / cols) * (chipH + rowGap)});
  // operators
  const opX = width - 6 * u - 38 * u;
  const opW = 38 * u;
  const opGap = 1.8 * u;
  const opH = Math.min(15 * u, (areaH - (ops - 1) * opGap) / ops);
  const opsH = ops * opH + (ops - 1) * opGap;
  const opY0 = top + (areaH - opsH) / 2;
  const opPos = (i: number): {x: number; y: number} => ({x: opX, y: opY0 + i * (opH + opGap)});

  const nodeIn = useIn(0.25, 0.6);
  const current = new Map<number, SimCall>();
  for (const c of calls) if (c.start <= t && (!current.has(c.slot) || current.get(c.slot)!.start < c.start)) current.set(c.slot, c);
  const activeDialing = [...current.values()].filter((c) => t < c.ringEnd).length;
  const counter = s.counter ?? `${lines} zəng · ${ops} operator`;
  const pulse = (t * 1.3) % 1;

  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      <div style={{position: 'absolute', right: 6 * u, top: 7 * u, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.8 * u, opacity: nodeIn}}>
        <div style={{fontFamily: MONO, fontSize: 1.7 * u, color: theme.text, padding: `${0.6 * u}px ${1.4 * u}px`, borderRadius: 3 * u, border: `1.5px solid ${tint(theme.accent, 0.5)}`, background: tint(theme.accent, 0.08)}}>{counter}</div>
        <div style={{fontFamily: MONO, fontSize: 1.4 * u, color: theme.muted}}>{`${labels.dialing}: ${activeDialing}`}</div>
      </div>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {Array.from({length: lines}, (_, slot) => {
          const c = current.get(slot);
          const p = chipPos(slot);
          const dialing = c && t < c.ringEnd;
          const x2 = p.x;
          const y2 = p.y + chipH / 2;
          return (
            <path key={`l${slot}`} d={`M ${nodeX + nodeR} ${nodeY} C ${nodeX + nodeR + 8 * u} ${nodeY}, ${x2 - 8 * u} ${y2}, ${x2} ${y2}`} fill="none"
              stroke={dialing ? tint(theme.accent, 0.55) : tint(theme.text, 0.1)} strokeWidth={dialing ? 2 : 1.2} strokeDasharray={dialing ? `${0.8 * u} ${0.8 * u}` : undefined} strokeDashoffset={dialing ? -t * 40 : 0} opacity={nodeIn} />
          );
        })}
        {calls.filter((c) => c.op >= 0 && t >= c.ringEnd && t <= c.talkStart + 0.25).map((c) => {
          const p = chipPos(c.slot);
          const o = opPos(c.op);
          const x1 = p.x + chipW;
          const y1 = p.y + chipH / 2;
          const x2 = o.x;
          const y2 = o.y + opH / 2;
          const k = interpolate(t, [c.ringEnd, c.talkStart], [0, 1], {...clamp, easing: ease});
          const fade = interpolate(t, [c.talkStart, c.talkStart + 0.25], [1, 0], clamp);
          const cx1 = x1 + (x2 - x1) * 0.45;
          const bez = (a: number, b: number, c2: number, d: number, q: number): number => (1 - q) ** 3 * a + 3 * (1 - q) ** 2 * q * b + 3 * (1 - q) * q * q * c2 + q ** 3 * d;
          const px = bez(x1, cx1, cx1, x2, k);
          const py = bez(y1, y1, y2, y2, k);
          return (
            <g key={`pk${c.slot}-${c.start}`} opacity={fade}>
              <path d={`M ${x1} ${y1} C ${cx1} ${y1}, ${cx1} ${y2}, ${x2} ${y2}`} fill="none" stroke={tint(TONES.good, 0.55)} strokeWidth={2.5} />
              <circle cx={px} cy={py} r={1.1 * u} fill={TONES.good} />
              <circle cx={px} cy={py} r={2.2 * u} fill={tint(TONES.good, 0.25)} />
            </g>
          );
        })}
      </svg>
      {/* auto-dialer node */}
      <div style={{position: 'absolute', left: nodeX - nodeR, top: nodeY - nodeR, width: 2 * nodeR, height: 2 * nodeR, opacity: nodeIn, transform: `scale(${0.85 + 0.15 * nodeIn})`}}>
        {[0, 0.5].map((o) => {
          const r = (pulse + o) % 1;
          return <div key={o} style={{position: 'absolute', inset: 0, borderRadius: '50%', border: `2px solid ${theme.accent}`, transform: `scale(${1 + r * 0.5})`, opacity: (1 - r) * 0.7}} />;
        })}
        <div style={{position: 'absolute', inset: 0, borderRadius: '50%', background: `linear-gradient(135deg, ${theme.accent}, ${theme.accent2 ?? theme.accent})`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          <Icon name="progressive" size={5.4 * u} color="#FFFFFF" />
        </div>
        <div style={{position: 'absolute', left: -4 * u, right: -4 * u, top: 2 * nodeR + 1.4 * u, textAlign: 'center', fontFamily: theme.headingFont, fontWeight: 600, fontSize: 2.4 * u, color: theme.text}}>{s.source ?? 'Auto dialer'}</div>
      </div>
      {/* customer chips */}
      {Array.from({length: lines}, (_, slot) => {
        const c = current.get(slot);
        const p = chipPos(slot);
        if (!c) {
          return <div key={slot} style={{position: 'absolute', left: p.x, top: p.y, width: chipW, height: chipH, borderRadius: 1.2 * u, border: `1.5px dashed ${tint(theme.text, 0.12)}`}} />;
        }
        const appear = interpolate(t, [c.start, c.start + 0.25], [0, 1], clamp);
        const leave = interpolate(t, [c.resultEnd, c.resultEnd + 0.3], [1, 0.25], clamp);
        const dialing = t < c.ringEnd;
        const tone = dialing ? theme.accent : toneColor(OUTCOME_TONE[c.outcome], theme.muted);
        const label = dialing ? labels.dialing : labels[c.outcome];
        const ring = ((t - c.start) * 1.6) % 1;
        const flash = dialing ? 0 : interpolate(t, [c.ringEnd, c.ringEnd + 0.15, c.ringEnd + 0.6], [0, 1, 0.35], clamp);
        return (
          <div key={slot} style={{position: 'absolute', left: p.x, top: p.y, width: chipW, height: chipH, opacity: appear * leave, display: 'flex', alignItems: 'center', gap: 1.4 * u, padding: `0 ${1.6 * u}px`, boxSizing: 'border-box', borderRadius: 1.2 * u, background: tint(theme.background2, 0.9), border: `1.5px solid ${tint(tone, dialing ? 0.35 : 0.3 + 0.5 * flash)}`, boxShadow: flash > 0 && c.outcome === 'answered' ? `0 0 ${2.4 * u * flash}px ${tint(tone, 0.35)}` : undefined}}>
            <div style={{position: 'relative', width: 0.62 * chipH, height: 0.62 * chipH, flexShrink: 0}}>
              {dialing ? <div style={{position: 'absolute', inset: 0, borderRadius: '50%', border: `2px solid ${tone}`, transform: `scale(${1 + ring * 0.45})`, opacity: 1 - ring}} /> : null}
              <div style={{position: 'absolute', inset: 0, borderRadius: '50%', background: tint(tone, 0.16), display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                <Icon name={!dialing && c.outcome === 'answered' ? 'check' : 'phone'} size={0.3 * chipH} color={tone} stroke={2.4} />
              </div>
            </div>
            <div style={{display: 'flex', flexDirection: 'column', gap: 0.3 * u, minWidth: 0}}>
              <div style={{fontFamily: MONO, fontSize: Math.min(2 * u, 0.24 * chipH), color: theme.text, whiteSpace: 'nowrap'}}>{c.number}</div>
              <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: Math.min(1.8 * u, 0.21 * chipH), color: tone, whiteSpace: 'nowrap'}}>{label}</div>
            </div>
          </div>
        );
      })}
      {/* operators */}
      {s.operators.map((op, i) => {
        const p = opPos(i);
        const inn = spring({frame: frame - (0.5 + i * 0.12) * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
        const talk = calls.find((c) => c.op === i && t >= c.talkStart && t < c.talkEnd);
        const lit = talk ? interpolate(t, [talk.talkStart, talk.talkStart + 0.3], [0, 1], clamp) : 0;
        const tone = talk ? TONES.good : theme.muted;
        const initials = op.label.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toLocaleUpperCase('az');
        return (
          <Card key={i} glow={lit * 0.7} style={{position: 'absolute', left: p.x, top: p.y, width: opW, height: opH, padding: `0 ${2 * u}px`, display: 'flex', alignItems: 'center', gap: 1.6 * u, opacity: inn, transform: `translateX(${(1 - inn) * 2 * u}px)`}}>
            <div style={{width: 0.56 * opH, height: 0.56 * opH, borderRadius: '50%', flexShrink: 0, background: talk ? tint(TONES.good, 0.2) : tint(theme.text, 0.08), border: `1.5px solid ${tint(tone, 0.6)}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: theme.font, fontWeight: 600, fontSize: 0.2 * opH, color: theme.text}}>{initials}</div>
            <div style={{flex: 1, minWidth: 0}}>
              <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: Math.min(2.3 * u, 0.17 * opH), color: theme.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{op.label}</div>
              <div style={{display: 'flex', alignItems: 'center', gap: 1 * u, marginTop: 0.6 * u}}>
                <div style={{width: 1 * u, height: 1 * u, borderRadius: '50%', background: tone}} />
                <div style={{fontFamily: theme.font, fontSize: Math.min(1.9 * u, 0.14 * opH), color: tone, fontWeight: 600}}>{talk ? labels.talking : labels.free}</div>
                {talk ? <div style={{fontFamily: MONO, fontSize: Math.min(1.7 * u, 0.13 * opH), color: theme.muted}}>{mmss(t - talk.talkStart)}</div> : null}
              </div>
            </div>
            <Icon name="mic" size={2.4 * u} color={tone} />
          </Card>
        );
      })}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- automatic call broadcast

export const CrBroadcast: React.FC<{s: CrBroadcastScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const {width, height, u} = useUnits();
  const t = frame / fps;
  const total = durationInFrames / fps;
  const top = 22 * u;
  const ph = height - top - 7 * u;
  const cw = width * 0.33;
  const cx = 6 * u;
  const cardIn = useIn(0.3, 0.6);
  // grid of customers
  const gx0 = cx + cw + 12 * u;
  const gx1 = width - 6 * u;
  const gridTop = top;
  const gridH = ph - 13 * u;
  const colsN = 14;
  const rowsN = 7;
  const step = Math.min((gx1 - gx0) / colsN, gridH / rowsN);
  const dot = step * 0.62;
  const gridW = step * colsN;
  const gxs = gx0 + ((gx1 - gx0) - gridW) / 2;
  const fillEnd = Math.max(3, total * 0.82);
  const litAt = (c: number, r: number): number => 1.1 + ((c + random(`bc-${c}-${r}`) * 1.6) / (colsN + 1.6)) * (fillEnd - 1.6);
  const count = s.count * interpolate(t, [1.1, fillEnd], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const amp = interpolate(t, [0.6, 1.1], [0, 1], clamp);
  const typed = Math.round(s.message.length * interpolate(t, [0.8, Math.min(fillEnd, 4.2)], [0, 1], clamp));
  const ringOrigin = {x: cx + cw, y: top + ph * 0.42};
  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      {/* sound rings from the card to the grid */}
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {[0, 1, 2, 3].map((k) => {
          const r = ((t * 0.7 + k / 4) % 1);
          const rad = 4 * u + r * (gx0 - ringOrigin.x + 8 * u);
          return t > 0.9 ? <path key={k} d={`M ${ringOrigin.x + rad * Math.cos(-0.7)} ${ringOrigin.y + rad * Math.sin(-0.7)} A ${rad} ${rad} 0 0 1 ${ringOrigin.x + rad * Math.cos(0.7)} ${ringOrigin.y + rad * Math.sin(0.7)}`} fill="none" stroke={theme.accent} strokeWidth={2.5} opacity={(1 - r) * 0.6} /> : null;
        })}
      </svg>
      <Card glow={0.6 * amp} style={{position: 'absolute', left: cx, top, width: cw, height: ph * 0.7, padding: 3 * u, opacity: cardIn, transform: `translateY(${(1 - cardIn) * 2 * u}px)`, display: 'flex', flexDirection: 'column'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.4 * u}}>
          <div style={{width: 6 * u, height: 6 * u, borderRadius: '50%', background: `linear-gradient(135deg, ${theme.accent}, ${theme.accent2 ?? theme.accent})`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            <Icon name="auto" size={3.2 * u} color="#FFFFFF" />
          </div>
          <div style={{fontFamily: MONO, fontSize: 1.6 * u, color: theme.muted}}>{s.source ?? 'Səsli mesaj'}</div>
        </div>
        <div style={{marginTop: 2.6 * u}}>
          <Wave width={cw - 6 * u} height={8 * u} bars={48} amp={amp * 0.9} />
        </div>
        <div style={{marginTop: 2.6 * u, fontFamily: theme.font, fontSize: 2.35 * u, lineHeight: 1.4, color: tint(theme.text, 0.9)}}>
          {`«${s.message.slice(0, typed)}`}
          {typed < s.message.length ? <span style={{color: theme.accent}}>|</span> : '»'}
        </div>
      </Card>
      {/* customers */}
      {Array.from({length: colsN * rowsN}, (_, i) => {
        const c = i % colsN;
        const r = Math.floor(i / colsN);
        const at = litAt(c, r);
        const lit = interpolate(t, [at, at + 0.3], [0, 1], clamp);
        const pop = interpolate(t, [at, at + 0.15, at + 0.45], [1, 1.25, 1], clamp);
        const x = gxs + c * step + (step - dot) / 2;
        const y = gridTop + r * step + (step - dot) / 2;
        return (
          <div key={i} style={{position: 'absolute', left: x, top: y, width: dot, height: dot, borderRadius: '50%', transform: `scale(${pop})`, background: lit > 0 ? tint(theme.accent, 0.18 + 0.5 * lit) : tint(theme.text, 0.07), border: `1.5px solid ${lit > 0 ? tint(theme.accent, 0.4 + 0.6 * lit) : tint(theme.text, 0.12)}`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            <div style={{opacity: lit}}><Icon name="check" size={dot * 0.5} color="#FFFFFF" stroke={3} /></div>
          </div>
        );
      })}
      <div style={{position: 'absolute', left: gxs, top: gridTop + rowsN * step + 2.4 * u, display: 'flex', alignItems: 'flex-end', gap: 2.4 * u, opacity: cardIn}}>
        <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 7.4 * u, lineHeight: 1, letterSpacing: -0.2 * u, color: theme.accent, fontVariantNumeric: 'tabular-nums'}}>{fmtNum(count)}</div>
        <div style={{display: 'flex', flexDirection: 'column', gap: 0.9 * u, paddingBottom: 0.6 * u}}>
          {s.countLabel ? <div style={{fontFamily: theme.font, fontSize: 2.4 * u, color: tint(theme.text, 0.85)}}>{s.countLabel}</div> : null}
          {s.tag ? <div style={{alignSelf: 'flex-start', fontFamily: MONO, fontSize: 1.5 * u, color: theme.text, padding: `${0.4 * u}px ${1.2 * u}px`, borderRadius: 2 * u, border: `1.5px solid ${tint(theme.accent, 0.5)}`, background: tint(theme.accent, 0.08)}}>{s.tag}</div> : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- operator status limits

export const CrStatusLimits: React.FC<{s: CrStatusLimitsScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {width, u} = useUnits();
  const t = frame / fps;
  const bx = 6 * u;
  const bw = width - 12 * u;
  const by = 26 * u;
  const bh = 6.4 * u;
  const mins = s.statuses.map((x) => (x.minutes && x.minutes > 0 ? x.minutes : 30));
  const totalMin = mins.reduce((a, b) => a + b, 0);
  const fill = interpolate(t, [0.6, 3.2], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const limitIdx = s.statuses.findIndex((x) => x.label.toLocaleLowerCase('az') === s.limit.label.toLocaleLowerCase('az'));
  const rowIn = useIn(0.3, 0.6);
  // limit card timing
  const cdStart = 2.4;
  const cdEnd = 5.4;
  const left = s.limit.minutes * 60 * (1 - interpolate(t, [cdStart, cdEnd], [0, 1], clamp));
  const hit = interpolate(t, [cdEnd, cdEnd + 0.35], [0, 1], clamp);
  const toast = spring({frame: frame - (cdEnd + 0.2) * fps, fps, config: {damping: 18, stiffness: 140}});
  // approval card timing
  const reqAt = 5.9;
  const okAt = 7.8;
  const req = spring({frame: frame - reqAt * fps, fps, config: {damping: 200}, durationInFrames: Math.round(0.6 * fps)});
  const ok = spring({frame: frame - okAt * fps, fps, config: {damping: 14, stiffness: 160}});
  const waiting = t >= reqAt + 0.3 && t < okAt;
  const cardsTop = 44 * u;
  const cardW = (bw - 3 * u) / 2;
  const cardH = 33 * u;
  const cardA = useIn(1.8, 0.6);
  const readyLabel = s.limit.ready ?? 'Hazır';
  let acc = 0;
  return (
    <AbsoluteFill>
      <Backdrop />
      <Head eyebrow={s.eyebrow} title={s.title} emphasis={s.emphasis} />
      {/* day timeline */}
      <div style={{position: 'absolute', left: bx, top: by - 4.2 * u, width: bw, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', opacity: rowIn}}>
        <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.3 * u, color: theme.text}}>{s.operator ?? ''}</div>
        <div style={{fontFamily: MONO, fontSize: 1.4 * u, color: theme.muted}}>{`${mmss(totalMin * fill)} saat`}</div>
      </div>
      <div style={{position: 'absolute', left: bx, top: by, width: bw, height: bh, borderRadius: 1 * u, overflow: 'hidden', background: tint(theme.text, 0.06), border: `1px solid ${tint(theme.text, 0.12)}`, opacity: rowIn}}>
        {s.statuses.map((st, i) => {
          const x0 = acc / totalMin;
          acc += mins[i];
          const x1 = acc / totalMin;
          const shown = Math.max(0, Math.min(x1, fill) - x0);
          const color = toneColor(st.tone, theme.accent);
          const w = (x1 - x0) * bw;
          const mark = i === limitIdx ? interpolate(t, [cdStart - 0.4, cdStart], [0, 1], clamp) : 0;
          return (
            <div key={i} style={{position: 'absolute', left: x0 * bw, top: 0, bottom: 0, width: shown * bw, background: tint(color, i === limitIdx ? 0.6 + 0.4 * mark : 0.6), boxShadow: mark > 0 ? `inset 0 0 0 ${0.35 * u * mark}px #FFFFFF` : undefined, borderRight: `2px solid ${theme.background}`, overflow: 'hidden', display: 'flex', alignItems: 'center', paddingLeft: 1 * u, boxSizing: 'border-box'}}>
              {w > 9 * u ? <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 1.7 * u, color: '#0B1416', whiteSpace: 'nowrap'}}>{st.label}</div> : null}
            </div>
          );
        })}
      </div>
      {/* legend */}
      <div style={{position: 'absolute', left: bx, top: by + bh + 1.6 * u, display: 'flex', gap: 3 * u, opacity: rowIn}}>
        {[...new Map(s.statuses.map((st) => [st.label, st.tone])).entries()].map(([label, tone]) => (
          <div key={label} style={{display: 'flex', alignItems: 'center', gap: 0.9 * u}}>
            <div style={{width: 1.4 * u, height: 1.4 * u, borderRadius: 0.4 * u, background: toneColor(tone, theme.accent)}} />
            <div style={{fontFamily: theme.font, fontSize: 1.9 * u, color: tint(theme.text, 0.85)}}>{label}</div>
          </div>
        ))}
      </div>
      {/* limit card */}
      <Card glow={hit * 0.8} style={{position: 'absolute', left: bx, top: cardsTop, width: cardW, height: cardH, padding: 3 * u, opacity: cardA, transform: `translateY(${(1 - cardA) * 2 * u}px)`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.2 * u}}>
          <Icon name="clock" size={2.6 * u} color={hit > 0.5 ? TONES.good : TONES.warn} />
          <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.4 * u, color: theme.text}}>{`${s.limit.label} · limit ${s.limit.minutes} dəq`}</div>
        </div>
        <div style={{display: 'flex', alignItems: 'center', gap: 3 * u, marginTop: 3 * u}}>
          <div style={{fontFamily: MONO, fontSize: 8.6 * u, lineHeight: 1, color: hit > 0.5 ? TONES.good : theme.text, fontVariantNumeric: 'tabular-nums'}}>{mmss(Math.ceil(left))}</div>
          <div style={{padding: `${0.8 * u}px ${1.8 * u}px`, borderRadius: 3 * u, fontFamily: theme.font, fontWeight: 600, fontSize: 2.2 * u, color: hit > 0.5 ? '#0B1416' : TONES.warn, background: hit > 0.5 ? TONES.good : tint(TONES.warn, 0.14), border: `1.5px solid ${hit > 0.5 ? TONES.good : tint(TONES.warn, 0.6)}`}}>{hit > 0.5 ? readyLabel : s.limit.label}</div>
        </div>
        <div style={{position: 'absolute', left: 3 * u, right: 3 * u, bottom: 3 * u, height: 1 * u, borderRadius: 0.5 * u, background: tint(theme.text, 0.08)}}>
          <div style={{width: `${(1 - left / (s.limit.minutes * 60)) * 100}%`, height: '100%', borderRadius: 0.5 * u, background: hit > 0.5 ? TONES.good : TONES.warn}} />
        </div>
        <div style={{position: 'absolute', left: 3 * u, right: 3 * u, bottom: 6 * u, opacity: Math.min(1, toast), transform: `translateY(${(1 - Math.min(1, toast)) * 2 * u}px)`}}>
          <div style={{display: 'inline-flex', alignItems: 'center', gap: 1 * u, padding: `${0.9 * u}px ${1.6 * u}px`, borderRadius: 1 * u, background: tint(TONES.good, 0.14), border: `1.5px solid ${tint(TONES.good, 0.55)}`}}>
            <Icon name="check" size={2 * u} color={TONES.good} stroke={2.6} />
            <div style={{fontFamily: theme.font, fontSize: 2 * u, color: theme.text}}>{s.limit.toast ?? `Limit doldu: avtomatik ${readyLabel}`}</div>
          </div>
        </div>
      </Card>
      {/* approval card */}
      <Card glow={ok * 0.8} style={{position: 'absolute', left: bx + cardW + 3 * u, top: cardsTop, width: cardW, height: cardH, padding: 3 * u, opacity: req, transform: `translateY(${(1 - req) * 2 * u}px)`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 1.2 * u}}>
          <Icon name="users" size={2.6 * u} color={theme.accent} />
          <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.4 * u, color: theme.text}}>{`${s.approval.label} · ${s.approval.by}`}</div>
        </div>
        <div style={{display: 'flex', alignItems: 'center', gap: 2 * u, marginTop: 4 * u}}>
          <div style={{padding: `${1 * u}px ${2 * u}px`, borderRadius: 1 * u, border: `1.5px solid ${tint(TONES.warn, 0.6)}`, background: tint(TONES.warn, 0.12), fontFamily: theme.font, fontWeight: 600, fontSize: 2.3 * u, color: TONES.warn}}>{s.approval.label}</div>
          <div style={{fontFamily: theme.font, fontSize: 3 * u, color: theme.muted}}>→</div>
          <div style={{padding: `${1 * u}px ${2 * u}px`, borderRadius: 1 * u, border: `1.5px solid ${tint(theme.accent, 0.5)}`, background: tint(theme.accent, 0.08), fontFamily: theme.font, fontSize: 2.3 * u, color: theme.text}}>{s.approval.by}</div>
        </div>
        <div style={{position: 'absolute', left: 3 * u, bottom: 3.4 * u, display: 'flex', alignItems: 'center', gap: 1.4 * u}}>
          {waiting ? [0, 1, 2].map((k) => <div key={k} style={{width: 1.2 * u, height: 1.2 * u, borderRadius: '50%', background: theme.muted, opacity: 0.3 + 0.7 * Math.max(0, Math.sin((t * 4 - k * 0.6) * Math.PI) )}} />) : null}
          {ok > 0.01 ? (
            <div style={{display: 'flex', alignItems: 'center', gap: 1.2 * u, transform: `scale(${0.6 + 0.4 * Math.min(1, ok)})`, transformOrigin: 'left center', opacity: Math.min(1, ok)}}>
              <div style={{width: 5 * u, height: 5 * u, borderRadius: '50%', background: TONES.good, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                <Icon name="check" size={3 * u} color="#0B1416" stroke={3} />
              </div>
              <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.6 * u, color: TONES.good}}>{s.approval.approved ?? 'Təsdiqləndi'}</div>
            </div>
          ) : null}
        </div>
      </Card>
    </AbsoluteFill>
  );
};
