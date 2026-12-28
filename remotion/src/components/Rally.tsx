// "Rally" scenes: a loud toy-shop look for arcade games. Full-frame game footage (native in both formats) with
// sticker captions slapped on like labels of a toy box, a red / yellow / blue stripe swipe, item badges, a television with
// phone controllers, and an end card shaped like the blister pack a toy car hangs in. The hook and the "boss" gag show
// a spreadsheet with a sticky note and a key cap that is pressed.
import React, {useContext} from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {RyCaption, RyCardScene, RyClipScene, RyDeskScene, RyEndScene, RyTablesScene, RyTvScene} from '../types';

const INK = '#1a2340';
const RED = '#e5352b';
const YELLOW = '#ffc21f';
const BLUE = '#1f5fd0';
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const PACK = `linear-gradient(162deg, ${RED} 0 21%, ${YELLOW} 21% 25.5%, ${BLUE} 25.5%)`;

const useR = () => {
  const {width, height, fps, durationInFrames} = useVideoConfig();
  const frame = useCurrentFrame();
  const theme = useContext(ThemeContext);
  return {width, height, fps, frame, t: frame / fps, total: durationInFrames / fps, portrait: height > width * 1.2, u: Math.min(width, height) / 100, toy: theme.headingFont, sans: theme.font};
};

/** 0..1 with a little overshoot, like a sticker that is slapped on. */
const useSlap = (at: number, damping = 11) => {
  const {frame, fps} = useR();
  return spring({frame: frame - at * fps, fps, config: {damping, stiffness: 190, mass: 0.6}});
};

const hard = (u: number, k = 0.7) => `0 ${k * u}px 0 ${INK}`;

/** Three slanted stripes that run off the picture at the start of a scene. */
const Stripes: React.FC = () => {
  const {t} = useR();
  if (t > 0.5) return null;
  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden'}}>
      {[BLUE, YELLOW, RED].map((c, i) => {
        const p = interpolate(t, [(2 - i) * 0.05, 0.32 + (2 - i) * 0.06], [0, 1], {...clamp, easing: Easing.bezier(0.15, 0.55, 0.3, 1)});
        const x = -6 + i * 8 + p * 140;
        return <AbsoluteFill key={c} style={{background: c, clipPath: `polygon(${x}% 0%, 135% 0%, 135% 100%, ${x - 14}% 100%)`}} />;
      })}
    </AbsoluteFill>
  );
};

