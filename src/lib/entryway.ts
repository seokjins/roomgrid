import type { DoorOpening, Entryway, EntrywayTile, Furniture, Opening, Point, Rect, Room, Wall } from '../types/layout';
import { isBuilt, isWallMounted } from '../data/furnitureCatalog';
import { footprint, rectsOverlap, wallFrame } from './geometry';
import { lockField } from './lock';
import { WALL_PLAN_LABEL, wallLength } from './openings';

/**
 * 현관 구역: 문 앞의 타일 바닥. 방바닥보다 한 단 낮음(단차).
 * 자리를 따로 저장하지 않고 문을 따라가므로, 문을 옮기거나 방 크기를 바꾸면 함께 움직인다.
 * 바닥 마감일 뿐이라 겹침·통로 진단에는 들어가지 않는다.
 */

export const ENTRYWAY_ID = 'entryway';
export const ENTRYWAY_WIDTHS = [100, 120, 150, 180];
export const ENTRYWAY_DEPTHS = [80, 100, 120, 150];
export const ENTRYWAY_STEPS = [0, 5, 10];
export const ENTRYWAY_TILES: { id: EntrywayTile; label: string; color: string; line: string }[] = [
  { id: 'gray', label: '그레이', color: '#b9bdc1', line: '#9aa1a8' },
  { id: 'white', label: '화이트', color: '#e9e8e4', line: '#c9c8c3' },
  { id: 'beige', label: '베이지', color: '#d8c9b2', line: '#b9a88e' },
  { id: 'charcoal', label: '차콜', color: '#5f6468', line: '#7c8186' },
];
export const entrywayTile = (id: EntrywayTile) => ENTRYWAY_TILES.find((t) => t.id === id) ?? ENTRYWAY_TILES[0];

const FIRST: Entryway = { id: ENTRYWAY_ID, width: 120, depth: 100, step: 5, tile: 'gray' };
/** 벽 모서리까지 이만큼 이하로 남으면 모서리까지 채움 (cm) */
const CORNER = 20;
/** 현관 앞에 남기는 방바닥 (cm) */
export const ENTRYWAY_LEAVE = 60;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isDoor = (o: Opening): o is DoorOpening => o.kind === 'door';

/** 처음 만들 현관: 고른 문이 있으면 그 문, 없으면 첫 번째 문 앞 */
export function newEntryway(openings: Opening[], selectedId: string | null): Entryway | null {
  const doors = openings.filter(isDoor);
  if (!doors.length) return null;
  const picked = doors.length > 1 ? doors.find((d) => d.id === selectedId) : undefined;
  return { ...FIRST, ...(picked && { door: picked.id }) };
}

const within = (v: unknown, lo: number, hi: number, otherwise: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(clamp(v, lo, hi)) : otherwise);

/** 저장본의 현관. 없거나 쓸 수 없는 값이면 null */
export function sanitizeEntryway(v: unknown): Entryway | null {
  if (typeof v !== 'object' || v === null) return null;
  const { door, width, depth, step, tile, locked } = v as Partial<Entryway>;
  return {
    id: ENTRYWAY_ID,
    ...(typeof door === 'string' && { door }),
    width: within(width, 80, 1000, FIRST.width),
    depth: within(depth, 60, 400, FIRST.depth),
    step: within(step, 0, 12, FIRST.step),
    tile: ENTRYWAY_TILES.some((t) => t.id === tile) ? (tile as EntrywayTile) : FIRST.tile,
    ...lockField(locked),
  };
}

/** 문이 여럿일 때 고르는 이름 */
export function doorNames(openings: Opening[]): { id: string; label: string }[] {
  const doors = openings.filter(isDoor);
  return doors.map((d) => {
    const same = doors.filter((o) => o.wall === d.wall);
    return { id: d.id, label: `${WALL_PLAN_LABEL[d.wall]}${same.length > 1 ? ` ${same.indexOf(d) + 1}` : ''}` };
  });
}

/** 방 안에 놓인 현관. 벽을 따라 from~to (cm, 도면 기준), 벽에서 depth 만큼 */
export interface EntrywayPlace {
  door: DoorOpening;
  wall: Wall;
  from: number;
  to: number;
  depth: number;
  step: number;
  tile: EntrywayTile;
  rect: Rect;
  /** 문이 난 벽의 길이 · 맞은편 벽까지의 거리 */
  room: { length: number; across: number };
}

export function entrywayPlace(entryway: Entryway | null, room: Room, openings: Opening[]): EntrywayPlace | null {
  if (!entryway) return null;
  const doors = openings.filter(isDoor);
  const door = doors.find((d) => d.id === entryway.door) ?? doors[0];
  if (!door) return null;
  const L = wallLength(door.wall, room);
  const across = door.wall === 'N' || door.wall === 'S' ? room.depth : room.width;
  const width = Math.min(Math.max(entryway.width, door.width), L);
  const depth = clamp(entryway.depth, 40, Math.max(40, across - ENTRYWAY_LEAVE));
  let from = clamp(door.offset + door.width / 2 - width / 2, 0, L - width);
  // 문이 모서리에 가까우면 옆벽에 붙임 (문을 벗어나지 않을 때만)
  if (from > 0 && from <= CORNER && width >= door.offset + door.width) from = 0;
  else if (L - from - width > 0 && L - from - width <= CORNER && L - width <= door.offset) from = L - width;
  const { origin, dir, normal } = wallFrame(door.wall, room);
  const a = { x: origin.x + dir.x * from, y: origin.y + dir.y * from };
  const b = { x: a.x + dir.x * width + normal.x * depth, y: a.y + dir.y * width + normal.y * depth };
  const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  return { door, wall: door.wall, from, to: from + width, depth, step: entryway.step, tile: entryway.tile, rect, room: { length: L, across } };
}

/** 벽을 따라 a, 벽에서 방 안쪽으로 t 인 점 (cm, 도면) */
export function placeAt(wall: Wall, room: Room) {
  const { origin, dir, normal } = wallFrame(wall, room);
  return (a: number, t: number): Point => ({ x: origin.x + dir.x * a + normal.x * t, y: origin.y + dir.y * a + normal.y * t });
}

/** 이 가구가 내려앉는 깊이 (cm). 현관 안에 온전히 들어온 가구만 낮은 바닥에 놓이고, 걸친 가구는 방바닥에 얹힘 */
export function entrywayDrop(f: Furniture, place: EntrywayPlace | null): number {
  if (!place?.step || isWallMounted(f.type) || isBuilt(f.type)) return 0;
  const r = footprint(f);
  const e = place.rect;
  const slack = 1;
  return r.x >= e.x - slack && r.y >= e.y - slack && r.x + r.w <= e.x + e.w + slack && r.y + r.h <= e.y + e.h + slack ? place.step : 0;
}

/** 내부 벽이나 화장실이 현관에 걸치면 낮은 바닥까지 내려오는 깊이 (cm) */
export const entrywaySkirt = (f: Furniture, place: EntrywayPlace | null): number => (place?.step && rectsOverlap(footprint(f), place.rect) ? place.step : 0);
