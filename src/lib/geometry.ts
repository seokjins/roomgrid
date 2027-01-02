import { isRoundType } from '../data/furnitureCatalog';
import type { DoorOpening, Furniture, Opening, Point, Rect, RightAngle, Room, Wall } from '../types/layout';

export const GRID = 10;
const EPS = 0.01;

export const snap = (v: number, step = GRID) => Math.round(v / step) * step;
export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** 각도를 0~359 의 정수로. 지난 저장본의 0·90·180·270 은 그대로 */
export const normalizeAngle = (deg: number) => ((Math.round(deg) % 360) + 360) % 360;

/** 가장 가까운 90° 단위 각도 */
export const nearestQuarter = (deg: number): RightAngle => ((((Math.round(deg / 90) % 4) + 4) % 4) * 90) as RightAngle;

/** 각도의 코사인·사인. 90° 단위는 오차 없이 0 과 ±1 */
export function unitOf(deg: number): { c: number; s: number } {
  const a = ((deg % 360) + 360) % 360;
  if (a % 90 === 0) return [{ c: 1, s: 0 }, { c: 0, s: 1 }, { c: -1, s: 0 }, { c: 0, s: -1 }][a / 90];
  return { c: Math.cos((a * Math.PI) / 180), s: Math.sin((a * Math.PI) / 180) };
}

/** 원점 둘레로 시계 방향(도면 기준, y 아래쪽) 회전. SVG 의 rotate(deg), 3D 의 rotation.y = -deg 와 같은 방향 */
export function spin({ x, y }: Point, deg: number): Point {
  const { c, s } = unitOf(deg);
  return { x: x * c - y * s, y: x * s + y * c };
}

type Foot = Pick<Furniture, 'w' | 'd' | 'rotation'> & { type?: Furniture['type'] };

/** 돌려도 차지하는 자리가 같은 둥근 가구와 둥근 러그 */
const isRoundFoot = (f: Foot) => !!f.type && (isRoundType(f.type) || (f.type === 'rug' && f.w === f.d));

/** 바닥 자리가 비스듬한지 (90° 단위가 아닌 각도로 돌아간 네모난 가구) */
export const isTilted = (f: Foot) => f.rotation % 90 !== 0 && !isRoundFoot(f);

/** 회전을 반영한 바닥 점유 크기. 비스듬한 가구는 네 꼭짓점을 감싸는 크기 */
export function footprintSize(f: Foot) {
  if (f.rotation % 90 !== 0) {
    if (isRoundFoot(f)) return { fw: f.w, fd: f.d };
    const { c, s } = unitOf(f.rotation);
    const [ac, as] = [Math.abs(c), Math.abs(s)];
    return { fw: f.w * ac + f.d * as, fd: f.w * as + f.d * ac };
  }
  return f.rotation % 180 === 0 ? { fw: f.w, fd: f.d } : { fw: f.d, fd: f.w };
}

/** 돌아간 채로 방(또는 베란다) 안에 다 들어가는 크기인지 */
export function fitsRoom(f: Foot, room: Room): boolean {
  const { fw, fd } = footprintSize(f);
  return fw <= room.width + EPS && fd <= room.depth + EPS;
}

/** 로컬 사각형(중심 원점)을 가구 위치·회전에 맞춰 방 좌표로. 비스듬하면 꼭짓점도 함께 */
export function placeRect(r: Rect, f: Pick<Furniture, 'x' | 'y' | 'rotation'>): Rect {
  if (f.rotation % 90 !== 0) {
    const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y]) => {
      const p = spin({ x, y }, f.rotation);
      return { x: f.x + p.x, y: f.y + p.y };
    });
    return { ...boundsOf(corners), corners };
  }
  const { x, y } = spin({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, f.rotation);
  const [w, h] = f.rotation % 180 === 0 ? [r.w, r.h] : [r.h, r.w];
  return { x: f.x + x - w / 2, y: f.y + y - h / 2, w, h };
}

/** 가구가 차지하는 바닥 사각형. 비스듬한 가구는 꼭짓점(corners)이 실제 자리 */
export function footprint(f: Furniture): Rect {
  if (isTilted(f)) return placeRect({ x: -f.w / 2, y: -f.d / 2, w: f.w, h: f.d }, f);
  const { fw, fd } = footprintSize(f);
  return { x: f.x - fw / 2, y: f.y - fd / 2, w: fw, h: fd };
}

/** 점들을 감싸는 사각형 */
function boundsOf(points: readonly Point[]): Rect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** 비스듬한 가구의 이름 뒤에 붙이는 각도. 90° 단위면 빈 문자열 */
export const tiltNote = (f: Foot) => (isTilted(f) ? ` · ${f.rotation}°` : '');

/** 사각형의 네 꼭짓점 (시계 방향) */
export const cornersOf = (r: Rect): readonly Point[] =>
  r.corners ?? [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];

