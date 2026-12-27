import { Color, Vector3, type IUniform } from 'three';
import type { Facing } from '../types/layout';
import { computeSun } from './sun';

/**
 * 창밖 하늘과 먼 동네 풍경 (외부 이미지 없이 셰이더로 계산). 실시간 실내뷰의 창밖과 실사 렌더가 함께 씀.
 * 창으로 보이는 고도는 지평선 위아래 십여 도뿐이라, 하늘색이 그 안에서 충분히 바뀌도록 그라데이션을 압축했다.
 */

/** 시간대별 하늘 (사이 시간은 선형 보간). gain = 실내보다 얼마나 밝은지, night = 건물 창에 불이 켜진 정도 */
const KEYS = [
  { h: 6, top: '#8199d4', mid: '#e9b3bd', low: '#ffcfa3', cloud: '#ffdccb', cover: 0.75, city: '#877c92', gain: 1.0, night: 0.25 },
  { h: 7.5, top: '#6fa6e2', mid: '#b9d3ec', low: '#ffdfbd', cloud: '#fff3e6', cover: 0.9, city: '#8b97a8', gain: 1.2, night: 0 },
  { h: 9.5, top: '#4796e6', mid: '#8cc0f0', low: '#d6e9f8', cloud: '#ffffff', cover: 1, city: '#90a4b8', gain: 1.3, night: 0 },
  { h: 12.5, top: '#3389e4', mid: '#7ab8f2', low: '#cfe6f9', cloud: '#ffffff', cover: 1, city: '#90a5ba', gain: 1.38, night: 0 },
  { h: 15.5, top: '#3f8ae0', mid: '#8cc0ee', low: '#f0e0c6', cloud: '#fff9f0', cover: 0.95, city: '#989ca6', gain: 1.34, night: 0 },
  { h: 16.5, top: '#5a8dd6', mid: '#b4cbe4', low: '#f6e0c0', cloud: '#fff3e2', cover: 0.85, city: '#9a9ba6', gain: 1.3, night: 0 },
  { h: 17.3, top: '#6480c8', mid: '#f2a67c', low: '#ff9f48', cloud: '#ffd0a4', cover: 0.8, city: '#84636e', gain: 1.25, night: 0.12 },
  { h: 18.6, top: '#434a85', mid: '#c26a79', low: '#ff8048', cloud: '#e2866f', cover: 0.7, city: '#443452', gain: 0.85, night: 0.6 },
  { h: 19, top: '#1b2350', mid: '#3f427c', low: '#8c5a7c', cloud: '#4d4676', cover: 0.45, city: '#1c2042', gain: 0.6, night: 0.9 },
  { h: 20.5, top: '#0a1230', mid: '#152350', low: '#2b3a72', cloud: '#1f2c58', cover: 0.35, city: '#0b1127', gain: 0.5, night: 1 },
  { h: 24, top: '#070c22', mid: '#0f1a3f', low: '#212f62', cloud: '#172248', cover: 0.35, city: '#080d1f', gain: 0.48, night: 0.75 },
];

/** 시선 방향 → 풍경 색: vec3 skyColor(vec3 dir, vec2 outward). outward = 창이 바깥을 보는 쪽 (월드 xz) */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uLow;
uniform vec3 uCloud;
uniform vec3 uCity;
uniform vec3 uSun;
uniform vec3 uSunDir;
uniform float uGlow;
uniform float uCover;
uniform float uGain;
uniform float uNight;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.0, 9.2);
    a *= 0.5;
  }
  return v;
}

/** 건물 한 겹. x = 건물이 덮는 정도, y = 불 켜진 창의 밝기, z = 유리창 자리 (모두 0~1, 단위는 도) */
vec3 city(float az, float el, float cell, float roof, float spread, vec2 pane, float seed) {
  // 건물마다 폭이 다르도록 한 칸을 둘로 나눠 넓은 동과 좁은 동을 섞음
  float x = az / cell;
  float cut = 0.38 + 0.34 * hash(vec2(floor(x), seed + 5.0));
  float side = step(cut, fract(x));
  float id = floor(x) * 2.0 + side;
  float f = (side > 0.5 ? fract(x) - cut : fract(x)) * cell;
  float h = roof + spread * hash(vec2(id, seed));
  // 먼 배경은 초점이 살짝 나가 보이게 경계를 부드럽게
  float soft = max(fwidth(el), 0.06);
  float body = 1.0 - smoothstep(h - soft, h + soft, el);
  vec2 g = vec2(f / pane.x, (h - pane.y * 0.6 - el) / pane.y);
  vec2 at = floor(g);
  vec2 e = abs(fract(g) - 0.5);
  vec2 blur = vec2(soft) / pane;
  float glass = (1.0 - smoothstep(0.33 - blur.x, 0.33 + blur.x, e.x)) * (1.0 - smoothstep(0.24 - blur.y, 0.24 + blur.y, e.y)) * step(0.0, g.y);
  float dice = hash(vec2(id * 7.3 + at.x, at.y * 3.1 + seed));
  return vec3(body, step(0.68, dice) * (0.35 + 0.65 * fract(dice * 57.0)) * glass, glass);
}

