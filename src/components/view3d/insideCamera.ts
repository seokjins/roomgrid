import type { PerspectiveCamera } from 'three';
import { EYE, insideFov, type InsidePose } from '../../lib/interiorView';
import { FLOOR_Y } from './coords';

/** 전체뷰 화각 (세로, 도) */
export const OVERVIEW_FOV = 42;
const OVERVIEW_NEAR = 0.1;
/** 실내뷰는 벽·가구 가까이 서므로 더 가까운 면까지 그림 (m) */
const INSIDE_NEAR = 0.05;
const FAR = 100;
/** 카메라를 기울이지 않고 렌즈만 위아래로 밀어 보여 주는 최대 각도 */
const LENS = (10 * Math.PI) / 180;

/**
 * 실내뷰 시점을 카메라에 적용. 건축 사진의 시프트 렌즈처럼 조금 내려다보거나 올려다보는 만큼은
 * 카메라를 기울이지 않고 화면을 밀어, 벽 모서리와 문틀이 사다리꼴로 휘지 않고 곧게 선다.
 */
export function aimInside(cam: PerspectiveCamera, pose: InsidePose, fov: number, aspect: number) {
  // 화면 크기를 모르거나 자리가 숫자가 아니면 투영 행렬이 깨져 아무것도 안 보이므로 직전 시점을 그대로 둠
  if (!(aspect > 0) || !Number.isFinite(aspect + fov + pose.x + pose.z + pose.yaw + pose.pitch)) return;
  const vertical = insideFov(fov, aspect);
  const lens = LENS * Math.tanh(pose.pitch / LENS);
  cam.fov = vertical;
  cam.near = INSIDE_NEAR;
  cam.far = FAR;
  cam.up.set(0, 1, 0);
  cam.position.set(pose.x, FLOOR_Y + EYE, pose.z);
  cam.rotation.set(pose.pitch - lens, pose.yaw, 0, 'YXZ');
  cam.setViewOffset(aspect, 1, 0, -Math.tan(lens) / (2 * Math.tan((vertical * Math.PI) / 360)), aspect, 1);
  cam.updateMatrixWorld();
}

/** 실내뷰에서 바꾼 렌즈 설정을 전체뷰 값으로 되돌림 (위치는 OrbitControls 가 정함). aspect = 지금 화면 비율: 화면 크기와 시점이 함께 바뀌면 실내뷰가 옛 비율을 남길 수 있음 */
export function releaseInside(cam: PerspectiveCamera, aspect = cam.aspect) {
  cam.rotation.order = 'XYZ';
  cam.fov = OVERVIEW_FOV;
  cam.near = OVERVIEW_NEAR;
  cam.far = FAR;
  cam.aspect = aspect;
  cam.clearViewOffset();
  cam.updateProjectionMatrix();
}

/**
 * 전체뷰에서 그리는 가까운 면·먼 면을 방까지의 거리에 맞춤. reach = 방 한가운데에서 가장 먼 모서리까지 (m).
 * 큰 방을 멀리서 보면 방이 먼 면 뒤로 잘리거나, 바닥에 얇게 겹쳐 둔 그늘이 깊이 오차로 깜박이기 때문.
 * 확대·축소하는 동안 매 프레임 고치지 않게 계단처럼 바꿈
 */
export function rangeOverview(cam: PerspectiveCamera, reach: number) {
  const away = cam.position.length();
  if (!Number.isFinite(away)) return;
  // 방 안쪽까지 다가가 있으면(away < reach) 가장 가까운 면 그대로
  const near = OVERVIEW_NEAR * 2 ** Math.floor(Math.log2(Math.max(1, ((away - reach) * 0.8) / OVERVIEW_NEAR)));
  const far = FAR * 2 ** Math.ceil(Math.log2(Math.max(1, (away + reach) / FAR)));
  if (cam.near === near && cam.far === far) return;
  cam.near = near;
  cam.far = far;
  cam.updateProjectionMatrix();
}
