import { isBuilt, isWallMounted, takesFloor } from '../data/furnitureCatalog';
import type { Furniture, Opening, Point, Rect, Room, Veranda, VerandaDoorAlign, Wall, WindowOpening } from '../types/layout';
import { normalizeSize } from './furnitureSize';
import { clamp, footprint, footprintSize, isTilted, rectsOverlap, shiftBox, wallFrame } from './geometry';
import { lockField } from './lock';
import { EDGE_MARGIN, HEAD_MARGIN, WALLS, dressingOf, isHorizontalWall, sanitizeDressing, wallLength } from './openings';
import { mainWindow } from './sun';
import { clearWindow, coverOf } from './treatments';
import { isVerandaFloor } from './verandaFloors';

/**
 * 베란다: 외벽 하나의 바깥으로 이어 붙인 좁은 공간 (순수 함수, 단위 cm).
 *  - 저장하는 것은 붙은 벽과 깊이, 바닥재, 중문의 폭과 자리뿐이다. 그 벽의 창문은 저장본에 그대로 있고, 그릴 때만 베란다 바깥벽으로 옮겨 보인다.
 *    그래서 베란다를 지우면 벽과 창문이 저절로 원래 모습으로 돌아온다.
 *  - 방에서 보면 그 벽에는 유리 중문 하나가 난 것과 같다 → roomOpenings 가 바꿔 끼운 목록을 줌
 *  - 베란다 안의 가구는 도면 좌표가 방 바깥(0 보다 작거나 방 크기보다 큼)에 있고, 계산할 때는 베란다를 작은 방으로 본다.
 */

export const VERANDA_ID = 'veranda';
/** 깊이 (cm): 빠른 선택 · 조절 범위 */
export const VERANDA_DEPTHS = [100, 120, 150];
export const VERANDA_DEPTH = { min: 60, max: 250 };
const DEFAULT_DEPTH = 120;
/** 정수 cm 로 반올림하고 범위 안으로. 숫자가 아니면 기본 깊이 */
export const clampDepth = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), VERANDA_DEPTH.min, VERANDA_DEPTH.max) : DEFAULT_DEPTH);
/** 방과 베란다 사이 벽의 두께 (3D 벽 두께와 같음) */
export const VERANDA_GAP = 17;

/** 유리 중문의 최소 폭 · 높이 */
const DOOR_WIDTH = 180;
const DOOR_HEIGHT = 210;

/** 직접 정하는 중문 폭: 빠른 선택 · 최소 폭. 최대는 벽 길이 */
export const DOOR_WIDTHS = [120, 160, 200, 240];
export const MIN_DOOR_WIDTH = 80;
const DOOR_ALIGNS: VerandaDoorAlign[] = ['left', 'center', 'right'];

/** 벽 양 끝에서 띄우는 거리. 벽을 거의 채우면 남는 만큼만, 꽉 채우면 0 */
const doorEdge = (width: number, L: number) => Math.min(EDGE_MARGIN, (L - width) / 2);
/** 왼쪽·오른쪽으로 옮길 자리가 있는지 */
export const canSlideDoor = (width: number, L: number) => L - width > EDGE_MARGIN * 2;
const doorOffset = (align: VerandaDoorAlign, width: number, L: number) => (align === 'left' ? doorEdge(width, L) : align === 'right' ? L - width - doorEdge(width, L) : (L - width) / 2);
/** 넓은 중문은 세 짝, 한 짝이 1.2m 를 넘으면 네 짝 */
const doorPanes = (width: number) => (width < 150 ? 2 : width <= 360 ? 3 : 4);

/** 중문 폭을 벽 안으로 맞추고, 기본값과 같은 자리는 지움. 바뀐 것이 없으면 받은 그대로 */
export function fitDoor(v: Veranda, room: Room): Veranda {
  if (v.doorWidth === undefined) return v;
  const doorWidth = clamp(Math.round(v.doorWidth), MIN_DOOR_WIDTH, wallLength(v.wall, room));
  if (doorWidth === v.doorWidth && v.doorAlign !== 'center') return v;
  const { doorAlign, ...rest } = v;
  return { ...rest, doorWidth, ...(doorAlign && doorAlign !== 'center' && { doorAlign }) };
}

