// Procedural product models (no downloaded assets, no brand marks): laptop, phone, tablet, monitor.
// 1 unit is about 10 cm. Every model stands on y = 0 and faces +z.
import * as THREE from 'three';

export type DeviceKind = 'laptop' | 'phone' | 'tablet' | 'monitor';
export type Finish = 'graphite' | 'silver' | 'gold' | 'white';

export type DeviceModel = {
  group: THREE.Group;
  screen: THREE.Object3D; // centre of the display, +z is its normal
  screenW: number;
  screenH: number;
  setOpen: (k: number) => void; // laptop lid: 0 closed .. 1 open (other devices ignore it)
};

const FINISH: Record<Finish, {body: number; keys: number}> = {
  graphite: {body: 0x4a4d54, keys: 0x101114},
  silver: {body: 0xc9ccd2, keys: 0x1b1c20},
  gold: {body: 0xd8bf9c, keys: 0x1b1c20},
  white: {body: 0xeeeeec, keys: 0xf5f5f4},
};

const GLARE = 0.45;

export const roundedRect = (w: number, h: number, r: number): THREE.Shape => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  const k = Math.min(r, w / 2, h / 2);
  s.moveTo(x + k, y);
  s.lineTo(x + w - k, y);
  s.absarc(x + w - k, y + k, k, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - k);
  s.absarc(x + w - k, y + h - k, k, 0, Math.PI / 2, false);
  s.lineTo(x + k, y + h);
  s.absarc(x + k, y + h - k, k, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + k);
  s.absarc(x + k, y + k, k, Math.PI, Math.PI * 1.5, false);
  return s;
};

/** Rounded plate in the xy plane, centred, `t` thick along z with softly rounded edges. */
export const slab = (w: number, h: number, t: number, r: number, bevel = t * 0.3): THREE.ExtrudeGeometry => {
  const b = Math.min(bevel, t * 0.49);
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 2 * b, h - 2 * b, Math.max(0.001, r - b)), {depth: t - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 5, curveSegments: 20});
  g.translate(0, 0, -(t - 2 * b) / 2);
  return g;
};

/** Flat rounded picture with 0..1 texture coordinates. */
export const facePlane = (w: number, h: number, r: number): THREE.ShapeGeometry => {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), 20);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
};

/** Crops the texture so it covers a `w` x `h` face without stretching (keeps the top of tall pages). */
export const coverTexture = (tex: THREE.Texture, mediaAspect: number, w: number, h: number): void => {
  const face = w / h;
  if (mediaAspect > face) {
    tex.repeat.set(face / mediaAspect, 1);
    tex.offset.set((1 - face / mediaAspect) / 2, 0);
  } else {
    tex.repeat.set(1, mediaAspect / face);
    tex.offset.set(0, 1 - mediaAspect / face);
  }
};

export class DeviceFactory {
  private readonly metal: THREE.MeshPhysicalMaterial;
  private readonly dark: THREE.MeshPhysicalMaterial;
  private readonly keys: THREE.MeshStandardMaterial;
  private readonly pad: THREE.MeshPhysicalMaterial;
  private readonly glare: THREE.MeshPhysicalMaterial;

