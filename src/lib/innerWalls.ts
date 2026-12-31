import { isBathroom, isBuilt, isFloorDecor } from '../data/furnitureCatalog';
import type { Furniture, Point, Rect, Room } from '../types/layout';
import { bathFront, bathSwing } from './bathroom';
import { footprintParts, placeRect } from './footprints';
import { footprint, rectIntersectsSwing, rectsOverlap, type DoorSwing } from './geometry';
import { doorSpan, swingLeaves, type DoorSpan } from './innerDoor';

/** 방 안에 선 내부 벽과 화장실: 문이 도는 자리, 햇빛을 막는 자리 (순수 함수) */

/** 문 앞뒤로 비워 두면 좋은 깊이 (cm) */
const DOOR_FRONT = 60;

/** 여닫이 방문과 밖으로 열리는 화장실 문이 도는 부채꼴 (방 좌표 cm). 바깥 현관문과 같은 모양이라 같은 함수로 검사하고 그림. 방 쪽으로 도는 문이 없으면 빈 배열 */
export function innerSwings(wall: Furniture): DoorSwing[] {
  const bath = isBathroom(wall.type) ? bathSwing(wall) : null;
  if (bath) return [bath];
  const span = wall.door ? doorSpan(wall) : null;
  if (!span) return [];
  const out = span.door.side === 'back' ? -1 : 1;
  const face = (out * wall.d) / 2;
  const at = (x: number, y: number): Point => {
    const { x: px, y: py } = placeRect({ x, y, w: 0, h: 0 }, wall);
    return { x: px, y: py };
  };
  return swingLeaves(span).map(({ hinge, tip }) => {
    const radius = Math.abs(tip - hinge);
    return {
      hinge: at(hinge, face),
      closedTip: at(tip, face),
      openTip: at(hinge, face + out * radius),
      radius,
      inward: true,
      box: placeRect({ x: Math.min(hinge, tip), y: Math.min(face, face + out * radius), w: radius, h: radius }, wall),
    };
  });
}

export interface DoorLabelSpot {
  id: string;
  width: number;
  /** 글자가 놓이는 자리 (방 좌표) · 세운 벽이라 글자도 세워 쓰는지 */
  box: Rect;
  upright: boolean;
}

/** 도면에서 문 너비를 적을 자리: 통로 바로 옆, 문짝이 돌지 않는 쪽. 다른 가구에 가리면 반대쪽 (글자 길이 len × 높이 h) */
export function innerDoorLabelSpot(wall: Furniture, furniture: Furniture[], room: Room, len: number, h: number, gap: number): DoorLabelSpot | null {
  const span = wall.door ? doorSpan(wall) : null;
  if (!span) return null;
  const covers = furniture.filter((f) => f.id !== wall.id && !isFloorDecor(f.type)).flatMap(footprintParts);
  const free = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= room.width && r.y + r.h <= room.depth && !covers.some((c) => rectsOverlap(c, r));
  const still = span.door.type === 'swing' && span.door.side !== 'back' ? -1 : 1;
  const spots = [still, -still].map((side) => {
    const near = side * (wall.d / 2 + gap);
    return placeRect({ x: (span.from + span.to - len) / 2, y: Math.min(near, near + side * h), w: len, h }, wall);
  });
  return { id: wall.id, width: span.door.width, box: spots.find(free) ?? spots[0], upright: wall.rotation % 180 !== 0 };
}

/** 드나들 수 있게 비워 둘 자리: 통로와 그 앞뒤(화장실은 문 앞), 여닫이면 문짝이 도는 자리까지 */
export function innerDoorway(wall: Furniture): Rect[] {
  if (isBathroom(wall.type)) return [bathFront(wall), ...innerSwings(wall).map((s) => s.box)];
  const span = wall.door ? doorSpan(wall) : null;
  if (!span) return [];
  const front = placeRect({ x: span.from, y: -wall.d / 2 - DOOR_FRONT, w: span.door.width, h: wall.d + DOOR_FRONT * 2 }, wall);
  return [front, ...innerSwings(wall).map((s) => s.box)];
}

/** 문짝이 방 바깥벽에 걸려 다 열리지 않는지 */
export const swingHitsRoom = (swings: DoorSwing[], room: Room) =>
  swings.some(({ box }) => box.x < -1 || box.y < -1 || box.x + box.w > room.width + 1 || box.y + box.h > room.depth + 1);