/** 자리를 옮김. 꼭짓점이 있으면 함께 */
export function shiftBox<T extends Point>(p: T, dx: number, dy: number): T {
  const { corners } = p as { corners?: readonly Point[] };
  return { ...p, x: p.x + dx, y: p.y + dy, ...(corners && { corners: corners.map((c) => ({ x: c.x + dx, y: c.y + dy })) }) };
}

/** 사각형을 사방으로 by 만큼 넓힘 (비스듬한 것은 비스듬한 그대로) */
export function swell(r: Rect, by: number): Rect {
  if (!r.corners) return { x: r.x - by, y: r.y - by, w: r.w + by * 2, h: r.h + by * 2 };
  const c = r.corners;
  const unit = (a: Point, b: Point) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: ((b.x - a.x) / len) * by, y: ((b.y - a.y) / len) * by };
  };
  const [u, v] = [unit(c[0], c[1]), unit(c[0], c[3])];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j], k) => ({ x: c[k].x + u.x * i + v.x * j, y: c[k].y + u.y * i + v.y * j }));
  return { ...boundsOf(corners), corners };
}

/** 두 점을 잇는 폭 half × 2 의 띠. 양 끝은 inset 만큼 안쪽에서 시작 */
export function beam(from: Point, to: Point, half: number, inset = 0): Rect {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const [ux, uy] = [(to.x - from.x) / len, (to.y - from.y) / len];
  const [a, b] = [{ x: from.x + ux * inset, y: from.y + uy * inset }, { x: to.x - ux * inset, y: to.y - uy * inset }];
  const corners = ([[a, -1], [b, -1], [b, 1], [a, 1]] as const).map(([p, k]) => ({ x: p.x - uy * half * k, y: p.y + ux * half * k }));
  return { ...boundsOf(corners), corners };
}

/** 점이 사각형 안인지. pad 만큼은 벗어나도 안으로 봄 */
export function insideBox(p: Point, r: Rect, pad = 0): boolean {
  if (!r.corners) return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
  return r.corners.every((a, i, all) => {
    const b = all[(i + 1) % all.length];
    const [ux, uy] = [b.x - a.x, b.y - a.y];
    return ux * (p.y - a.y) - uy * (p.x - a.x) >= -pad * Math.hypot(ux, uy);
  });
}

/**
 * 원하는 중심점으로 가구를 배치: 모서리를 10cm 그리드에 스냅하고 방 안으로 제한.
 * (가구 치수가 10의 배수가 아니어도 벽·그리드에 딱 붙도록 중심이 아닌 모서리를 스냅)
 */
export function placeFurniture(
  f: Foot,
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
  const near = a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
  return near && (!(a.corners || b.corners) || !separated(a, b));
}

/**
 * 분리축 정리(SAT): 두 회전 사각형의 변에 수직인 네 방향 가운데 하나라도 그림자가 겹치지 않으면 떨어져 있음.
 * 모서리가 맞닿기만 한 것(EPS 이내)도 떨어진 것으로 봄
 */
function separated(a: Rect, b: Rect): boolean {
  const [p, q] = [cornersOf(a), cornersOf(b)];
  for (const box of [p, q]) {
    for (const i of [0, 1]) {
      const [ex, ey] = [box[i + 1].x - box[i].x, box[i + 1].y - box[i].y];
      const len = Math.hypot(ex, ey);
      if (len < EPS) continue;
      const along = (v: Point) => (v.x * -ey + v.y * ex) / len;
      const [s, t] = [p.map(along), q.map(along)];
      if (Math.max(...s) <= Math.min(...t) + EPS || Math.max(...t) <= Math.min(...s) + EPS) return true;
    }
  }
  return false;
}

/** 비스듬한 사각형 가운데 area 안에 든 부분의 꼭짓점들. 없으면 빈 배열 */
function clipped(r: Rect, area: Rect): Point[] {
  let points = [...cornersOf(r)];
  const cut = (depth: (p: Point) => number) => {
    points = points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length];
      const [a, b] = [depth(p), depth(q)];
      const cross = { x: p.x + ((q.x - p.x) * a) / (a - b), y: p.y + ((q.y - p.y) * a) / (a - b) };
      return [...(a >= 0 ? [p] : []), ...(a >= 0 !== b >= 0 ? [cross] : [])];
    });
  };
  cut((p) => p.x - area.x);
  cut((p) => area.x + area.w - p.x);
  cut((p) => p.y - area.y);
  cut((p) => area.y + area.h - p.y);
  return points.length > 2 ? points : [];
}

/** area 안에 든 부분을 감싸는 사각형. 비스듬하지 않은 것은 자르지 않고 그대로, 비스듬한데 area 에 들지 않으면 null */
export function partIn(r: Rect, area: Rect): Rect | null {
  if (!r.corners) return r;
  const points = clipped(r, area);
  return points.length ? boundsOf(points) : null;
}

