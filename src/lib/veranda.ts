import { isStructure, isWallMounted } from '../data/furnitureCatalog';
import type { Furniture, Opening, Point, Rect, Room, Veranda, VerandaDepth, Wall, WindowOpening } from '../types/layout';
import { normalizeSize } from './furnitureSize';
import { clamp, footprint, footprintSize, rectsOverlap, wallFrame } from './geometry';
import { EDGE_MARGIN, HEAD_MARGIN, WALLS, isHorizontalWall, treatmentOf, wallLength } from './openings';
import { mainWindow } from './sun';
import { clearWindow } from './treatments';
import { isVerandaFloor } from './verandaFloors';

/**
 * 베란다: 외벽 하나의 바깥으로 이어 붙인 좁은 공간 (순수 함수, 단위 cm).
 *  - 저장하는 것은 붙은 벽과 깊이뿐이다. 그 벽의 창문은 저장본에 그대로 있고, 그릴 때만 베란다 바깥벽으로 옮겨 보인다.
 *    그래서 베란다를 지우면 벽과 창문이 저절로 원래 모습으로 돌아온다.
 *  - 방에서 보면 그 벽에는 유리 중문 하나가 난 것과 같다 → roomOpenings 가 바꿔 끼운 목록을 줌
 *  - 베란다 안의 가구는 도면 좌표가 방 바깥(0 보다 작거나 방 크기보다 큼)에 있고, 계산할 때는 베란다를 작은 방으로 본다.
 */

export const VERANDA_ID = 'veranda';
export const VERANDA_DEPTHS: VerandaDepth[] = [100, 120, 150];
const DEFAULT_DEPTH: VerandaDepth = 120;
/** 방과 베란다 사이 벽의 두께 (3D 벽 두께와 같음) */
export const VERANDA_GAP = 17;

/** 유리 중문의 최소 폭 · 높이 */
const DOOR_WIDTH = 180;
const DOOR_HEIGHT = 210;

/** 베란다를 붙일 수 있는 벽: 드나드는 문이 없는 벽 */
export const canAttach = (wall: Wall, openings: Opening[]) => !openings.some((o) => o.kind === 'door' && o.wall === wall);

/** 처음 붙일 벽: 가장 큰 창이 난 벽. 거기에 문이 있으면 다른 창이 난 벽, 창이 없으면 빈 벽 */
export function newVeranda(openings: Opening[]): Veranda | null {
  const open = WALLS.filter((w) => canAttach(w, openings));
  const wall = mainWindow(openings.filter((o) => open.includes(o.wall)))?.wall ?? (['S', 'E', 'W', 'N'] as Wall[]).find((w) => open.includes(w));
  return wall ? { id: VERANDA_ID, wall, depth: DEFAULT_DEPTH } : null;
}

/** 저장본의 베란다. 없거나 쓸 수 없는 값이면 null */
export function sanitizeVeranda(v: unknown, openings: Opening[]): Veranda | null {
  if (typeof v !== 'object' || v === null) return null;
  const { wall, depth, floorMaterial } = v as Partial<Veranda>;
  if (!WALLS.includes(wall as Wall) || !canAttach(wall as Wall, openings)) return null;
  return {
    id: VERANDA_ID,
    wall: wall as Wall,
    depth: VERANDA_DEPTHS.includes(depth as VerandaDepth) ? (depth as VerandaDepth) : DEFAULT_DEPTH,
    // 기본 바닥재(라이트 그레이 타일)는 저장하지 않음
    ...(isVerandaFloor(floorMaterial) && floorMaterial !== 'lightGray' && { floorMaterial }),
  };
}

/** 창 없는 벽에 붙인 베란다의 바깥창 */
function plainWindow(wall: Wall, room: Room): WindowOpening {
  const L = wallLength(wall, room);
  const width = Math.min(260, L - 60);
  return { id: VERANDA_ID, kind: 'window', wall, offset: (L - width) / 2, width, sillHeight: 90, height: Math.min(130, room.wallHeight - HEAD_MARGIN - 90) };
}