const Sticker: React.FC<{c: RyCaption; at?: number; place?: 'bottom' | 'top'}> = ({c, at = 0.12, place}) => {
  const {u, portrait, toy, sans, t, total} = useR();
  const p = useSlap(at);
  const q = useSlap(at + 0.16);
  const out = interpolate(t, [total - 0.12, total], [0, 1], clamp);
  const where = place ?? (portrait && c.low ? 'bottom' : null) ?? (portrait ? 'top' : 'bottom');
  const size = (c.size ?? 1) * (portrait ? 8.6 : 8.2) * u;
  return (
    <AbsoluteFill style={{justifyContent: where === 'top' ? 'flex-start' : 'flex-end', alignItems: portrait ? 'center' : 'flex-start', padding: portrait ? `${21 * u}px ${6 * u}px ${46 * u}px` : `${7 * u}px ${8 * u}px`}}>
      <div style={{display: 'flex', flexDirection: portrait ? 'column' : 'row', alignItems: 'center', gap: (portrait ? 1.6 : 2.6) * u, transform: `translateY(${out * 3 * u}px)`}}>
        {c.icon ? (
          <div style={{width: (portrait ? 16 : 19) * u, height: (portrait ? 16 : 19) * u, flex: 'none', borderRadius: 3.4 * u, background: '#fff', border: `${0.9 * u}px solid ${YELLOW}`, boxShadow: hard(u, 1), display: 'grid', placeItems: 'center', transform: `scale(${p}) rotate(${-8 + 14 * (1 - p)}deg)`}}>
            <Img src={staticFile(c.icon)} style={{width: '78%', height: '78%', objectFit: 'contain', transform: `rotate(${Math.sin(t * 7) * 5}deg)`}} />
          </div>
        ) : null}
        <div style={{display: 'flex', flexDirection: 'column', alignItems: portrait ? 'center' : 'flex-start'}}>
          <div style={{background: c.tone === 'red' ? RED : BLUE, color: '#fff', borderRadius: 2.2 * u, padding: `${1.5 * u}px ${3.4 * u}px ${1.9 * u}px`, fontFamily: toy, fontSize: size, lineHeight: 1.04, textShadow: hard(u, 0.45), boxShadow: `0 ${0.9 * u}px 0 ${YELLOW}, 0 ${1.8 * u}px 0 ${INK}`, textAlign: portrait ? 'center' : 'left', whiteSpace: 'pre-line', transform: `scale(${0.4 + 0.6 * p}) rotate(${-2.2 - 9 * (1 - p)}deg)`, opacity: Math.min(1, p * 3)}}>
            {c.title}
          </div>
          {c.sub ? (
            <div style={{marginTop: 1.9 * u, marginLeft: portrait ? 0 : 3 * u, background: '#fff', color: INK, borderRadius: 1.5 * u, padding: `${1 * u}px ${2.4 * u}px`, fontFamily: sans, fontWeight: 700, fontSize: (portrait ? 4.5 : 4) * u, lineHeight: 1.2, boxShadow: hard(u, 0.6), textAlign: 'center', transform: `scale(${0.6 + 0.4 * q}) rotate(1deg)`, opacity: Math.min(1, q * 3)}}>
              {c.sub}
            </div>
          ) : null}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Logo: React.FC<{name: string; size: number; at: number}> = ({name, size, at}) => {
  const {toy, u} = useR();
  const words = name.split('\n');
  const a = useSlap(at, 10);
  const b = useSlap(at + 0.12, 10);
  return (
    <div style={{fontFamily: toy, fontSize: size, lineHeight: 0.98, color: '#fff', textShadow: `0 ${size * 0.07}px 0 ${INK}`, letterSpacing: '-0.01em'}}>
      {words.map((w, i) => {
        const p = i ? b : a;
        return <div key={w} style={{transform: `translateX(${(1 - p) * (i ? 60 : -60) * u}px)`, opacity: Math.min(1, p * 4)}}>{w}</div>;
      })}
    </div>
  );
};

const Footage: React.FC<{file: string; start?: number; rate?: number; volume?: number; punch?: boolean}> = ({file, start = 0, rate = 1, volume = 0.6, punch = true}) => {
  const {fps, t} = useR();
  const s = punch ? 1 + 0.07 * Math.exp(-t * 7) : 1;
  return (
    <AbsoluteFill style={{background: INK}}>
      <OffthreadVideo src={staticFile(file)} startFrom={Math.round(start * fps)} playbackRate={rate} volume={volume} style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${s})`}} />
    </AbsoluteFill>
  );
};

/** Game footage over the whole frame, with a sticker or the logo of the game. */
export const RyClip: React.FC<{s: RyClipScene}> = ({s}) => {
  const {u, portrait, sans} = useR();
  const at = s.logoAt ?? 1.6;
  const plate = useSlap(at, 13);
  const tag = useSlap(at + 0.5);
  return (
    <AbsoluteFill>
      <Footage file={s.file} start={s.start} rate={s.rate} volume={s.volume} />
      {s.caption ? <Sticker c={s.caption} at={s.captionAt} /> : null}
      {s.logo ? (
        <AbsoluteFill style={{alignItems: portrait ? 'center' : 'flex-end', justifyContent: portrait ? 'flex-start' : 'center', paddingTop: portrait ? 30 * u : 0, paddingRight: portrait ? 0 : 6 * u}}>
          <div style={{background: PACK, borderRadius: 4 * u, padding: `${6 * u}px ${8 * u}px ${6.4 * u}px`, boxShadow: `0 ${1.6 * u}px 0 rgba(15,20,45,.55)`, transform: `scale(${plate}) rotate(${-3 + 12 * (1 - plate)}deg)`}}>
            <Logo name={s.logo} size={(portrait ? 15 : 17) * u} at={at + 0.1} />
            {s.tagline ? <div style={{marginTop: 3 * u, fontFamily: sans, fontWeight: 700, fontSize: (portrait ? 4.2 : 4) * u, color: INK, background: YELLOW, borderRadius: 1.4 * u, padding: `${0.9 * u}px ${2.2 * u}px`, display: 'inline-block', transform: `scale(${tag})`, transformOrigin: 'left center'}}>{s.tagline}</div> : null}
          </div>
        </AbsoluteFill>
      ) : null}
      {s.stripes ? <Stripes /> : null}
    </AbsoluteFill>
  );
};

/** The report on the screen, a sticky note, and the key that ends it. */
export const RyDesk: React.FC<{s: RyDeskScene}> = ({s}) => {
  const {u, portrait, t, toy, sans} = useR();
  const note = useSlap(s.noteAt ?? 0.35, 14);
  const more = useSlap(s.moreAt ?? 1.7, 14);
  const key = useSlap(s.keyAt ?? 2.5, 13);
  const press = s.pressAt ?? 3.4;
  const down = interpolate(t, [press - 0.06, press, press + 0.12, press + 0.22], [0, 1, 1, 0], clamp);
  const zoom = 1 + 0.02 * t;
  const k = (portrait ? 30 : 27) * u;
  return (
    <AbsoluteFill style={{background: '#fff'}}>
      <OffthreadVideo src={staticFile(s.file)} muted style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${zoom})`, transformOrigin: '20% 30%'}} />
      <AbsoluteFill style={{flexDirection: portrait ? 'column' : 'row', alignItems: portrait ? 'center' : 'flex-end', justifyContent: portrait ? 'flex-end' : 'space-between', gap: 7 * u, padding: portrait ? `0 0 ${42 * u}px` : `0 ${11 * u}px ${9 * u}px`}}>
        <div style={{width: (portrait ? 72 : 78) * u, background: '#ffe27a', color: INK, padding: `${5 * u}px ${5 * u}px ${6 * u}px`, boxShadow: `0 ${2.2 * u}px ${4 * u}px rgba(20,25,60,.35)`, transform: `rotate(${-2.5 + (1 - note) * -14}deg) scale(${0.7 + 0.3 * note})`, opacity: Math.min(1, note * 3), borderRadius: `${0.4 * u}px ${0.4 * u}px ${5 * u}px ${0.4 * u}px`}}>
          <div style={{fontFamily: toy, fontSize: 7.4 * u, lineHeight: 1.1, whiteSpace: 'pre-line'}}>{s.note}</div>
          {s.more ? <div style={{fontFamily: sans, fontWeight: 700, fontSize: 4.6 * u, lineHeight: 1.25, marginTop: 1.8 * u, opacity: Math.min(1, more * 2), transform: `translateX(${(1 - more) * 4 * u}px)`}}>{s.more}</div> : null}
        </div>
        <div style={{width: k, height: k, borderRadius: 4.4 * u, background: '#cfd6e6', boxShadow: `0 ${(3.4 - 2.8 * down) * u}px 0 ${INK}, 0 ${(6 - 3 * down) * u}px ${6 * u}px rgba(20,25,60,.4)`, transform: `translateY(${(1 - key) * 40 * u + down * 2.8 * u}px) rotate(4deg)`, opacity: Math.min(1, key * 3), padding: 2 * u}}>
          <div style={{width: '100%', height: '94%', borderRadius: 3.2 * u, background: down > 0.5 ? YELLOW : '#fff', display: 'grid', placeItems: 'center', fontFamily: toy, fontSize: 10 * u, color: INK}}>Esc</div>
        </div>
      </AbsoluteFill>
      {s.stripes ? <Stripes /> : null}
    </AbsoluteFill>
  );
};

