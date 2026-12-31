import type { Rect } from '../types/layout';
import { rectIntersectsSwing, rectsOverlap, type DoorSwing } from './geometry';

/**
 * 화장실 안의 변기·세면대·샤워 자리 (순수 함수, 단위 cm).
 * 방에서 문을 바라보고 선 좌표를 씀: x = 문 벽을 따라 왼쪽에서 오른쪽, y = 문에서 화장실 안쪽으로. 원점은 바깥면의 왼쪽 모서리.
 * 문이 도는 자리와 문 안쪽의 드나드는 자리를 비우면서, 변기·세면대를 되도록 한 벽에 나란히, 샤워는 문에서 먼 모서리에 둔다.
 */

/** 문에서 바라본 벽 */
export type BathSide = 'left' | 'right' | 'back' | 'front';

export interface BathCell {
  /** 바깥 치수: 문이 난 벽의 길이 · 안쪽으로 깊이 */
  len: number;
  dep: number;
  /** 벽 두께 */
  wall: Record<BathSide, number>;
  /** 문 자리. low = 경첩이 from 쪽 */
  door: { from: number; to: number; low: boolean; outward: boolean };
  /** 방 창문이 난 자리: 거울과 샤워 수전을 걸 수 없음 */
  windows: { side: BathSide; from: number; to: number }[];
}

export interface BathFixture {
  /** 등을 댄 벽 */
  side: BathSide;
  rect: Rect;
}

export interface BathLayout {
  toilet: BathFixture;
  basin: BathFixture;
  /** 샤워 자리. side = 수전이 달린 벽 */
  shower: BathFixture;
  /** 안으로 열리는 문이 변기나 세면대에 걸리는 좁은 화장실인지 */
  cramped: boolean;
  /** 거울·샤워 수전을 걸 벽이 창문이라 걸지 못하는지 */
  bareMirror: boolean;
  bareShower: boolean;
  /** 낮을수록 넉넉한 배치 (문 자리를 처음 정할 때 씀) */
  cost: number;
}

/** 넉넉한 것부터: 변기 · 세면대의 폭×깊이, 문 안쪽에 비워 둘 깊이, 앞에 비워 둘 깊이, 고르기를 미루는 정도 */
const LEVELS = [
  { toilet: [39, 67], basin: [50, 43], strip: 45, front: 45, late: 0 },
  { toilet: [38, 63], basin: [42, 36], strip: 40, front: 34, late: 26 },
  { toilet: [36, 58], basin: [36, 28], strip: 30, front: 24, late: 60 },
] as const;
const ZONES = [90, 80, 70, 60];
const SIDES: BathSide[] = ['left', 'right', 'back', 'front'];
/** 자리를 훑는 간격 */
const STEP = 6;
/** 벽마다 따져 볼 자리 수 */
const KEEP = 34;

const area = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

interface Spot extends BathFixture {
  /** 벽을 따라 시작하는 자리와 폭 */
  at: number;
  width: number;
  front: Rect;
  cost: number;
  hit: boolean;
}

/** 안쪽 바닥 */
export const innerRect = ({ len, dep, wall }: Pick<BathCell, 'len' | 'dep' | 'wall'>): Rect => ({ x: wall.left, y: wall.front, w: len - wall.left - wall.right, h: dep - wall.front - wall.back });

/** 안여닫이가 도는 부채꼴 (문 좌표) */
const swingOf = ({ door, wall }: BathCell): DoorSwing | null => {
  if (door.outward) return null;
  const [hinge, tip] = door.low ? [door.from, door.to] : [door.to, door.from];
  const radius = door.to - door.from;
  const y = wall.front;
  return { hinge: { x: hinge, y }, closedTip: { x: tip, y }, openTip: { x: hinge, y: y + radius }, radius, inward: true, box: { x: door.from, y, w: radius, h: radius } };
};

/** 샤워 자리의 크기. 옆에 남는 폭이 사람이 설 수 없을 만큼 좁으면 벽 끝까지 샤워 자리로 (두 방향 모두 좁으면 한쪽만) */
function zoneSizes(size: number, inner: Rect): [number, number][] {
  const [w, h] = [inner.w - size < 38, inner.h - size < 38];
  if (w && h) return [[inner.w, Math.min(size, inner.h)], [Math.min(size, inner.w), inner.h]];
  return [[w ? inner.w : size, h ? inner.h : size]];
}

