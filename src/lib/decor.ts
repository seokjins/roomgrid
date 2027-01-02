import { isBathroom } from '../data/furnitureCatalog';
import { footprint, nearestQuarter, rectsOverlap } from './geometry';
import type { Furniture, Rect, Room } from '../types/layout';

/** 3D 에서 책상 아래에 자동으로 깔리는 러그의 자리. 2D 평면에는 그리지 않는 연출 요소 (단위 cm, 2D 평면 좌표) */

/** 바닥이 그대로 보이게 자동 러그를 깔지 않는 침대류 */
const BEDS: readonly Furniture['type'][] = ['bed', 'mattress', 'sofabed'];

/** 책상 아래에 깔리는 러그 영역. 침대가 있는 방에는 깔지 않고, 다른 침대류나 화장실 밑으로 들어가는 자리도 피함 */
export function pickRugRect(room: Room, furniture: Furniture[]): Rect | null {
  const host = furniture.find((f) => f.type === 'desk');
  if (!host || furniture.some((f) => f.type === 'bed')) return null;

  // 비스듬한 책상 아래에서도 러그는 벽과 나란히. 1° 돌릴 때마다 무늬를 새로 만들지 않게 크기도 그대로
  const t = (nearestQuarter(host.rotation) * Math.PI) / 180;
  // 가구 로컬: u = 폭 방향(→ 평면 (cos, sin)), v = 머리/정면 방향(→ 평면 (sin, -cos))
  const right = { x: Math.cos(t), y: Math.sin(t) };
  const head = { x: Math.sin(t), y: -Math.cos(t) };
  const hw = host.w / 2;
  const hl = host.d / 2;
  const [u0, u1, v0, v1] = [-hw - 25, hw + 25, -hl - 55, hl + 5];

  const xs: number[] = [];
  const ys: number[] = [];
  for (const u of [u0, u1]) {
    for (const v of [v0, v1]) {
      xs.push(host.x + u * right.x + v * head.x);
      ys.push(host.y + u * right.y + v * head.y);
    }
  }
  const x0 = Math.max(3, Math.min(...xs));
  const y0 = Math.max(3, Math.min(...ys));
  const x1 = Math.min(room.width - 3, Math.max(...xs));
  const y1 = Math.min(room.depth - 3, Math.max(...ys));
  if (x1 - x0 < 60 || y1 - y0 < 60) return null;
  const rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  return furniture.some((f) => (BEDS.includes(f.type) || isBathroom(f.type)) && rectsOverlap(footprint(f), rect)) ? null : rect;
}