/** 사용자가 바꾸는 값이 모두 같은지 (바닥재 제외) */
export const sameVeranda = (a: Veranda, b: Veranda) => a.wall === b.wall && a.depth === b.depth && a.doorWidth === b.doorWidth && a.doorAlign === b.doorAlign && a.treatment === b.treatment && a.curtainColor === b.curtainColor && a.curtainState === b.curtainState;

/** 베란다를 붙일 수 있는 벽: 드나드는 문이 없는 벽 */
export const canAttach = (wall: Wall, openings: Opening[]) => !openings.some((o) => o.kind === 'door' && o.wall === wall);

/** 처음 붙일 벽: 가장 큰 창이 난 벽. 거기에 문이 있으면 다른 창이 난 벽, 창이 없으면 빈 벽 */
export function newVeranda(openings: Opening[]): Veranda | null {
  const open = WALLS.filter((w) => canAttach(w, openings));
  const wall = mainWindow(openings.filter((o) => open.includes(o.wall)))?.wall ?? (['S', 'E', 'W', 'N'] as Wall[]).find((w) => open.includes(w));
  return wall ? { id: VERANDA_ID, wall, depth: DEFAULT_DEPTH } : null;
}

/** 저장본의 베란다. 없거나 쓸 수 없는 값이면 null */
export function sanitizeVeranda(v: unknown, openings: Opening[], room: Room): Veranda | null {
  if (typeof v !== 'object' || v === null) return null;
  const { wall, depth, floorMaterial, doorWidth, doorAlign, locked } = v as Partial<Veranda>;
  if (!WALLS.includes(wall as Wall) || !canAttach(wall as Wall, openings)) return null;
  const made: Veranda = {
    id: VERANDA_ID,
    wall: wall as Wall,
    depth: clampDepth(depth),
    // 기본 바닥재(라이트 그레이 타일)는 저장하지 않음
    ...(isVerandaFloor(floorMaterial) && floorMaterial !== 'lightGray' && { floorMaterial }),
    ...(typeof doorWidth === 'number' && Number.isFinite(doorWidth) && { doorWidth }),
    ...(DOOR_ALIGNS.includes(doorAlign as VerandaDoorAlign) && { doorAlign }),
    ...sanitizeDressing(v as Partial<Veranda>),
    ...lockField(locked),
  };
  return fitDoor(made, room);
}

/** 창 없는 벽에 붙인 베란다의 바깥창 */
function plainWindow(wall: Wall, room: Room): WindowOpening {
  const L = wallLength(wall, room);
  const width = Math.min(260, L - 60);
  return { id: VERANDA_ID, kind: 'window', wall, offset: (L - width) / 2, width, sillHeight: 90, height: Math.min(130, room.wallHeight - HEAD_MARGIN - 90) };
}

/** 베란다 벽에 난 유리 중문: 정한 폭과 자리로, 정하지 않았으면 창문들을 모두 품는 폭으로. 바닥부터 */
function glassDoor(veranda: Veranda, room: Room, openings: Opening[]): WindowOpening {
  const { wall, depth, doorWidth, doorAlign } = veranda;
  const L = wallLength(wall, room);
  const own = openings.filter((o): o is WindowOpening => o.kind === 'window' && o.wall === wall);
  const outer = own.length ? own : [plainWindow(wall, room)];
  const from = Math.min(...outer.map((o) => o.offset));
  const to = Math.max(...outer.map((o) => o.offset + o.width));
  const width = doorWidth === undefined ? Math.min(Math.max(DOOR_WIDTH, own.length ? to - from : 0), L - EDGE_MARGIN * 2) : Math.min(doorWidth, L);
  const offset = doorWidth === undefined && !doorAlign ? clamp((from + to - width) / 2, EDGE_MARGIN, L - EDGE_MARGIN - width) : doorOffset(doorAlign ?? 'center', width, L);
  const height = Math.min(Math.max(DOOR_HEIGHT, ...outer.map((o) => o.sillHeight + o.height)), room.wallHeight - HEAD_MARGIN);
  return { id: VERANDA_ID, kind: 'window', wall, offset, width, sillHeight: 0, height, treatment: 'none', ...dressingOf(mainWindow(own) ?? veranda), veranda: { depth, outer, ...(doorWidth !== undefined && { panes: doorPanes(width) }) } };
}

