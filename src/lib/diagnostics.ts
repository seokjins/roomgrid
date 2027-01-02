import { furnitureName, isBathroom, isBuilt, isMovableSeat, isPartition, isStructure, isTabletop, isWallMounted, takesFloor } from '../data/furnitureCatalog';
import type { Furniture, Opening, Rect, Room, WallFrame } from '../types/layout';
import { blocksWalkway } from './access';
import { BATH_FRONT, alongWall, bathDoorOf, bathDoorRoom, bathFront, bathroomOf } from './bathroom';
import { footprintParts, restHeight, surfaceUnder, topOf } from './footprints';
import { doorSwing, doorwayRect, footprint, partIn, rectIntersectsSwing, rectsOverlap, wallFrame } from './geometry';
import { innerSwings, swingHitsRoom } from './innerWalls';
import { OPENING_LABEL } from './openings';
import { frameOpeningOverlaps, framesOverlap } from './wallFrames';
import { beyond, inVeranda, overflows, roomItems } from './veranda';
import { reachesUnit, wallSpot } from './wallUnits';

/** 바깥으로 열리는 문 앞에 비워 둬야 하는 깊이 (cm) */
export const DOORWAY_DEPTH = 60;

export interface Conflict {
  id: string;
  type: 'overlap' | 'door' | 'passage' | 'frame';
  ids: string[];
  message: string;
}

const label = furnitureName;

/** 받침이 있으면 '이', 없으면 '가' */
const withSubject = (name: string) => `${name}${(name.charCodeAt(name.length - 1) - 0xac00) % 28 > 0 ? '이' : '가'}`;

/** 펼치거나 세워 두면 방을 가르는 것: 걸어 들어갈 자리가 끊기는지까지 검사 */
const splitsRoom = (f: Furniture) => f.type === 'dryingRack' || isPartition(f.type) || isBuilt(f.type);

/** 중문 앞에서 비어 있는지 보는 깊이와, 드나드는 데 필요한 폭 (cm) */
const DOOR_FRONT = 40;
const DOOR_CLEAR = 50;

/** 유리 중문 앞에 놓여 드나들 폭을 남기지 않는 가구들. 지나갈 수 있으면 빈 배열. 의자·스툴은 쉽게 옮기므로 뺌 */
function doorBlockers(door: Pick<Opening, 'wall' | 'offset' | 'width'>, room: Room, furniture: Furniture[]): Furniture[] {
  const { origin, dir, normal } = wallFrame(door.wall, room);
  const [start, end] = [door.offset, door.offset + door.width];
  const spans: { f: Furniture; a: number; b: number }[] = [];
  const [p, q] = [
    { x: origin.x + dir.x * start, y: origin.y + dir.y * start },
    { x: origin.x + dir.x * end + normal.x * DOOR_FRONT, y: origin.y + dir.y * end + normal.y * DOOR_FRONT },
  ];
  const front: Rect = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
  for (const f of furniture) {
    if (isMovableSeat(f.type) || surfaceUnder(f, furniture)) continue;
    for (const whole of footprintParts(f)) {
      // 비스듬한 가구는 문 앞에 들어온 모서리만큼만 막음
      const r = partIn(whole, front);
      if (!r) continue;
      const along = [r.x, r.x + r.w].map((x) => (x - origin.x) * dir.x).map((v, i) => v + ([r.y, r.y + r.h][i] - origin.y) * dir.y);
      const deep = [r.x, r.x + r.w].map((x, i) => (x - origin.x) * normal.x + ([r.y, r.y + r.h][i] - origin.y) * normal.y);
      const [a, b] = [Math.max(start, Math.min(...along)), Math.min(end, Math.max(...along))];
      if (a < b && Math.min(...deep) < DOOR_FRONT) spans.push({ f, a, b });
    }
  }
  spans.sort((p, q) => p.a - q.a);
  let at = start;
  for (const { a, b } of spans) {
    if (a - at >= DOOR_CLEAR) return [];
    at = Math.max(at, b);
  }
  return end - at >= DOOR_CLEAR ? [] : [...new Set(spans.map((s) => s.f))];
}

/** 화장실 문 앞의 드나드는 자리가 막혔다는 항목들의 id 첫머리 */
export const BATH_DOORWAY = 'passage:bathroom';
/** 화장실 문 앞에서 이만큼 안쪽까지 막히면 드나들 수 없고, 그 너머 BATH_FRONT 까지는 좁은 것으로 봄 (cm) */
const BATH_BLOCK = 50;