/** 여닫이 방문을 처음 낼 때의 경첩·열림 방향: 네 가지 가운데 바깥벽과 가구에 가장 덜 걸리는 것 */
export function easiestSwing(wall: Furniture, room: Room, furniture: Furniture[]): Pick<NonNullable<Furniture['door']>, 'hinge' | 'side'> {
  const others = furniture.filter((f) => f.id !== wall.id).flatMap(footprintParts);
  let best = { hits: Infinity, way: {} as ReturnType<typeof easiestSwing> };
  for (const side of [undefined, 'back'] as const) {
    for (const hinge of [undefined, 'right'] as const) {
      const swings = innerSwings({ ...wall, door: { ...wall.door!, hinge, side } });
      if (!swings.length) return {};
      const hits = (swingHitsRoom(swings, room) ? 100 : 0) + others.filter((r) => swings.some((swing) => rectIntersectsSwing(r, swing))).length;
      if (hits < best.hits) best = { hits, way: { hinge, side } };
    }
  }
  return best.way;
}

/** 닫아 둔 여닫이 방문은 빛과 시선을 막음. 유리 중문은 닫아도 비침 */
const shut = ({ door }: DoorSpan) => door.type === 'swing' && !!door.closed;

/** 눈과 빛을 막는 바닥 자리. 문을 닫아 둔 벽은 통째로 */
export const opaqueParts = (f: Furniture): Rect[] => {
  const span = f.door ? doorSpan(f) : null;
  return span && !shut(span) ? footprintParts(f) : [footprint(f)];
};

/** 사람이 지나가지 못하는 바닥 자리. 닫아 둔 문은 유리문이어도 막힘 */
export const solidParts = (f: Furniture): Rect[] => {
  const span = f.door ? doorSpan(f) : null;
  return span && !span.door.closed ? footprintParts(f) : [footprint(f)];
};

/** 벽 하나의 상자 (m, 방 중심 원점) */
export interface WallBox {
  min: [number, number, number];
  max: [number, number, number];
}

const NONE: WallBox[] = [];

/** 빛이 지나는 통로. 막힌 벽이면 null */
const lightGap = (f: Furniture): DoorSpan | null => {
  const span = f.door ? doorSpan(f) : null;
  return span && !shut(span) ? span : null;
};
/** 문 위 벽체(인방)의 바닥 자리 */
const lintelRect = (f: Furniture, { from, door }: DoorSpan) => placeRect({ x: from, y: -f.d / 2, w: door.width, h: f.d }, f);

/** 방 안의 내부 벽과 화장실. 없으면 늘 같은 빈 배열 */
export function wallBoxes(room: Room, furniture: Furniture[]): WallBox[] {
  const walls = furniture.filter((f) => isBuilt(f.type));
  if (!walls.length) return NONE;
  const box = (r: Rect, from: number, to: number): WallBox => {
    const [x, z] = [(r.x - room.width / 2) / 100, (r.y - room.depth / 2) / 100];
    return { min: [x, from / 100, z], max: [x + r.w / 100, to / 100, z + r.h / 100] };
  };
  return walls.flatMap((f) => {
    const span = lightGap(f);
    return [...opaqueParts(f).map((r) => box(r, 0, f.h)), ...(span && span.head < f.h ? [box(lintelRect(f, span), span.head, f.h)] : [])];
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

/** 도면에서 내부 벽이 햇빛 뒤로 드리우는 그늘들 (cm). dir = 빛이 나아가는 방향, tan = 태양 고도의 탄젠트. 방문으로는 빛이 지나감 */
export function wallShades(wall: Furniture, dir: Point, tan: number): Point[][] {
  // 바닥에서 from 높이부터 to 높이까지의 벽이 만드는 그늘
  const shade = ({ x, y, w, h }: Rect, from: number, to: number) => {
    const corners = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
    return hull([from, to].flatMap((v) => corners.map((c) => ({ x: c.x + (dir.x * v) / tan, y: c.y + (dir.y * v) / tan }))));
  };
  const span = lightGap(wall);
  return [...opaqueParts(wall).map((r) => shade(r, 0, wall.h)), ...(span && span.head < wall.h ? [shade(lintelRect(wall, span), span.head, wall.h)] : [])];
}
