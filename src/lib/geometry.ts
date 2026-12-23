import type { DoorOpening, Furniture, Opening, Point, Rect, Room } from '../types/layout';

export const GRID = 10;
const EPS = 0.01;

export const snap = (v: number, step = GRID) => Math.round(v / step) * step;
export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** 회전을 반영한 바닥 점유 크기 */
export function footprintSize(f: Pick<Furniture, 'w' | 'd' | 'rotation'>) {
  return f.rotation % 180 === 0 ? { fw: f.w, fd: f.d } : { fw: f.d, fd: f.w };
}

export function footprint(f: Furniture): Rect {
  const { fw, fd } = footprintSize(f);
  return { x: f.x - fw / 2, y: f.y - fd / 2, w: fw, h: fd };
}

/**
 * 원하는 중심점으로 가구를 배치: 모서리를 10cm 그리드에 스냅하고 방 안으로 제한.
 * (가구 치수가 10의 배수가 아니어도 벽·그리드에 딱 붙도록 중심이 아닌 모서리를 스냅)
 */
export function placeFurniture(
  f: Pick<Furniture, 'w' | 'd' | 'rotation'>,
  cx: number,
  cy: number,
  room: Room,
): Point {
  const { fw, fd } = footprintSize(f);
  const left = clamp(snap(cx - fw / 2), 0, Math.max(0, room.width - fw));
  const top = clamp(snap(cy - fd / 2), 0, Math.max(0, room.depth - fd));
  return { x: left + fw / 2, y: top + fd / 2 };
}

/** 경계가 맞닿는 것은 허용, 실제로 면적이 겹칠 때만 true */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
}

function rectIntersection(a: Rect, b: Rect): Rect | null {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 - x1 <= EPS || y2 - y1 <= EPS) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** 벽 기준 좌표계: 시작점, 벽 방향 단위벡터, 방 안쪽 법선 */
export function wallFrame(wall: Opening['wall'], room: Room) {
  switch (wall) {
    case 'N':
      return { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, normal: { x: 0, y: 1 } };
    case 'S':
      return { origin: { x: 0, y: room.depth }, dir: { x: 1, y: 0 }, normal: { x: 0, y: -1 } };
    case 'W':
      return { origin: { x: 0, y: 0 }, dir: { x: 0, y: 1 }, normal: { x: 1, y: 0 } };
    case 'E':
      return { origin: { x: room.width, y: 0 }, dir: { x: 0, y: 1 }, normal: { x: -1, y: 0 } };
  }
}

/** 개구부의 벽 위 선분 양 끝점 */
export function openingSegment(op: Opening, room: Room): { start: Point; end: Point } {
  const { origin, dir } = wallFrame(op.wall, room);
  const start = { x: origin.x + dir.x * op.offset, y: origin.y + dir.y * op.offset };
  const end = { x: start.x + dir.x * op.width, y: start.y + dir.y * op.width };
  return { start, end };
}

/**
 * 경첩이 벽 시작점(offset 쪽) 끝에 있는지.
 * 방 안에서 벽을 바라볼 때 위쪽(N)·오른쪽(E) 벽은 왼쪽이 시작점, 아래쪽(S)·왼쪽(W) 벽은 오른쪽이 시작점.
 */
export function hingeAtStart(door: Pick<DoorOpening, 'wall' | 'hinge'>): boolean {
  const startIsLeft = door.wall === 'N' || door.wall === 'E';
  return startIsLeft ? door.hinge === 'left' : door.hinge === 'right';
}

export interface DoorSwing {
  hinge: Point;
  closedTip: Point;
  openTip: Point;
  radius: number;
  /** 방 안쪽으로 열리는지 (바깥 여닫이는 부채꼴이 벽 바깥에 그려짐) */
  inward: boolean;
  /** 스윙 부채꼴을 감싸는 사분면 사각형 */
  box: Rect;
}

export function doorSwing(door: DoorOpening, room: Room): DoorSwing {
  const { normal: inner } = wallFrame(door.wall, room);
  const inward = door.swing !== 'outward';
  const normal = inward ? inner : { x: -inner.x, y: -inner.y };
  const { start, end } = openingSegment(door, room);
  const atStart = hingeAtStart(door);
  const hinge = atStart ? start : end;
  const closedTip = atStart ? end : start;
  const r = door.width;
  const openTip = { x: hinge.x + normal.x * r, y: hinge.y + normal.y * r };
  const far = { x: closedTip.x + normal.x * r, y: closedTip.y + normal.y * r };
  const xs = [hinge.x, closedTip.x, openTip.x, far.x];
  const ys = [hinge.y, closedTip.y, openTip.y, far.y];
  const box = {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  };
  return { hinge, closedTip, openTip, radius: r, inward, box };
}

/** 문 앞 통로 (방 안쪽으로 depth cm). 바깥 여닫이 문도 드나들 자리는 비워 둬야 함 */
export function doorwayRect(door: DoorOpening, room: Room, depth: number): Rect {
  const { normal } = wallFrame(door.wall, room);
  const { start, end } = openingSegment(door, room);
  const xs = [start.x, end.x, start.x + normal.x * depth, end.x + normal.x * depth];
  const ys = [start.y, end.y, start.y + normal.y * depth, end.y + normal.y * depth];
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** 사각형이 문 스윙 부채꼴(사분원)과 겹치는지 */
export function rectIntersectsSwing(rect: Rect, swing: DoorSwing): boolean {
  const clip = rectIntersection(rect, swing.box);
  if (!clip) return false;
  // 사분면으로 잘라낸 영역 중 경첩에 가장 가까운 점이 반지름 안이면 겹침
  const px = clamp(swing.hinge.x, clip.x, clip.x + clip.w);
  const py = clamp(swing.hinge.y, clip.y, clip.y + clip.h);
  return Math.hypot(px - swing.hinge.x, py - swing.hinge.y) < swing.radius - EPS;
}

/** SVG 경로: 경첩 → 열린 문 끝 → (호) → 닫힌 문 끝 */
export function doorSwingPath(swing: DoorSwing): string {
  const { hinge: h, openTip: o, closedTip: c, radius: r } = swing;
  const cross = (o.x - h.x) * (c.y - h.y) - (o.y - h.y) * (c.x - h.x);
  const sweep = cross > 0 ? 1 : 0;
  return `M ${h.x} ${h.y} L ${o.x} ${o.y} A ${r} ${r} 0 0 ${sweep} ${c.x} ${c.y} Z`;
}

/** SVG 경로: 열린 문 끝 → (90° 호) → 닫힌 문 끝 (부채꼴의 곡선 부분만) */
export const doorArcPath = (swing: DoorSwing): string =>
  doorSwingPath(swing).replace(/^M [^L]+ L /, 'M ').replace(/ Z$/, '');