  /** `room`: the environment again, because three.js ignores envMapIntensity on scene.environment alone. */
  constructor(finish: Finish, room: THREE.Texture) {
    const f = FINISH[finish];
    const white = finish === 'white';
    this.metal = new THREE.MeshPhysicalMaterial({color: f.body, metalness: white ? 0 : 0.92, roughness: white ? 0.42 : 0.34, clearcoat: white ? 0.4 : 0});
    this.pad = new THREE.MeshPhysicalMaterial({color: f.body, metalness: white ? 0 : 0.85, roughness: 0.24});
    this.dark = new THREE.MeshPhysicalMaterial({color: 0x050506, metalness: 0, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08});
    this.keys = new THREE.MeshStandardMaterial({color: f.keys, roughness: 0.62, metalness: 0});
    // cover glass: black, so only its reflections add light on top of the display
    this.glare = new THREE.MeshPhysicalMaterial({color: 0x000000, metalness: 0, roughness: 0.1, envMap: room, envMapIntensity: GLARE, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    return m;
  }

  /** Black glass, the lit display and its reflections, facing +z with the glass front at z = 0. */
  private display(w: number, h: number, bezel: number, r: number, map: THREE.Texture): {front: THREE.Group; screen: THREE.Object3D} {
    const front = new THREE.Group();
    const glass = this.mesh(facePlane(w + bezel * 2, h + bezel * 2, r + bezel), this.dark, false);
    const picture = this.mesh(facePlane(w, h, r), new THREE.MeshBasicMaterial({map, toneMapped: false}), false);
    picture.position.z = 0.0015;
    const glare = this.mesh(facePlane(w + bezel * 2, h + bezel * 2, r + bezel), this.glare, false);
    glare.position.z = 0.003;
    glare.renderOrder = 5;
    front.add(glass, picture, glare);
    return {front, screen: picture};
  }

  private laptop(aspect: number, map: THREE.Texture): DeviceModel {
    const group = new THREE.Group();
    const w = 3.1;
    const bezel = 0.075;
    const sw = w - bezel * 2 - 0.03;
    const sh = sw / Math.min(1.85, Math.max(1.45, aspect));
    const depth = 2.16;
    const t = 0.085;
    const base = this.mesh(slab(w, depth, t, 0.14, 0.03), this.metal);
    base.rotation.x = -Math.PI / 2;
    base.position.y = t / 2 + 0.02;
    group.add(base);
    const top = t + 0.02;
    // keyboard: a dark well and one instanced cap per key
    const wellW = 2.62;
    const well = this.mesh(facePlane(wellW + 0.06, 1.02, 0.05), this.keys, false);
    well.rotation.x = -Math.PI / 2;
    well.position.set(0, top + 0.001, -0.36);
    group.add(well);
    const caps: {x: number; z: number; w: number; d: number}[] = [];
    const rowUnits = [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5], [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.75], [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25], [1, 1, 1, 1.25, 5.5, 1.25, 1, 1, 1, 0.5]];
    const pitchZ = 0.196;
    rowUnits.forEach((row, ri) => {
      const total = row.reduce((a, b) => a + b, 0);
      let x = -wellW / 2;
      for (const units of row) {
        const kw = (units / total) * wellW;
        caps.push({x: x + kw / 2, z: -0.36 + (ri - 2) * pitchZ, w: kw - 0.026, d: pitchZ - 0.026});
        x += kw;
      }
    });
    const capMaterial = this.keys.clone();
    capMaterial.color.offsetHSL(0, 0, 0.018);
    const cap = new THREE.InstancedMesh(slab(1, 1, 0.024, 0.12, 0.006), capMaterial, caps.length);
    const m = new THREE.Matrix4();
    const lay = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    caps.forEach((k, i) => cap.setMatrixAt(i, m.compose(new THREE.Vector3(k.x, top + 0.008, k.z), lay, new THREE.Vector3(k.w, k.d, 1))));
    cap.receiveShadow = true;
    group.add(cap);
    const pad = this.mesh(facePlane(1.14, 0.7, 0.05), this.pad, false);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, top + 0.001, 0.62);
    pad.receiveShadow = true;
    group.add(pad);
    // lid: turns around the back edge
    const lid = new THREE.Group();
    lid.position.set(0, top + 0.005, -depth / 2 + 0.05);
    const lidH = sh + bezel * 2 + 0.05;
    const lt = 0.045;
    const shell = this.mesh(slab(w, lidH, lt, 0.14, 0.018), this.metal);
    shell.position.set(0, lidH / 2 + 0.02, 0);
    lid.add(shell);
    const {front, screen} = this.display(sw, sh, bezel - 0.02, 0.006, map);
    front.position.set(0, lidH / 2 + 0.02, lt / 2 + 0.001);
    lid.add(front);
    const hinge = this.mesh(new THREE.CylinderGeometry(0.032, 0.032, w * 0.72, 20), this.keys);
    hinge.rotation.z = Math.PI / 2;
    lid.add(hinge);
    group.add(lid);
    const setOpen = (k: number) => {
      const angle = 1.5 + k * 106.5; // degrees between keyboard and display
      lid.rotation.x = ((90 - angle) * Math.PI) / 180;
    };
    setOpen(1);
    return {group, screen, screenW: sw, screenH: sh, setOpen};
  }

