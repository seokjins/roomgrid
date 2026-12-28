import { ACESFilmicToneMapping, type Camera, type Object3D, type WebGLRenderTarget, type WebGLRenderer } from 'three';
import { create } from 'zustand';
import { useUiStore } from '../../store/uiStore';

/** 3D 모습: 위가 트인 모형(전체뷰) · 천장까지 닫힌 방 안(실내뷰) */
export type Look = 'overview' | 'inside';

interface LookState {
  /** 캡처가 정한 모습 (null = 화면 설정을 따름). 값이 있는 동안에는 실내뷰 시점 조작도 멈춤 */
  shot: Look | null;
  /** 선택 테두리·충돌 표시·안내선. 사진을 찍는 동안 숨김 */
  marks: boolean;
  /** 후처리(AO·블룸)가 지금 화면을 그리고 있는지 */
  fx: boolean;
  /** 후처리를 쓰기로 하고 준비하는 중인지 (고화질 실내뷰) */
  fxPending: boolean;
  /** 후처리의 접촉 음영(AO)까지 켜져 있는지. 꺼져 있으면 바닥·모서리에 미리 그려 둔 그늘을 짙게 씀 */
  ao: boolean;
  /** 사진을 후처리 없이 찍는 중 (모바일 GPU). 그동안 후처리를 새로 준비하지 않음 */
  plain: boolean;
}

export const useLookStore = create<LookState>()(() => ({ shot: null, marks: true, fx: false, fxPending: false, ao: false, plain: false }));

export function useLook(): Look {
  const shot = useLookStore((s) => s.shot);
  const inside = useUiStore((s) => s.inside);
  return shot ?? (inside ? 'inside' : 'overview');
}

let entered = false;

/** 실내뷰를 한 번이라도 열었는지. 가까이서만 보이는 고운 텍스처는 그때부터 만들어 첫 화면을 늦추지 않음 */
export function useEntered(): boolean {
  if (useLook() === 'inside') entered = true;
  return entered;
}

export interface DrawOptions {
  /** 가장자리를 매끈하게 다듬음(MSAA). 카메라가 움직이는 동안 느린 기기에서만 끔 */
  smooth?: boolean;
  /** 카메라와 가구가 그대로라 접촉 음영을 다시 계산하지 않아도 됨 */
  keepShade?: boolean;
}

/** 후처리로 화면 한 장을 그리는 방법 */
export interface Pipeline {
  /** 방을 새로 그려 화면까지 */
  render: (options: DrawOptions) => void;
  /** 이미 그려 둔 방 그림에 접촉 음영·빛 번짐·톤만 입혀 화면에 냄 */
  finish: (picture: WebGLRenderTarget) => void;
  /** 그리다가 오류가 났을 때 */
  fail: (error: unknown) => void;
}

let pipeline: Pipeline | null = null;

export function setPipeline(p: Pipeline | null) {
  pipeline = p;
}

/** 후처리로 그려 보고, 오류가 나면 후처리를 끔. 그렸으면 true */
function attempt(gl: WebGLRenderer, draw: (p: Pipeline) => void): boolean {
  const p = pipeline;
  if (!p) return false;
  try {
    draw(p);
    return true;
  } catch (e) {
    pipeline = null;
    gl.setRenderTarget(null);
    p.fail(e);
    return false;
  }
}

/**
 * 기본 렌더러로 화면에 그리기 직전의 상태를 정함. 후처리를 준비하는 동안 EffectComposer 가 렌더러의 자동 지우기와 톤매핑을 꺼 두므로,
 * 그 사이에 그려도 앞 그림이 겹치거나 색이 달라지지 않게 남은 상태에 기대지 않는다. 후처리는 자기 차례에 필요한 값을 스스로 정함
 */
function drawToScreen(gl: WebGLRenderer, scene: Object3D, camera: Camera) {
  gl.setRenderTarget(null);
  gl.autoClear = true;
  gl.toneMapping = ACESFilmicToneMapping;
  gl.render(scene, camera);
}

/** 화면 한 장 그리기: 후처리가 켜져 있으면 후처리로, 꺼져 있거나 오류가 나면 기본 렌더러로 (화면이 비지 않게) */
export function drawFrame(gl: WebGLRenderer, scene: Object3D, camera: Camera, options: DrawOptions = {}) {
  if (!attempt(gl, (p) => p.render(options))) drawToScreen(gl, scene, camera);
}

/** 후처리를 거치지 않고 기본 렌더러로 한 장. 톤매핑·색공간은 전체뷰와 같음 */
export function drawPlain(gl: WebGLRenderer, scene: Object3D, camera: Camera) {
  drawToScreen(gl, scene, camera);
}

/** 미리 그려 둔 방 그림을 마무리해 화면에 냄. 후처리가 꺼졌으면 false */
export const finishFrame = (gl: WebGLRenderer, picture: WebGLRenderTarget) => attempt(gl, (p) => p.finish(picture));

let movedAt = -Infinity;

/** 3D 화면이 움직였음을 기록 (InsideLoop · OverviewLoop) */
export function markMoved(now: number) {
  movedAt = now;
}

/** 3D 화면이 멈춘 뒤 지난 시간 (ms) */
export const stillFor = () => performance.now() - movedAt;