vec3 skyColor(vec3 dir, vec2 outward) {
  float el = degrees(asin(clamp(dir.y, -1.0, 1.0)));
  // 방위각은 창 정면을 기준으로 재서 더함 → 한 바퀴가 이어지는 자리(정남)가 창 한가운데에 세로 금으로 보이지 않음
  float front = mod(floor(degrees(atan(outward.x, -outward.y)) / 90.0 + 0.5) * 90.0, 360.0);
  float az = degrees(atan(dir.z * outward.x - dir.x * outward.y, dir.x * outward.x + dir.z * outward.y)) + front + 180.0;

  float t = clamp(el / 17.0, 0.0, 1.0);
  vec3 sky = mix(uLow, uMid, smoothstep(0.0, 0.36, t));
  sky = mix(sky, uTop, smoothstep(0.24, 1.0, t));

  // 구름: 옆으로 길고 위아래로 납작하게, 지평선 가까이는 옅게
  float puff = fbm(vec2(az * 0.075, el * 0.2) + vec2(3.1, 1.7));
  float wisp = fbm(vec2(az * 0.028, el * 0.36) + vec2(11.0, 5.0));
  float cloud = smoothstep(0.42, 0.7, puff * 0.68 + wisp * 0.36) * smoothstep(0.5, 6.0, el) * uCover;
  sky = mix(sky, uCloud, cloud * 0.85);

  // 해가 창 쪽에 낮게 떠 있으면 그 둘레가 밝아짐
  float near = max(dot(dir, uSunDir), 0.0);
  sky += uSun * uGlow * (pow(near, 220.0) * 1.6 + pow(near, 24.0) * 0.4 + pow(near, 5.0) * 0.12);

  // 별: 높은 하늘에 드문드문
  vec2 star = vec2(az, el) * 2.6;
  float twinkle = step(0.986, hash(floor(star))) * smoothstep(0.32, 0.05, length(fract(star) - 0.5));
  sky += vec3(0.75, 0.82, 1.0) * twinkle * smoothstep(5.0, 12.0, el) * smoothstep(0.55, 1.0, uNight) * 0.9;

  // 낮은 산 능선 두 겹. 멀수록 지평선 색에 묻히고, 아래로 갈수록 안개에 잠김
  float haze = smoothstep(-11.0, -1.0, el);
  float ridgeFar = -0.8 + 4.4 * noise(vec2(az * 0.05, 3.0)) + 0.5 * noise(vec2(az * 0.21, 8.0));
  float ridgeNear = -4.4 + 4.2 * noise(vec2(az * 0.075, 21.0)) + 0.4 * noise(vec2(az * 0.33, 5.0));
  vec3 col = mix(sky, mix(mix(uLow, uMid, 0.7), uCity, 0.4), 0.85 * smoothstep(0.22, -0.22, el - ridgeFar));
  col = mix(col, mix(mix(uLow, uCity, 0.5), mix(uMid, uCity, 0.9) * 0.9, haze), smoothstep(0.22, -0.22, el - ridgeNear));

  // 저녁이 되면 능선 대신 창에 불이 켜진 동네가 드러남
  float dusk = smoothstep(0.1, 0.6, uNight);
  if (dusk > 0.0) {
    vec3 town = sky;
    vec3 warm = mix(vec3(1.0, 0.66, 0.33), vec3(0.72, 0.84, 1.0), step(0.8, hash(floor(vec2(az * 1.7, el * 2.0)))));
    vec3 far = city(az, el, 4.6, -0.2, 3.2, vec2(0.24, 0.3), 1.0);
    town = mix(town, mix(uLow, uCity, 0.42), far.x);
    town += warm * far.x * far.y * uNight * 0.7;
    vec3 mid = city(az + 1.1, el, 9.0, -5.0, 4.4, vec2(0.46, 0.56), 7.0);
    vec3 wall = mix(uLow, uCity, 0.74);
    town = mix(town, wall * (1.0 - 0.13 * mid.z), mid.x);
    town += warm * mid.x * mid.y * uNight * 1.3;
    vec3 low = city(az + 3.4, el, 17.0, -15.0, 6.5, vec2(0.95, 1.1), 13.0);
    town = mix(town, mix(uLow, uCity, 0.92) * (0.98 - 0.16 * low.z), low.x);
    town += warm * low.x * low.y * uNight * 1.5;
    col = mix(col, town, dusk);
  }
  return col * uGain;
}`;

const colorUniform = () => ({ value: new Color() });

export const skyUniforms = (): Record<string, IUniform> => ({
  uTop: colorUniform(),
  uMid: colorUniform(),
  uLow: colorUniform(),
  uCloud: colorUniform(),
  uCity: colorUniform(),
  uSun: colorUniform(),
  uSunDir: { value: new Vector3(0, 1, 0) },
  uGlow: { value: 0 },
  uCover: { value: 0 },
  uGain: { value: 1 },
  uNight: { value: 0 },
});

/** 시간대에 맞춰 하늘색을 바꿈 */
export function setSky(u: Record<string, IUniform>, hour: number, facing: Facing) {
  let i = KEYS.findIndex((k) => k.h > hour);
  if (i <= 0) i = i === 0 ? 1 : KEYS.length - 1;
  const [a, b] = [KEYS[i - 1], KEYS[i]];
  const t = Math.min(1, Math.max(0, (hour - a.h) / (b.h - a.h)));
  const next = new Color();
  for (const [name, key] of [['uTop', 'top'], ['uMid', 'mid'], ['uLow', 'low'], ['uCloud', 'cloud'], ['uCity', 'city']] as const) {
    u[name].value.set(a[key]).lerp(next.set(b[key]), t);
  }
  const mix = (key: 'cover' | 'gain' | 'night') => a[key] + (b[key] - a[key]) * t;
  u.uCover.value = mix('cover');
  u.uGain.value = mix('gain');
  u.uNight.value = mix('night');
  const sun = computeSun(hour, facing);
  u.uSun.value.set(sun.sunColor);
  u.uSunDir.value.set(...sun.direction);
  u.uGlow.value = Math.min(1, sun.sunIntensity / 4);
}
