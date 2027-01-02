import { isFloorDecor, isRoundType, isTabletop } from '../data/furnitureCatalog';
import type { Furniture, FurnitureType, Point, Rect, Room } from '../types/layout';
import { cornerDeskParts, vanityTop } from './furnitureSize';
import { cornersOf, footprint, insideBox, isTilted, nearestPair, placeRect, spin, unitOf } from './geometry';
import { doorPillars, doorSpan } from './innerDoor';

export { placeRect };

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

/** 상판이 평평해 책상 스탠드를 올릴 수 있는 가구. 새로 더할 때는 앞에 적은 것부터 자리를 찾음 */
export const TABLES: readonly FurnitureType[] = ['desk', 'cornerDesk', 'nightstand', 'vanity', 'drawers', 'diningTable', 'cafeTable', 'floorTable', 'tvStand', 'microwaveRack'];
export const isTable = (type: FurnitureType) => TABLES.includes(type);

/** 상판의 높이 (cm). 화장대는 거울 꼭대기가 아니라 앉아서 쓰는 판 */
export const topOf = (f: Pick<Furniture, 'type' | 'h'>) => (f.type === 'vanity' ? vanityTop(f.h) : f.h);

const EDGE = 0.01;

/** 이 점이 가구의 상판 위인지 (원형 테이블은 원, ㄱ자 책상은 ㄱ자) */
export function overTop(table: Furniture, { x, y }: Point): boolean {
  if (isRoundType(table.type)) return Math.hypot(x - table.x, y - table.y) <= table.w / 2 + EDGE;
  return footprintParts(table).some((r) => insideBox({ x, y }, r, EDGE));
}

/**
 * 책상 스탠드를 받치는 가구: 스탠드의 중심이 상판 위에 있는 것. 여럿이 겹쳐 있으면 가장 높은 상판, 바닥에 놓였으면 null.
 * 어느 가구 위인지는 저장하지 않고 늘 지금 자리에서 구하므로, 가구를 옮기거나 높이를 바꿔도 어긋나지 않는다.
 */
export function tableUnder(item: Furniture, furniture: readonly Furniture[]): Furniture | null {
  if (!isTabletop(item.type)) return null;
  let best: Furniture | null = null;
  for (const f of furniture) if (isTable(f.type) && (!best || topOf(f) > topOf(best)) && overTop(f, item)) best = f;
  return best;
}

/** 책상 스탠드의 바닥이 놓이는 높이 (cm) */
export function restHeight(item: Furniture, furniture: readonly Furniture[]): number {
  const table = tableUnder(item, furniture);
  return table ? topOf(table) : 0;
}

/** 가구 위에 올라가 있는 스탠드를 뺀 목록. 없으면 받은 배열 그대로 */
export function withoutRiders(furniture: Furniture[]): Furniture[] {
  return furniture.some((f) => tableUnder(f, furniture)) ? furniture.filter((f) => !tableUnder(f, furniture)) : furniture;
}

/** 미니 화분을 올려 둘 수 있는 가구 */
const SURFACES: FurnitureType[] = ['desk', 'cornerDesk', 'nightstand', 'drawers', 'tvStand', 'cafeTable', 'floorTable', 'bookshelf'];

const contains = (o: Rect, r: Rect) => cornersOf(r).every((p) => insideBox(p, o, 1));

/** 상판 위에 올린 소품을 받치는 가구. 책상 스탠드는 중심이 상판 위에 있을 때, 미니 화분은 상판 안에 완전히 들어왔을 때 */
export function surfaceUnder(f: Furniture, furniture: Furniture[]): Furniture | null {
  if (isTabletop(f.type)) return tableUnder(f, furniture);
  if (f.type !== 'plant' || f.plantStyle !== 'mini') return null;
  const me = footprint(f);
  return furniture.find((o) => SURFACES.includes(o.type) && footprintParts(o).some((r) => contains(r, me))) ?? null;
}

/**
 * 러그 위에서 w × h (cm) 글자가 다른 가구에 가리지 않는 자리 (러그 중심 기준). 가운데부터 가장자리 순으로 찾고, 모두 가리면 null.
 * 러그는 가구 아래에 그려지므로 가운데에 둔 글자는 침대·책상에 잘려 보일 수 있다.
 */
export function rugLabelSpot(rug: Furniture, furniture: Furniture[], w: number, h: number): Rect | null {
  const tilted = isTilted(rug);
  const { w: rw, h: rh } = tilted ? { w: rug.w, h: rug.d } : footprint(rug);
  const size = { w: Math.min(w, rw - 12), h: Math.min(h, rh - 12) };
  const covers = furniture.filter((f) => !isFloorDecor(f.type)).flatMap(footprintParts);
  // 비스듬한 러그에서는 똑바로 쓴 글자가 러그의 가로·세로로 차지하는 폭
  const { c, s } = unitOf(tilted ? rug.rotation : 0);
  const [bw, bh] = [size.w * Math.abs(c) + size.h * Math.abs(s), size.w * Math.abs(s) + size.h * Math.abs(c)];
  const [dx, dy] = [(rw - bw) / 2 - 10, (rh - bh) / 2 - 10];
  for (const [kx, ky] of [[0, 0], [0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const at = spin({ x: kx * Math.max(0, dx), y: ky * Math.max(0, dy) }, tilted ? rug.rotation : 0);
    const r = { x: at.x - size.w / 2, y: at.y - size.h / 2, ...size };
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
  /** 비스듬한 몸체: 앞뒤 면에서 글자가 닿지 않을 만큼만 떨어진 자리 */
  const leaning = () => {
    const { c, s } = unitOf(item.rotation);
    const off = item.d / 2 + gap + (w * Math.abs(s) + h * Math.abs(c)) / 2;
    return [1, -1].flatMap((side) => [0, -1, 1].map((k) => spin({ x: (k * item.w) / 4, y: side * off }, item.rotation)).map((p) => ({ x: p.x - w / 2, y: p.y - h / 2, w, h })));
  };
  const spots: Rect[] = isTilted(item) ? leaning() : [1, -1].flatMap((side) =>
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

/** 두 사각형 사이의 빈 거리 (겹치면 0). 비스듬한 것은 꼭짓점과 변 사이의 최단 거리 */
export function rectGap(a: Rect, b: Rect): number {
  if (a.corners || b.corners) return nearestPair(a, b).gap;
  const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0);
  const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0);
  return Math.hypot(dx, dy);
}
