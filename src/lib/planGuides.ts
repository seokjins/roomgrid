import type { Furniture, Point, Rect, Room } from '../types/layout';
import { isBathroom, isTabletop, takesFloor } from '../data/furnitureCatalog';
import { footprintParts, tableUnder } from './footprints';
import { clamp, cornersOf, footprint, footprintSize, GRID, snap, spanAt } from './geometry';

/**
 * 2D 평면 이동 보조 (순수 함수): 정렬 스냅 · 정렬 가이드선 · 이격 거리.
 * 좌표는 모두 cm, 가구는 회전을 반영한 바닥 점유 사각형으로 다룬다.
 */

const EPS = 0.05;
/** 다른 가구·벽 정렬선에 끌려가는 최대 거리 (10cm 그리드 반 칸) */
const ALIGN_SNAP = 5;
/** 화장실 바깥벽에는 이만큼 가까우면 눈금보다 먼저 딱 붙음 */
const WALL_SNAP = 8;

/** 상판 위에서 자리를 고르는 스탠드의 눈금 (cm) */
const FINE_GRID = 5;
const gridOf = (item: Furniture) => (isTabletop(item.type) ? FINE_GRID : GRID);

/** 맞춤·거리의 기준이 되는 다른 가구 (바닥에 깔린 러그와 머리 위의 벽걸이 에어컨은 제외, 상판 위의 스탠드는 스탠드끼리만) */
const neighbours = (item: Furniture, furniture: Furniture[]) => furniture.filter((f) => f.id !== item.id && takesFloor(f.type) && (isTabletop(item.type) || !tableUnder(f, furniture)));

type Axis = 'x' | 'y';
const startOf = (r: Rect, a: Axis) => (a === 'x' ? r.x : r.y);
const lenOf = (r: Rect, a: Axis) => (a === 'x' ? r.w : r.h);

/** 한 축의 시작 좌표 결정: 그리드(10cm, 스탠드는 5cm)와 정렬 후보(모서리·중심·벽) 중 가장 가까운 자리 */
function snapAxis(raw: number, len: number, roomLen: number, others: Rect[], axis: Axis, grid: number): number {
  const max = Math.max(0, roomLen - len);
  let best = clamp(snap(raw, grid), 0, max);
  let bestDist = Math.abs(best - raw);
  const consider = (v: number) => {
    const d = Math.abs(v - raw);
    if (v < -EPS || v > max + EPS || d > ALIGN_SNAP || d > bestDist) return;
    best = v;
    bestDist = d;
  };
  consider(0);
  consider(max);
  for (const o of others) {
    const s = startOf(o, axis);
    const l = lenOf(o, axis);
    for (const line of [s, s + l]) {
      consider(line);
      consider(line - len);
    }
    consider(s + l / 2 - len / 2);
  }
  return best;
}

/** 화장실 바깥벽 옆이면 그 벽에 딱 붙는 자리. 방 벽과 달리 넘어갈 수 있는 벽이라, 살짝 겹치게 끌어도 바깥으로 밀어냄 */
function besideWall(raw: Rect, wall: Rect, room: Room): { axis: Axis; at: number } | null {
  let best: { axis: Axis; at: number } | null = null;
  let bestDist = WALL_SNAP;
  for (const axis of ['x', 'y'] as Axis[]) {
    const cross: Axis = axis === 'x' ? 'y' : 'x';
    const shared = Math.min(startOf(raw, cross) + lenOf(raw, cross), startOf(wall, cross) + lenOf(wall, cross)) - Math.max(startOf(raw, cross), startOf(wall, cross));
    if (shared <= EPS) continue;
    const max = (axis === 'x' ? room.width : room.depth) - lenOf(raw, axis);
    for (const at of [startOf(wall, axis) - lenOf(raw, axis), startOf(wall, axis) + lenOf(wall, axis)]) {
      const d = Math.abs(at - startOf(raw, axis));
      if (at < -EPS || at > max + EPS || d > bestDist) continue;
      best = { axis, at };
      bestDist = d;
    }
  }
  return best;
}

