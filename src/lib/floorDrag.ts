import { Plane, Vector3, type Ray } from 'three';

/** 3D 화면에서 가구를 끌 때의 바닥 좌표 계산 (순수 함수, 단위 m, 방 중심 원점) */

/** 이보다 완만하게 내려다보는 광선(약 1.7°)은 바닥과 평행한 것으로 봄 */
const MIN_SLOPE = 0.03;
/** 이보다 먼 교점은 믿지 않음 (m) */
const MAX_DISTANCE = 60;

const UP = new Vector3(0, 1, 0);
const plane = new Plane();
const hit = new Vector3();

/**
 * 광선이 바닥과 만나는 점. 거의 수평이거나 너무 멀면 null (직전 자리를 지키면 됨).
 * 방을 지나 바깥에서 만나면 벽을 뚫고 나가는 지점으로 당겨, 얕은 각도에서도 가리키는 쪽 벽에 붙음.
 */
export function floorPoint(ray: Ray, floorY: number, halfW: number, halfD: number): { x: number; z: number } | null {
  if (ray.direction.y > -MIN_SLOPE) return null;
  plane.set(UP, -floorY);
  if (!ray.intersectPlane(plane, hit) || hit.distanceTo(ray.origin) > MAX_DISTANCE) return null;
  const { x: ox, z: oz } = ray.origin;
  const dx = hit.x - ox;
  const dz = hit.z - oz;
  // 위에서 본 선분(카메라 → 교점)을 방 사각형으로 자름
  let enter = 0;
  let leave = 1;
  for (const [o, d, half] of [[ox, dx, halfW], [oz, dz, halfD]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(o) > half) return { x: hit.x, z: hit.z };
      continue;
    }
    const a = (-half - o) / d;
    const b = (half - o) / d;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave ? { x: ox + dx * leave, z: oz + dz * leave } : { x: hit.x, z: hit.z };
}
