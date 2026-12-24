import type { PerspectiveCamera, Scene } from 'three';
import type { ShotKind } from './viewPoses';

/** 3D 캔버스 밖(상단 바 버튼)에서 3D 시점 캡처를 요청하기 위한 연결 고리 */

export interface ShotRequest {
  /** photo = 지금 보고 있는 실내뷰 그대로 */
  kind: ShotKind | 'photo';
  /** 출력 이미지 크기 (px) */
  width: number;
  height: number;
}

export type ViewCapturer = (shots: ShotRequest[]) => Promise<HTMLCanvasElement[]>;

let capturer: ViewCapturer | null = null;

export function registerViewCapturer(fn: ViewCapturer | null) {
  capturer = fn;
}

export function getViewCapturer(): ViewCapturer | null {
  return capturer;
}

/** 지금 화면에 떠 있는 3D 장면과 카메라 (실사 렌더가 그대로 얼려 가져감) */
export interface LiveView {
  scene: Scene;
  camera: PerspectiveCamera;
}

let live: LiveView | null = null;

export function registerLiveView(view: LiveView | null) {
  live = view;
}

export function getLiveView(): LiveView | null {
  return live;
}

/** n 프레임 대기 (렌더 루프·useFrame 이 한 번 이상 돌도록) */
export function nextFrames(n = 2): Promise<void> {
  return new Promise((resolve) => {
    const step = (left: number) => (left <= 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(n);
  });
}