/** 드래그 위치 보정: 벽·다른 가구 모서리·중심선에 맞추고, 없으면 10cm 그리드 */
export function snapMove(item: Furniture, cx: number, cy: number, room: Room, furniture: Furniture[]): Point {
  const { fw, fd } = footprintSize(item);
  const others = neighbours(item, furniture).map(footprint);
  const bath = furniture.find((f) => isBathroom(f.type) && f.id !== item.id);
  const beside = bath ? besideWall({ x: cx - fw / 2, y: cy - fd / 2, w: fw, h: fd }, footprint(bath), room) : null;
  return {
    x: (beside?.axis === 'x' ? beside.at : snapAxis(cx - fw / 2, fw, room.width, others, 'x', gridOf(item))) + fw / 2,
    y: (beside?.axis === 'y' ? beside.at : snapAxis(cy - fd / 2, fd, room.depth, others, 'y', gridOf(item))) + fd / 2,
  };
}

/** 방향키 이동: 기본은 다음 10cm 눈금으로, fine 이면 1cm 씩 */
export function nudgeMove(item: Furniture, dirX: number, dirY: number, fine: boolean, room: Room): Point {
  const r = footprint(item);
  const grid = gridOf(item);
  const step = (v: number, dir: number, max: number) => {
    if (!dir) return v;
    if (fine) return clamp(v + dir, 0, max);
    const next = dir > 0 ? (Math.floor(v / grid + EPS) + 1) * grid : (Math.ceil(v / grid - EPS) - 1) * grid;
    return clamp(next, 0, max);
  };
  return {
    x: step(r.x, dirX, Math.max(0, room.width - r.w)) + r.w / 2,
    y: step(r.y, dirY, Math.max(0, room.depth - r.h)) + r.h / 2,
  };
}

export interface GuideLine {
  /** 'x' = 세로선(x 좌표가 같음), 'y' = 가로선 */
  axis: Axis;
  pos: number;
  from: number;
  to: number;
}

/** 지금 위치에서 벽·다른 가구와 정확히 맞는 정렬선. 같은 선은 하나로 합치고 가장 가까운 상대까지만 그음 */
export function alignmentGuides(item: Furniture, room: Room, furniture: Furniture[]): GuideLine[] {
  const me = footprint(item);
  const others = neighbours(item, furniture).map(footprint);
  const guides: GuideLine[] = [];

  for (const axis of ['x', 'y'] as Axis[]) {
    const cross: Axis = axis === 'x' ? 'y' : 'x';
    const roomLen = axis === 'x' ? room.width : room.depth;
    const crossLen = axis === 'x' ? room.depth : room.width;
    const s = startOf(me, axis);
    const l = lenOf(me, axis);
    const c0 = startOf(me, cross);
    const c1 = c0 + lenOf(me, cross);

    const nearest = (matches: (o: Rect) => boolean) => {
      let hit: { from: number; to: number } | null = null;
      let hitGap = Infinity;
      for (const o of others) {
        if (!matches(o)) continue;
        const o0 = startOf(o, cross);
        const o1 = o0 + lenOf(o, cross);
        const gap = Math.max(o0 - c1, c0 - o1, 0);
        if (gap >= hitGap) continue;
        hitGap = gap;
        hit = { from: Math.min(c0, o0), to: Math.max(c1, o1) };
      }
      return hit;
    };

    let edges = 0;
    for (const pos of [s, s + l]) {
      if (Math.abs(pos) < EPS || Math.abs(pos - roomLen) < EPS) {
        guides.push({ axis, pos, from: 0, to: crossLen });
        continue;
      }
      const hit = nearest((o) => {
        const a = startOf(o, axis);
        return Math.abs(a - pos) < EPS || Math.abs(a + lenOf(o, axis) - pos) < EPS;
      });
      if (hit) {
        guides.push({ axis, pos, ...(hit as { from: number; to: number }) });
        edges++;
      }
    }
    // 양쪽 모서리가 이미 맞으면 중심선은 생략
    if (edges < 2) {
      const mid = s + l / 2;
      const hit = nearest((o) => Math.abs(startOf(o, axis) + lenOf(o, axis) / 2 - mid) < EPS);
      if (hit) guides.push({ axis, pos: mid, ...(hit as { from: number; to: number }) });
    }
  }
  return guides;
}

export interface Clearance {
  /** 치수선이 놓이는 방향: 'x' = 가로 */
  axis: Axis;
  from: number;
  to: number;
  /** 치수선의 반대 축 좌표 */
  cross: number;
  gap: number;
  /** 상대(벽·가구)가 있는 방향 */
  sign: 1 | -1;
  nearest: boolean;
}

