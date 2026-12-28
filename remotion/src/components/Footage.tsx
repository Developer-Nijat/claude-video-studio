// Scenes on top of real pictures and footage: a photo that gains depth, words standing behind a person, labels
// that hang on moving things. The maps, cut-outs and tracks are made locally (studio depth / matte / track).
import React, {useCallback, useContext, useMemo} from 'react';
import {AbsoluteFill, Audio, Easing, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {ThemeContext} from '../shared';
import {FtBehindScene, FtTrackScene, PhDepthScene} from '../types';
import {Live, Media, MediaTexture, StageCanvas} from '../three/StageCanvas';
import type {Stage} from '../three/stage';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const slow = Easing.bezier(0.42, 0, 0.4, 1);
const isVideo = (file: string) => /\.(mp4|mov|webm|mkv|m4v)$/i.test(file);
const cover: React.CSSProperties = {position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'};

// camera offsets at the start and the end of a move: x, y sideways, z towards the picture
const MOVES: Record<NonNullable<PhDepthScene['move']>, [number, number, number][]> = {
  push: [[0, 0, 0], [0, 0.01, 0.26]],
  pull: [[0, 0.01, 0.26], [0, 0, 0]],
  left: [[0.11, 0, 0.05], [-0.11, 0.01, 0.1]],
  right: [[-0.11, 0, 0.05], [0.11, 0.01, 0.1]],
  rise: [[0, -0.08, 0.04], [0, 0.07, 0.12]],
  orbit: [[-0.1, -0.02, 0.06], [0.1, 0.03, 0.06]],
};
const NEAR = 1;

/** A still photo as a shot: near and far parts move apart while the camera travels. */
export const PhDepth: React.FC<{s: PhDepthScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const media = useMemo<Media[]>(() => [{file: s.file}, {file: s.map}, {file: s.plate}], [s.file, s.map, s.plate]);
  const build = useCallback((stage: Stage, tex: MediaTexture[]): Live => {
    const fov = 38;
    const strength = 1.5 * (s.strength ?? 0.5);
    const map = tex[1].texture.image as HTMLCanvasElement;
    const pixels = (map.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, map.width, map.height).data;
    /** Bilinear value of one channel: 0 depth of the photo, 2 depth of the plate. */
    const near = (x: number, y: number, channel: number) => {
      const px = Math.min(map.width - 1.001, Math.max(0, x * (map.width - 1)));
      const py = Math.min(map.height - 1.001, Math.max(0, y * (map.height - 1)));
      const [ix, iy, fx, fy] = [Math.floor(px), Math.floor(py), px % 1, py % 1];
      const at = (a: number, b: number) => pixels[(b * map.width + a) * 4 + channel] / 255;
      return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
    };
    // every point lies on its line of sight from the resting camera, so the resting view is the photo itself
    const half = Math.tan((fov * Math.PI) / 360);
    const frameAspect = width / height;
    const over = 1.14; // the photo reaches past the frame, so moves do not show its border
    const [vw, vh] = tex[0].aspect > frameAspect ? [half * over * tex[0].aspect, half * over] : [half * over * frameAspect, (half * over * frameAspect) / tex[0].aspect];
    const far = NEAR * (1 + strength);
    const depthOf = (d: number) => 1 / (d * (1 / NEAR - 1 / far) + 1 / far);
    const sheet = (channel: number, back: number): THREE.PlaneGeometry => {
      const g = new THREE.PlaneGeometry(2, 2, 560, Math.max(80, Math.round(560 / tex[0].aspect)));
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = depthOf(near((x + 1) / 2, (1 - y) / 2, channel)) * back;
        p.setXYZ(i, x * vw * z, y * vh * z, -z);
      }
      return g;
    };
    tex[1].texture.colorSpace = THREE.NoColorSpace;
    const solid = tex[1].texture; // its green channel is what alphaMap reads
    const plate = new THREE.Mesh(sheet(2, 1.004), new THREE.MeshBasicMaterial({map: tex[2].texture, toneMapped: false}));
    const photo = new THREE.Mesh(sheet(0, 1), new THREE.MeshBasicMaterial({map: tex[0].texture, alphaMap: solid, transparent: true, toneMapped: false}));
    photo.renderOrder = 1;
    stage.scene.add(plate, photo);
    const [fx, fy] = s.focus ?? [0.5, 0.5];
    const focus = depthOf(near(fx, fy, 0));
    const [a, b] = MOVES[s.move ?? 'push'];
    const amount = s.amount ?? 1;
    return {
      update: () => undefined,
      pose: (t) => {
        const k = slow(Math.min(1, Math.max(0, t / s.duration)));
        const at = (i: number) => (a[i] + (b[i] - a[i]) * k) * amount;
        const position = new THREE.Vector3(at(0), at(1), -at(2) * NEAR);
        // looks at the subject's distance, not at infinity: the subject stays, the surroundings slide
        return {position, target: new THREE.Vector3(0, 0, -focus * 1.15), fov, roll: 0, focus: Math.max(0.2, focus - at(2)), aperture: 0.012 * (s.dof ?? 0.25), shiftX: 0, shiftY: 0};
      },
    };
  }, [s, width, height]);
  const k = interpolate(frame / fps, [0.4, 1.3], [0, 1], {...clamp, easing: out});
  return (
    <AbsoluteFill style={{background: theme.background}}>
      <StageCanvas media={media} samples={s.samples ?? 20} build={build} />
      {s.title || s.subtitle ? (
        <>
          <AbsoluteFill style={{background: `linear-gradient(0deg, rgba(0,0,0,0.62), rgba(0,0,0,0) 46%)`, opacity: k}} />
          <div style={{position: 'absolute', left: width * 0.065, right: width * 0.065, bottom: 9 * u, opacity: k, transform: `translateY(${(1 - k) * 2.4 * u}px)`, color: '#FFFFFF'}}>
            {s.title ? <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 6.4 * u, lineHeight: 1.1, letterSpacing: -0.14 * u}}>{s.title}</div> : null}
            {s.subtitle ? <div style={{fontFamily: theme.font, fontSize: 2.8 * u, marginTop: 1.4 * u, opacity: 0.86}}>{s.subtitle}</div> : null}
          </div>
        </>
      ) : null}
    </AbsoluteFill>
  );
};

