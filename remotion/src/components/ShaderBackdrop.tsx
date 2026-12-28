// Living gradient backdrops drawn by a fragment shader (theme.backdrop). Slow, deterministic and dithered, so
// dark gradients do not show bands after compression.
import React, {useContext, useLayoutEffect, useRef} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {ThemeContext} from '../shared';
import {BackdropName} from '../types';

const VERT = '#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const HEAD = `#version 300 es
precision highp float;
uniform vec2 size; uniform float t; uniform float power; uniform vec3 base; uniform vec3 base2; uniform vec3 hot; uniform vec3 hot2;
out vec4 color;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return v; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
const TAIL = `
void main() {
  vec2 uv = gl_FragCoord.xy / size; vec2 q = (gl_FragCoord.xy - 0.5 * size) / min(size.x, size.y);
  vec3 c = paint(uv, q);
  c *= 1.0 - 0.28 * smoothstep(0.35, 1.15, length((uv - 0.5) * vec2(1.25, 1.1)));
  color = vec4(clamp(c + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 0.0, 1.0), 1.0);
}`;
const PAINT: Record<BackdropName, string> = {
  // curtains of light hanging from the top
  aurora: `vec3 paint(vec2 uv, vec2 q) {
    float a = fbm(vec2(q.x * 1.3 + t * 0.05, t * 0.06)); float b = fbm(vec2(q.x * 1.9 - t * 0.04 + 4.0, t * 0.05 + 9.0));
    float h1 = exp(-pow((uv.y - 0.55 - 0.5 * (a - 0.5)) * 2.6, 2.0)); float h2 = exp(-pow((uv.y - 0.8 - 0.55 * (b - 0.5)) * 2.9, 2.0));
    float rays = 0.72 + 0.28 * fbm(vec2(q.x * 7.0 + a * 3.0, uv.y * 0.6 + t * 0.08));
    return mix(base, base2, uv.y * 0.8) + power * rays * (hot * h1 * 0.34 + hot2 * h2 * 0.3); }`,
  // folded cloth with a slow sheen
  silk: `vec3 paint(vec2 uv, vec2 q) {
    vec2 w = q * 0.9 + 0.55 * vec2(fbm(q * 0.8 + t * 0.045), fbm(q * 0.8 + 5.2 - t * 0.04));
    float f = sin(w.x * 5.2 + w.y * 3.4 + 2.4 * fbm(w * 1.1) + t * 0.16); float s = pow(0.5 + 0.5 * f, 5.0);
    vec3 c = mix(base, base2, 0.5 + 0.5 * f); return c + power * (hot * s * 0.2 + hot2 * pow(0.5 - 0.5 * f, 9.0) * 0.12); }`,
  // soft colour pools drifting through each other
  mesh: `vec3 paint(vec2 uv, vec2 q) {
    vec2 p = q + 0.22 * vec2(fbm(q * 1.2 + t * 0.06), fbm(q * 1.2 + 3.1 - t * 0.05));
    float a = smoothstep(1.05, 0.0, length(p - vec2(0.62 * sin(t * 0.17), 0.34 * cos(t * 0.13) + 0.2)));
    float b = smoothstep(0.95, 0.0, length(p - vec2(-0.75 + 0.2 * cos(t * 0.15), -0.35 + 0.15 * sin(t * 0.19))));
    float d = smoothstep(1.2, 0.0, length(p - vec2(0.9, -0.55)));
    return mix(base, base2, 0.35 * uv.y + 0.65 * d) + power * (hot * a * a * 0.34 + hot2 * b * b * 0.3); }`,
  // light falling through haze from the upper left
  beams: `vec3 paint(vec2 uv, vec2 q) {
    vec2 o = q - vec2(-1.15, 0.85); float an = atan(o.y, o.x); float d = length(o);
    float r = fbm(vec2(an * 9.0 + t * 0.03, t * 0.05)) * fbm(vec2(an * 21.0 - t * 0.04, 3.0));
    float haze = 0.7 + 0.6 * fbm(q * 1.6 + vec2(t * 0.05, 0.0));
    return mix(base, base2, 0.6 * uv.y + 0.2) + power * haze * exp(-d * 0.85) * (hot * smoothstep(0.12, 0.6, r) * 0.95 + hot2 * 0.16); }`,
};

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const ShaderBackdrop: React.FC<{name: BackdropName; speed?: number; power?: number}> = ({name, speed = 1, power = 1}) => {
  const theme = useContext(ThemeContext);
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<{ctx: WebGL2RenderingContext; program: WebGLProgram} | null>(null);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('webgl2', {preserveDrawingBuffer: true, antialias: false, alpha: false});
    if (!ctx) throw new Error('theme.backdrop needs WebGL 2 in the rendering browser');
    const program = ctx.createProgram() as WebGLProgram;
    for (const [type, code] of [[ctx.VERTEX_SHADER, VERT], [ctx.FRAGMENT_SHADER, HEAD + PAINT[name] + TAIL]] as const) {
      const sh = ctx.createShader(type) as WebGLShader;
      ctx.shaderSource(sh, code);
      ctx.compileShader(sh);
      if (!ctx.getShaderParameter(sh, ctx.COMPILE_STATUS)) throw new Error(`backdrop shader: ${ctx.getShaderInfoLog(sh)}`);
      ctx.attachShader(program, sh);
    }
    ctx.linkProgram(program);
    ctx.useProgram(program);
    ctx.bindBuffer(ctx.ARRAY_BUFFER, ctx.createBuffer());
    ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
    const at = ctx.getAttribLocation(program, 'p');
    ctx.enableVertexAttribArray(at);
    ctx.vertexAttribPointer(at, 2, ctx.FLOAT, false, 0, 0);
    gl.current = {ctx, program};
    return () => {
      gl.current = null;
      ctx.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [name]);
  useLayoutEffect(() => {
    if (!gl.current) return;
    const {ctx, program} = gl.current;
    const at = (n: string) => ctx.getUniformLocation(program, n);
    ctx.viewport(0, 0, width, height);
    ctx.uniform2f(at('size'), width, height);
    ctx.uniform1f(at('t'), (frame / fps) * speed + 11);
    ctx.uniform1f(at('power'), power);
    ctx.uniform3fv(at('base'), rgb(theme.background));
    ctx.uniform3fv(at('base2'), rgb(theme.background2));
    ctx.uniform3fv(at('hot'), rgb(theme.accent));
    ctx.uniform3fv(at('hot2'), rgb(theme.accent2 ?? theme.accent));
    ctx.drawArrays(ctx.TRIANGLES, 0, 3);
  }, [name, frame, fps, width, height, speed, power, theme]);
  return <canvas ref={canvas} width={width} height={height} style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}} />;
};