interface Spaced {
  room: Room;
  openings: Opening[];
  veranda: Veranda | null;
}

/** 문·창문 배열마다 마지막으로 만든 목록. 베란다의 바닥재만 바뀌면 같은 목록을 그대로 돌려줘 3D 를 다시 만들지 않게 */
const cache = new WeakMap<Opening[], { room: Room; veranda: Veranda; made: Opening[] }>();

/** 방 안에서 본 문·창문. 베란다가 붙은 벽의 창문들은 유리 중문 하나로 바뀜. 베란다가 없으면 받은 배열 그대로 */
export function roomOpenings({ room, openings, veranda }: Spaced): Opening[] {
  if (!veranda) return openings;
  const kept = cache.get(openings);
  if (kept && kept.room === room && sameVeranda(kept.veranda, veranda)) return kept.made;
  const made = [...openings.filter((o) => o.wall !== veranda.wall), glassDoor(veranda, room, openings)];
  cache.set(openings, { room, veranda, made });
  return made;
}

/** 베란다를 작은 방 하나로 본 것. x·y 는 그 방의 왼쪽 위 모서리가 도면에서 놓인 자리 */
export interface Zone {
  room: Room;
  x: number;
  y: number;
}

export function verandaZone(room: Room, { wall, depth }: Pick<Veranda, 'wall' | 'depth'>): Zone {
  const size = isHorizontalWall(wall) ? { ...room, depth } : { ...room, width: depth };
  return {
    room: size,
    x: wall === 'E' ? room.width + VERANDA_GAP : wall === 'W' ? -VERANDA_GAP - depth : 0,
    y: wall === 'S' ? room.depth + VERANDA_GAP : wall === 'N' ? -VERANDA_GAP - depth : 0,
  };
}

/** 방에 유리 중문이 있으면 그 너머 베란다 */
export const beyond = (openings: Opening[]) => openings.find((o): o is WindowOpening & Required<Pick<WindowOpening, 'veranda'>> => o.kind === 'window' && o.veranda !== undefined) ?? null;

/** 방과 베란다를 모두 감싸는 도면 사각형 */
export function spaceRect(room: Room, veranda: Pick<Veranda, 'wall' | 'depth'> | null): Rect {
  if (!veranda) return { x: 0, y: 0, w: room.width, h: room.depth };
  const reach = VERANDA_GAP + veranda.depth;
  const flat = isHorizontalWall(veranda.wall);
  return {
    x: veranda.wall === 'W' ? -reach : 0,
    y: veranda.wall === 'N' ? -reach : 0,
    w: room.width + (flat ? 0 : reach),
    h: room.depth + (flat ? reach : 0),
  };
}

/** 베란다에 놓인 가구인지. 방 안의 가구는 중심이 언제나 방 안에 있음 */
export const inVeranda = (f: Point, room: Room) => f.x < 0 || f.y < 0 || f.x > room.width || f.y > room.depth;

/** 베란다에 둔 것을 뺀 방 안의 가구. 베란다에 둔 것이 없으면 받은 배열 그대로 */
export const roomItems = (furniture: Furniture[], room: Room): Furniture[] => (furniture.some((f) => inVeranda(f, room)) ? furniture.filter((f) => !inVeranda(f, room)) : furniture);