/** Words behind a person, or the person in front of a new background. */
export const FtBehind: React.FC<{s: FtBehindScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const t = frame / fps;
  const lines = s.title ? s.title.split('\n') : [];
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const size = s.size ? s.size * u : Math.min((width * 0.94) / (longest * 0.58), (height * 0.62) / Math.max(1, lines.length));
  const zoom = 1 + 0.05 * (s.zoom ?? 1) * (t / s.duration);
  const from = Math.round((s.start ?? 0) * fps);
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: s.background?.startsWith('#') ? s.background : theme.background}}>
      {s.background && !s.background.startsWith('#') && s.background !== 'theme' ? (isVideo(s.background) ? <OffthreadVideo src={staticFile(s.background)} muted style={cover} /> : <Img src={staticFile(s.background)} style={cover} />) : null}
      {s.background && s.muted === false ? <Audio src={staticFile(s.file)} trimBefore={from} /> : null}
      <AbsoluteFill style={{transform: `scale(${zoom})`}}>
        {s.background ? null : <OffthreadVideo src={staticFile(s.file)} trimBefore={from} muted={s.muted ?? true} style={{...cover, filter: s.dim ? `brightness(${1 - s.dim})` : undefined}} />}
        <div style={{position: 'absolute', left: 0, right: 0, top: `${(s.y ?? 0.42) * 100}%`, transform: 'translateY(-50%)', textAlign: 'center', fontFamily: theme.headingFont, fontWeight: 700, fontSize: size, lineHeight: 0.98, letterSpacing: -0.035 * size, color: s.color ?? theme.text}}>
          {lines.map((line, i) => {
            const k = interpolate(t, [(s.at ?? 0.5) + i * 0.16, (s.at ?? 0.5) + 1 + i * 0.16], [0, 1], {...clamp, easing: out});
            return <div key={i} style={{opacity: k, transform: `translateY(${(1 - k) * size * 0.42}px)`, whiteSpace: 'nowrap'}}>{line}</div>;
          })}
        </div>
        {/* the cut-out starts where `studio matte` started */}
        <OffthreadVideo src={staticFile(s.cutout)} trimBefore={Math.max(0, from - Math.round((s.cutoutStart ?? s.start ?? 0) * fps))} transparent muted style={cover} />
      </AbsoluteFill>
      {s.subtitle ? <div style={{position: 'absolute', left: 6 * u, right: 6 * u, bottom: 6 * u, textAlign: 'center', fontFamily: theme.font, fontWeight: 600, fontSize: 3 * u, color: s.color ?? theme.text, textShadow: `0 0 ${1.2 * u}px rgba(0,0,0,0.6)`, opacity: interpolate(t, [1.2, 1.8], [0, 1], clamp)}}>{s.subtitle}</div> : null}
    </AbsoluteFill>
  );
};

/** Place of a tracked thing at media time `t`: [x, y, scale, degrees]. */
const placeAt = (keys: number[][], t: number): number[] => {
  let lo = 0;
  let hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  const a = keys[lo];
  const b = keys[hi];
  const k = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
  return [1, 2, 3, 4].map((i) => a[i] + (b[i] - a[i]) * k);
};

