// Camera language of the cinematic scenes: named moves, optional keyframes, and the "dive" that ends exactly
// on the device's display so the next scene can continue inside the recording.
import * as THREE from 'three';
import {Easing} from 'remotion';
import type {LensPose} from './stage';

export type MoveName = 'reveal' | 'orbit' | 'push' | 'hero' | 'top' | 'drift';
export type CamKey = {t: number; az?: number; el?: number; dist?: number; x?: number; y?: number};

/** One moment of a move. Angles in degrees; `dist` multiplies the distance at which the device fits the frame. */
export type Rig = {az: number; el: number; dist: number; x: number; y: number; open: number; turn: number};

const soft = Easing.bezier(0.33, 0, 0.12, 1);
const inOut = Easing.bezier(0.6, 0, 0.2, 1);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** `p` runs 0..1 over the scene, `t` in seconds; `flat` devices (phone, tablet) turn instead of opening. */
export const moveAt = (name: MoveName, p: number, t: number, side: number, flat: boolean): Rig => {
  const k = soft(clamp01(p));
  const rest = clamp01(p); // slow linear part: the camera never freezes completely
  const s = side < 0 ? -1 : 1; // look slightly towards the text
  const rig = {az: 0, el: 8, dist: 1, x: 0, y: 0, open: 1, turn: 0};
  if (name === 'reveal') {
    const o = inOut(clamp01((t - 0.15) / 1.7));
    return {...rig, az: s * mix(40, 17, k) - s * 3 * rest, el: mix(flat ? 10 : 27, flat ? 5 : 10, k), dist: mix(1.3, 1, k) - 0.03 * rest, open: o, turn: flat ? mix(-s * 215, 0, o) : 0};
  }
  if (name === 'orbit') return {...rig, az: s * mix(34, -20, mix(rest, inOut(rest), 0.55)), el: mix(13, 7, k), dist: mix(1.06, 0.98, rest)};
  if (name === 'push') return {...rig, az: s * mix(13, 5, k), el: mix(11, 5, k), dist: mix(1.42, 0.98, k) - 0.03 * rest};
  if (name === 'hero') return {...rig, az: s * mix(30, 20, rest), el: mix(1.5, 4, rest), dist: mix(1.02, 0.9, rest)};
  if (name === 'top') return {...rig, az: s * mix(-24, 12, k), el: mix(58, 14, k), dist: mix(1.2, 1, k) - 0.02 * rest};
  return {...rig, az: s * (15 + 2.2 * Math.sin(t * 0.5)), el: 7 + 1.2 * Math.sin(t * 0.37 + 1), dist: 1 - 0.03 * rest};
};

/** Keyframes over a base rig, eased between keys. */
export const keysAt = (keys: CamKey[], t: number, base: Rig): Rig => {
  const pick = (f: 'az' | 'el' | 'dist' | 'x' | 'y', fallback: number): number => {
    const list = keys.filter((k) => k[f] !== undefined);
    if (!list.length) return fallback;
    let i = 0;
    while (i < list.length - 1 && list[i + 1].t <= t) i++;
    const a = list[i];
    const b = list[Math.min(i + 1, list.length - 1)];
    const q = b.t > a.t ? inOut(clamp01((t - a.t) / (b.t - a.t))) : 0;
    return mix(a[f] as number, b[f] as number, q);
  };
  return {...base, az: pick('az', base.az), el: pick('el', base.el), dist: pick('dist', base.dist), x: pick('x', base.x), y: pick('y', base.y)};
};

export type Framing = {centre: THREE.Vector3; fit: number; fov: number; aperture: number; shiftX: number; shiftY: number};

export const poseFrom = (rig: Rig, f: Framing): LensPose => {
  const az = (rig.az * Math.PI) / 180;
  const el = (rig.el * Math.PI) / 180;
  const d = f.fit * rig.dist;
  const target = f.centre.clone().add(new THREE.Vector3(rig.x, rig.y, 0));
  const position = target.clone().add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d));
  position.y = Math.max(0.12, position.y); // never under the floor
  return {position, target, fov: f.fov, roll: 0, focus: position.distanceTo(target), aperture: f.aperture, shiftX: f.shiftX, shiftY: f.shiftY};
};

/** Straight in front of the display, close enough that the picture covers the whole frame. */
export const screenPose = (screen: THREE.Object3D, w: number, h: number, fov: number, aspect: number): LensPose => {
  screen.updateWorldMatrix(true, false);
  const target = screen.getWorldPosition(new THREE.Vector3());
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const half = Math.tan((fov * Math.PI) / 360);
  const d = Math.min(h / 2 / half, w / 2 / half / aspect) * 0.998;
  return {position: target.clone().addScaledVector(normal, d), target, fov, roll: 0, focus: d, aperture: 0, shiftX: 0, shiftY: 0};
};

/** Between two poses: direction turns, distance shrinks by a constant ratio (an even-feeling zoom). */
export const blendPose = (a: LensPose, b: LensPose, k: number): LensPose => {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const target = a.target.clone().lerp(b.target, k);
  const va = a.position.clone().sub(a.target);
  const vb = b.position.clone().sub(b.target);
  const dist = Math.exp(mix(Math.log(va.length()), Math.log(vb.length()), k));
  const dir = va.normalize().lerp(vb.normalize(), k).normalize();
  const position = target.clone().addScaledVector(dir, dist);
  return {position, target, fov: mix(a.fov, b.fov, k), roll: mix(a.roll, b.roll, k), focus: dist, aperture: mix(a.aperture, b.aperture, Math.min(1, k * 1.6)), shiftX: mix(a.shiftX, b.shiftX, k), shiftY: mix(a.shiftY, b.shiftY, k)};
};

export const diveEase = Easing.bezier(0.7, 0, 0.25, 1);