/** 도면 좌표 ↔ 베란다를 방으로 본 좌표 */
export const toZone = <T extends Point>(p: T, zone: Zone): T => shiftBox(p, -zone.x, -zone.y);
export const fromZone = <T extends Point>(p: T, zone: Zone): T => shiftBox(p, zone.x, zone.y);

/** 이 가구가 놓인 구역. 방 안에 있으면 null */
export const zoneOf = (f: Point, room: Room, veranda: Veranda | null): Zone | null => (veranda && inVeranda(f, room) ? verandaZone(room, veranda) : null);

/** 벽에 붙는 것과 내부 벽·화장실은 방에만 둠 */
export const canStandOut = (f: Pick<Furniture, 'type'>) => !isBuilt(f.type) && !isWallMounted(f.type);

const fits = (f: Pick<Furniture, 'w' | 'd' | 'rotation'>, room: Room) => {
  const { fw, fd } = footprintSize(f);
  return fw <= room.width && fd <= room.depth;
};

/**
 * 가구를 이 자리로 끌었을 때 놓일 구역. 방과 베란다는 유리 중문으로만 드나들고, 중문 양옆의 벽은 뚫지 못해 있던 쪽에 남음.
 * 손가락이 빨라 중문 구간을 건너뛰어도 지나온 길이 중문을 지났으면 드나든 것으로 봄. 들어가지 않는 크기면 방에 남음
 */
export function zoneAt(f: Furniture, x: number, y: number, room: Room, veranda: Veranda | null, door: Pick<Opening, 'offset' | 'width'> | null): Zone | null {
  if (!veranda || !canStandOut(f)) return null;
  const { origin, dir, normal } = wallFrame(veranda.wall, room);
  const outOf = (px: number, py: number) => -((px - origin.x) * normal.x + (py - origin.y) * normal.y);
  const alongOf = (px: number, py: number) => (px - origin.x) * dir.x + (py - origin.y) * dir.y;
  const line = VERANDA_GAP / 2;
  const [from, to] = [outOf(f.x, f.y), outOf(x, y)];
  let outside = to >= line;
  if (door && outside !== from >= line) {
    const [a, b] = [alongOf(f.x, f.y), alongOf(x, y)];
    const through = (at: number) => at >= door.offset && at <= door.offset + door.width;
    if (!through(b) && !through(a + ((b - a) * (line - from)) / (to - from))) outside = !outside;
  }
  if (!outside) return null;
  const zone = verandaZone(room, veranda);
  return fits(f, zone.room) ? zone : null;
}

/** 벽 이름 → 등을 그 벽에 붙였을 때의 각도 */
const BACK: Record<Wall, number> = { N: 0, E: 90, S: 180, W: 270 };
export const backTo = (wall: Wall) => BACK[wall] as Furniture['rotation'];

/** 베란다 안의 빈자리: near 에서 가장 가까운 곳. 없으면 null. taken = 베란다 좌표의 가구 */
export function zoneSpot(f: Furniture, zone: Zone, taken: Furniture[], near: Point): Point | null {
  if (!fits(f, zone.room)) return null;
  const { fw, fd } = footprintSize(f);
  const walls = taken.map(footprint);
  let best: { p: Point; away: number } | null = null;
  // 양 끝에 딱 붙는 자리까지 10cm 간격으로
  const steps = (max: number) => [...Array.from({ length: Math.floor(max / 10) + 1 }, (_, i) => i * 10), max];
  for (const left of steps(zone.room.width - fw)) {
    for (const top of steps(zone.room.depth - fd)) {
      const p = { x: left + fw / 2, y: top + fd / 2 };
      const away = Math.hypot(p.x - near.x, p.y - near.y);
      if (best && best.away <= away) continue;
      const mine = isTilted(f) ? footprint({ ...f, ...p }) : { x: left, y: top, w: fw, h: fd };
      if (walls.some((r) => rectsOverlap(mine, r))) continue;
      best = { p, away };
    }
  }
  return best && best.p;
}