/** 베란다 벽에 난 유리 중문: 창문들을 모두 품는 폭으로, 바닥부터 */
function glassDoor({ wall, depth }: Veranda, room: Room, openings: Opening[]): WindowOpening {
  const L = wallLength(wall, room);
  const own = openings.filter((o): o is WindowOpening => o.kind === 'window' && o.wall === wall);
  const outer = own.length ? own : [plainWindow(wall, room)];
  const from = Math.min(...outer.map((o) => o.offset));
  const to = Math.max(...outer.map((o) => o.offset + o.width));
  const width = Math.min(Math.max(DOOR_WIDTH, own.length ? to - from : 0), L - EDGE_MARGIN * 2);
  const offset = clamp((from + to - width) / 2, EDGE_MARGIN, L - EDGE_MARGIN - width);
  const height = Math.min(Math.max(DOOR_HEIGHT, ...outer.map((o) => o.sillHeight + o.height)), room.wallHeight - HEAD_MARGIN);
  const main = mainWindow(own);
  return { id: VERANDA_ID, kind: 'window', wall, offset, width, sillHeight: 0, height, treatment: main ? treatmentOf(main) : 'none', veranda: { depth, outer } };
}

interface Spaced {
  room: Room;
  openings: Opening[];
  veranda: Veranda | null;
}

/** 문·창문 배열마다 마지막으로 만든 목록. 베란다의 바닥재만 바뀌면 같은 목록을 그대로 돌려줘 3D 를 다시 만들지 않게 */
const cache = new WeakMap<Opening[], { room: Room; wall: Wall; depth: VerandaDepth; made: Opening[] }>();

/** 방 안에서 본 문·창문. 베란다가 붙은 벽의 창문들은 유리 중문 하나로 바뀜. 베란다가 없으면 받은 배열 그대로 */
export function roomOpenings({ room, openings, veranda }: Spaced): Opening[] {
  if (!veranda) return openings;
  const { wall, depth } = veranda;
  const kept = cache.get(openings);
  if (kept && kept.room === room && kept.wall === wall && kept.depth === depth) return kept.made;
  const made = [...openings.filter((o) => o.wall !== wall), glassDoor(veranda, room, openings)];
  cache.set(openings, { room, wall, depth, made });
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
export const toZone = <T extends Point>(p: T, zone: Zone): T => ({ ...p, x: p.x - zone.x, y: p.y - zone.y });
export const fromZone = <T extends Point>(p: T, zone: Zone): T => ({ ...p, x: p.x + zone.x, y: p.y + zone.y });

/** 이 가구가 놓인 구역. 방 안에 있으면 null */
export const zoneOf = (f: Point, room: Room, veranda: Veranda | null): Zone | null => (veranda && inVeranda(f, room) ? verandaZone(room, veranda) : null);

/** 벽에 붙는 것과 내부 벽은 방에만 둠 */
export const canStandOut = (f: Pick<Furniture, 'type'>) => !isStructure(f.type) && !isWallMounted(f.type);

const fits = (f: Pick<Furniture, 'w' | 'd' | 'rotation'>, room: Room) => {
  const { fw, fd } = footprintSize(f);
  return fw <= room.width && fd <= room.depth;
};

/** 가구를 이 자리로 끌었을 때 놓일 구역: 벽을 반 넘게 지나면 베란다. 들어가지 않는 크기면 방에 남음 */
export function zoneAt(f: Furniture, x: number, y: number, room: Room, veranda: Veranda | null): Zone | null {
  if (!veranda || !canStandOut(f)) return null;
  const { origin, normal } = wallFrame(veranda.wall, room);
  const out = -((x - origin.x) * normal.x + (y - origin.y) * normal.y);
  if (out < VERANDA_GAP / 2) return null;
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
      if (walls.some((r) => rectsOverlap({ x: left, y: top, w: fw, h: fd }, r))) continue;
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

/** 햇살이 방 벽을 지나는 구멍. share = 바깥창으로 든 햇살 가운데 방까지 들어오는 몫 */
export type SunWindow = WindowOpening & { share?: number };

/**
 * 지금 해의 방향에서 햇살이 방 벽을 지나는 구멍들 (커튼에 가린 부분 제외).
 * 베란다가 있으면 바깥창을 지난 햇살을 유리 중문이 있는 벽까지 밀어, 중문과 겹치는 부분만 남긴다.
 * 이렇게 하면 베란다가 없는 방의 창문과 똑같이 다룰 수 있음. dir = 해를 향하는 방향 (+x 오른쪽 벽, +y 위, +z 아래쪽 벽)
 */
export function sunWindows(openings: Opening[], dir: readonly [number, number, number]): SunWindow[] {
  return openings.flatMap((o): SunWindow[] => {
    if (o.kind !== 'window') return [];
    const door = clearWindow(o);
    if (!o.veranda) return [door];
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
      return [{ id: `${o.id}-${w.id}`, kind: 'window', wall: o.wall, offset, width, sillHeight, height, share: (width * height) / (w.width * w.height) }];
    });
  });
}
