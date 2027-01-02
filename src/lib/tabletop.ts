import { isRoundType, isTabletop } from '../data/furnitureCatalog';
import type { Furniture, Opening, Point, Room, Veranda } from '../types/layout';
import { TABLES, footprintParts, isTable, overTop, tableUnder } from './footprints';
import { tvWidth, vanityMirror } from './furnitureSize';
import { clamp, footprint, footprintSize, isTilted, normalizeAngle, rectsOverlap, spin } from './geometry';
import { curtainOver } from './treatments';
import { inVeranda, seatOut } from './veranda';

/**
 * 가구 위에 올려 쓰는 소품(책상 스탠드)의 규칙 (순수 함수, 단위 cm).
 * 어느 가구 위에 있는지는 footprints 의 tableUnder 가 지금 자리에서 구한다.
 */

/** 방 좌표의 점을 가구의 회전 전 좌표(중심 원점)로 */
const toLocal = (p: Point, f: Furniture): Point => spin({ x: p.x - f.x, y: p.y - f.y }, (360 - f.rotation) % 360);
const fromLocal = (p: Point, f: Furniture): Point => {
  const q = spin(p, f.rotation);
  return { x: f.x + q.x, y: f.y + q.y };
};

/** 상판 위에서 가장 가까운 점. 되도록 소품이 상판 밖으로 튀어나오지 않게 */
export function nearestOn(table: Furniture, p: Point, item: Furniture): Point {
  if (isRoundType(table.type)) {
    const r = Math.max(0, (table.w - Math.max(item.w, item.d)) / 2);
    const d = Math.hypot(p.x - table.x, p.y - table.y);
    return d <= r ? p : { x: table.x + ((p.x - table.x) * r) / d, y: table.y + ((p.y - table.y) * r) / d };
  }
  // 비스듬한 상판은 상판을 똑바로 놓고 본 좌표에서 찾은 뒤 되돌림
  if (isTilted(table)) {
    const flat = { ...table, x: 0, y: 0, rotation: 0 };
    return fromLocal(nearestOn(flat, toLocal(p, table), { ...item, rotation: normalizeAngle(item.rotation - table.rotation) }), table);
  }
  const { fw, fd } = footprintSize(item);
  const fit = (v: number, start: number, len: number, mine: number) => (len <= mine ? start + len / 2 : clamp(v, start + mine / 2, start + len - mine / 2));
  const spots = footprintParts(table).map((r) => ({ x: fit(p.x, r.x, r.w, fw), y: fit(p.y, r.y, r.h, fd) }));
  return spots.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a));
}

/** 벽을 뚫고 나가지 않게만 밀어 넣음 (눈금에 다시 맞추지 않음) */
export function keepInside(item: Furniture, room: Room, veranda: Veranda | null): Furniture {
  const { fw, fd } = footprintSize(item);
  const at = !inVeranda(item, room)
    ? { x: clamp(item.x, fw / 2, Math.max(fw / 2, room.width - fw / 2)), y: clamp(item.y, fd / 2, Math.max(fd / 2, room.depth - fd / 2)) }
    : veranda
      ? seatOut(item, room, veranda)
      : item;
  return at.x === item.x && at.y === item.y ? item : { ...item, x: at.x, y: at.y };
}

/**
 * 받치던 가구가 옮겨지거나 돌거나 커지면 위의 소품도 같은 자리에 얹힌 채 따라감.
 * before = 움직이기 전(끄는 동안에는 잡은 순간)의 배치, after = 움직인 뒤. after 에서 빠진 소품은 before 의 순서대로 되돌려 넣는다.
 */
export function carryRiders(before: Furniture[], after: Furniture[], room: Room, veranda: Veranda | null): Furniture[] {
  const carried = new Map<string, Furniture>();
  const now = new Map(after.map((f) => [f.id, f]));
  for (const item of before) {
    const from = tableUnder(item, before);
    if (!from) continue;
    const cur = now.get(item.id) ?? item;
    const to = now.get(from.id);
    if (!to || (to.x === from.x && to.y === from.y && to.w === from.w && to.d === from.d && to.rotation === from.rotation)) {
      // 받침이 그대로면 스탠드도 잡기 전의 자리로
      carried.set(item.id, keepInside(!to || (cur.x === item.x && cur.y === item.y && cur.rotation === item.rotation) ? cur : { ...cur, x: item.x, y: item.y, rotation: item.rotation }, room, veranda));
      continue;
    }
    const local = toLocal(item, from);
    const at = fromLocal({ x: (local.x * to.w) / from.w, y: (local.y * to.d) / from.d }, to);
    const moved: Furniture = { ...cur, rotation: normalizeAngle(item.rotation + to.rotation - from.rotation), x: at.x, y: at.y };
    const shrunk = to.w < from.w || to.d < from.d;
    const seated = keepInside(shrunk || !overTop(to, moved) ? { ...moved, ...nearestOn(to, moved, moved) } : moved, room, veranda);
    carried.set(item.id, cur.x === seated.x && cur.y === seated.y && cur.rotation === seated.rotation ? cur : seated);
  }
  if (!carried.size) return after;
  const list = after.length < before.length ? before.flatMap((f) => carried.get(f.id) ?? now.get(f.id) ?? []) : after.map((f) => carried.get(f.id) ?? f);
  return list.length === before.length && list.every((f, i) => f === before[i]) ? before : list;
}