const Pack: React.FC = () => {
  const {u, t} = useR();
  return (
    <AbsoluteFill style={{background: PACK}}>
      <AbsoluteFill style={{backgroundImage: 'radial-gradient(rgba(255,255,255,.16) 22%, transparent 24%)', backgroundSize: `${3.4 * u}px ${3.4 * u}px`, backgroundPosition: `${t * 3 * u}px ${t * 1.6 * u}px`, maskImage: 'linear-gradient(162deg, transparent 40%, black 100%)', WebkitMaskImage: 'linear-gradient(162deg, transparent 40%, black 100%)'}} />
    </AbsoluteFill>
  );
};

/** A smaller picture of the game in a white frame on the toy box. */
export const RyCard: React.FC<{s: RyCardScene}> = ({s}) => {
  const {u, portrait, width, height, fps} = useR();
  const p = useSlap(0.02, 14);
  const w = Math.min(width * (portrait ? 0.94 : 0.82), height * (portrait ? 0.6 : 0.72) * s.aspect);
  return (
    <AbsoluteFill>
      <Pack />
      <AbsoluteFill style={{alignItems: 'center', justifyContent: portrait ? 'center' : 'flex-start', paddingTop: portrait ? 14 * u : 4 * u}}>
        <div style={{width: w, height: w / s.aspect, border: `${1.2 * u}px solid #fff`, borderRadius: 3 * u, overflow: 'hidden', background: '#eaf1fe', boxShadow: `0 ${1.6 * u}px 0 rgba(15,20,45,.5)`, transform: `scale(${0.7 + 0.3 * p}) rotate(${(1 - p) * 5 + 0.6}deg)`}}>
          <OffthreadVideo src={staticFile(s.file)} startFrom={Math.round((s.start ?? 0) * fps)} playbackRate={s.rate ?? 1} muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        </div>
      </AbsoluteFill>
      <Sticker c={s.caption} at={s.captionAt} />
      {s.stripes ? <Stripes /> : null}
    </AbsoluteFill>
  );
};

