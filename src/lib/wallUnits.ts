import { isWallMounted, takesFloor } from '../data/furnitureCatalog';
import type { Furniture, Opening, Point, RightAngle, Room, Wall, WallFrame } from '../types/layout';
import { footprintParts } from './footprints';
import { normalizeSize } from './furnitureSize';
import { GRID, clamp, footprint, footprintSize, nearestQuarter, rectsOverlap, snap } from './geometry';
import { HEAD_MARGIN, WALLS, wallLength } from './openings';

/**
 * 벽걸이 에어컨처럼 벽 위쪽에 붙는 가전의 배치 규칙 (순수 함수, 단위 cm).
 * 저장 형식은 다른 가구와 같고(x·y·회전), 등이 닿은 벽은 회전으로, 설치 높이는 방 높이로 정해진다.
 */

/** 바닥에서 본체 아랫면까지의 기본 높이 */
const MOUNT = 200;
/** 다른 벽이 지금 벽보다 이만큼 더 가까워야 벽을 바꿈 (모서리 근처에서 깜빡이지 않게) */
const SWITCH = 15;
/** 벽 가운데·모서리에 끌려가는 거리 */
const SNAP = 5;

const WALL_BY_ROTATION: Record<RightAngle, Wall> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
const ROTATION_BY_WALL: Record<Wall, RightAngle> = { N: 0, E: 90, S: 180, W: 270 };

type Place = Pick<Furniture, 'x' | 'y' | 'rotation'>;

export const wallOf = (f: Pick<Furniture, 'rotation'>): Wall => WALL_BY_ROTATION[nearestQuarter(f.rotation)];

/** 설치 높이: 천장이 낮으면 천장 바로 아래까지 내림 */
export const mountHeight = (f: Pick<Furniture, 'h'>, room: Room) => Math.max(0, Math.min(MOUNT, room.wallHeight - HEAD_MARGIN - f.h));

const along = (wall: Wall, p: Point) => (wall === 'N' || wall === 'S' ? p.x : p.y);

/** 벽을 따라 center 자리에 등을 붙여 놓음 */
function hang<T extends Furniture>(f: T, wall: Wall, center: number, room: Room): T {
  const turned = normalizeSize({ ...f, rotation: ROTATION_BY_WALL[wall] }, room);
  const { w, d } = turned;
  const c = clamp(center, w / 2, Math.max(w / 2, wallLength(wall, room) - w / 2));
  const pos = { N: { x: c, y: d / 2 }, S: { x: c, y: room.depth - d / 2 }, W: { x: d / 2, y: c }, E: { x: room.width - d / 2, y: c } }[wall];
  return { ...turned, ...pos };
}

/** 지금 벽에 다시 붙임 (크기를 바꾼 뒤, 저장본을 연 뒤) */
export const rehang = <T extends Furniture>(f: T, room: Room): T => hang(f, wallOf(f), along(wallOf(f), f), room);

/** 원하는 중심점에서 가장 가까운 벽으로. 벽을 따라서는 10cm 눈금과 벽 가운데·양 끝에 맞춤 */
export function moveOnWall(f: Furniture, cx: number, cy: number, room: Room): Furniture {
  const dist: Record<Wall, number> = { N: cy, S: room.depth - cy, W: cx, E: room.width - cx };
  const now = wallOf(f);
  let wall = now;
  for (const w of WALLS) if (dist[w] < dist[wall]) wall = w;
  if (wall !== now && dist[wall] + SWITCH > dist[now]) wall = now;
  const L = wallLength(wall, room);
  const raw = along(wall, { x: cx, y: cy }) - f.w / 2;
  const max = Math.max(0, L - f.w);
  let start = clamp(snap(raw, GRID), 0, max);
  for (const v of [0, max, max / 2]) if (Math.abs(v - raw) <= SNAP && Math.abs(v - raw) <= Math.abs(start - raw)) start = v;
  return hang(f, wall, start + f.w / 2, room);
}

