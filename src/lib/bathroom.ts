import { FURNITURE_CATALOG, isBathroom } from '../data/furnitureCatalog';
import type { BathDoor, BathDoorAlign, Bathroom, Furniture, Opening, Point, Rect, Room, Rotation, Wall } from '../types/layout';
import { bathLayout, innerRect, type BathCell, type BathLayout, type BathSide } from './bathLayout';
import { clampSize, normalizeSize } from './furnitureSize';
import { clamp, footprint, type DoorSwing } from './geometry';
import { lockField } from './lock';
import { WALLS, wallLength } from './openings';
import { snapMove } from './planGuides';

/**
 * 방 안쪽 모서리에 두는 화장실 (순수 함수, 단위 cm).
 *  - 편집하는 동안에는 가구 목록에 든 type 'bathroom' 하나. 돌리면 가로·세로와 문이 난 벽면을 바꾸고 rotation 은 언제나 0 이라, 문의 방향은 늘 도면 방향 그대로다.
 *  - 방 벽에 딱 붙은 면은 벽을 따로 세우지 않고 안쪽에 타일만 덧댄다. 그래서 방 벽과 같은 평면에 겹치는 면이 없다.
 */

export const BATHROOM_ID = 'bathroom';
/** 방 안에 선 벽의 두께 · 방 벽에 덧댄 타일의 두께 (창턱과 몰딩을 덮음) */
export const BATH_WALL = 10;
export const BATH_LINING = 4;
/** 문 너비와 양쪽에 남기는 벽 · 문 높이 (그 위는 인방) */
export const BATH_DOOR_WIDTHS = [70, 80];
export const BATH_DOOR_MARGIN = 15;
export const BATH_DOOR_HEAD = 205;
/** 문 앞 방 쪽으로 비워 둘 깊이 */
export const BATH_FRONT = 60;

const ALIGNS: BathDoorAlign[] = ['left', 'center', 'right'];
/** 화장실 벽면의 이름 (도면 기준) */
export const BATH_SIDE_NAME: Record<Wall, string> = { S: '앞면', N: '뒷면', W: '왼쪽', E: '오른쪽' };
export const OPPOSITE: Record<Wall, Wall> = { N: 'S', S: 'N', E: 'W', W: 'E' };
/** 방 벽에 붙은 것으로 보는 거리: 1cm 씩 떼어 놓은 것은 떨어진 것으로 봄 */
const TOUCH = 0.5;

const NEW_DOOR: BathDoor = { side: 'S', align: 'center', width: 70 };
export const bathDoorOf = (f: Pick<Furniture, 'bath'>): BathDoor => f.bath ?? NEW_DOOR;

/** 저장본이나 편집에서 온 값을 쓸 수 있는 문으로. 기본값(안으로 열림·왼쪽 경첩)은 남기지 않음 */
export function sanitizeBathDoor(v: unknown): BathDoor {
  const { side, align, width, outward, hinge } = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return {
    side: WALLS.includes(side as Wall) ? (side as Wall) : NEW_DOOR.side,
    align: ALIGNS.includes(align as BathDoorAlign) ? (align as BathDoorAlign) : NEW_DOOR.align,
    width: typeof width === 'number' && width >= 75 ? 80 : 70,
    ...(outward === true && { outward }),
    ...(hinge === 'right' && { hinge }),
  };
}

export const sameBathDoor = (a?: BathDoor, b?: BathDoor) =>
  a === b || (!!a && !!b && a.side === b.side && a.align === b.align && a.width === b.width && a.outward === b.outward && a.hinge === b.hinge);

