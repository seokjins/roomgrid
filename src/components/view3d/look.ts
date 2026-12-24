import type { Camera, Object3D, WebGLRenderer } from 'three';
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
}

export const useLookStore = create<LookState>()(() => ({ shot: null, marks: true, fx: false, fxPending: false }));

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

/** 후처리로 화면 한 장을 그리는 방법 */
export interface Pipeline {
  /** sharp: 가장자리까지 매끈하게 (멈춘 화면·사진). 움직이는 동안에는 false 로 가볍게 */
  render: (sharp: boolean) => void;
  /** 그리다가 오류가 났을 때 */
  fail: (error: unknown) => void;
}

let pipeline: Pipeline | null = null;

export function setPipeline(p: Pipeline | null) {
  pipeline = p;
}

/** 화면 한 장 그리기: 후처리가 켜져 있으면 후처리로, 꺼져 있거나 오류가 나면 기본 렌더러로 (화면이 비지 않게) */
export function drawFrame(gl: WebGLRenderer, scene: Object3D, camera: Camera, sharp = true) {
  if (pipeline) {
    try {
      pipeline.render(sharp);
      return;
    } catch (e) {
      const broken = pipeline;
      pipeline = null;
      gl.setRenderTarget(null);
      broken.fail(e);
    }
  }
  gl.render(scene, camera);
}

let movedAt = -Infinity;

/** 실내뷰 화면이 움직였음을 기록 (InsideLoop) */
export function markMoved(now: number) {
  movedAt = now;
}

/** 실내뷰 화면이 멈춘 뒤 지난 시간 (ms) */
export const stillFor = () => performance.now() - movedAt;