/** 안으로 열리는 화장실 문 앞의 드나드는 자리에 놓인 가구들. blocked = 몸이 지나갈 폭이 남지 않음 */
function bathDoorway(bath: Furniture, furniture: Furniture[], hosts: (string | undefined)[], parts: Rect[][]): { items: Furniture[]; blocked: boolean } {
  const front = bathFront(bath);
  const near = bathFront(bath, BATH_BLOCK);
  const flat = bathDoorOf(bath).side === 'N' || bathDoorOf(bath).side === 'S';
  const [start, end] = flat ? [near.x, near.x + near.w] : [near.y, near.y + near.h];
  const items: Furniture[] = [];
  const spans: { f: Furniture; a: number; b: number }[] = [];
  furniture.forEach((f, i) => {
    if (f.id === bath.id || hosts[i]) return;
    if (parts[i].some((r) => rectsOverlap(r, front))) items.push(f);
    for (const r of parts[i].flatMap((p) => (rectsOverlap(p, near) ? partIn(p, near) ?? [] : []))) spans.push({ f, a: Math.max(start, flat ? r.x : r.y), b: Math.min(end, flat ? r.x + r.w : r.y + r.h) });
  });
  spans.sort((p, q) => p.a - q.a);
  let [at, widest] = [start, 0];
  for (const { a, b } of spans) {
    widest = Math.max(widest, a - at);
    at = Math.max(at, b);
  }
  widest = Math.max(widest, end - at);
  const blocked = widest < DOOR_CLEAR;
  return { items: blocked ? [...new Set(spans.map((s) => s.f))] : items, blocked };
}

/**
 * 가구 겹침 + 문 스윙 반경 침범 + 빨래건조대·파티션·내부 벽의 통로 막음 + 액자와 문·창문 겹침 검사 (순수 함수).
 * 벽걸이 에어컨은 머리 위에 있어 바닥 겹침·문 열림·통로에서 빼고, 같은 높이에서 실제로 부딪치는 것만 따로 본다.
 * 러그는 바닥 장식이라 검사하지 않고, 상판 위에 올린 미니 화분과 책상 스탠드는 받치는 가구와의 겹침으로 보지 않는다.
 */
