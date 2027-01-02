import { placeRect, tableUnder } from '../../../lib/footprints';
import { footprint, rectsOverlap, uprightInside } from '../../../lib/geometry';
import type { Furniture, Rect } from '../../../types/layout';
import { labelArea } from './FurnitureSymbol';

/** 켜진 스탠드 둘레의 빛 고리가 번지는 폭 (cm) */
const HALO = 3;

/** 상판 위의 스탠드가 가구 이름을 가릴 때, 글자 영역 가운데 스탠드를 비킨 가장 넓은 자리 (가구 중심 기준, 방 방향). 가리지 않으면 null */
export function besideRiders(table: Furniture, furniture: Furniture[]): Rect | null {
  const riders = furniture.filter((f) => tableUnder(f, furniture)?.id === table.id).map(footprint).map((r) => ({ x: r.x - HALO, y: r.y - HALO, w: r.w + HALO * 2, h: r.h + HALO * 2 }));
  let area = uprightInside(placeRect(labelArea(table), table), 2);
  let moved = false;
  for (const r of riders) {
    if (!rectsOverlap(r, area)) continue;
    moved = true;
    const [right, bottom] = [area.x + area.w, area.y + area.h];
    const sides: Rect[] = [
      { ...area, w: r.x - area.x },
      { ...area, x: r.x + r.w, w: right - r.x - r.w },
      { ...area, h: r.y - area.y },
      { ...area, y: r.y + r.h, h: bottom - r.y - r.h },
    ].filter((s) => s.w > 0 && s.h > 0);
    // 글자는 가로로 쓰므로 납작한 자리보다 이름이 들어갈 폭이 있는 자리를 고름
    const score = (s: Rect) => Math.min(s.w, s.h * 3) * Math.min(s.h, 14);
    if (!sides.length) break;
    area = sides.reduce((a, b) => (score(b) > score(a) ? b : a));
  }
  return moved ? { ...area, x: area.x - table.x, y: area.y - table.y } : null;
}
