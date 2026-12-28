// Cinematic scenes: real 3D devices playing the recordings, screens that come apart into floating layers and
// extruded logos, all lit in one small studio (see three/stage.ts). The canvas is transparent, so the theme
// backdrop shows through and scenes blend into each other.
import React, {useCallback, useContext, useMemo} from 'react';
import {AbsoluteFill, Easing, interpolate, staticFile, continueRender, delayRender, useCurrentFrame, useVideoConfig, cancelRender} from 'remotion';
import * as THREE from 'three';
import {SVGLoader} from 'three/examples/jsm/loaders/SVGLoader.js';
import {ThemeContext} from '../shared';
import {CnDeviceScene, CnLayersScene, CnLogoScene, CnTitleScene} from '../types';
import {DeviceFactory, DeviceModel, addFloor, coverTexture, facePlane, slab} from '../three/devices';
import {Framing, blendPose, diveEase, keysAt, moveAt, poseFrom, screenPose} from '../three/camera';
import {Live, Media, MediaTexture, StageCanvas} from '../three/StageCanvas';
import type {LensPose, Stage} from '../three/stage';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const inOut = Easing.bezier(0.6, 0, 0.2, 1);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type TextProps = {title?: string; subtitle?: string; eyebrow?: string; emphasis?: string[]; side: 'left' | 'right' | 'center'; at?: number; until?: number; big?: boolean};

/** Headline whose words rise out of focus one after another; leaves before `until`. */
const CineText: React.FC<TextProps> = ({title, subtitle, eyebrow, emphasis = [], side, at = 0.35, until, big}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  if (!title && !subtitle && !eyebrow) return null;
  const u = Math.min(width, height) / 100;
  const portrait = height > width;
  const t = frame / fps;
  const leave = until === undefined ? 0 : interpolate(t, [until - 0.45, until], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const step = (delay: number, dur = 0.9) => interpolate(t, [at + delay, at + delay + dur], [0, 1], {...clamp, easing: out});
  const marked = new Set(emphasis.map((w) => w.toLocaleLowerCase('az')));
  const words = (title ?? '').split(' ').filter(Boolean);
  const centre = portrait || side === 'center';
  const longest = Math.max(1, ...words.map((w) => w.length)); // a word cannot break: it must fit the line
  const size = Math.min((big ? (portrait ? 10 : 11.5) : portrait ? 7.6 : 6.4) * u, (centre ? width - 14 * u : width * 0.31) / (longest * 0.56));
  const box: React.CSSProperties = centre
    ? {left: 7 * u, right: 7 * u, top: big ? 0 : portrait ? height * 0.085 : 6.5 * u, bottom: big ? 0 : undefined, textAlign: 'center', justifyContent: big ? 'center' : undefined, display: 'flex', flexDirection: 'column', alignItems: 'center'}
    : {[side]: width * 0.065, width: width * 0.31, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center'};
  const eye = step(0, 0.7);
  const sub = step(0.25 + words.length * 0.07, 0.9);
  return (
    <div style={{position: 'absolute', ...box, opacity: 1 - leave, transform: `translateY(${-leave * 3 * u}px)`, filter: leave ? `blur(${leave * 0.8 * u}px)` : undefined}}>
      {eyebrow ? <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 1.9 * u, letterSpacing: 0.12 * u, color: theme.accent, marginBottom: 1.8 * u, opacity: eye}}>{eyebrow}</div> : null}
      {words.length ? (
        <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: size, lineHeight: 1.06, letterSpacing: -0.028 * size, color: theme.text}}>
          {words.map((w, i) => {
            const k = step(0.08 + i * 0.07);
            const hot = marked.has(w.replace(/[.,!?:;]+$/, '').toLocaleLowerCase('az'));
            return (
              <React.Fragment key={i}>
                <span style={{display: 'inline-block', opacity: k, transform: `translateY(${(1 - k) * 0.55}em)`, filter: k < 1 ? `blur(${(1 - k) * 0.16}em)` : undefined, color: hot ? theme.accent : undefined}}>{w}</span>
                {i < words.length - 1 ? ' ' : null}
              </React.Fragment>
            );
          })}
        </div>
      ) : null}
      {subtitle ? <div style={{fontFamily: theme.font, fontSize: 2.6 * u, lineHeight: 1.42, color: theme.muted, marginTop: 2.4 * u, maxWidth: centre ? 90 * u : undefined, opacity: sub, transform: `translateY(${(1 - sub) * 1.2 * u}px)`}}>{subtitle}</div> : null}
    </div>
  );
};

