// Code and terminal scenes for technical products: an editor that types (or rewrites) real code with syntax
// colours and pulls attention to chosen lines, and a shell session with commands, output and progress.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {CdEditorScene, CdShellScene} from '../types';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const inOut = Easing.bezier(0.6, 0, 0.2, 1);
const MONO = "'JetBrains Mono', 'Cascadia Code', 'Cascadia Mono', Consolas, monospace";

type Kind = 'plain' | 'key' | 'str' | 'num' | 'com' | 'fn' | 'type' | 'punct';
type Token = {text: string; kind: Kind};

const COLORS: Record<Kind, string> = {plain: '#D6DEEB', key: '#C792EA', str: '#C3E88D', num: '#F78C6C', com: '#637777', fn: '#82AAFF', type: '#FFCB6B', punct: '#89A4BB'};
const KEYWORDS = new Set(('abstract and as async await break case catch class const continue def default del do elif else enum except export extends '
  + 'false False finally fn for from func function if implements import in interface is lambda let match mut new None nil not null or package pass private '
  + 'protected pub public raise return self static struct super switch this throw true True try type typeof undefined use var void where while with yield '
  + 'SELECT FROM WHERE JOIN LEFT INNER ON GROUP BY ORDER LIMIT INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE AND OR NOT NULL AS').split(' '));

/** Small highlighter: good enough for a few lines on screen in any C-like, Python or SQL snippet. */
export const tokenize = (line: string, lang?: string): Token[] => {
  const hash = lang === 'py' || lang === 'python' || lang === 'sh' || lang === 'bash' || lang === 'yaml';
  const comment = hash ? '#.*' : lang === 'sql' ? '--.*' : '\\/\\/.*|\\/\\*.*?\\*\\/';
  const re = new RegExp(`(${comment})|("(?:[^"\\\\]|\\\\.)*"?|'(?:[^'\\\\]|\\\\.)*'?|\`(?:[^\`\\\\]|\\\\.)*\`?)|(\\b\\d[\\d_.]*\\b)|([\\p{L}_$][\\p{L}\\d_$]*)|(\\s+)|([^\\s])`, 'gu');
  const tokens: Token[] = [];
  for (const m of line.matchAll(re)) {
    const text = m[0];
    const next = line.slice((m.index ?? 0) + text.length);
    let kind: Kind = 'plain';
    if (m[1]) kind = 'com';
    else if (m[2]) kind = 'str';
    else if (m[3]) kind = 'num';
    else if (m[4]) kind = KEYWORDS.has(text) ? 'key' : /^\s*\(/.test(next) ? 'fn' : /^\p{Lu}/u.test(text) ? 'type' : 'plain';
    else if (m[6]) kind = 'punct';
    tokens.push({text, kind});
  }
  return tokens;
};

/** `u`: 1% of a full-height window, so that the bar keeps its size on a short one. */
const Window: React.FC<{title?: string; w: number; h: number; u: number; k: number; children: React.ReactNode}> = ({title, w, h, u, k, children}) => {
  const theme = useContext(ThemeContext);
  return (
    <div style={{width: w, height: h, borderRadius: 1.8 * u, background: 'rgba(9,13,22,0.93)', border: '1px solid rgba(255,255,255,0.11)', boxShadow: `0 ${3 * u}px ${9 * u}px rgba(0,0,0,0.5), 0 0 ${16 * u}px ${theme.accent}22`, overflow: 'hidden', opacity: k, transform: `perspective(${w * 1.8}px) rotateX(${(1 - k) * 14}deg) translateY(${(1 - k) * 8 * u}px) scale(${0.96 + 0.04 * k})`, transformOrigin: '50% 100%'}}>
      <div style={{height: 6.4 * u, display: 'flex', alignItems: 'center', padding: `0 ${2.4 * u}px`, gap: 1.1 * u, borderBottom: '1px solid rgba(255,255,255,0.07)'}}>
        {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => <div key={c} style={{width: 1.8 * u, height: 1.8 * u, borderRadius: '50%', background: c}} />)}
        {title ? <div style={{fontFamily: MONO, fontSize: 2.7 * u, color: 'rgba(214,222,235,0.7)', marginLeft: 1.6 * u}}>{title}</div> : null}
      </div>
      <div style={{position: 'relative', height: h - 6.4 * u}}>{children}</div>
    </div>
  );
};

const Head: React.FC<{title?: string; subtitle?: string}> = ({title, subtitle}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const k = interpolate(frame / fps, [0.15, 1], [0, 1], {...clamp, easing: out});
  if (!title) return null;
  return (
    <div style={{textAlign: 'center', opacity: k, transform: `translateY(${(1 - k) * 2 * u}px)`}}>
      <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 5.4 * u, lineHeight: 1.1, letterSpacing: -0.12 * u, color: theme.text}}>{title}</div>
      {subtitle ? <div style={{fontFamily: theme.font, fontSize: 2.5 * u, color: theme.muted, marginTop: 1.2 * u}}>{subtitle}</div> : null}
    </div>
  );
};

