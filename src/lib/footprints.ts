import { isFloorDecor } from '../data/furnitureCatalog';
import type { Furniture, FurnitureType, Rect, Room } from '../types/layout';
import { cornerDeskParts } from './furnitureSize';
import { footprint } from './geometry';
import { doorPillars, doorSpan } from './innerDoor';

/** 로컬 사각형(중심 원점)을 가구 위치·회전에 맞춰 방 좌표로 */
export function placeRect(r: Rect, f: Furniture): Rect {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const [x, y] = f.rotation === 90 ? [-cy, cx] : f.rotation === 180 ? [-cx, -cy] : f.rotation === 270 ? [cy, -cx] : [cx, cy];
  const [w, h] = f.rotation % 180 === 0 ? [r.w, r.h] : [r.h, r.w];
  return { x: f.x + x - w / 2, y: f.y + y - h / 2, w, h };
}

/**
 * 가구가 실제로 차지하는 바닥. 대부분 사각형 하나이고, ㄱ자 책상은 상판 두 개로 나눠
 * 안쪽 빈 자리(의자가 들어가는 곳)를 겹침으로 보지 않는다. 방문을 낸 내부 벽은 통로 양옆의 벽 두 쪽만 차지한다.
 */
export function footprintParts(f: Furniture): Rect[] {
  if (f.type !== 'cornerDesk') {
    const span = f.door ? doorSpan(f) : null;
    return span ? doorPillars(f, span).map((r) => placeRect(r, f)) : [footprint(f)];
  }
  const { main, side } = cornerDeskParts(f.w, f.d);
  return [placeRect(main, f), placeRect(side, f)];
}

/** 미니 화분을 올려 둘 수 있는 가구 */
const SURFACES: FurnitureType[] = ['desk', 'cornerDesk', 'nightstand', 'drawers', 'tvStand', 'cafeTable', 'floorTable', 'bookshelf'];

const contains = (o: Rect, r: Rect) => r.x >= o.x - 1 && r.y >= o.y - 1 && r.x + r.w <= o.x + o.w + 1 && r.y + r.h <= o.y + o.h + 1;

/** 미니 화분이 책상·협탁 상판 안에 완전히 들어와 있으면 그 가구 (화분은 상판 위에 놓인 것으로 봄) */
export function surfaceUnder(f: Furniture, furniture: Furniture[]): Furniture | null {
  if (f.type !== 'plant' || f.plantStyle !== 'mini') return null;
  const me = footprint(f);
  return furniture.find((o) => SURFACES.includes(o.type) && footprintParts(o).some((r) => contains(r, me))) ?? null;
}

/**
 * 러그 위에서 w × h (cm) 글자가 다른 가구에 가리지 않는 자리 (러그 중심 기준). 가운데부터 가장자리 순으로 찾고, 모두 가리면 null.
 * 러그는 가구 아래에 그려지므로 가운데에 둔 글자는 침대·책상에 잘려 보일 수 있다.
 */
export function rugLabelSpot(rug: Furniture, furniture: Furniture[], w: number, h: number): Rect | null {
  const { w: rw, h: rh } = footprint(rug);
  const size = { w: Math.min(w, rw - 12), h: Math.min(h, rh - 12) };
  const covers = furniture.filter((f) => !isFloorDecor(f.type)).flatMap(footprintParts);
  const [dx, dy] = [(rw - size.w) / 2 - 10, (rh - size.h) / 2 - 10];
  for (const [kx, ky] of [[0, 0], [0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const r = { x: kx * Math.max(0, dx) - size.w / 2, y: ky * Math.max(0, dy) - size.h / 2, ...size };
    if (covers.every((c) => rectGap(c, { ...r, x: r.x + rug.x, y: r.y + rug.y }) > 0)) return r;
  }
  return null;
}

/**
 * 파티션처럼 얇아서 안에 글자를 쓸 수 없는 가구의 글자 자리: 몸체 바로 옆 (가구 중심 기준, 방 방향).
 * 양옆 중 방 안에 있고 다른 가구·이미 놓인 글자(taken)와 겹치지 않는 쪽을 고르고, 모두 가리면 null.
 */
export function sideLabelSpot(item: Furniture, furniture: Furniture[], room: Room, w: number, h: number, gap: number, taken: Rect[] = []): Rect | null {
  const { w: fw, h: fh } = footprint(item);
  const lying = fw >= fh;
  const covers = [...furniture.filter((f) => f.id !== item.id && !isFloorDecor(f.type)).flatMap(footprintParts), ...taken];
  const spots: Rect[] = [1, -1].flatMap((side) =>
    [0, -1, 1].map((k) =>
      lying
        ? { x: -w / 2 + (k * Math.max(0, fw - w)) / 2, y: side > 0 ? fh / 2 + gap : -fh / 2 - gap - h, w, h }
        : { x: side > 0 ? fw / 2 + gap : -fw / 2 - gap - w, y: -h / 2 + (k * Math.max(0, fh - h)) / 2, w, h },
    ),
  );
  const clear = (s: Rect) => {
    const r = { ...s, x: s.x + item.x, y: s.y + item.y };
    return r.x >= 0 && r.y >= 0 && r.x + r.w <= room.width && r.y + r.h <= room.depth && covers.every((c) => rectGap(c, r) > 0);
  };
  return spots.find(clear) ?? null;
}

/** 두 사각형 사이의 빈 거리 (겹치면 0) */
export function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0);
  const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0);
  return Math.hypot(dx, dy);
}