/** Where the subject sits: beside the text, or centred when there is none (portrait: below it). */
const useLayout3d = (side: 'left' | 'right' | 'center', hasText: boolean) => {
  const {width, height} = useVideoConfig();
  const portrait = height > width;
  const beside = hasText && !portrait && side !== 'center';
  return {
    aspect: width / height,
    portrait,
    share: portrait ? 0.96 : beside ? 0.53 : 0.72, // part of the frame width the subject may fill
    tall: portrait ? 0.62 : hasText && !beside ? 0.62 : 0.74, // part of the frame height
    shiftX: beside ? (side === 'left' ? -0.33 : 0.33) : 0,
    shiftY: hasText && !beside ? (portrait ? -0.12 : -0.17) : 0,
  };
};

const fitDistance = (w: number, h: number, fov: number, aspect: number, share: number, tall: number): number => {
  const half = Math.tan((fov * Math.PI) / 360);
  return Math.max(w / 2 / (half * aspect * share), h / 2 / (half * tall));
};

const FOV = 27;

/** A recording on a real device: the camera moves around it and can dive into the display at the end. */
export const CnDevice: React.FC<{s: CnDeviceScene}> = ({s}) => {
  // the text stands opposite the device
  const side = s.side ?? 'right';
  const hasText = !!(s.title || s.subtitle || s.eyebrow);
  const lay = useLayout3d(side, hasText);
  const kind = s.device ?? 'laptop';
  const media = useMemo<Media[]>(() => [{file: s.file, start: s.start, rate: s.rate, parts: s.parts}, ...(s.second ? [{file: s.second.file, start: s.second.start, rate: s.second.rate}] : [])], [s]);
  const exit = s.exit === 'dive' ? s.exitDuration ?? 1.1 : 0;
  const enter = s.enter === 'pullout' ? s.enterDuration ?? 1.3 : 0;

  const build = useCallback((stage: Stage, tex: MediaTexture[]): Live => {
    const factory = new DeviceFactory(s.finish ?? 'graphite', stage.environment);
    const flat = kind === 'phone' || kind === 'tablet';
    const pair = !!s.second;
    const second = s.second?.device ?? 'phone';
    // the same set twice: once standing, once upside down as its reflection
    const assemble = (): {root: THREE.Group; main: DeviceModel} => {
      const root = new THREE.Group();
      const main = factory.build(kind, tex[0].aspect, tex[0].texture);
      root.add(main.group);
      if (pair) {
        const other = factory.build(second, tex[1].aspect, tex[1].texture);
        other.group.position.set(kind === 'monitor' ? 2.35 : 1.72, 0, kind === 'monitor' ? 1.1 : 0.95);
        other.group.rotation.y = -0.24;
        root.add(other.group);
      }
      return {root, main};
    };
    const real = assemble();
    const mirror = assemble();
    const {main} = real;
    coverTexture(tex[0].texture, tex[0].aspect, main.screenW, main.screenH);
    if (pair) {
      const probe = factory.build(second, tex[1].aspect, tex[1].texture);
      coverTexture(tex[1].texture, tex[1].aspect, probe.screenW, probe.screenH);
    }
    stage.scene.add(real.root);
    const under = addFloor(stage.scene, [mirror.root], s.floor === false ? 0 : 0.3, s.floor === false ? 0 : 0.42);
    main.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(real.root);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    if (!flat) centre.y *= 0.94;
    const fit = fitDistance(size.x, size.y, FOV, lay.aspect, lay.share, lay.tall) + (flat ? 0 : size.z * 0.35);
    const framing: Framing = {centre, fit, fov: FOV, aperture: 0.085 * (s.dof ?? 0.35) * (fit / 7), shiftX: lay.shiftX, shiftY: lay.shiftY};
    const span = Math.max(0.5, s.duration - exit);
    const facing = lay.portrait || side === 'center' ? 1 : side === 'right' ? -1 : 1;
    const rigAt = (t: number) => {
      const r = moveAt(s.move ?? 'drift', t / span, t, facing, flat);
      const rig = s.cam && s.cam.length ? keysAt(s.cam, t, r) : r;
      return enter ? {...rig, open: 1} : rig; // a scene that starts inside the screen cannot start with a closed lid
    };
    const update = (t: number, jx: number, jy: number) => {
      const r = rigAt(t);
      for (const set of [real, mirror]) {
        set.main.setOpen(r.open);
        set.main.group.rotation.y = (r.turn * Math.PI) / 180;
      }
      under.rotation.set(jx * 0.02, 0, jy * 0.02); // glossy floor: the reflection softens with height
      const outside = Math.min(enter ? clamp01((t - 0.05) / (enter * 0.7)) : 1, exit ? clamp01((s.duration - t - 0.08) / (exit * 0.7)) : 1);
      factory.setGlare(outside);
    };
    const pose = (t: number): LensPose => {
      let p = poseFrom(rigAt(t), framing);
      if (enter && t < enter) p = blendPose(screenPose(main.screen, main.screenW, main.screenH, FOV, lay.aspect), p, diveEase(clamp01((t - 0.05) / (enter - 0.05))));
      if (exit && t > s.duration - exit) {
        const k = clamp01((t - (s.duration - exit)) / (exit - 0.08)); // a few still frames for a clean hand-over
        p = blendPose(p, screenPose(main.screen, main.screenW, main.screenH, FOV, lay.aspect), diveEase(k));
      }
      return p;
    };
    return {pose, update};
  }, [s, kind, side, lay.aspect, lay.share, lay.tall, lay.shiftX, lay.shiftY, lay.portrait, exit, enter]);

  return (
    <AbsoluteFill>
      <StageCanvas media={media} samples={s.samples ?? 40} build={build} />
      <CineText title={s.title} subtitle={s.subtitle} eyebrow={s.eyebrow} emphasis={s.emphasis} side={side === 'center' ? 'center' : side === 'right' ? 'left' : 'right'} at={s.textAt ?? (enter ? enter * 0.8 : 0.5)} until={exit ? s.duration - exit + 0.25 : undefined} />
    </AbsoluteFill>
  );
};