/** Quick cuts through the tables; the caption stays, the name of the table changes. */
export const RyTables: React.FC<{s: RyTablesScene}> = ({s}) => {
  const {frame, fps, total, u, portrait, toy} = useR();
  const n = s.items.length;
  const each = total / n;
  const i = Math.min(n - 1, Math.floor(frame / fps / each + 1e-6));
  const it = s.items[i];
  const from = Math.round(i * each * fps);
  const local = (frame - from) / fps;
  const pop = 1 + 0.25 * Math.exp(-local * 16);
  return (
    <AbsoluteFill style={{background: INK}}>
      <Sequence key={it.file} from={from}><OffthreadVideo src={staticFile(it.file)} startFrom={Math.round((it.start ?? 0.3) * fps)} volume={0.35} style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${1 + 0.07 * Math.exp(-local * 9)})`}} /></Sequence>
      <Sticker c={{title: s.title}} />
      <AbsoluteFill style={{alignItems: portrait ? 'center' : 'flex-end', justifyContent: portrait ? 'flex-end' : 'flex-start', padding: portrait ? `0 0 ${46 * u}px` : `${7 * u}px ${8 * u}px`}}>
        <div style={{fontFamily: toy, fontSize: 6 * u, color: INK, background: YELLOW, borderRadius: 1.8 * u, padding: `${1.2 * u}px ${3 * u}px ${1.5 * u}px`, boxShadow: hard(u, 0.9), transform: `scale(${pop}) rotate(2deg)`}}>{it.label}</div>
      </AbsoluteFill>
      {s.stripes ? <Stripes /> : null}
    </AbsoluteFill>
  );
};

/** The race on a television, telephones as controllers below. */
export const RyTv: React.FC<{s: RyTvScene}> = ({s}) => {
  const {u, portrait, width, t, fps} = useR();
  const p = useSlap(0.02, 14);
  const phones = [useSlap(0.55, 12), useSlap(0.75, 12)];
  const w = portrait ? width * 0.95 : 118 * u;
  const pw = (portrait ? 58 : 50) * u;
  return (
    <AbsoluteFill>
      <Pack />
      <AbsoluteFill style={{alignItems: portrait ? 'center' : 'flex-start', paddingTop: portrait ? 62 * u : 6 * u, paddingLeft: portrait ? 0 : 8 * u}}>
        <div style={{width: w, transform: `translateY(${(1 - p) * -60 * u}px)`}}>
          <div style={{border: `${1.7 * u}px solid #10162c`, borderRadius: 2.2 * u, overflow: 'hidden', aspectRatio: '16 / 9', boxShadow: `0 ${1.8 * u}px 0 rgba(15,20,45,.5)`}}>
            <OffthreadVideo src={staticFile(s.file)} startFrom={Math.round((s.start ?? 0) * fps)} volume={0.4} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}} />
          </div>
          <div style={{width: '34%', height: 2.2 * u, margin: '0 auto', background: '#10162c', borderRadius: `0 0 ${2 * u}px ${2 * u}px`}} />
        </div>
      </AbsoluteFill>
      {s.phones.map((f, i) => (
        <div key={f} style={{position: 'absolute', width: pw, right: portrait ? (i ? 3 : 39) * u : (i ? 5 : 11) * u, top: portrait ? (i ? 152 : 126) * u : (i ? 40 : 11) * u, transform: `translateX(${(1 - phones[i]) * 90 * u}px) rotate(${(i ? 5 : -5) + Math.sin(t * 5 + i * 2) * 5}deg)`}}>
          <Img src={staticFile(f)} style={{width: '100%', display: 'block', border: `${1.3 * u}px solid #0b0f20`, borderRadius: 3.4 * u, boxShadow: `0 ${1.4 * u}px 0 rgba(15,20,45,.55)`}} />
        </div>
      ))}
      <Sticker c={s.caption} at={1.1} />
      {s.stripes ? <Stripes /> : null}
    </AbsoluteFill>
  );
};

