import { isTabletop, isWallMounted } from '../data/furnitureCatalog';
import type { Furniture, Point, Room, Veranda } from '../types/layout';
import { surfaceUnder } from './footprints';
import { clamp, footprint, footprintSize, rectsOverlap } from './geometry';
import { nearestOn } from './tabletop';
import { inVeranda, seatOut } from './veranda';
import { rehang, wallOf } from './wallUnits';

/** 복제한 가구를 원본에서 비켜 놓는 거리 (cm): 바닥의 가구는 오른쪽·아래로, 상판 위의 소품은 조금만 */
const STEP = 30;
const TOP_STEP = 20;
/** 이만큼은 떨어져야 두 개로 보임 */
const APART = 12;
const TRIES = [1, 2, 3, 4];

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * 복제본을 놓을 자리 (순수 함수, cm). 원본의 오른쪽 아래부터, 벽에 막히거나 이미 같은 가구가 있으면 다른 쪽으로.
 * 상판 위의 소품은 상판 안에, 베란다의 가구는 베란다 안에, 벽걸이는 같은 벽에 남는다.
 */
export function copySpot(from: Furniture, room: Room, veranda: Veranda | null, furniture: Furniture[]): Point {
  const table = surfaceUnder(from, furniture);
  const out = veranda && inVeranda(from, room) ? veranda : null;
  const { fw, fd } = footprintSize(from);
  const inside = (p: Point): Point => (out ? seatOut({ ...from, ...p }, room, out) : { x: clamp(p.x, fw / 2, Math.max(fw / 2, room.width - fw / 2)), y: clamp(p.y, fd / 2, Math.max(fd / 2, room.depth - fd / 2)) });

  let sides: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]]; // prettier-ignore
  let settle = inside;
  let step = STEP;
  let taken = (p: Point) => furniture.some((f) => f.type === from.type && gap(f, p) < APART);
  if (isWallMounted(from.type)) {
    const flat = wallOf(from) === 'N' || wallOf(from) === 'S';
    sides = flat ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]]; // prettier-ignore
    settle = (p) => rehang({ ...from, ...p }, room);
  } else if (table || isTabletop(from.type)) {
    step = TOP_STEP;
    if (table) {
      sides = [[1, 0], [0, 1], [-1, 0], [0, -1], ...sides]; // prettier-ignore
      settle = (p) => inside(nearestOn(table, p, from));
      const others = furniture.filter((f) => surfaceUnder(f, furniture) === table).map(footprint);
      taken = (p) => others.some((o) => rectsOverlap(o, footprint({ ...from, ...p })));
    }
  }

  const spots = TRIES.flatMap((k) => sides.map(([dx, dy]) => settle({ x: from.x + dx * step * k, y: from.y + dy * step * k })));
  const clear = (p: Point) => furniture.every((f) => f.type !== from.type || gap(f, p) >= APART);
  // 상판이 좁아 겹치지 않는 자리가 없으면 그래도 두 개로 보이는 자리, 그마저 없으면 가장 많이 비킨 자리
  const best = spots.find((p) => gap(p, from) >= APART && !taken(p)) ?? spots.find(clear) ?? spots.reduce((a, b) => (gap(b, from) > gap(a, from) ? b : a));
  return { x: best.x, y: best.y };
}