/** One app screen that comes apart: the page lies back, its cards lift off, hover and settle again. */
export const CnLayers: React.FC<{s: CnLayersScene}> = ({s}) => {
  const side = s.side ?? 'right';
  const hasText = !!(s.title || s.subtitle || s.eyebrow);
  const lay = useLayout3d(side, hasText);
  const media = useMemo<Media[]>(() => [{file: s.file}, ...s.layers.filter((l) => l.file).map((l) => ({file: l.file as string}))], [s]);
  const settle = s.settle !== false;

  const build = useCallback((stage: Stage, tex: MediaTexture[]): Live => {
    const w = 4;
    const h = w / tex[0].aspect;
    const root = new THREE.Group();
    const page = new THREE.Mesh(slab(w, h, 0.03, 0.06, 0.008), new THREE.MeshStandardMaterial({color: 0xdfe3ea, roughness: 0.6}));
    page.castShadow = true;
    const face = new THREE.Mesh(facePlane(w, h, 0.06), new THREE.MeshBasicMaterial({map: tex[0].texture, toneMapped: false}));
    face.position.z = 0.0165;
    // shadows of the lifted cards fall on the page
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShadowMaterial({opacity: 0.3, depthWrite: false}));
    catcher.receiveShadow = true;
    catcher.position.z = 0.0175;
    root.add(page, face, catcher);
    const paper = tex[0].texture.image as HTMLCanvasElement;
    const ink = paper.getContext('2d') as CanvasRenderingContext2D;
    /** Page colour just outside a card: what shows in its place once it has lifted off. */
    const around = (x: number, y: number): THREE.Color => {
      const [r, g, b] = ink.getImageData(Math.min(paper.width - 1, Math.max(0, Math.round(x * paper.width) - 3)), Math.min(paper.height - 1, Math.max(0, Math.round(y * paper.height) - 3)), 1, 1).data;
      return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    };
    let own = 0;
    const cards = s.layers.map((l, i) => {
      const [x, y, lw, lh] = l.rect;
      const cw = lw * w;
      const ch = lh * h;
      const group = new THREE.Group();
      group.position.set((x + lw / 2 - 0.5) * w, (0.5 - y - lh / 2) * h, 0);
      const geometry = facePlane(cw, ch, Math.min(0.05, cw * 0.06, ch * 0.2));
      let map: THREE.Texture = tex[0].texture;
      if (l.file) {
        own += 1;
        map = tex[own].texture;
      } else {
        const uv = geometry.attributes.uv; // no picture of its own: cut it out of the page
        for (let k = 0; k < uv.count; k++) uv.setXY(k, x + uv.getX(k) * lw, 1 - y - lh + uv.getY(k) * lh);
      }
      const front = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({map, toneMapped: false, transparent: !!l.file, side: THREE.DoubleSide}));
      front.castShadow = true;
      group.add(front);
      root.add(group);
      const slot = new THREE.Mesh(geometry.clone(), new THREE.MeshBasicMaterial({color: around(x, y), toneMapped: false, transparent: true, opacity: 0}));
      slot.position.set(group.position.x, group.position.y, 0.0168);
      slot.renderOrder = -1;
      root.add(slot);
      return {slot: slot.material, group, z: (l.z ?? 0.35 + 0.16 * (i % 3)) * 1, delay: 0.5 + i * (s.stagger ?? 0.12)};
    });
    stage.key.shadow.camera.updateProjectionMatrix();
    stage.scene.add(root);
    const fit = fitDistance(w, h, FOV, lay.aspect, lay.share, lay.tall) * 1.04;
    const facing = lay.portrait || side === 'center' ? 1 : side === 'right' ? -1 : 1;
    const framing: Framing = {centre: new THREE.Vector3(0, 0, 0.15), fit, fov: FOV, aperture: 0.06 * (s.dof ?? 0.3) * (fit / 7), shiftX: lay.shiftX, shiftY: lay.shiftY};
    const back = s.duration - 1.15;
    const spread = (t: number) => clamp01(inOut(clamp01(t / 1.6))) * (settle ? 1 - inOut(clamp01((t - back) / 0.95)) : 1);
    const update = (t: number) => {
      const k = spread(t);
      root.rotation.set(-0.5 * k, facing * -0.36 * k, facing * 0.1 * k);
      cards.forEach((c, i) => {
        const rise = out(clamp01((t - c.delay) / 1.1)) * (settle ? 1 - inOut(clamp01((t - back + 0.25 - i * 0.03) / 0.8)) : 1);
        c.group.position.z = 0.019 + 0.0006 * i + rise * (c.z + 0.03 * Math.sin(t * 1.1 + i * 1.7));
        c.slot.opacity = clamp01(rise * 5);
      });
    };
    const pose = (t: number): LensPose => {
      const p = poseFrom({az: 0, el: 0, dist: 1.02 - 0.05 * clamp01(t / s.duration), x: 0, y: 0, open: 1, turn: 0}, framing);
      return p;
    };
    // this set has no floor, so the lamp may sit in front of the page
    stage.key.intensity = 1.2;
    return {pose, update};
  }, [s, side, settle, lay.aspect, lay.share, lay.tall, lay.shiftX, lay.shiftY, lay.portrait]);

  return (
    <AbsoluteFill>
      <StageCanvas media={media} samples={s.samples ?? 32} build={build} />
      <CineText title={s.title} subtitle={s.subtitle} eyebrow={s.eyebrow} emphasis={s.emphasis} side={side === 'center' ? 'center' : side === 'right' ? 'left' : 'right'} />
    </AbsoluteFill>
  );
};

