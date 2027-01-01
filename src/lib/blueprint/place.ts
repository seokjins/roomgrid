import type { Point, Rect } from '../../types/layout';

/**
 * 도면 글자의 자리 찾기 (순수 함수, 단위 px).
 * 이미 놓인 글자와 가구를 avoid 로 받아, 겹치지 않는 자리 가운데 원하는 곳에서 가장 가까운 자리를 돌려준다.
 */

export const hits = (a: Rect, b: Rect, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
export const inside = (a: Rect, b: Rect) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
export const middle = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const around = ({ x, y }: Point, w: number, h: number): Rect => ({ x: x - w / 2, y: y - h / 2, w, h });
export const shrink = (r: Rect, by: number): Rect => ({ x: r.x + by, y: r.y + by, w: Math.max(0, r.w - by * 2), h: Math.max(0, r.h - by * 2) });

/** 글자끼리, 글자와 가구 사이에 두는 틈 */
const GAP = 6;
const STEP = 6;

/** area 안에서 w × h 를 놓을 자리. near 에서 가까운 곳부터. 없으면 null */
export function findSpot(area: Rect, w: number, h: number, avoid: readonly Rect[], near: Point = middle(area), gap = GAP): Rect | null {
  if (w > area.w || h > area.h) return null;
  const close = avoid.filter((r) => hits(r, area, gap));
  const free = (r: Rect) => !close.some((c) => hits(c, r, gap));
  const [maxX, maxY] = [area.x + area.w - w, area.y + area.h - h];
  const clampTo = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  const first = { x: clampTo(near.x - w / 2, area.x, maxX), y: clampTo(near.y - h / 2, area.y, maxY), w, h };
  if (free(first)) return first;
  let best: Rect | null = null;
  let bestFar = Infinity;
  for (let y = area.y; y <= maxY + 0.01; y += STEP) {
    for (let x = area.x; x <= maxX + 0.01; x += STEP) {
      const far = (x - first.x) ** 2 + (y - first.y) ** 2;
      if (far >= bestFar) continue;
      const r = { x, y, w, h };
      if (free(r)) [best, bestFar] = [r, far];
    }
  }
  return best;
}

/** 얇거나 작은 것 바로 옆에서 w × h 를 놓을 자리: 네 면에 붙여 보고, 막히면 면을 따라 밀거나 조금씩 떨어뜨림. within 을 벗어나지 않음 */
export function besideSpot(of: Rect, w: number, h: number, avoid: readonly Rect[], within: Rect, reach = 0): Rect | null {
  const c = middle(of);
  const free = (r: Rect) => inside(r, within) && !avoid.some((a) => hits(a, r, 2));
  // 길게 놓인 쪽의 옆면부터
  const lying = of.w >= of.h;
  for (let off = 3; off <= 3 + reach; off += 12) {
    const level = [of.y - off - h, of.y + of.h + off];
    const aside = [of.x + of.w + off, of.x - off - w];
    const [slideX, slideY] = [Math.max(0, (of.w - w) / 2) + off - 3, Math.max(0, (of.h - h) / 2) + off - 3];
    const rows = level.flatMap((y) => [0, -0.5, 0.5, -1, 1].map((k) => ({ x: c.x - w / 2 + slideX * k, y, w, h })));
    const cols = aside.flatMap((x) => [0, -0.5, 0.5, -1, 1].map((k) => ({ x, y: c.y - h / 2 + slideY * k, w, h })));
    const spot = (lying ? [...rows, ...cols] : [...cols, ...rows]).find(free);
    if (spot) return spot;
  }
  return null;
}
