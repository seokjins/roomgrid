import type { Point, Rect, Wall } from '../types/layout';
import type { BathPlan, PlacedFixture } from './bathroom';
import { rectIntersectsSwing, rectsOverlap } from './geometry';

/** 화장실 3D 에만 쓰는 자리 계산 (순수 함수, 단위 cm · 화장실 중심 기준): 거울 수납장, 문짝이 열려 있는 각도 */

const flat = (wall: Wall) => wall === 'N' || wall === 'S';

/** 벽에 등을 댄 자리의 네모. at = 벽을 따라 시작하는 자리 */
function onWall(wall: Wall, at: number, width: number, depth: number, inner: Rect): Rect {
  switch (wall) {
    case 'N':
      return { x: at, y: inner.y, w: width, h: depth };
    case 'S':
      return { x: at, y: inner.y + inner.h - depth, w: width, h: depth };
    case 'W':
      return { x: inner.x, y: at, w: depth, h: width };
    case 'E':
      return { x: inner.x + inner.w - depth, y: at, w: depth, h: width };
  }
}

const CABINET = { widths: [80, 70, 60, 50], depth: 14 };

/**
 * 세면대 위 거울 수납장: 벽 끝, 샤워 자리, 문짝이 도는 자리를 피해 들어가는 가장 넓은 폭.
 * tight = 같은 벽에 창문이 있어 세면대 폭까지만 쓸 때
 */
export function mirrorSpot({ basin, shower, inner, door }: BathPlan, tight: boolean): PlacedFixture {
  const { wall, rect } = basin;
  const across = flat(wall);
  const [from, own] = across ? [rect.x, rect.w] : [rect.y, rect.h];
  const [lo, hi] = across ? [inner.x, inner.x + inner.w] : [inner.y, inner.y + inner.h];
  const swing = door.outward
    ? null
    : { hinge: door.hinge, closedTip: door.closedTip, openTip: door.openTip, radius: door.width, inward: true, box: bounds([door.hinge, door.closedTip, door.openTip, corner(door)]) };
  for (const width of tight ? [] : CABINET.widths) {
    if (width <= own || width > hi - lo) continue;
    // 세면대 가운데에 맞추고, 벽 끝에 걸리면 안쪽으로 밀어 넣음
    const at = Math.min(Math.max(from + own / 2 - width / 2, lo), hi - width);
    const r = onWall(wall, at, width, CABINET.depth, inner);
    if (rectsOverlap(r, shower.rect) || (swing && rectIntersectsSwing(r, swing)) || (wall === door.side && rectsOverlap(r, pad(door.gap, CABINET.depth)))) continue;
    return { wall, rect: r };
  }
  return { wall, rect: onWall(wall, from, own, CABINET.depth, inner) };
}

const corner = ({ hinge, closedTip, openTip }: BathPlan['door']): Point => ({ x: closedTip.x + openTip.x - hinge.x, y: closedTip.y + openTip.y - hinge.y });
const pad = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + m * 2, h: r.h + m * 2 });

function bounds(points: Point[]): Rect {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** 문짝이 열려 서 있는 각도 (도) */
const OPEN = 78;

/** 문짝을 열어 두는 각도. 좁은 화장실에서 안으로 열리는 문이 변기나 세면대에 걸리면 닿기 전까지만 */
export function leafAngle({ door, toilet, basin, cramped }: BathPlan): number {
  if (door.outward || !cramped) return OPEN;
  const blocks = [toilet.rect, basin.rect].map((r) => pad(r, 3));
  const { hinge, closedTip, openTip } = door;
  const hits = (deg: number) => {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    for (let k = 0.1; k <= 1; k += 0.05) {
      const x = hinge.x + ((closedTip.x - hinge.x) * c + (openTip.x - hinge.x) * s) * k;
      const y = hinge.y + ((closedTip.y - hinge.y) * c + (openTip.y - hinge.y) * s) * k;
      if (blocks.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h)) return true;
    }
    return false;
  };
  // 닫힌 자리에서부터 열어 가다가 처음 닿는 곳 앞에서 멈춤
  let deg = 0;
  while (deg < OPEN && !hits(deg + 3)) deg += 3;
  return Math.min(deg, OPEN);
}