function solve(cell: BathCell): BathLayout {
  const { door, windows } = cell;
  const inner = innerRect(cell);
  const swing = swingOf(cell);
  const doorAt = { x: (door.from + door.to) / 2, y: inner.y };
  const far = Math.hypot(inner.w, inner.h);

  /** 벽에 등을 대고 놓은 자리와 그 앞 */
  const place = (side: BathSide, at: number, width: number, depth: number, front: number): { rect: Rect; front: Rect } => {
    if (side === 'back' || side === 'front') {
      const y = side === 'back' ? inner.y + inner.h - depth : inner.y;
      return { rect: { x: at, y, w: width, h: depth }, front: { x: at, y: side === 'back' ? y - front : y + depth, w: width, h: front } };
    }
    const x = side === 'right' ? inner.x + inner.w - depth : inner.x;
    return { rect: { x, y: at, w: depth, h: width }, front: { x: side === 'right' ? x - front : x + depth, y: at, w: front, h: width } };
  };
  const inside = (r: Rect) => r.x >= inner.x - 0.01 && r.y >= inner.y - 0.01 && r.x + r.w <= inner.x + inner.w + 0.01 && r.y + r.h <= inner.y + inner.h + 0.01;
  const windowShare = (side: BathSide, from: number, to: number) => windows.reduce((sum, w) => sum + (w.side === side ? Math.max(0, Math.min(to, w.to) - Math.max(from, w.from)) : 0), 0) / (to - from);

  let best: (BathLayout & { spots: [Spot, Spot] }) | null = null;
  for (const level of LEVELS) {
    if (best && best.cost < level.late + 8) break;
    const strip: Rect = { x: door.from, y: inner.y, w: door.to - door.from, h: level.strip };
    const spots = (what: 'toilet' | 'basin'): Spot[] => {
      const [width, depth] = level[what];
      const gap = what === 'toilet' ? 10 : 4;
      const list: Spot[] = [];
      for (const side of SIDES) {
        const flat = side === 'back' || side === 'front';
        const [from, to] = flat ? [inner.x, inner.x + inner.w - width] : [inner.y, inner.y + inner.h - width];
        if (to < from) continue;
        const starts = new Set([from, from + gap, to, to - gap, (from + to) / 2]);
        for (let s = from; s < to; s += STEP) starts.add(s);
        for (const at of starts) {
          if (at < from || at > to) continue;
          const { rect, front } = place(side, at, width, depth, level.front);
          if (!inside(rect)) continue;
          const block = area(rect, strip);
          const hit = !!swing && rectIntersectsSwing(rect, swing);
          const room = area(front, inner) / (front.w * front.h);
          const view = windowShare(side, at, at + width);
          let cost = level.late / 2 + (block ? 60 + block * 0.3 : 0) + (hit ? 200 : 0) + (1 - room) * level.front * 3;
          cost += [at - from, to - at].reduce((sum, g) => sum + Math.max(0, gap - g) * (what === 'toilet' ? 2 : 1), 0);
          if (side === 'front') cost += 6;
          if (what === 'basin') cost += view * 25;
          // 문을 열자마자 변기가 마주 보이지 않게
          else if (side === 'back' && at < door.to && at + width > door.from) cost += 8;
          list.push({ side, at, width, rect, front, cost, hit });
        }
      }
      return list.sort((a, b) => a.cost - b.cost).slice(0, KEEP);
    };
    const toilets = spots('toilet');
    const basins = spots('basin');

    const zones: { rect: Rect; sides: [BathSide, BathSide]; cost: number }[] = [];
    for (const right of [false, true]) {
      for (const back of [true, false]) {
        const seen = new Set<string>();
        for (const [w, h] of ZONES.flatMap((size) => zoneSizes(size, inner))) {
          if (seen.has(`${w}×${h}`)) continue;
          seen.add(`${w}×${h}`);
          const rect = { x: right ? inner.x + inner.w - w : inner.x, y: back ? inner.y + inner.h - h : inner.y, w, h };
          const c = center(rect);
          const cost =
            (1 - Math.hypot(c.x - doorAt.x, c.y - doorAt.y) / far) * 40 +
            Math.max(0, 1 - Math.min(w, h) / 90) * 60 +
            (area(rect, strip) / (strip.w * strip.h)) * 45 +
            (swing ? (area(rect, swing.box) / (swing.box.w * swing.box.h)) * 16 : 0);
          zones.push({ rect, sides: [right ? 'right' : 'left', back ? 'back' : 'front'], cost });
        }
      }
    }

    for (const zone of zones) {
      if (best && zone.cost >= best.cost + 12) continue;
      for (const t of toilets) {
        const zt = area(t.rect, zone.rect);
        if (zt && level.late < 60) continue;
        const base = zone.cost + t.cost + (zt ? 40 + zt / 40 : 0);
        if (best && base >= best.cost + 12) continue;
        for (const b of basins) {
          if (rectsOverlap(t.rect, b.rect)) continue;
          const zb = area(b.rect, zone.rect);
          if (zb && level.late < 60) continue;
          let cost = base + b.cost + (zb ? 40 + zb / 30 : 0);
          if (best && cost >= best.cost + 12) continue;
          const tf = area(t.front, b.rect) / (t.front.w * t.front.h);
          const bf = area(b.front, t.rect) / (b.front.w * b.front.h);
          cost += (tf ? 20 + tf * 90 : 0) + (bf ? 15 + bf * 70 : 0);
          if (t.side === b.side) {
            // 나란히 두면 배관이 한 벽에 모임
            const between = Math.max(t.at - b.at - b.width, b.at - t.at - t.width);
            cost += -10 + Math.max(0, 9 - between) * 1.5 + Math.max(0, between - 20) * 0.1;
          }
          const [td, bd] = [t, b].map((s) => Math.hypot(center(s.rect).x - doorAt.x, center(s.rect).y - doorAt.y));
          if (bd > td) cost += 6;
          // 수전은 창문이 없는 벽에, 되도록 배관이 있는 벽에
          const wallCost = zone.sides.map((side) => {
            const [from, to] = side === 'left' || side === 'right' ? [zone.rect.y, zone.rect.y + zone.rect.h] : [zone.rect.x, zone.rect.x + zone.rect.w];
            return windowShare(side, from, to) * 24 - (side === t.side || side === b.side ? 3 : 0) + (side === 'front' ? 4 : 0);
          });
          const side = wallCost[0] <= wallCost[1] ? 0 : 1;
          cost += wallCost[side];
          if (best && cost >= best.cost) continue;
          if (!reachable(inner, doorAt, [t.rect, b.rect], [zone.rect, t.front, b.front])) cost += 70;
          if (best && cost >= best.cost) continue;
          best = {
            toilet: { side: t.side, rect: t.rect },
            basin: { side: b.side, rect: b.rect },
            shower: { side: zone.sides[side], rect: zone.rect },
            cramped: t.hit || b.hit,
            bareMirror: windowShare(b.side, b.at, b.at + b.width) > 0,
            bareShower: showerBlocked(zone.sides[side], zone.rect),
            cost,
            spots: [t, b],
          };
        }
      }
    }
  }
  function showerBlocked(side: BathSide, r: Rect) {
    const mid = side === 'left' || side === 'right' ? r.y + r.h / 2 : r.x + r.w / 2;
    return windows.some((w) => w.side === side && w.from < mid + 15 && w.to > mid - 15);
  }
  const { spots: _used, ...made } = best!;
  return made;
}