/** 새 가구를 베란다의 한쪽 끝에, 등을 바깥벽에 붙여 놓음. 자리가 없으면 null (도면 좌표) */
export function verandaSpot(f: Furniture, room: Room, veranda: Veranda, furniture: Furniture[]): Pick<Furniture, 'x' | 'y' | 'rotation'> | null {
  if (!canStandOut(f)) return null;
  const zone = verandaZone(room, veranda);
  const taken = furniture.filter((o) => inVeranda(o, room)).map((o) => toZone(o, zone));
  const corner = { x: veranda.wall === 'E' ? zone.room.width : 0, y: veranda.wall === 'S' ? zone.room.depth : 0 };
  for (const turn of [0, 90]) {
    const rotation = ((backTo(veranda.wall) + turn) % 360) as Furniture['rotation'];
    const spot = zoneSpot({ ...f, rotation }, zone, taken, corner);
    if (spot) return { ...fromZone(spot, zone), rotation };
  }
  return null;
}

/**
 * 베란다 가구를 안쪽 경계 안으로 밀어 넣은 자리 (도면 좌표). 자리를 이미 지키고 있으면 그대로.
 * 베란다보다 깊은 가구는 바깥벽을 뚫지 않게 바깥벽에 붙임 → 방 쪽으로 넘친 만큼은 진단이 겹침으로 알림
 */
export function seatOut(f: Pick<Furniture, 'x' | 'y' | 'w' | 'd' | 'rotation'>, room: Room, veranda: Pick<Veranda, 'wall' | 'depth'>): Point {
  const zone = verandaZone(room, veranda);
  const { fw, fd } = footprintSize(f);
  const axis = (v: number, len: number, max: number, outerAtEnd: boolean) => (len <= max ? clamp(v, len / 2, max - len / 2) : outerAtEnd ? max - len / 2 : len / 2);
  return { x: axis(f.x - zone.x, fw, zone.room.width, veranda.wall === 'E') + zone.x, y: axis(f.y - zone.y, fd, zone.room.depth, veranda.wall === 'S') + zone.y };
}

/** 방 벽의 가운데보다 바깥에 중심이 있는지. 아니면 베란다보다 방을 더 차지하는 큰 가구 */
export const seatsOut = (p: Point, room: Room, wall: Wall) => {
  const { origin, normal } = wallFrame(wall, room);
  return -((p.x - origin.x) * normal.x + (p.y - origin.y) * normal.y) >= VERANDA_GAP / 2;
};

/** 베란다 바닥을 벗어난 가구인지 (깊이보다 큰 가구) */
export function overflows(f: Furniture, room: Room, veranda: Pick<Veranda, 'wall' | 'depth'>): boolean {
  const zone = verandaZone(room, veranda);
  const r = footprint(f);
  return r.x < zone.x - 0.5 || r.y < zone.y - 0.5 || r.x + r.w > zone.x + zone.room.width + 0.5 || r.y + r.h > zone.y + zone.room.depth + 0.5;
}

/**
 * 베란다의 깊이만 바뀔 때: 바깥벽에 붙여 둔 가구는 바깥벽을 따라가고, 나머지는 제자리에 두되 새 경계 안쪽으로 밀어 넣음.
 * 밀리다 다른 가구와 새로 겹치면 가까운 빈자리로. 빈자리도 없으면 밀린 자리에 두어 겹침 경고가 뜨게 함.
 * 중심이 방으로 넘어갈 만큼 큰 가구만 방에 들여놓음
 */