/** A solid has one colour: a gradient fill gives the colour of its middle stop. */
const stopColor = (svg: string, fill: string): string | null => {
  const id = fill.match(/^url\(["']?#([^"')]+)/)?.[1];
  if (!id) return null;
  const stops = new DOMParser().parseFromString(svg, 'image/svg+xml').getElementById(id)?.querySelectorAll('stop');
  const stop = stops?.[Math.floor(stops.length / 2)];
  return stop?.getAttribute('stop-color') ?? stop?.getAttribute('style')?.match(/stop-color:\s*([^;]+)/)?.[1] ?? null;
};

/** An SVG logo as a solid object that turns into place. */
export const CnLogo: React.FC<{s: CnLogoScene}> = ({s}) => {
  const theme = useContext(ThemeContext);
  const {width, height} = useVideoConfig();
  const [svg, setSvg] = React.useState<string | null>(null);
  const [handle] = React.useState(() => delayRender('logo svg'));
  React.useEffect(() => {
    fetch(staticFile(s.file))
      .then((r) => r.text())
      .then(setSvg)
      .catch((e) => console.error('logo svg failed', e))
      .finally(() => continueRender(handle));
  }, [s.file, handle]);
  const aspect = width / height;
  const portrait = height > width;
  const none = useMemo<Media[]>(() => [], []);
  const build = useCallback((stage: Stage): Live => {
    const root = new THREE.Group();
    const art = new THREE.Group();
    const metal = s.material === 'metal';
    const data = new SVGLoader().parse(svg ?? '');
    const bounds = data.paths.flatMap((p) => p.subPaths.flatMap((q) => q.getPoints(4)));
    const unit = Math.max(1e-6, ...bounds.map((p) => p.x)) - Math.min(...bounds.map((p) => p.x), 1e6);
    data.paths.forEach((path, i) => {
      const style = path.userData?.style as {fill?: string; fillOpacity?: number} | undefined;
      if (!style || style.fill === 'none' || style.fill === undefined) return;
      const color = new THREE.Color(s.color ?? stopColor(svg ?? '', style.fill) ?? path.color);
      const face = new THREE.MeshPhysicalMaterial({color, metalness: metal ? 0.9 : 0, roughness: metal ? 0.28 : 0.38, clearcoat: metal ? 0 : 0.7, clearcoatRoughness: 0.2, envMap: stage.environment, envMapIntensity: metal ? 1.9 : 1.1});
      for (const shape of SVGLoader.createShapes(path)) {
        const depth = 1;
        const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: true, bevelThickness: 0.22, bevelSize: unit * 0.011, bevelOffset: -unit * 0.011, bevelSegments: 4, curveSegments: 24}), face);
        mesh.position.z = i * 0.02;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        art.add(mesh);
      }
    });
    if (!art.children.length) cancelRender(new Error(`cnLogo: ${s.file} has no filled shapes; convert its strokes to outlines`));
    const box = new THREE.Box3().setFromObject(art);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const k = 2.6 / Math.max(size.x, size.y, 1e-6);
    art.position.set(-centre.x, -centre.y, -centre.z);
    root.add(art);
    root.scale.set(k, -k, 0.3 * (s.depth ?? 1)); // SVG y points down
    const holder = new THREE.Group();
    holder.add(root);
    stage.scene.add(holder);
    const w = size.x * k;
    const h = size.y * k;
    const fit = fitDistance(w, h, FOV, aspect, portrait ? 0.7 : 0.6, s.name ? 0.34 : 0.5);
    const framing: Framing = {centre: new THREE.Vector3(), fit, fov: FOV, aperture: 0.05 * (s.dof ?? 0.3) * (fit / 7), shiftX: 0, shiftY: s.name ? 0.2 : 0};
    return {
      update: (t) => {
        const a = out(clamp01(t / 2.2));
        holder.rotation.set((1 - a) * 0.5 + 0.1, (1 - a) * -2.6 - 0.38 + 0.1 * Math.sin(t * 0.7), 0); // rests at an angle: the solid stays visible
        holder.scale.setScalar(0.6 + 0.4 * a);
      },
      pose: (t) => poseFrom({az: 0, el: 3, dist: 1.08 - 0.08 * clamp01(t / s.duration), x: 0, y: 0, open: 1, turn: 0}, framing),
    };
  }, [svg, s, aspect, portrait]);
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const u = Math.min(width, height) / 100;
  const show = (d: number) => interpolate(frame / fps, [d, d + 0.9], [0, 1], {...clamp, easing: out});
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{opacity: show(0)}}>{svg ? <StageCanvas media={none} samples={s.samples ?? 40} build={build} /> : null}</AbsoluteFill>
      <div style={{position: 'absolute', left: 0, right: 0, top: height * 0.64, textAlign: 'center'}}>
        {s.name ? <div style={{fontFamily: theme.headingFont, fontWeight: 600, fontSize: 7.4 * u, letterSpacing: -0.2 * u, color: theme.text, opacity: show(0.9), transform: `translateY(${(1 - show(0.9)) * 2 * u}px)`}}>{s.name}</div> : null}
        {s.tagline ? <div style={{fontFamily: theme.font, fontSize: 2.9 * u, color: theme.muted, marginTop: 1.6 * u, opacity: show(1.25)}}>{s.tagline}</div> : null}
        {s.url ? <div style={{fontFamily: theme.font, fontWeight: 600, fontSize: 2.6 * u, color: theme.accent, marginTop: 3.4 * u, opacity: show(1.55)}}>{s.url}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

/** A big quiet statement over the live backdrop. */
export const CnTitle: React.FC<{s: CnTitleScene}> = ({s}) => (
  <AbsoluteFill>
    <CineText title={s.title} subtitle={s.subtitle} eyebrow={s.eyebrow} emphasis={s.emphasis} side="center" big at={0.15} until={s.leave ? s.duration : undefined} />
  </AbsoluteFill>
);