/** 상판 뒤쪽에 서 있어 소품이 뚫고 들어가면 안 되는 것 (화장대 거울 · 거실장 TV): 반폭과 뒤에서부터의 깊이 */
function standing(table: Furniture): { half: number; depth: number } | null {
  if (table.type === 'vanity') return { half: vanityMirror(table.w, table.h) / 2, depth: 6 };
  if (table.type === 'tvStand') return { half: tvWidth(table.w) / 2, depth: 9.5 };
  return null;
}

/** 3D 에서만: 거울이나 TV 와 겹치는 만큼 앞으로 비켜 세우는 거리 (방 좌표, cm) */
export function standOff(item: Furniture, table: Furniture): Point {
  const block = standing(table);
  if (!block) return { x: 0, y: 0 };
  const at = toLocal(item, table);
  const { fw, fd } = footprintSize({ ...item, rotation: normalizeAngle(item.rotation - table.rotation) });
  const short = -table.d / 2 + block.depth + fd / 2 - at.y;
  return Math.abs(at.x) - fw / 2 < block.half && short > 0 ? spin({ x: 0, y: short }, table.rotation) : { x: 0, y: 0 };
}

/** LED 관절 스탠드인지 (아니면 무드등형) */
export const isBarLamp = (f: Pick<Furniture, 'w' | 'd'>) => f.d > f.w * 1.3;

/** 새 스탠드를 올릴 자리: 고른 가구부터, 상판의 뒤쪽 구석 순으로 커튼과 다른 소품을 비켜서. 올릴 데가 없으면 null */
export function tabletopSpot(item: Furniture, room: Room, openings: Opening[], furniture: Furniture[], selectedId: string | null): Pick<Furniture, 'x' | 'y' | 'rotation'> | null {
  const rank = (f: Furniture) => (f.id === selectedId ? -1 : TABLES.indexOf(f.type));
  const tables = furniture.filter((f) => isTable(f.type) && (f.id === selectedId || !inVeranda(f, room))).sort((a, b) => rank(a) - rank(b));
  const onTop = furniture.filter((f) => isTabletop(f.type) || (f.type === 'plant' && f.plantStyle === 'mini')).map(footprint);
  for (const table of tables) {
    const [back, right, front, left] = curtainOver(table, room, openings).map((v) => v + 2);
    const [x0, x1] = [-table.w / 2 + left + item.w / 2, table.w / 2 - right - item.w / 2];
    const [y0, y1] = [-table.d / 2 + back + item.d / 2, table.d / 2 - front - item.d / 2];
    const across = x0 < x1 ? [x0, x1] : [0, 0];
    // ㄱ자 책상은 두 상판이 만나는 구석부터, 서랍장은 가운데부터
    if (table.type === 'cornerDesk') across.reverse();
    if (table.type === 'drawers') across.unshift(0);
    for (const y of y0 < y1 ? [y0, y1] : [0]) {
      for (const x of [...across, (x0 + x1) / 2]) {
        const made: Furniture = { ...item, ...fromLocal({ x, y }, table), rotation: table.rotation };
        const seat: Furniture = { ...made, ...nearestOn(table, made, made) };
        const off = standOff(seat, table);
        const spot = { x: Math.round((seat.x + off.x) * 10) / 10, y: Math.round((seat.y + off.y) * 10) / 10, rotation: seat.rotation };
        const placed = { ...item, ...spot };
        if (tableUnder(placed, furniture)?.id === table.id && !onTop.some((o) => rectsOverlap(o, footprint(placed)))) return spot;
      }
    }
  }
  return null;
}

/** 한 화면에서 실제로 둘레를 비추는 스탠드 불빛의 수. 늘 이만큼만 두어 셰이더를 다시 만들지 않고 휴대폰의 한도도 넘지 않음 */
export const LAMP_LIGHTS = 4;

/**
 * 둘레를 비출 스탠드: 첫 장스탠드 → 켜 둔 책상 스탠드(놓은 순서) → 나머지 장스탠드.
 * 뽑히지 못한 스탠드도 갓과 전구는 똑같이 빛난다.
 */
export function lampLights(furniture: readonly Furniture[]): Furniture[] {
  const [first, ...rest] = furniture.filter((f) => f.type === 'floorLamp');
  const desk = furniture.filter((f) => f.type === 'deskLamp' && f.isOn !== false);
  return [...(first ? [first] : []), ...desk, ...rest].slice(0, LAMP_LIGHTS);
}