function resizeAround(furniture: Furniture[], room: Room, from: Veranda, to: Veranda, inside: (f: Furniture, near: Point, others: Furniture[]) => Point) {
  const { origin, normal } = wallFrame(from.wall, room);
  const seated = new Map<string, Furniture>();
  const leaving: Furniture[] = [];
  for (const f of furniture) {
    if (!inVeranda(f, room)) continue;
    const { fw, fd } = footprintSize(f);
    const half = (isHorizontalWall(from.wall) ? fd : fw) / 2;
    const out = -((f.x - origin.x) * normal.x + (f.y - origin.y) * normal.y) - VERANDA_GAP;
    const [near, far] = [out - half, from.depth - out - half];
    const shift = far <= 10 && (far < near || near < 0) ? to.depth - from.depth : 0;
    const moved = { ...f, x: f.x - normal.x * shift, y: f.y - normal.y * shift };
    const next = { ...moved, ...seatOut(moved, room, to) };
    // 러그는 겹침 경고가 없으므로 넘치면 방으로
    if (seatsOut(next, room, to.wall) && (takesFloor(f.type) || !overflows(next, room, to))) seated.set(f.id, next.x === f.x && next.y === f.y ? f : next);
    else leaving.push(f);
  }
  const zone = verandaZone(room, to);
  const before = new Map(furniture.map((f) => [f.id, f]));
  const hits = (a: Furniture, b: Furniture) => rectsOverlap(footprint(a), footprint(b));
  for (const [id, f] of seated) {
    if (!takesFloor(f.type)) continue;
    const others = [...seated.values()].filter((o) => o.id !== id && takesFloor(o.type));
    if (!others.some((o) => hits(f, o) && !hits(before.get(id)!, before.get(o.id)!))) continue;
    const spot = zoneSpot(f, zone, others.map((o) => toZone(o, zone)), toZone(f, zone));
    if (spot) seated.set(id, { ...f, ...fromZone(spot, zone) });
  }
  const indoors = furniture.filter((o) => !inVeranda(o, room));
  for (const f of leaving) {
    const sized = normalizeSize(f, room);
    const { fw, fd } = footprintSize(sized);
    const near = isHorizontalWall(from.wall) ? { x: f.x, y: origin.y + (normal.y * fd) / 2 } : { x: origin.x + (normal.x * fw) / 2, y: f.y };
    const next = { ...sized, ...inside(sized, near, indoors) };
    indoors.push(next);
    seated.set(f.id, next);
  }
  return { furniture: furniture.map((f) => seated.get(f.id) ?? f), moved: leaving.length };
}

/**
 * 베란다의 벽·깊이가 바뀌거나 베란다가 사라질 때 안에 있던 가구를 옮김.
 * 벽을 바꾸면 바깥벽을 등진 모습 그대로 돌려 따라가고, 자리가 모자라면 방 안쪽 경계에서 가장 가까운 빈자리로 들여놓는다.
 * inside = 방 안의 빈자리를 찾는 함수
 */
export function carryItems(
  furniture: Furniture[],
  room: Room,
  from: Veranda,
  to: Veranda | null,
  inside: (f: Furniture, near: Point, others: Furniture[]) => Point,
): { furniture: Furniture[]; moved: number } {
  if (!furniture.some((f) => inVeranda(f, room))) return { furniture, moved: 0 };
  if (to && to.wall === from.wall) return resizeAround(furniture, room, from, to, inside);
  const a = wallFrame(from.wall, room);
  const placed = new Map<string, Furniture>();
  let moved = 0;
  const zone = to && verandaZone(room, to);
  for (const f of furniture) {
    if (!inVeranda(f, room)) continue;
    const along = (f.x - a.origin.x) * a.dir.x + (f.y - a.origin.y) * a.dir.y;
    const out = -((f.x - a.origin.x) * a.normal.x + (f.y - a.origin.y) * a.normal.y) - VERANDA_GAP;
    if (to && zone) {
      const b = wallFrame(to.wall, room);
      const rotation = ((f.rotation + BACK[to.wall] - BACK[from.wall] + 360) % 360) as Furniture['rotation'];
      // 바깥벽 쪽에 붙어 있던 것은 깊이가 바뀌어도 바깥벽에 붙여 둠
      const reach = VERANDA_GAP + (out > from.depth / 2 ? to.depth - from.depth + out : out);
      const turned = { ...f, rotation, x: b.origin.x + b.dir.x * along - b.normal.x * reach, y: b.origin.y + b.dir.y * along - b.normal.y * reach };
      const spot = zoneSpot(turned, zone, [...placed.values()].filter((o) => inVeranda(o, room)).map((o) => toZone(o, zone)), toZone(turned, zone));
      if (spot) {
        placed.set(f.id, { ...turned, ...fromZone(spot, zone) });
        continue;
      }
    }
    const sized = normalizeSize(f, room);
    const { fw, fd } = footprintSize(sized);
    const near = isHorizontalWall(from.wall) ? { x: along, y: a.origin.y + (a.normal.y * fd) / 2 } : { x: a.origin.x + (a.normal.x * fw) / 2, y: along };
    const others = [...furniture.filter((o) => !inVeranda(o, room)), ...[...placed.values()].filter((o) => !inVeranda(o, room))];
    placed.set(f.id, { ...sized, ...inside(sized, near, others) });
    moved++;
  }
  return { furniture: furniture.map((f) => placed.get(f.id) ?? f), moved };
}

