import { isFloorDecor } from '../data/furnitureCatalog';
import { DOORWAY_DEPTH } from './diagnostics';
import { doorSwing, doorwayRect, footprint, rectIntersectsSwing, rectsOverlap } from './geometry';
import type { DoorOpening, Furniture, Opening, Rect, Room, Wall } from '../types/layout';

/**
 * 3D 장식(러그·화분·액자)의 자동 배치. 2D 평면에는 그리지 않는 순수 연출 요소라
 * 가구·문·창을 피해 빈 자리를 찾는다. (단위 cm, 2D 평면 좌표)
 */

const PLANT_HALF = 18;
const WALL_INSET = 22;

function inRoom(r: Rect, room: Room) {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= room.width && r.y + r.h <= room.depth;
}

/** 가구·문 스윙과 겹치지 않는 화분 자리 (창가 → 방 모서리 순으로 탐색) */
export function pickPlantSpot(room: Room, openings: Opening[], furniture: Furniture[]): { x: number; y: number } | null {
  const candidates: { x: number; y: number }[] = [];
  for (const o of openings) {
    if (o.kind !== 'window') continue;
    const along = [o.offset - 24, o.offset + o.width + 24];
    for (const a of along) {
      switch (o.wall) {
        case 'N':
          candidates.push({ x: a, y: WALL_INSET });
          break;
        case 'S':
          candidates.push({ x: a, y: room.depth - WALL_INSET });
          break;
        case 'W':
          candidates.push({ x: WALL_INSET, y: a });
          break;
        case 'E':
          candidates.push({ x: room.width - WALL_INSET, y: a });
          break;
      }
    }
  }
  candidates.push(
    { x: WALL_INSET, y: room.depth - WALL_INSET },
    { x: room.width - WALL_INSET, y: room.depth - WALL_INSET },
    { x: WALL_INSET, y: WALL_INSET },
    { x: room.width - WALL_INSET, y: WALL_INSET },
  );

  const rects = furniture.filter((f) => !isFloorDecor(f.type)).map((f) => {
    const r = footprint(f);
    return { x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 };
  });
  const doors = openings.filter((o): o is DoorOpening => o.kind === 'door');
  const swings = doors.map((d) => doorSwing(d, room));
  // 밖여닫이 문은 방 안 스윙이 없으므로 문 앞 통로를 비워 둠
  const doorways = doors.filter((d) => d.swing === 'outward').map((d) => doorwayRect(d, room, DOORWAY_DEPTH));

  for (const c of candidates) {
    const r = { x: c.x - PLANT_HALF, y: c.y - PLANT_HALF, w: PLANT_HALF * 2, h: PLANT_HALF * 2 };
    if (!inRoom(r, room)) continue;
    if (rects.some((f) => rectsOverlap(f, r))) continue;
    if (swings.some((s) => s.inward && rectIntersectsSwing(r, s))) continue;
    if (doorways.some((d) => rectsOverlap(d, r))) continue;
    return c;
  }
  return null;
}

/** 바닥이 그대로 보이게 자동 러그를 깔지 않는 침대류 */
const BEDS: readonly Furniture['type'][] = ['bed', 'mattress', 'sofabed'];

/** 책상 아래에 깔리는 러그 영역. 침대가 있는 방에는 깔지 않고, 다른 침대류 밑으로 들어가는 자리도 피함 */
export function pickRugRect(room: Room, furniture: Furniture[]): Rect | null {
  const host = furniture.find((f) => f.type === 'desk');
  if (!host || furniture.some((f) => f.type === 'bed')) return null;

  const t = (host.rotation * Math.PI) / 180;
  // 가구 로컬: u = 폭 방향(→ 평면 (cos, sin)), v = 머리/정면 방향(→ 평면 (sin, -cos))
  const right = { x: Math.cos(t), y: Math.sin(t) };
  const head = { x: Math.sin(t), y: -Math.cos(t) };
  const hw = host.w / 2;
  const hl = host.d / 2;
  const [u0, u1, v0, v1] = [-hw - 25, hw + 25, -hl - 55, hl + 5];

  const xs: number[] = [];
  const ys: number[] = [];
  for (const u of [u0, u1]) {
    for (const v of [v0, v1]) {
      xs.push(host.x + u * right.x + v * head.x);
      ys.push(host.y + u * right.y + v * head.y);
    }
  }
  const x0 = Math.max(3, Math.min(...xs));
  const y0 = Math.max(3, Math.min(...ys));
  const x1 = Math.min(room.width - 3, Math.max(...xs));
  const y1 = Math.min(room.depth - 3, Math.max(...ys));
  if (x1 - x0 < 60 || y1 - y0 < 60) return null;
  const rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  return furniture.some((f) => BEDS.includes(f.type) && rectsOverlap(footprint(f), rect)) ? null : rect;
}

export interface FrameSpot {
  wall: Wall;
  /** 벽 시작점 기준 거리 (cm, 개구부 offset 과 같은 기준) */
  offset: number;
  width: number;
  height: number;
  variant: number;
}

const WALL_PRIORITY: Record<Wall, number> = { N: 60, W: 30, E: 30, S: 0 };

/** 키 큰 가구·창·문을 피해 벽에 거는 액자 위치 (최대 3개) */
export function pickFrameSpots(room: Room, openings: Opening[], furniture: Furniture[]): FrameSpot[] {
  const walls: Wall[] = ['N', 'W', 'E', 'S'];
  const intervals: { wall: Wall; a: number; b: number; score: number }[] = [];

  for (const wall of walls) {
    const length = wall === 'N' || wall === 'S' ? room.width : room.depth;
    const blocked: [number, number][] = [];
    for (const o of openings) if (o.wall === wall) blocked.push([o.offset - 12, o.offset + o.width + 12]);
    for (const f of furniture) {
      if (f.h <= 110) continue;
      const r = footprint(f);
      const near =
        wall === 'N' ? r.y <= 15 : wall === 'S' ? r.y + r.h >= room.depth - 15 : wall === 'W' ? r.x <= 15 : r.x + r.w >= room.width - 15;
      if (!near) continue;
      blocked.push(wall === 'N' || wall === 'S' ? [r.x - 6, r.x + r.w + 6] : [r.y - 6, r.y + r.h + 6]);
    }
    blocked.sort((p, q) => p[0] - q[0]);
    let cursor = 20;
    for (const [s, e] of [...blocked, [length - 20, Infinity] as [number, number]]) {
      if (s - cursor >= 55) intervals.push({ wall, a: cursor, b: s, score: s - cursor + WALL_PRIORITY[wall] });
      cursor = Math.max(cursor, e);
    }
  }

  intervals.sort((p, q) => q.score - p.score);
  const spots: FrameSpot[] = [];
  const best = intervals[0];
  if (!best) return spots;
  const len = best.b - best.a;
  const mid = (best.a + best.b) / 2;
  if (len >= 125) {
    spots.push({ wall: best.wall, offset: mid - 30, width: 42, height: 56, variant: 0 });
    spots.push({ wall: best.wall, offset: mid + 30, width: 42, height: 56, variant: 1 });
  } else {
    spots.push({ wall: best.wall, offset: mid, width: Math.min(48, len - 10), height: 62, variant: 0 });
  }
  const second = intervals.find((i) => i.wall !== best.wall && i.wall !== 'S' && i.b - i.a >= 70);
  if (second) spots.push({ wall: second.wall, offset: (second.a + second.b) / 2, width: 46, height: 60, variant: 2 });
  return spots;
}
