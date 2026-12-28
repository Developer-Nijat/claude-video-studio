// Offline-quality WebGL stage for the cinematic scenes. Every video frame is the average of many cheap
// renders, each with a slightly different sub-frame time, lens position, pixel offset and light position.
// That one loop gives motion blur, optical depth of field, anti-aliasing and soft shadows together, and it
// is deterministic (fixed sample patterns), so renders repeat exactly.
import * as THREE from 'three';

export type LensPose = {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number; // vertical, degrees
  roll: number; // degrees
  focus: number; // distance to the sharp plane
  aperture: number; // lens radius in world units; 0 = everything sharp
  shiftX: number; // lens shift: moves the picture sideways / up without turning the camera (-1..1 = half a frame)
  shiftY: number;
};

const halton = (index: number, base: number): number => {
  let f = 1;
  let r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
};

/** Square sample -> disc sample with even density (Shirley's concentric map). */
const disc = (u: number, v: number): [number, number] => {
  const a = 2 * u - 1;
  const b = 2 * v - 1;
  if (a === 0 && b === 0) return [0, 0];
  const [r, phi] = Math.abs(a) > Math.abs(b) ? [a, (Math.PI / 4) * (b / a)] : [b, Math.PI / 2 - (Math.PI / 4) * (a / b)];
  return [r * Math.cos(phi), r * Math.sin(phi)];
};

const FULLSCREEN = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const ADD = 'uniform sampler2D map; uniform float weight; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv) * weight; }';
// Linear premultiplied light -> what the page expects: sRGB, premultiplied, with a dither against banding.
const RESOLVE = `
uniform sampler2D map; varying vec2 vUv;
vec3 encode(vec3 c) { return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 c = texture2D(map, vUv);
  float a = clamp(c.a, 0.0, 1.0);
  vec3 rgb = a > 0.0001 ? encode(clamp(c.rgb / a, 0.0, 1.0)) : vec3(0.0);
  rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * a, a);
}`;