/** The packaging a toy car hangs in: the car turns behind the plastic. */
export const RyEnd: React.FC<{s: RyEndScene}> = ({s}) => {
  const {u, portrait, frame, fps, t, toy, sans} = useR();
  const card = useSlap(0.02, 12);
  const cta = useSlap(2.3, 10);
  const chips = [useSlap(1.0), useSlap(1.35), useSlap(1.7)];
  const swing = Math.sin(t * 2.6) * 3.2 * Math.exp(-t * 0.7);
  const n = Math.floor((frame / fps) * 20) % 72;
  const W = (portrait ? 73 : 66) * u;
  const beat = 1 + 0.025 * Math.sin(t * 7.7);
  return (
    <AbsoluteFill style={{background: '#b57e48'}}>
      <Img src={staticFile(s.backdrop)} style={{position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', filter: `blur(${1.1 * u}px) brightness(.62)`, transform: `scale(${1.08 + t * 0.006})`}} />
      <AbsoluteFill style={{flexDirection: portrait ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: (portrait ? 5 : 9) * u, paddingBottom: portrait ? 8 * u : 0}}>
        <div style={{width: W, borderRadius: 4.4 * u, background: PACK, padding: `${9.5 * u}px ${5 * u}px ${5 * u}px`, boxShadow: `0 ${2 * u}px 0 rgba(15,20,45,.6)`, position: 'relative', transformOrigin: '50% 3%', transform: `translateY(${(1 - card) * -120 * u}px) rotate(${swing - 1.5}deg)`}}>
          <div style={{position: 'absolute', top: 3 * u, left: '50%', width: 16 * u, height: 3 * u, marginLeft: -8 * u, borderRadius: 2 * u, background: 'rgba(12,16,36,.75)'}} />
          <Logo name={s.name} size={(portrait ? 12.8 : 11.8) * u} at={0.25} />
          <div style={{marginTop: 4 * u, borderRadius: 4.6 * u, background: 'linear-gradient(180deg, #dbe8ff, #a9c4f4)', border: `${0.6 * u}px solid rgba(255,255,255,.8)`, boxShadow: `inset ${4 * u}px 0 ${5 * u}px ${-3 * u}px #fff`, display: 'grid', placeItems: 'center', position: 'relative', overflow: 'hidden'}}>
            {/* all pictures stay mounted, so that none of them is loaded in the middle of the turn */}
            <div style={{position: 'relative', width: '86%', aspectRatio: '760 / 560'}}>
              {Array.from({length: 72}, (_, i) => <Img key={i} src={staticFile(`${s.spin}/${String(i).padStart(2, '0')}.png`)} style={{position: 'absolute', inset: 0, width: '100%', opacity: i === n ? 1 : 0}} />)}
            </div>
            <div style={{position: 'absolute', inset: 0, background: `linear-gradient(115deg, transparent ${-30 + ((t * 40) % 190)}%, rgba(255,255,255,.55) ${-20 + ((t * 40) % 190)}%, transparent ${-8 + ((t * 40) % 190)}%)`}} />
          </div>
        </div>
        <div style={{display: 'flex', flexDirection: 'column', alignItems: portrait ? 'center' : 'flex-start', gap: 2.6 * u}}>
          {s.chips.map((c, i) => (
            <div key={c} style={{background: '#fff', color: INK, borderRadius: 1.8 * u, padding: `${1.3 * u}px ${3 * u}px`, fontFamily: sans, fontWeight: 700, fontSize: 4.8 * u, boxShadow: hard(u, 0.7), transform: `scale(${chips[i]}) rotate(${i % 2 ? 0.8 : -0.8}deg)`, transformOrigin: portrait ? 'center' : 'left center'}}>{c}</div>
          ))}
          <div style={{marginTop: 2 * u, background: YELLOW, color: INK, borderRadius: 2.2 * u, padding: `${2.4 * u}px ${4.6 * u}px ${2.8 * u}px`, fontFamily: toy, fontSize: (portrait ? 6.8 : 6.6) * u, lineHeight: 1.08, whiteSpace: 'pre-line', textAlign: portrait ? 'center' : 'left', boxShadow: `0 ${1.3 * u}px 0 #b98200`, transform: `scale(${cta * beat})`, transformOrigin: portrait ? 'center' : 'left center'}}>
            {s.url ? <><div style={{fontSize: 7.6 * u}}>{s.url}</div><div style={{fontFamily: sans, fontWeight: 700, fontSize: 4 * u, marginTop: 1 * u}}>{s.cta}</div></> : s.cta}
          </div>
          {s.note ? <div style={{fontFamily: sans, fontWeight: 600, fontSize: 3.2 * u, color: '#fff', opacity: Math.min(1, cta) * 0.9, textShadow: '0 1px 6px rgba(0,0,0,.6)'}}>{s.note}</div> : null}
        </div>
      </AbsoluteFill>
      {s.stripes ? <Stripes /> : null}
    </AbsoluteFill>
  );
};