/** 벽에서 reach 안에 든 부분: 벽까지의 거리와 벽을 따라 차지하는 구간. 벽에서 더 멀면 null */
export function besideWall(r: Rect, wall: Wall, room: Room, reach: number): { gap: number; from: number; to: number } | null {
  const gap = { N: r.y, S: room.depth - r.y - r.h, W: r.x, E: room.width - r.x - r.w }[wall];
  if (gap > reach) return null;
  const flat = wall === 'N' || wall === 'S';
  const out = 1000;
  const strip = {
    x: wall === 'E' ? room.width - reach : -out,
    y: wall === 'S' ? room.depth - reach : -out,
    w: flat ? room.width + out * 2 : reach + out,
    h: flat ? reach + out : room.depth + out * 2,
  };
  const p = partIn(r, strip) ?? r;
  return { gap, from: flat ? p.x : p.y, to: flat ? p.x + p.w : p.y + p.h };
}

/** 사각형을 지나는 선 위의 구간. axis 'x' 는 x = at 인 세로선(결과는 y 구간), 'y' 는 가로선. 만나지 않으면 null */
export function spanAt(r: Rect, axis: 'x' | 'y', at: number): [number, number] | null {
  const other = axis === 'x' ? 'y' : 'x';
  const hit: number[] = [];
  cornersOf(r).forEach((a, i, all) => {
    const b = all[(i + 1) % all.length];
    const [lo, hi] = [Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis])];
    if (at < lo - 1e-6 || at > hi + 1e-6) return;
    if (hi - lo < 1e-6) hit.push(a[other], b[other]);
    else hit.push(a[other] + ((b[other] - a[other]) * clamp(at - a[axis], Math.min(0, b[axis] - a[axis]), Math.max(0, b[axis] - a[axis]))) / (b[axis] - a[axis]));
  });
  return hit.length ? [Math.min(...hit), Math.max(...hit)] : null;
}

/** 선분 위에서 p 와 가장 가까운 점 */
function nearestOnSegment(p: Point, a: Point, b: Point): Point {
  const [ux, uy] = [b.x - a.x, b.y - a.y];
  const len = ux * ux + uy * uy;
  const t = len ? clamp(((p.x - a.x) * ux + (p.y - a.y) * uy) / len, 0, 1) : 0;
  return { x: a.x + ux * t, y: a.y + uy * t };
}

/**
 * 떨어져 있는 두 (회전) 사각형의 최단 거리와 그 양 끝점: 한쪽 꼭짓점에서 다른 쪽 변까지 가운데 가장 가까운 것.
 * 나란한 변끼리 마주 보면 마주 본 구간의 가운데. 겹치면 0
 */
export function nearestPair(a: Rect, b: Rect): { gap: number; from: Point; to: Point } {
  const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  if (rectsOverlap(a, b)) return { gap: 0, from: middle(a), to: middle(b) };
  const [p, q] = [cornersOf(a), cornersOf(b)];
  const pairs: { gap: number; from: Point; to: Point }[] = [];
  const edges = (c: readonly Point[]) => c.map((v, i) => [v, c[(i + 1) % c.length]] as const);
  for (const [s, t] of edges(q)) for (const from of p) pairs.push(toPair(from, nearestOnSegment(from, s, t)));
  for (const [s, t] of edges(p)) for (const to of q) pairs.push(toPair(nearestOnSegment(to, s, t), to));
  const gap = Math.min(...pairs.map((v) => v.gap));
  const ties = pairs.filter((v) => v.gap < gap + 0.01);
  const mid = (k: 'from' | 'to') => boundsOf(ties.map((v) => v[k]));
  return { gap, from: middle(mid('from')), to: middle(mid('to')) };
}
const toPair = (from: Point, to: Point) => ({ gap: Math.hypot(to.x - from.x, to.y - from.y), from, to });

/** 비스듬한 사각형 한가운데에 똑바로 앉힌, 가로:세로 = aspect 인 가장 큰 사각형 (글자 자리). 비스듬하지 않으면 그대로 */
export function uprightInside(r: Rect, aspect: number): Rect {
  const c = r.corners;
  if (!c) return r;
  const [w, h] = [Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y), Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y)];
  const [cos, sin] = [Math.abs(c[1].x - c[0].x) / (w || 1), Math.abs(c[1].y - c[0].y) / (w || 1)];
  const tall = Math.min(w / (aspect * cos + sin), h / (aspect * sin + cos));
  const mid = { x: (c[0].x + c[2].x) / 2, y: (c[0].y + c[2].y) / 2 };
  return { x: mid.x - (tall * aspect) / 2, y: mid.y - tall / 2, w: tall * aspect, h: tall };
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
  if (rect.corners) {
    if (!rectsOverlap(rect, swing.box)) return false;
    // 사분면 안에 든 조각에서 경첩에 가장 가까운 곳까지의 거리
    const part = clipped(rect, swing.box);
    if (!part.length) return false;
    const inside = insideBox(swing.hinge, rect, -EPS);
    const near = Math.min(...part.map((p, i) => toPair(swing.hinge, nearestOnSegment(swing.hinge, p, part[(i + 1) % part.length])).gap));
    return inside || near < swing.radius - EPS;
  }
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