/** 비스듬한 가구가 끼었을 때 한 방향의 빈 거리: 꼭짓점이 지나는 줄마다 재서 가장 짧은 곳 */
function slantedClearance(me: Rect, others: Rect[], axis: Axis, sign: 1 | -1, roomLen: number): Pick<Clearance, 'from' | 'to' | 'cross' | 'gap'> {
  const cross: Axis = axis === 'x' ? 'y' : 'x';
  const [c0, c1] = [startOf(me, cross), startOf(me, cross) + lenOf(me, cross)];
  const edgeAt = (c: number) => spanAt(me, cross, c)?.[sign < 0 ? 0 : 1];
  let best = { gap: Infinity, edge: 0, cross: 0 };
  const measure = (lines: number[], facing: (c: number) => number | undefined) => {
    const hits = lines.flatMap((c) => {
      const [edge, far] = [edgeAt(c), facing(c)];
      if (edge === undefined || far === undefined) return [];
      const gap = (far - edge) * sign;
      return gap < -EPS ? [] : [{ gap, edge, cross: c }];
    });
    if (!hits.length) return;
    const gap = Math.min(...hits.map((h) => h.gap));
    if (gap >= best.gap) return;
    // 나란한 면이면 마주 본 구간의 가운데에서
    const ties = hits.filter((h) => h.gap < gap + EPS);
    const mid = (Math.min(...ties.map((h) => h.cross)) + Math.max(...ties.map((h) => h.cross))) / 2;
    best = { gap, edge: edgeAt(mid) ?? ties[0].edge, cross: mid };
  };
  const mine = cornersOf(me).map((p) => p[cross]);
  measure(mine, () => (sign < 0 ? 0 : roomLen));
  for (const o of others) {
    const [o0, o1] = [Math.max(c0, startOf(o, cross)), Math.min(c1, startOf(o, cross) + lenOf(o, cross))];
    if (o1 - o0 <= EPS) continue;
    const lines = [o0, o1, ...mine, ...cornersOf(o).map((p) => p[cross])].filter((c) => c >= o0 && c <= o1);
    measure(lines, (c) => spanAt(o, cross, c)?.[sign < 0 ? 1 : 0]);
  }
  const { gap, edge } = best;
  return { gap: Number.isFinite(gap) ? gap : 0, cross: best.cross, from: Math.min(edge, edge + sign * gap), to: Math.max(edge, edge + sign * gap) };
}

/** 가구 네 면에서 가장 먼저 만나는 벽·가구까지의 빈 거리 (붙어 있는 면은 제외) */
export function clearances(item: Furniture, room: Room, furniture: Furniture[]): Clearance[] {
  const me = footprint(item);
  // 러그는 가구 밑에, 벽걸이 에어컨은 가구 위에 있으므로 벽까지의 거리만 잼
  const others = !takesFloor(item.type) ? [] : neighbours(item, furniture).flatMap(footprintParts);
  const list: Clearance[] = [];
  const slanted = !!me.corners || others.some((o) => o.corners);

  for (const axis of ['x', 'y'] as Axis[]) {
    const cross: Axis = axis === 'x' ? 'y' : 'x';
    const c0 = startOf(me, cross);
    const c1 = c0 + lenOf(me, cross);
    for (const sign of [-1, 1] as const) {
      if (slanted) {
        const hit = slantedClearance(me, others, axis, sign, axis === 'x' ? room.width : room.depth);
        if (hit.gap >= 0.5) list.push({ ...hit, axis, sign, nearest: false });
        continue;
      }
      const edge = sign < 0 ? startOf(me, axis) : startOf(me, axis) + lenOf(me, axis);
      let gap = sign < 0 ? edge : (axis === 'x' ? room.width : room.depth) - edge;
      let at = (c0 + c1) / 2;
      for (const o of others) {
        const o0 = Math.max(c0, startOf(o, cross));
        const o1 = Math.min(c1, startOf(o, cross) + lenOf(o, cross));
        if (o1 - o0 <= EPS) continue;
        const g = sign < 0 ? edge - (startOf(o, axis) + lenOf(o, axis)) : startOf(o, axis) - edge;
        if (g < -EPS || g >= gap) continue;
        gap = g;
        at = (o0 + o1) / 2;
      }
      if (gap < 0.5) continue;
      list.push({ axis, from: Math.min(edge, edge + sign * gap), to: Math.max(edge, edge + sign * gap), cross: at, gap, sign, nearest: false });
    }
  }
  if (list.length) list.reduce((a, b) => (b.gap < a.gap ? b : a)).nearest = true;
  return list;
}