  private handheld(aspect: number, map: THREE.Texture, tablet: boolean): DeviceModel {
    const group = new THREE.Group();
    const h = tablet ? 2.45 : 1.62;
    const bezel = tablet ? 0.085 : 0.032;
    const sh = h - bezel * 2 - 0.02;
    const sw = sh * (tablet ? Math.min(1.8, Math.max(0.55, aspect)) : Math.min(0.62, Math.max(0.44, aspect)));
    const w = sw + bezel * 2 + 0.02;
    const t = tablet ? 0.07 : 0.082;
    const r = tablet ? 0.13 : 0.125;
    const body = new THREE.Group();
    body.position.y = h / 2;
    body.add(this.mesh(slab(w, h, t, r, t * 0.32), this.metal));
    const {front, screen} = this.display(sw, sh, bezel - 0.006, r - bezel, map);
    front.position.z = t / 2 + 0.001;
    body.add(front);
    const back = this.mesh(facePlane(w - 0.05, h - 0.05, r - 0.02), this.pad, false);
    back.rotation.y = Math.PI;
    back.position.z = -t / 2 - 0.001;
    body.add(back);
    if (!tablet) {
      const island = this.mesh(slab(0.32, 0.34, 0.03, 0.08), this.pad);
      island.position.set(w / 2 - 0.22, h / 2 - 0.24, -t / 2 - 0.012);
      body.add(island);
      for (const [x, y] of [[-0.07, 0.07], [0.07, -0.07]]) {
        const lens = this.mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.03, 32), this.dark);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(island.position.x + x, island.position.y + y, -t / 2 - 0.036);
        body.add(lens);
      }
    }
    for (const [y, len] of tablet ? [[0.85, 0.2]] : [[0.32, 0.2], [0.04, 0.12]]) {
      const button = this.mesh(slab(0.012, len, 0.03, 0.006), this.metal);
      button.position.set(w / 2 + 0.003, y, 0);
      body.add(button);
    }
    group.add(body);
    return {group, screen, screenW: sw, screenH: sh, setOpen: () => undefined};
  }

  private monitor(aspect: number, map: THREE.Texture): DeviceModel {
    const group = new THREE.Group();
    const sw = 4.3;
    const sh = sw / Math.min(2.4, Math.max(1.5, aspect));
    const bezel = 0.05;
    const t = 0.11;
    const lift = 0.95;
    const panel = new THREE.Group();
    panel.position.y = lift + sh / 2;
    panel.add(this.mesh(slab(sw + bezel * 2 + 0.03, sh + bezel * 2 + 0.03, t, 0.07, 0.03), this.metal));
    const {front, screen} = this.display(sw, sh, bezel, 0.004, map);
    front.position.z = t / 2 + 0.001;
    panel.add(front);
    group.add(panel);
    const neck = this.mesh(slab(0.62, lift + 0.7, 0.07, 0.03), this.metal);
    neck.position.set(0, (lift + 0.7) / 2, -0.2);
    const foot = this.mesh(slab(1.5, 1.05, 0.05, 0.08), this.metal);
    foot.rotation.x = -Math.PI / 2;
    foot.position.set(0, 0.025, 0);
    group.add(neck, foot);
    return {group, screen, screenW: sw, screenH: sh, setOpen: () => undefined};
  }

  /** Reflections on the cover glass, 0..1 (off while the camera is inside the display: exact colours). */
  setGlare(k: number): void {
    this.glare.envMapIntensity = GLARE * k;
    this.glare.specularIntensity = k;
  }

  build(kind: DeviceKind, aspect: number, map: THREE.Texture): DeviceModel {
    if (kind === 'laptop') return this.laptop(aspect, map);
    if (kind === 'monitor') return this.monitor(aspect, map);
    return this.handheld(aspect, map, kind === 'tablet');
  }
}

/** The floor of the set: a soft contact shadow plus a mirrored copy of the models that fades with distance. */
export const addFloor = (scene: THREE.Scene, mirrored: THREE.Object3D[], reflect: number, shadow: number): THREE.Object3D => {
  const under = new THREE.Group();
  if (mirrored.length && reflect > 0) {
    under.scale.y = -1;
    under.add(...mirrored);
    under.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
      o.renderOrder = 0; // reflected glass must be drawn before the fade below
    });
    scene.add(under);
    // draws nothing itself: multiplies what is already there (the mirrored models) down to the wanted strength
    const fade = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: {k: {value: reflect}},
      vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'uniform float k; varying vec3 w; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, k * (1.0 - smoothstep(0.6, 3.6, length(w.xz)))); }',
      blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), fade);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = 1;
    scene.add(plane);
  }
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({opacity: shadow, depthWrite: false}));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.001;
  catcher.receiveShadow = true;
  catcher.renderOrder = 2;
  scene.add(catcher);
  return under; // tilt it a little per sample for a glossy (not mirror-sharp) reflection
};
