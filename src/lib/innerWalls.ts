import { isStructure } from '../data/furnitureCatalog';
import type { Furniture, Point, Room } from '../types/layout';
import { footprint } from './geometry';

/** 내부 벽이 햇빛을 막는 자리 계산 (순수 함수) */

/** 벽 하나의 상자 (m, 방 중심 원점) */
export interface WallBox {
  min: [number, number, number];
  max: [number, number, number];
}

const NONE: WallBox[] = [];

/** 방 안의 내부 벽들. 없으면 늘 같은 빈 배열 */
export function wallBoxes(room: Room, furniture: Furniture[]): WallBox[] {
  const walls = furniture.filter((f) => isStructure(f.type));
  if (!walls.length) return NONE;
  return walls.map((f) => {
    const r = footprint(f);
    const [x, z] = [(r.x - room.width / 2) / 100, (r.y - room.depth / 2) / 100];
    return { min: [x, 0, z], max: [x + r.w / 100, f.h / 100, z + r.h / 100] };
  });
}

/** from 에서 dir 로 나아가 처음 부딪히는 내부 벽까지의 거리. 없으면 Infinity */
export function wallHit(from: readonly number[], dir: readonly number[], walls: WallBox[]): number {
  let best = Infinity;
  for (const { min, max } of walls) {
    let [t0, t1] = [0, Infinity];
    for (let k = 0; k < 3; k++) {
      const d = Math.abs(dir[k]) < 1e-9 ? 1e-9 : dir[k];
      const [a, b] = [(min[k] - from[k]) / d, (max[k] - from[k]) / d];
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t1 > t0) best = Math.min(best, t0);
  }
  return best;
}

/** 점들을 감싸는 볼록 다각형 */
function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const q of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

/** 도면에서 내부 벽이 햇빛 뒤로 드리우는 그늘 (cm). dir = 빛이 나아가는 방향, tan = 태양 고도의 탄젠트 */
export function wallShade(wall: Furniture, dir: Point, tan: number): Point[] {
  const { x, y, w, h } = footprint(wall);
  const reach = wall.h / tan;
  const corners = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  return hull([...corners, ...corners.map((c) => ({ x: c.x + dir.x * reach, y: c.y + dir.y * reach }))]);
}