/** 문에서 샤워 자리와 변기·세면대 앞까지 몸(폭 36cm)이 지나갈 수 있는지 */
function reachable(inner: Rect, from: { x: number; y: number }, blocks: Rect[], goals: Rect[]): boolean {
  const cell = 8;
  const body = 18;
  const nx = Math.max(1, Math.floor(inner.w / cell));
  const ny = Math.max(1, Math.floor(inner.h / cell));
  const at = (i: number) => ({ x: inner.x + ((i % nx) + 0.5) * (inner.w / nx), y: inner.y + (Math.floor(i / nx) + 0.5) * (inner.h / ny) });
  const open = (i: number) => {
    const p = at(i);
    return blocks.every((r) => p.x <= r.x - body || p.x >= r.x + r.w + body || p.y <= r.y - body || p.y >= r.y + r.h + body);
  };
  const seen = new Uint8Array(nx * ny);
  const queue: number[] = [];
  for (let i = 0; i < nx; i++) {
    if (Math.abs(at(i).x - from.x) < 22 && open(i)) {
      seen[i] = 1;
      queue.push(i);
    }
  }
  while (queue.length) {
    const i = queue.pop()!;
    const c = i % nx;
    for (const j of [c > 0 ? i - 1 : -1, c < nx - 1 ? i + 1 : -1, i - nx, i + nx]) {
      if (j < 0 || j >= seen.length || seen[j] || !open(j)) continue;
      seen[j] = 1;
      queue.push(j);
    }
  }
  return goals.every((g) => {
    for (let i = 0; i < seen.length; i++) {
      const p = at(i);
      if (seen[i] && p.x > g.x - 6 && p.x < g.x + g.w + 6 && p.y > g.y - 6 && p.y < g.y + g.h + 6) return true;
    }
    return false;
  });
}

const cache = new Map<string, BathLayout>();
const CACHE_MAX = 60;

/** 같은 화장실이면 다시 찾지 않음 (크기·위치를 끄는 동안 2D 와 3D 가 함께 씀) */
export function bathLayout(cell: BathCell): BathLayout {
  const key = JSON.stringify(cell);
  const kept = cache.get(key);
  if (kept) return kept;
  const made = solve(cell);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, made);
  return made;
}
