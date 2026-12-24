import type { DirectionalLight, WebGLRenderTarget } from 'three';
import type { SunFrame } from '../../lib/sunShadow';
import { requestShadowUpdate } from './shadowUpdate';

/** 그림자 경계의 부드러움 (shadow-radius, 그림자 맵 칸 단위). 창살 모양이 뭉개지지 않는 만큼만 */
const RADIUS = 2;
/** 햇빛이 스스로 만든 그림자 얼룩을 막는 깊이 여유 (m) */
const BIAS = 0.0015;

let cap = Infinity;
/** 쓰지 않는 크기의 그림자 맵. 재생을 시작하고 멈출 때마다 새로 만들지 않도록 하나만 보관 */
let spare: { size: number; map: WebGLRenderTarget } | null = null;

/** 해나 가구가 움직이는 동안 한 변의 칸 수에 두는 상한 (멈추면 Infinity). 바뀌었으면 true */
export function capSunMap(size: number): boolean {
  if (cap === size) return false;
  cap = size;
  return true;
}

/** 지금 쓸 그림자 맵 한 변의 칸 수 */
export const sunMapSize = (full: number) => Math.min(full, cap);

/**
 * 그림자 카메라를 이 범위에 맞춤. 칸 수가 바뀌면 그림자 맵도 바꿔 끼움.
 * 실내뷰에서는 범위 밖이 모두 그늘(창 구멍 말고는 해가 들 곳이 없음)이라는 것을 radius 의 음수로 셰이더에 알림
 */
export function fitShadowMap(light: DirectionalLight, frame: SunFrame, size: number, inside: boolean) {
  const { shadow } = light;
  if (shadow.mapSize.x !== size) {
    const next = spare?.size === size ? spare.map : null;
    if (spare && !next) spare.map.dispose();
    spare = shadow.map ? { size: shadow.mapSize.x, map: shadow.map as WebGLRenderTarget } : null;
    shadow.map = next;
    shadow.mapSize.set(size, size);
    requestShadowUpdate();
  }
  Object.assign(shadow.camera, frame);
  shadow.camera.updateProjectionMatrix();
  shadow.bias = -BIAS / (frame.far - frame.near);
  shadow.normalBias = (Math.max(frame.right - frame.left, frame.top - frame.bottom) / size) * 1.5;
  shadow.radius = inside ? -RADIUS : RADIUS;
}

export function freeShadowMaps() {
  spare?.map.dispose();
  spare = null;
  cap = Infinity;
}