const useFrameBox = (title?: string) => {
  const {width, height} = useVideoConfig();
  const portrait = height > width;
  const w = width * (portrait ? 0.92 : 0.74);
  const h = Math.min(height * (title ? 0.68 : 0.8), portrait ? w * 1.15 : height);
  return {w, h, portrait, gap: height * 0.045};
};

const Caret: React.FC<{size: number; on: boolean}> = ({size, on}) => {
  const theme = useContext(ThemeContext);
  return <span style={{display: 'inline-block', width: size * 0.12, height: size * 1.15, marginLeft: size * 0.06, verticalAlign: 'text-bottom', background: theme.accent, opacity: on ? 1 : 0}} />;
};

/** Code typed character by character; `focus` steps then light up line ranges with a note each. */
export const CdEditor: React.FC<{s: CdEditorScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {w, h, gap} = useFrameBox(s.title);
  const t = frame / fps;
  const lines = s.code.replace(/\t/g, '  ').split('\n');
  const u = h / 100;
  const longest = Math.max(24, ...lines.map((l) => l.length));
  const bodyH = h - 6.4 * u - 6 * u;
  const size = Math.min((w - 16 * u) / (longest * 0.6), bodyH / (Math.max(5, lines.length) * 1.62), 5.6 * u);
  const row = size * 1.62;
  const total = lines.reduce((a, l) => a + l.length + 6, 0); // a line break costs a short pause
  const typeFrom = 0.7;
  const typeFor = s.typed === false ? 0 : Math.min(s.typeSeconds ?? total / 42, Math.max(0.5, s.duration - typeFrom - 0.6 - (s.focus?.length ?? 0) * 1.2));
  const typed = typeFor ? Math.floor(clampN((t - typeFrom) / typeFor) * total) : t >= typeFrom ? total : 0;
  const doneAt = typeFrom + typeFor;
  const focus = s.focus ?? [];
  const each = focus.length ? (s.duration - doneAt - 0.3) / focus.length : 0;
  const active = focus.length && t > doneAt + 0.3 ? Math.min(focus.length - 1, Math.floor((t - doneAt - 0.3) / each)) : -1;
  const since = active >= 0 ? t - (doneAt + 0.3 + active * each) : 0;
  const dimIn = active >= 0 ? (active === 0 ? interpolate(since, [0, 0.4], [0, 1], {...clamp, easing: inOut}) : 1) : 0;
  let left = typed;
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', gap}}>
      <Head title={s.title} subtitle={s.subtitle} />
      <Window title={s.file} w={w} h={h} u={u} k={interpolate(t, [0, 0.8], [0, 1], {...clamp, easing: out})}>
        <div style={{position: 'absolute', left: 0, right: 0, top: 3 * u, fontFamily: MONO, fontSize: size, lineHeight: `${row}px`, whiteSpace: 'pre', fontVariantLigatures: 'none'}}>
          {lines.map((line, i) => {
            const shown = Math.max(0, Math.min(line.length, left));
            const here = left >= 0 && left < line.length + 6;
            left -= line.length + 6;
            const range = active >= 0 ? focus[active].lines : null;
            const hot = !!range && i + 1 >= range[0] && i + 1 <= range[1];
            const added = s.added?.includes(i + 1);
            let budget = shown;
            return (
              <div key={i} style={{position: 'relative', height: row, paddingLeft: 9.5 * u, opacity: hot || active < 0 ? 1 : 1 - 0.68 * dimIn, background: hot ? `${theme.accent}${Math.round(38 * Math.min(1, since / 0.3)).toString(16).padStart(2, '0')}` : added && shown ? 'rgba(40,200,64,0.10)' : undefined, boxShadow: hot ? `inset ${0.5 * u}px 0 0 ${theme.accent}` : added && shown ? `inset ${0.5 * u}px 0 0 #28C840` : undefined}}>
                <span style={{position: 'absolute', left: 0, width: 6.6 * u, textAlign: 'right', color: hot ? theme.accent : 'rgba(137,164,187,0.38)', fontSize: size * 0.82}}>{i + 1}</span>
                {tokenize(line, s.lang).map((tok, j) => {
                  if (budget <= 0) return null;
                  const text = tok.text.slice(0, budget);
                  budget -= tok.text.length;
                  return <span key={j} style={{color: COLORS[tok.kind], fontStyle: tok.kind === 'com' ? 'italic' : undefined}}>{text}</span>;
                })}
                {here && t >= typeFrom ? <Caret size={size} on={typed < total || Math.floor(t * 1.8) % 2 === 0} /> : null}
              </div>
            );
          })}
        </div>
        {active >= 0 && focus[active].note ? (
          <div style={{position: 'absolute', right: 3 * u, bottom: 3.5 * u, maxWidth: w * 0.5, padding: `${1.7 * u}px ${2.6 * u}px`, borderRadius: 1.4 * u, background: theme.accent, color: theme.background, fontFamily: theme.font, fontWeight: 600, fontSize: 3.3 * u, lineHeight: 1.3, opacity: interpolate(since, [0.05, 0.4], [0, 1], clamp), transform: `translateY(${(1 - interpolate(since, [0.05, 0.5], [0, 1], {...clamp, easing: out})) * 2.5 * u}px)`}}>{focus[active].note}</div>
        ) : null}
      </Window>
    </AbsoluteFill>
  );
};