export function getConflicts(room: Room, openings: Opening[], all: Furniture[], frames: WallFrame[] = []): Conflict[] {
  const conflicts: Conflict[] = [];
  const furniture = all.filter((f) => takesFloor(f.type));
  const parts = furniture.map(footprintParts);
  const tables = furniture.map((f) => surfaceUnder(f, furniture));
  const hosts = tables.map((f) => f?.id);
  /** 상판 위의 스탠드는 같은 높이에 있는 것하고만 부딪침 (옆의 낮은 침대 위로 갓이 조금 넘어가거나, 책상에 넣어 둔 의자는 괜찮음) */
  const passesOver = (i: number, j: number) => {
    const lamp = furniture[i];
    const other = furniture[j];
    const table = tables[i];
    if (!table || !isTabletop(lamp.type)) return false;
    const rest = tables[j];
    const from = rest ? topOf(rest) : 0;
    return isMovableSeat(other.type) || from + other.h <= topOf(table) || from >= topOf(table) + lamp.h;
  };
  const touching = (i: number, j: number) => parts[i].some((a) => parts[j].some((b) => rectsOverlap(a, b)));

  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      if (hosts[i] === furniture[j].id || hosts[j] === furniture[i].id) continue;
      // 내부 벽끼리는 ㄱ·T 자로 맞물려 이어지는 것이 자연스러움
      if (isStructure(furniture[i].type) && isStructure(furniture[j].type)) continue;
      if (passesOver(i, j) || passesOver(j, i)) continue;
      if (touching(i, j)) {
        const a = furniture[i];
        const b = furniture[j];
        conflicts.push({
          id: `overlap:${a.id}:${b.id}`,
          type: 'overlap',
          ids: [a.id, b.id],
          message: `${label(a)} · ${label(b)} 겹침`,
        });
      }
    }
  }

  for (const op of openings) {
    if (op.kind !== 'door') continue;
    const swing = doorSwing(op, room);
    // 안여닫이: 문짝이 도는 부채꼴 / 밖여닫이: 부채꼴은 방 밖이므로 문 앞 드나드는 자리(60cm)만 검사
    const doorway = swing.inward ? null : doorwayRect(op, room, DOORWAY_DEPTH);
    furniture.forEach((f, i) => {
      if (hosts[i]) return;
      const hit = parts[i].some((r) => (doorway ? rectsOverlap(r, doorway) : rectIntersectsSwing(r, swing)));
      if (hit) {
        conflicts.push({
          id: `door:${op.id}:${f.id}`,
          type: 'door',
          ids: [f.id],
          message: doorway ? `${withSubject(label(f))} 문 앞 통로를 막음` : `${withSubject(label(f))} 문 스윙 반경 침범`,
        });
      }
    });
  }

  // 내부 벽의 여닫이 방문과 밖으로 열리는 화장실 문도 현관문과 똑같이
  for (const wall of furniture) {
    const swings = innerSwings(wall);
    if (!swings.length) continue;
    const bath = isBathroom(wall.type);
    furniture.forEach((f, i) => {
      if (f.id === wall.id || hosts[i] || inVeranda(f, room) || !parts[i].some((r) => swings.some((swing) => rectIntersectsSwing(r, swing)))) return;
      conflicts.push({ id: `door:${wall.id}:${f.id}`, type: 'door', ids: [f.id], message: `${withSubject(label(f))} ${bath ? '화장실 문 열림' : '방문 스윙'} 반경 침범` });
    });
    if (swingHitsRoom(swings, room)) conflicts.push({ id: `door:${wall.id}:room`, type: 'door', ids: [wall.id], message: `${bath ? '화장실 문이' : `${label(wall)}의 방문이`} 방 벽에 걸려 다 열리지 않음` });
  }

  // 안으로 열리는 화장실 문은 문 바로 앞의 드나드는 자리를 봄
  const bathroom = bathroomOf(furniture);
  if (bathroom && !bathDoorOf(bathroom).outward) {
    const { items, blocked } = bathDoorway(bathroom, furniture, hosts, parts);
    const gap = bathDoorRoom(bathroom, room);
    if (gap < BATH_FRONT) {
      conflicts.push({ id: `${BATH_DOORWAY}:room`, type: 'passage', ids: [bathroom.id], message: gap < BATH_BLOCK ? `화장실 문 앞이 방 벽에 막힘 (${Math.round(gap)}cm)` : `화장실 문 앞 출입 통로가 좁음 (${Math.round(gap)}cm)` });
    } else if (items.length) {
      const who = items.length > 1 ? '가구들이' : withSubject(label(items[0]));
      conflicts.push({ id: BATH_DOORWAY, type: 'passage', ids: items.map((f) => f.id), message: `${who} 화장실 문 앞 출입 통로를 ${blocked ? '막음' : '좁힘'}` });
    }
  }

  // 베란다보다 큰 가구
  const annex = beyond(openings);
  if (annex) {
    for (const f of furniture) {
      if (inVeranda(f, room) && overflows(f, room, { wall: annex.wall, depth: annex.veranda.depth })) {
        conflicts.push({ id: `overlap:${f.id}:veranda`, type: 'overlap', ids: [f.id], message: `${label(f)} · 베란다 벽 겹침` });
      }
    }
  }

  // 베란다에 둔 것은 방의 통로와 상관없음
  const indoor = roomItems(furniture, room);
  // 유리 중문 앞을 가구가 다 가려 베란다로 나갈 수 없을 때
  const blockers = annex ? doorBlockers(annex, room, indoor) : [];
  if (blockers.length) {
    conflicts.push({ id: 'passage:veranda', type: 'passage', ids: blockers.map((f) => f.id), message: `${blockers.length > 1 ? '가구들이' : withSubject(label(blockers[0]))} 베란다 중문 앞 통로를 막음` });
  }
  for (const f of indoor) {
    if (!splitsRoom(f) || conflicts.some((c) => c.type === 'door' && c.ids.includes(f.id))) continue;
    if (blocksWalkway(f, room, openings, indoor)) {
      conflicts.push({ id: `passage:${f.id}`, type: 'passage', ids: [f.id], message: `${withSubject(label(f))} 주 통로를 막음` });
    }
  }

  const units = all.filter((f) => isWallMounted(f.type));
  units.forEach((u, i) => {
    const spot = wallSpot(u, room);
    const clash = (id: string, ids: string[], what: string) => conflicts.push({ id: `overlap:${u.id}:${id}`, type: 'overlap', ids: [u.id, ...ids], message: `${label(u)} · ${what} 겹침` });
    for (const v of units.slice(i + 1)) if (rectsOverlap(footprint(u), footprint(v))) clash(v.id, [v.id], label(v));
    for (const f of furniture) if (reachesUnit(u, isTabletop(f.type) ? { ...f, h: f.h + restHeight(f, furniture) } : f, room)) clash(f.id, [f.id], label(f));
    for (const o of frameOpeningOverlaps(spot, openings)) clash(o.id, [], OPENING_LABEL[o.kind]);
    for (const f of frames) if (framesOverlap(spot, f)) clash(f.id, [f.id], '액자');
  });

  frames.forEach((f, i) => {
    for (const o of frameOpeningOverlaps(f, openings)) {
      conflicts.push({ id: `frame:${f.id}:${o.id}`, type: 'frame', ids: [f.id], message: `액자가 ${OPENING_LABEL[o.kind]}과 겹침` });
    }
    // 화장실이 붙은 자리의 액자는 타일 벽 뒤로 가려짐
    const covered = bathroom && alongWall(bathroom, f.wall, room);
    if (covered && f.offset < covered.to && f.offset + f.width > covered.from) {
      conflicts.push({ id: `frame:${f.id}:${bathroom.id}`, type: 'frame', ids: [f.id], message: '액자가 화장실에 가려짐' });
    }
    for (const g of frames.slice(i + 1)) {
      if (framesOverlap(f, g)) conflicts.push({ id: `frame:${f.id}:${g.id}`, type: 'frame', ids: [f.id, g.id], message: '액자끼리 겹침' });
    }
  });

  return conflicts;
}