/** 90° 회전 = 시계 방향 다음 벽으로 (벽에서의 상대 위치는 유지) */
export function turnToNextWall(f: Furniture, room: Room): Furniture {
  const from = wallOf(f);
  const to = WALL_BY_ROTATION[nearestQuarter(f.rotation + 90)];
  return hang(f, to, (along(from, f) / wallLength(from, room)) * wallLength(to, room), room);
}

/** 방 크기 변경: 가운데 있던 것은 가운데, 모서리에 가까웠던 것은 그 모서리와의 거리를 유지 */
export function refitOnWall(f: Furniture, from: Room, to: Room): Furniture {
  const wall = wallOf(f);
  const [before, after] = [wallLength(wall, from), wallLength(wall, to)];
  const c = along(wall, f);
  const center = before === after ? c : Math.abs(before - c * 2) <= 10 ? after / 2 : c < before / 2 ? c : after - (before - c);
  const next = hang(f, wall, center, to);
  return next.x === f.x && next.y === f.y && next.w === f.w && next.d === f.d && next.h === f.h ? f : next;
}

/** 벽면에서 차지하는 자리. 액자와 같은 좌표라 문·창문·액자와 겹치는지 같은 식으로 검사함 */
export function wallSpot(f: Furniture, room: Room): WallFrame {
  const wall = wallOf(f);
  const { fw, fd } = footprintSize(f);
  const len = wall === 'N' || wall === 'S' ? fw : fd;
  return { id: f.id, wall, offset: along(wall, f) - len / 2, width: len, height: f.h, mountHeight: mountHeight(f, room), artStyle: 'abstract' };
}

/** 바닥 가구인데도 벽걸이 가전에 닿을 만큼 키가 큰지 (천장까지 오는 파티션·붙박이장) */
export const reachesUnit = (unit: Furniture, item: Furniture, room: Room) =>
  takesFloor(item.type) && item.h > mountHeight(unit, room) && footprintParts(item).some((r) => rectsOverlap(r, footprint(unit)));

/** 새로 달 자리: 문·창문·액자·키 큰 가구·다른 벽걸이 가전과 부딪치지 않는 벽의 가운데 쪽부터 */
export function findUnitSpot(f: Furniture, room: Room, openings: Opening[], furniture: Furniture[], frames: WallFrame[]): Place {
  const units = furniture.filter((o) => isWallMounted(o.type));
  let best: { spot: Furniture; cost: number } | null = null;
  for (const wall of ['N', 'W', 'E', 'S'] as Wall[]) {
    const L = wallLength(wall, room);
    const stops = Array.from({ length: Math.floor(L / GRID) + 1 }, (_, i) => i * GRID);
    for (const c of [L / 2, ...stops]) {
      const spot = hang(f, wall, c, room);
      const me = wallSpot(spot, room);
      const meets = (o: { wall: Wall; offset: number; width: number }, v0: number, v1: number) =>
        o.wall === wall && o.offset < me.offset + me.width && o.offset + o.width > me.offset && v0 < me.mountHeight + me.height && v1 > me.mountHeight;
      const hits =
        openings.filter((o) => (o.kind === 'door' ? meets(o, 0, o.height) : meets(o, o.sillHeight, o.sillHeight + o.height))).length +
        frames.filter((o) => meets(o, o.mountHeight, o.mountHeight + o.height)).length +
        furniture.filter((o) => reachesUnit(spot, o, room)).length +
        units.filter((o) => rectsOverlap(footprint(o), footprint(spot))).length * 3;
      const cost = hits * 10000 + Math.abs(c - L / 2);
      if (!best || cost < best.cost - 0.01) best = { spot, cost };
    }
    if (best && best.cost < 10000) break;
  }
  const { x, y, rotation } = (best as { spot: Furniture }).spot;
  return { x, y, rotation };
}