export type DrawOptions = {
  time: number; // seconds
  shutter: number; // seconds the shutter is open around `time`
  samples: number;
  pose: (t: number) => LensPose;
  update: (t: number, jx: number, jy: number) => void; // moves the objects to time t; jx, jy: -0.5..0.5 per sample
  offset?: number; // first sample index (a frame split into sub-frames continues the same pattern)
};

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly key: THREE.DirectionalLight;
  readonly environment: THREE.Texture;
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
  private readonly frame: THREE.WebGLRenderTarget;
  private readonly sum: THREE.WebGLRenderTarget;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly quadScene = new THREE.Scene();
  private readonly add: THREE.ShaderMaterial;
  private readonly resolve: THREE.ShaderMaterial;
  private readonly keyHome = new THREE.Vector3(-3.2, 6.5, 4.2);

  constructor(canvas: HTMLCanvasElement, private readonly width: number, private readonly height: number, tint: {accent: string; accent2: string}) {
    this.renderer = new THREE.WebGLRenderer({canvas, alpha: true, antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: true});
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NoToneMapping; // recordings must keep their exact colours
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const target = {minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.NoColorSpace} as const;
    this.frame = new THREE.WebGLRenderTarget(width, height, {...target, type: THREE.HalfFloatType, depthBuffer: true});
    this.sum = new THREE.WebGLRenderTarget(width, height, {...target, type: this.renderer.extensions.has('EXT_float_blend') ? THREE.FloatType : THREE.HalfFloatType, depthBuffer: false});
    const pass = (fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({vertexShader: FULLSCREEN, fragmentShader, uniforms: {map: {value: null}, weight: {value: 1}}, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra});
    this.add = pass(ADD, {blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true});
    this.resolve = pass(RESOLVE);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.add);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.environment = this.makeEnvironment(tint);
    this.scene.environment = this.environment;
    this.key = new THREE.DirectionalLight(0xffffff, 1.5);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.012;
    const area = 4.5;
    Object.assign(this.key.shadow.camera, {left: -area, right: area, top: area, bottom: -area, near: 0.5, far: 20});
    this.key.position.copy(this.keyHome);
    this.scene.add(this.key, this.key.target);
  }

  /** A dark studio with soft boxes: gives metal and glass long clean highlights, tinted by the brand colours. */
  private makeEnvironment(tint: {accent: string; accent2: string}): THREE.Texture {
    const room = new THREE.Scene();
    const box = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({color: new THREE.Color(0.09, 0.095, 0.11), side: THREE.BackSide}));
    room.add(box);
    const panel = (w: number, h: number, pos: [number, number, number], color: THREE.Color, power: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: color.clone().multiplyScalar(power), side: THREE.DoubleSide}));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    const white = new THREE.Color(1, 0.985, 0.96);
    panel(9, 5, [0, 5.8, 1], white, 5);
    panel(2.2, 8, [-9, 1.5, 3], white, 7);
    // brand colours only as narrow edge lights, half way to white: metal must stay metal
    const edge = (hex: string) => new THREE.Color(hex).lerp(white, 0.45);
    panel(1, 8, [9, 1.5, 1], edge(tint.accent), 6);
    panel(8, 0.6, [2, 3.2, -9.5], edge(tint.accent2).lerp(white, 0.4), 2.4);
    panel(12, 3, [0, 5.5, -6], white, 1.6);
    panel(5, 1.5, [0, 1.5, 9.5], white, 1.2);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const texture = pmrem.fromScene(room, 0.03).texture;
    pmrem.dispose();
    room.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    return texture;
  }

  private aim(pose: LensPose, lens: [number, number], pixel: [number, number]): void {
    const cam = this.camera;
    cam.fov = pose.fov;
    cam.aspect = this.width / this.height;
    cam.position.copy(pose.position);
    cam.up.set(0, 1, 0);
    cam.lookAt(pose.target);
    cam.rotateZ((pose.roll * Math.PI) / 180);
    const dx = lens[0] * pose.aperture;
    const dy = lens[1] * pose.aperture;
    cam.translateX(dx);
    cam.translateY(dy);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    // off-axis projection: the plane at `focus` stays put while the lens point moves, everything else spreads
    const p = cam.projectionMatrix.elements;
    p[8] -= (dx * p[0]) / pose.focus + pose.shiftX + (pixel[0] * 2) / this.width;
    p[9] -= (dy * p[5]) / pose.focus + pose.shiftY + (pixel[1] * 2) / this.height;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  private blit(material: THREE.ShaderMaterial, source: THREE.WebGLRenderTarget, target: THREE.WebGLRenderTarget | null): void {
    material.uniforms.map.value = source.texture;
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.camera);
  }

  draw({time, shutter, samples, pose, update, offset = 0}: DrawOptions): void {
    const n = Math.max(1, Math.round(samples));
    this.renderer.setRenderTarget(this.sum);
    this.renderer.clear();
    this.add.uniforms.weight.value = 1 / n;
    for (let i = 0; i < n; i++) {
      const t = time + shutter * ((i + 0.5) / n - 0.5);
      const k = offset + i + 1;
      const single = n === 1 && offset === 0;
      const lens = single ? ([0, 0] as [number, number]) : disc(halton(k, 2), halton(k, 3));
      const pixel: [number, number] = single ? [0, 0] : [halton(k, 5) - 0.5, halton(k, 7) - 0.5];
      update(t, pixel[1], pixel[0]);
      const softness = single ? 0 : 1.1;
      this.key.position.set(this.keyHome.x + (halton(k, 3) - 0.5) * softness, this.keyHome.y, this.keyHome.z + (halton(k, 2) - 0.5) * softness);
      this.aim(pose(t), lens, pixel);
      this.renderer.setRenderTarget(this.frame);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.blit(this.add, this.frame, this.sum);
    }
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    this.blit(this.resolve, this.sum, null);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) (m as THREE.Material).dispose();
    });
    this.environment.dispose();
    this.frame.dispose();
    this.sum.dispose();
    this.quad.geometry.dispose();
    this.add.dispose();
    this.resolve.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // scenes come and go in one browser tab; do not pile up GPU contexts
  }
}