/** 베란다를 거쳐 들어오는 하늘빛의 비율: 바깥창 넓이와 유리 중문 넓이로 어림 */
export function verandaDim(o: Opening): number {
  if (o.kind !== 'window' || !o.veranda) return 1;
  const outside = o.veranda.outer.reduce((sum, w) => sum + w.width * w.height, 0);
  return clamp((0.9 * outside) / (o.width * o.height), 0.35, 0.8);
}

/** 햇살이 방 벽을 지나는 구멍. share = 창으로 든 햇살 가운데 방까지 들어오는 몫 · beam = 빛줄기의 진하기 (둘 다 없으면 1) */
export type SunWindow = WindowOpening & { share?: number; beam?: number };

/**
 * 지금 해의 방향에서 햇살이 방 벽을 지나는 구멍들 (커튼에 가린 부분 제외).
 * 베란다가 있으면 바깥창을 지난 햇살을 유리 중문이 있는 벽까지 밀어, 중문과 겹치는 부분만 남긴다.
 * 이렇게 하면 베란다가 없는 방의 창문과 똑같이 다룰 수 있음. dir = 해를 향하는 방향 (+x 오른쪽 벽, +y 위, +z 아래쪽 벽)
 */
export function sunWindows(openings: Opening[], dir: readonly [number, number, number]): SunWindow[] {
  return openings.flatMap((o): SunWindow[] => {
    if (o.kind !== 'window') return [];
    const door = clearWindow(o);
    const { sun, beam } = coverOf(o);
    if (!o.veranda) return [sun === 1 && beam === 1 ? door : { ...door, share: sun, beam }];
    const { normal, dir: side } = wallFrame(o.wall, { width: 0, depth: 0, wallHeight: 0 });
    const out = -(dir[0] * normal.x + dir[2] * normal.y);
    if (out <= 1e-3) return [];
    const k = (VERANDA_GAP + o.veranda.depth) / out;
    const slide = (dir[0] * side.x + dir[2] * side.y) * k;
    return o.veranda.outer.flatMap((w): SunWindow[] => {
      const offset = Math.max(door.offset, w.offset - slide);
      const width = Math.min(door.offset + door.width, w.offset + w.width - slide) - offset;
      const sillHeight = Math.max(door.sillHeight, w.sillHeight - dir[1] * k);
      const height = Math.min(door.sillHeight + door.height, w.sillHeight + w.height - dir[1] * k) - sillHeight;
      if (width < 2 || height < 2) return [];
      return [{ id: `${o.id}-${w.id}`, kind: 'window', wall: o.wall, offset, width, sillHeight, height, share: ((width * height) / (w.width * w.height)) * sun, beam }];
    });
  });
}