const clampN = (v: number) => Math.min(1, Math.max(0, v));

const CELLS = 28; // length of a progress bar

type Row = {at: number; node: (t: number) => React.ReactNode};

/** A shell session: `$` lines are typed, output lines appear, "progress" lines fill a bar. */
export const CdShell: React.FC<{s: CdShellScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {w, h: full, gap} = useFrameBox(s.title);
  const t = frame / fps;
  const u = full / 100;
  const prompt = s.prompt ?? '$';
  const chars = (l: CdShellScene['lines'][number]) => ('cmd' in l ? prompt.length + 2 + l.cmd.length : 'progress' in l ? l.progress.length + CELLS + 6 : l.out.length + 2);
  const size = Math.min((s.size ?? 3.5) * u, (w - 8 * u) / (0.6 * Math.max(...s.lines.map(chars)))); // the longest row fits
  const row = size * 1.6;
  // a short session gets a shorter window instead of an empty one
  const h = Math.min(full, Math.max(full * 0.46, 13.4 * u + (s.lines.length + 0.5) * row));
  const tone = {ok: '#28C840', warn: '#FEBC2E', bad: '#FF6B61', dim: 'rgba(214,222,235,0.5)'} as const;
  // natural timing first, then squeezed or kept so that the session ends before the scene does
  let clock = 0;
  const plan = s.lines.map((l) => {
    const from = clock;
    if ('cmd' in l) clock += 0.25 + l.cmd.length / 24 + 0.35;
    else if ('progress' in l) clock += (l.seconds ?? 1.2) + 0.1;
    else clock += l.wait ?? 0.14;
    return {l, from, to: clock};
  });
  const room = Math.max(0.5, s.duration - 1.5);
  const rate = clock > room ? clock / room : 1;
  const time = Math.max(0, t - 0.7) * rate;
  const rows: Row[] = plan.map(({l, from, to}) => ({
    at: from,
    node: () => {
      if ('cmd' in l) {
        const n = Math.floor(clampN((time - from - 0.2) / Math.max(0.05, to - from - 0.55)) * l.cmd.length);
        return <><span style={{color: theme.accent}}>{prompt} </span><span style={{color: '#F4F7FB', fontWeight: 600}}>{l.cmd.slice(0, n)}</span>{time < to ? <Caret size={size} on /> : null}</>;
      }
      if ('progress' in l) {
        const k = inOut(clampN((time - from) / Math.max(0.05, to - from - 0.1)));
        const full = Math.round(k * CELLS);
        return <><span style={{color: tone.dim}}>{l.progress} </span><span style={{color: theme.accent}}>{'█'.repeat(full)}</span><span style={{color: 'rgba(214,222,235,0.16)'}}>{'█'.repeat(CELLS - full)}</span><span style={{color: '#D6DEEB'}}> {Math.round(k * 100)}%</span></>;
      }
      return <span style={{color: l.tone ? tone[l.tone] : '#D6DEEB'}}>{l.tone === 'ok' ? '✓ ' : l.tone === 'bad' ? '✗ ' : ''}{l.out}</span>;
    },
  }));
  const visible = rows.filter((r) => time >= r.at && t > 0.7);
  const fits = Math.floor((h - 6.4 * u - 6 * u) / row);
  // the newest rows stay in view; the scroll glides instead of jumping
  const newest = visible.length ? visible[visible.length - 1].at : 0;
  const overflow = Math.max(0, visible.length - fits);
  const scroll = Math.max(0, overflow - 1 + (overflow ? inOut(clampN((time - newest) / 0.16)) : 0)) * row;
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', gap}}>
      <Head title={s.title} subtitle={s.subtitle} />
      <Window title={s.file ?? 'terminal'} w={w} h={h} u={u} k={interpolate(t, [0, 0.8], [0, 1], {...clamp, easing: out})}>
        <div style={{position: 'absolute', inset: `${3 * u}px ${4 * u}px`, overflow: 'hidden'}}>
          <div style={{transform: `translateY(${-scroll}px)`, fontFamily: MONO, fontSize: size, lineHeight: `${row}px`, whiteSpace: 'pre', fontVariantLigatures: 'none'}}>
            {visible.map((r, i) => <div key={i} style={{height: row}}>{r.node(time)}</div>)}
          </div>
        </div>
      </Window>
    </AbsoluteFill>
  );
};
