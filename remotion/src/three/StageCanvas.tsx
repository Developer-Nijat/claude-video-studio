// React side of the stage: feeds recordings and pictures into textures and draws one finished frame per
// composition frame. Rendering waits (delayRender) until every source delivered the picture of that frame.
import React, {useCallback, useContext, useLayoutEffect, useRef} from 'react';
import {AbsoluteFill, Img, OffthreadVideo, Sequence, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {MotionContext, ThemeContext} from '../shared';
import {LensPose, Stage} from './stage';

export type Media = {file: string; start?: number; rate?: number; parts?: {start: number; duration: number; rate?: number}[]};
export type MediaTexture = {texture: THREE.CanvasTexture; aspect: number};
/** What a scene hands back after building its objects. */
export type Live = {pose: (t: number) => LensPose; update: (t: number, jx: number, jy: number) => void};

const isVideo = (file: string) => /\.(mp4|mov|webm|mkv|m4v)$/i.test(file);
const hidden: React.CSSProperties = {position: 'absolute', width: 2, height: 2, opacity: 0};

const Feed: React.FC<{m: Media; onPicture: (img: CanvasImageSource, once: boolean) => void}> = ({m, onPicture}) => {
  const {fps} = useVideoConfig();
  if (!isVideo(m.file)) return <Img src={staticFile(m.file)} style={hidden} onImageFrame={(img) => onPicture(img, true)} />;
  const parts = m.parts && m.parts.length ? m.parts : [{start: m.start ?? 0, rate: m.rate, duration: 1e5}];
  let from = 0;
  return (
    <>
      {parts.map((p, i) => {
        const dur = Math.max(1, Math.round(p.duration * fps));
        const el = (
          <Sequence key={i} from={from} durationInFrames={i === parts.length - 1 ? undefined : dur} layout="none">
            <OffthreadVideo src={staticFile(m.file)} trimBefore={Math.round((p.start ?? 0) * fps)} playbackRate={p.rate ?? 1} muted style={hidden} onVideoFrame={(img) => onPicture(img, false)} />
          </Sequence>
        );
        from += dur;
        return el;
      })}
    </>
  );
};

type Slot = {canvas: HTMLCanvasElement; frame: number; texture?: THREE.CanvasTexture};

export const StageCanvas: React.FC<{media: Media[]; samples: number; build: (stage: Stage, media: MediaTexture[]) => Live}> = ({media, samples, build}) => {
  const theme = useContext(ThemeContext);
  const motion = useContext(MotionContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const live = useRef<Live | null>(null);
  const slots = useRef<Slot[]>([]);
  const now = useRef({frame, handle: null as number | null});

  const draw = useCallback(() => {
    const st = stage.current;
    const ready = media.every((_, i) => slots.current[i] && (slots.current[i].frame === now.current.frame || slots.current[i].frame === Infinity));
    if (!st || !ready || now.current.handle === null) return;
    if (!live.current) {
      live.current = build(st, media.map((_, i) => {
        const slot = slots.current[i];
        const texture = new THREE.CanvasTexture(slot.canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = st.renderer.capabilities.getMaxAnisotropy();
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        slot.texture = texture;
        return {texture, aspect: slot.canvas.width / slot.canvas.height};
      }));
    }
    // a composition rendered in sub-frames (motionBlur) already averages time; share the samples between them
    const n = Math.max(motion.subframes > 1 ? 1 : 4, Math.ceil((samples * motion.quality) / motion.averaged));
    const f = now.current.frame;
    st.draw({time: f / fps, shutter: (motion.subframes > 1 ? 1 : 0.5) / fps, samples: n, offset: motion.subframes > 1 ? (f % motion.averaged) * n : 0, ...live.current});
    continueRender(now.current.handle);
    now.current.handle = null;
  }, [media, build, samples, fps, motion]);

  useLayoutEffect(() => {
    if (!canvas.current) return undefined;
    stage.current = new Stage(canvas.current, width, height, {accent: theme.accent, accent2: theme.accent2 ?? theme.accent});
    return () => {
      slots.current.forEach((s) => s.texture?.dispose());
      slots.current = [];
      live.current = null;
      stage.current?.dispose();
      stage.current = null;
    };
    // one stage per mounted scene; the spec does not change while rendering
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const handle = delayRender(`3D frame ${frame}`);
    now.current = {frame, handle};
    draw();
    return () => continueRender(handle);
  }, [frame, draw]);

  const picture = (i: number, img: CanvasImageSource, once: boolean) => {
    const el = img as HTMLImageElement & HTMLVideoElement;
    const w = el.naturalWidth || el.videoWidth || el.width;
    const h = el.naturalHeight || el.videoHeight || el.height;
    const slot = slots.current[i] ?? {canvas: document.createElement('canvas'), frame: -1};
    if (slot.canvas.width !== w || slot.canvas.height !== h) Object.assign(slot.canvas, {width: w, height: h});
    slot.canvas.getContext('2d')?.drawImage(img, 0, 0, w, h);
    slot.frame = once ? Infinity : frame;
    if (slot.texture) slot.texture.needsUpdate = true;
    slots.current[i] = slot;
    draw();
  };

  return (
    <AbsoluteFill>
      {media.map((m, i) => <Feed key={i} m={m} onPicture={(img, once) => picture(i, img, once)} />)}
      <canvas ref={canvas} width={width} height={height} style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}} />
    </AbsoluteFill>
  );
};