/** 새 화장실 (자리는 bathroomSpot 이 정함) */
export const newBathroom = (room: Room): Furniture => {
  const { w, d } = FURNITURE_CATALOG.bathroom;
  return normalizeSize({ id: BATHROOM_ID, type: 'bathroom', x: 0, y: 0, w, d, h: room.wallHeight, rotation: 0, bath: NEW_DOOR }, room);
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 저장본의 화장실 → 편집용. 없거나 쓸 수 없는 값이면 null */
export function sanitizeBathroom(v: unknown, room: Room): Furniture | null {
  if (typeof v !== 'object' || v === null) return null;
  const { x, y, w, d, door, locked } = v as Partial<Bathroom>;
  if (![x, y, w, d].every(isNum)) return null;
  return { id: BATHROOM_ID, type: 'bathroom', x: x as number, y: y as number, w: w as number, d: d as number, h: room.wallHeight, rotation: 0, bath: sanitizeBathDoor(door), ...lockField(locked) };
}

/** 편집용 → 저장본 */
export const packBathroom = (f: Furniture): Bathroom => ({ id: BATHROOM_ID, x: f.x, y: f.y, w: f.w, d: f.d, door: bathDoorOf(f), ...lockField(f.locked) });

export const bathroomOf = (furniture: readonly Furniture[]) => furniture.find((f) => isBathroom(f.type)) ?? null;

/** 방 벽에 딱 붙은 면들 */
export function flushSides(f: Furniture, room: Room): Record<Wall, boolean> {
  const r = footprint(f);
  return { N: r.y <= TOUCH, W: r.x <= TOUCH, S: r.y + r.h >= room.depth - TOUCH, E: r.x + r.w >= room.width - TOUCH };
}

/** 방에서 문을 바라보고 섰을 때의 도면 방향: 오른쪽 · 화장실 안쪽 */
const AXES: Record<Wall, { right: Point; into: Point }> = {
  S: { right: { x: 1, y: 0 }, into: { x: 0, y: -1 } },
  N: { right: { x: -1, y: 0 }, into: { x: 0, y: 1 } },
  E: { right: { x: 0, y: -1 }, into: { x: -1, y: 0 } },
  W: { right: { x: 0, y: 1 }, into: { x: 1, y: 0 } },
};
const AROUND: Record<Wall, Record<BathSide, Wall>> = {
  S: { left: 'W', right: 'E', back: 'N', front: 'S' },
  N: { left: 'E', right: 'W', back: 'S', front: 'N' },
  E: { left: 'S', right: 'N', back: 'W', front: 'E' },
  W: { left: 'N', right: 'S', back: 'E', front: 'W' },
};

/** 문이 난 벽을 기준으로 한 좌표 (u = 벽을 따라 왼쪽에서 오른쪽, v = 바깥면에서 안쪽으로) → 화장실 중심 기준의 도면 좌표 */
function frameOf(f: Pick<Furniture, 'w' | 'd'>, side: Wall) {
  const { right, into } = AXES[side];
  const [len, dep] = side === 'N' || side === 'S' ? [f.w, f.d] : [f.d, f.w];
  const at = (u: number, v: number): Point => ({ x: right.x * (u - len / 2) + into.x * (v - dep / 2) + 0, y: right.y * (u - len / 2) + into.y * (v - dep / 2) + 0 });
  const rect = (r: Rect): Rect => {
    const [a, b] = [at(r.x, r.y), at(r.x + r.w, r.y + r.h)];
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  };
  return { len, dep, at, rect };
}

/** 문이 벽을 따라 놓인 구간. low = 경첩이 from 쪽 (방에서 볼 때 왼쪽) */
export function bathDoorSpan(f: Pick<Furniture, 'w' | 'd' | 'bath'>) {
  const door = bathDoorOf(f);
  const { len } = frameOf(f, door.side);
  const margin = Math.min(BATH_DOOR_MARGIN, (len - door.width) / 2);
  // 도면의 왼쪽(위쪽) 끝이 방에서 문을 볼 때도 왼쪽인 벽면
  const same = door.side === 'S' || door.side === 'W';
  const k = door.align === 'center' ? 0.5 : (door.align === 'left') === same ? 0 : 1;
  const from = margin + (len - margin * 2 - door.width) * k;
  return { door, len, from, to: from + door.width, low: door.hinge !== 'right' };
}

/** 문을 옮길 자리가 있는 벽면인지 */
export const canShiftBathDoor = (f: Pick<Furniture, 'w' | 'd' | 'bath'>) => bathDoorSpan(f).len - bathDoorSpan(f).door.width > BATH_DOOR_MARGIN * 2 + 1;

const shift = (p: Point, f: Point): Point => ({ x: p.x + f.x, y: p.y + f.y });
const shiftRect = (r: Rect, f: Point): Rect => ({ ...r, x: r.x + f.x, y: r.y + f.y });

/** 방 쪽으로 열리는 문이 도는 부채꼴 (방 좌표). 안으로 열리면 null. 바깥 현관문과 같은 모양이라 같은 함수로 검사하고 그림 */
export function bathSwing(f: Furniture): DoorSwing | null {
  const { door, from, to, low } = bathDoorSpan(f);
  if (!door.outward) return null;
  const { at, rect } = frameOf(f, door.side);
  const radius = to - from;
  const [hinge, tip] = low ? [from, to] : [to, from];
  return { hinge: shift(at(hinge, 0), f), closedTip: shift(at(tip, 0), f), openTip: shift(at(hinge, -radius), f), radius, inward: true, box: shiftRect(rect({ x: from, y: -radius, w: radius, h: radius }), f) };
}

/** 문 바로 앞 방 쪽의 드나드는 자리 (방 좌표) */
export function bathFront(f: Furniture, depth = BATH_FRONT): Rect {
  const { door, from, to } = bathDoorSpan(f);
  return shiftRect(frameOf(f, door.side).rect({ x: from, y: -depth, w: to - from, h: depth }), f);
}

/** 벽에 등을 댄 욕실 기구 하나. 자리는 화장실 중심 기준, 방향은 도면 그대로 */
export interface PlacedFixture {
  wall: Wall;
  rect: Rect;
}

export interface BathPlan extends Pick<BathLayout, 'cramped' | 'bareMirror' | 'bareShower' | 'cost'> {
  flush: Record<Wall, boolean>;
  /** 면마다 벽 두께 */
  wall: Record<Wall, number>;
  /** 안쪽 바닥 */
  inner: Rect;
  toilet: PlacedFixture;
  basin: PlacedFixture;
  shower: PlacedFixture;
  /** 문 바로 앞 방 쪽의 드나드는 자리 (방 벽까지만) */
  front: Rect;
  door: {
    side: Wall;
    outward: boolean;
    /** 벽을 뚫은 자리 (벽 두께 그대로) */
    gap: Rect;
    /** 문짝이 달리는 면에서: 경첩 · 닫힌 끝 · 90° 열린 끝 */
    hinge: Point;
    closedTip: Point;
    openTip: Point;
    width: number;
  };
}

const plans = new WeakMap<Furniture, { room: Room; openings: Opening[]; plan: BathPlan }>();

/** 화장실의 벽·문·기구 자리 (화장실 중심 기준). 같은 화장실이면 다시 계산하지 않음 */
export function bathPlan(f: Furniture, room: Room, openings: Opening[]): BathPlan {
  const kept = plans.get(f);
  if (kept && kept.room === room && kept.openings === openings) return kept.plan;
  const { door, from, to, low } = bathDoorSpan(f);
  const { len, dep, at, rect } = frameOf(f, door.side);
  const flush = flushSides(f, room);
  const names = AROUND[door.side];
  const wall = Object.fromEntries(WALLS.map((w) => [w, flush[w] ? BATH_LINING : BATH_WALL])) as Record<Wall, number>;
  const thick = Object.fromEntries((Object.keys(names) as BathSide[]).map((s) => [s, wall[names[s]]])) as Record<BathSide, number>;
  const cell: BathCell = { len, dep, wall: thick, door: { from, to, low, outward: !!door.outward }, windows: windowsBehind(f, openings, flush, names) };
  const made = bathLayout(cell);
  const put = ({ side, rect: r }: BathLayout['toilet']): PlacedFixture => ({ wall: names[side], rect: rect(r) });
  const t = thick.front;
  const [hinge, tip] = low ? [from, to] : [to, from];
  const face = door.outward ? 0 : t;
  const ahead = clamp(sideRoom(f, door.side, room), 0, BATH_FRONT);
  const plan: BathPlan = {
    flush,
    wall,
    inner: rect(innerRect(cell)),
    toilet: put(made.toilet),
    basin: put(made.basin),
    shower: put(made.shower),
    cramped: made.cramped,
    bareMirror: made.bareMirror,
    bareShower: made.bareShower,
    cost: made.cost,
    front: rect({ x: from, y: -ahead, w: to - from, h: ahead }),
    door: { side: door.side, outward: !!door.outward, gap: rect({ x: from, y: 0, w: to - from, h: t }), hinge: at(hinge, face), closedTip: at(tip, face), openTip: at(hinge, door.outward ? -(to - from) : t + (to - from)), width: to - from },
  };
  plans.set(f, { room, openings, plan });
  return plan;
}

/** 방 벽에 붙은 면의 창문·문이 화장실 안에서 차지하는 구간 (문 좌표) */
function windowsBehind(f: Furniture, openings: Opening[], flush: Record<Wall, boolean>, names: Record<BathSide, Wall>): BathCell['windows'] {
  const r = footprint(f);
  return (Object.keys(names) as BathSide[]).flatMap((side) => {
    const wall = names[side];
    if (!flush[wall]) return [];
    const flat = wall === 'N' || wall === 'S';
    const [start, end] = flat ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
    // 문 좌표의 두 축이 도면 축과 같은 방향인지
    const { right, into } = AXES[names.front];
    const axis = side === 'left' || side === 'right' ? into : right;
    const forward = axis.x + axis.y > 0;
    return openings.flatMap((o) => {
      if (o.wall !== wall) return [];
      const [a, b] = [Math.max(o.offset, start) - start, Math.min(o.offset + o.width, end) - start];
      return b - a > 1 ? [{ side, from: forward ? a : end - start - b, to: forward ? b : end - start - a }] : [];
    });
  });
}

/** 문이 난 벽면을 고를 수 있는지: 방 벽에 붙은 면에는 낼 수 없음 */
export const openSides = (f: Furniture, room: Room): Wall[] => {
  const flush = flushSides(f, room);
  return WALLS.filter((w) => !flush[w]);
};

/** 벽면 앞에 방 쪽으로 남은 거리 */
function sideRoom(f: Furniture, side: Wall, room: Room): number {
  const r = footprint(f);
  return { N: r.y, W: r.x, S: room.depth - r.y - r.h, E: room.width - r.x - r.w }[side];
}

/** 방 가운데를 향한 벽면. 두 면이 모두 향하면 더 멀리 트인 쪽 */
export function centerSide(f: Furniture, room: Room): Wall {
  const [dx, dy] = [room.width / 2 - f.x, room.depth / 2 - f.y];
  const toward: Record<Wall, number> = { E: dx, W: -dx, S: dy, N: -dy };
  const open = openSides(f, room);
  return (open.length ? open : WALLS).reduce((a, b) => (toward[b] - toward[a] || sideRoom(f, b, room) - sideRoom(f, a, room)) > 0 ? b : a);
}

/** 문이 방 벽에 막히면 맞은편 벽면으로, 거기도 막히면 방 가운데를 향한 면으로 옮김. 옮길 필요가 없으면 받은 그대로 */
export function settleDoor(f: Furniture, room: Room): Furniture {
  const door = bathDoorOf(f);
  const flush = flushSides(f, room);
  if (!flush[door.side] || WALLS.every((w) => flush[w])) return f;
  const other = OPPOSITE[door.side];
  if (flush[other]) return { ...f, bath: { ...door, side: centerSide(f, room) } };
  // 맞은편에서 보면 좌우가 반대라, 경첩을 바꿔 적어야 도면에서 같은 쪽에 남음
  const { hinge, ...rest } = door;
  return { ...f, bath: { ...rest, side: other, ...(!hinge && { hinge: 'right' as const }) } };
}

/** 이만큼 가까워지면 방 벽에 달라붙음 */
const MAGNET = 30;

/** 끌어 옮긴 자리: 방 벽과 모서리에 자석처럼 붙고, 멀면 다른 가구처럼 눈금과 정렬선에 맞춤 */
export function snapBathroom(f: Furniture, cx: number, cy: number, room: Room, furniture: Furniture[]): Point {
  const free = snapMove(f, cx, cy, room, furniture);
  const axis = (at: number, size: number, max: number, otherwise: number) => {
    const [near, far] = [at - size / 2, max - at - size / 2];
    if (Math.min(near, far) > MAGNET) return otherwise;
    return near <= far ? size / 2 : max - size / 2;
  };
  return { x: axis(cx, f.w, room.width, free.x), y: axis(cy, f.d, room.depth, free.y) };
}

/** 시계 방향으로 90° 돌린 벽면 */
const TURN: Record<Wall, Wall> = { S: 'W', W: 'N', N: 'E', E: 'S' };

/** 시계 방향 90° 회전: 가로·세로와 문이 난 벽면을 바꾸고, 방 벽에 붙어 있던 면은 붙인 채로 둠 */
export function turnBathroom(f: Furniture, room: Room): Furniture {
  const door = bathDoorOf(f);
  const side = TURN[door.side];
  // 위·왼쪽을 '왼쪽'으로 부르므로, 문이 벽을 따라 놓인 순서가 뒤집히는 회전이 있음
  const flips = door.side === 'W' || door.side === 'E';
  const align = flips && door.align !== 'center' ? (door.align === 'left' ? 'right' : 'left') : door.align;
  const touch = flushSides(f, room);
  const [w, d] = [clampSize('bathroom', 'w', f.d, 0, room), clampSize('bathroom', 'd', f.w, 0, room)];
  const turned: Furniture = { ...f, w, d, rotation: 0 as Rotation, x: hold(f.x, w, room.width, touch.W, touch.E), y: hold(f.y, d, room.depth, touch.N, touch.S), bath: { ...door, side, align } };
  return settleDoor(turned, room);
}

/** 벽에 붙어 있던 쪽은 붙인 채로, 아니면 그 자리에서 방 안으로 */
const hold = (at: number, size: number, max: number, start: boolean, end: boolean) => (start ? size / 2 : end ? max - size / 2 : clamp(at, size / 2, Math.max(size / 2, max - size / 2)));

/** 방 크기가 바뀔 때: 방보다 크면 줄이고, 붙어 있던 벽에는 붙인 채로 둠 */
export function fitBathroom(f: Furniture, from: Room, to: Room): Furniture {
  const sized = normalizeSize(f, to);
  const touch = flushSides(f, from);
  const x = hold(sized.x, sized.w, to.width, touch.W, touch.E);
  const y = hold(sized.y, sized.d, to.depth, touch.N, touch.S);
  const placed = sized === f && x === f.x && y === f.y ? f : { ...sized, x, y };
  return settleDoor(placed, to);
}

/** 문 앞 방 쪽에 벽까지 남은 거리 */
export const bathDoorRoom = (f: Furniture, room: Room) => sideRoom(f, bathDoorOf(f).side, room);

/** 화장실이 벽을 따라 차지하는 구간과 벽 길이. 붙지 않은 벽이면 null */
export function alongWall(f: Furniture, wall: Wall, room: Room): { from: number; to: number; length: number } | null {
  if (!flushSides(f, room)[wall]) return null;
  const r = footprint(f);
  const [from, to] = wall === 'N' || wall === 'S' ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
  return { from, to, length: wallLength(wall, room) };
}