/** Footage with labels that stay on the tracked things. */
export const FtTrack: React.FC<{s: FtTrackScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const t = frame / fps;
  const now = (s.start ?? 0) + t * (s.rate ?? 1);
  return (
    <AbsoluteFill>
      <OffthreadVideo src={staticFile(s.file)} trimBefore={Math.round((s.start ?? 0) * fps)} playbackRate={s.rate ?? 1} muted={s.muted ?? true} style={cover} />
      {s.labels.map((l, i) => {
        const at = l.at ?? 0.4 + i * 0.35;
        const k = interpolate(t, [at, at + 0.6], [0, 1], {...clamp, easing: out}) * (l.for ? 1 - interpolate(t, [at + l.for, at + l.for + 0.3], [0, 1], clamp) : 1);
        const known = l.keys.length && now >= l.keys[0][0] - 0.05 && now <= l.keys[l.keys.length - 1][0] + 0.05;
        if (k <= 0 || !known) return null;
        const [x, y, scale, turn] = placeAt(l.keys, now);
        // the video covers the frame: undo its crop
        const vw = Math.max(width, height * (l.aspect ?? width / height));
        const vh = vw / (l.aspect ?? width / height);
        const px = (width - vw) / 2 + x * vw;
        const py = (height - vh) / 2 + y * vh;
        const color = l.color ?? theme.accent;
        if (l.style === 'flat') {
          return <div key={i} style={{position: 'absolute', left: px + (l.dx ?? 0) * scale * width, top: py + (l.dy ?? 0) * scale * height, transform: `translate(-50%, -50%) rotate(${turn}deg) scale(${scale})`, opacity: k, whiteSpace: 'pre', textAlign: 'center', fontFamily: theme.headingFont, fontWeight: 700, fontSize: (l.size ?? 6) * u, lineHeight: 1.1, color: l.color ?? theme.text}}>{l.text}</div>;
        }
        // the card keeps inside the frame; its side is chosen once, so that it never jumps while the thing moves
        const edge = 2.5 * u;
        const chars = Math.max(l.text.length, (l.sub?.length ?? 0) * 0.74);
        const size = Math.min((l.size ?? 2.7) * u, (width - 2 * edge - 5 * u) / (chars * 0.56));
        const card = chars * 0.56 * size + 5 * u;
        const reach = l.dx ?? 0.09;
        const first = (width - vw) / 2 + placeAt(l.keys, Math.max(l.keys[0][0], (s.start ?? 0) + at * (s.rate ?? 1)))[0] * vw;
        const free = (toRight: boolean) => (toRight ? width - edge - (first + Math.abs(reach) * width) : first - Math.abs(reach) * width - edge);
        const right = free(reach >= 0) >= card || free(reach < 0) < card ? reach >= 0 : reach < 0;
        const want = px + (right ? 1 : -1) * Math.abs(reach) * width;
        const ex = right ? Math.max(edge, Math.min(want, width - edge - card)) : Math.min(width - edge, Math.max(want, edge + card));
        const ey = Math.min(height - 6 * u, Math.max(6 * u, py + (l.dy ?? -0.14) * height));
        return (
          <React.Fragment key={i}>
            <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
              <circle cx={px} cy={py} r={(0.9 + 1.5 * ((t * 0.8) % 1)) * u} fill="none" stroke={color} strokeWidth={0.18 * u} opacity={k * (1 - ((t * 0.8) % 1))} />
              <circle cx={px} cy={py} r={0.75 * u * k} fill={color} stroke="#FFFFFF" strokeWidth={0.22 * u} />
              <line x1={px} y1={py} x2={px + (ex - px) * k} y2={py + (ey - py) * k} stroke="#FFFFFF" strokeWidth={0.2 * u} />
            </svg>
            <div style={{position: 'absolute', left: right ? ex : undefined, right: right ? undefined : width - ex, top: ey, transform: `translateY(-50%) scaleX(${k})`, transformOrigin: right ? '0 50%' : '100% 50%', opacity: k, padding: `${1.1 * u}px ${2 * u}px`, borderRadius: 1 * u, background: theme.background, borderLeft: right ? `${0.5 * u}px solid ${color}` : undefined, borderRight: right ? undefined : `${0.5 * u}px solid ${color}`, boxShadow: `0 ${1 * u}px ${3 * u}px rgba(0,0,0,0.35)`, whiteSpace: 'nowrap', fontFamily: theme.font, color: theme.text}}>
              <div style={{fontWeight: 600, fontSize: size, lineHeight: 1.25}}>{l.text}</div>
              {l.sub ? <div style={{fontSize: size * 0.74, color: theme.muted}}>{l.sub}</div> : null}
            </div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
