import type { DoorOpening, Furniture, Opening, Rect, Room } from '../types/layout';
import { doorwayRect, spanAt, swell } from './geometry';
import { footprintParts, surfaceUnder } from './footprints';
import { isMovableSeat, takesFloor } from '../data/furnitureCatalog';

/** 사람이 지나가는 데 필요한 폭의 절반 (cm) */
const BODY = 25;
const CELL = 10;
/** 이만큼(㎡)보다 넓은 자리가 끊기면 통로를 막은 것으로 봄 */
const CUT_AREA = 0.4;

/**
 * item 때문에 문에서 걸어갈 수 없게 된 자리가 있는지 (폭 50cm 사람 기준, 10cm 격자 탐색).
 * item 이 없을 때 갈 수 있던 자리와 비교하므로 다른 가구가 이미 막은 곳은 세지 않는다.
 */
export function blocksWalkway(item: Furniture, room: Room, openings: Opening[], furniture: Furniture[]): boolean {
  const doors = openings.filter((o): o is DoorOpening => o.kind === 'door');
  if (!doors.length) return false;
  const nx = Math.floor(room.width / CELL);
  const ny = Math.floor(room.depth / CELL);
  /** 가운데가 (x0, x1) × (y0, y1) 안에 드는 칸을 모두 value 로 칠함 */
  const fill = (cells: Uint8Array, x0: number, x1: number, y0: number, y1: number, value: number) => {
    const from = Math.max(0, Math.floor(x0 / CELL - 0.5) + 1);
    const to = Math.min(nx, Math.ceil(x1 / CELL - 0.5));
    const end = Math.min(ny, Math.ceil(y1 / CELL - 0.5));
    if (from >= to) return;
    for (let cy = Math.max(0, Math.floor(y0 / CELL - 0.5) + 1); cy < end; cy++) cells.fill(value, cy * nx + from, cy * nx + to);
  };
  const cover = (cells: Uint8Array, rects: Rect[], value: number) =>
    rects.forEach((r) => {
      if (!r.corners) return fill(cells, r.x - BODY, r.x + r.w + BODY, r.y - BODY, r.y + r.h + BODY, value);
      // 비스듬한 가구는 넓힌 모양 그대로 줄마다 칠함
      const wide = swell(r, BODY);
      for (let cy = Math.max(0, Math.floor(wide.y / CELL)); cy < ny && cy * CELL < wide.y + wide.h; cy++) {
        const span = spanAt(wide, 'y', (cy + 0.5) * CELL);
        if (span) fill(cells, span[0], span[1], cy * CELL, (cy + 1) * CELL, value);
      }
    });

  // 큰 방은 칸이 1만 개라, 칸마다 가구를 묻지 않고 가구마다 덮는 칸을 칠함
  const open = new Uint8Array(nx * ny);
  fill(open, BODY - 1, room.width - BODY + 1, BODY - 1, room.depth - BODY + 1, 1);
  const rest = furniture.filter((f) => f.id !== item.id && !isMovableSeat(f.type) && takesFloor(f.type) && !surfaceUnder(f, furniture)).flatMap(footprintParts);
  cover(open, rest, 0);

  /** 문에서 걸어갈 수 있는 칸 */
  const walk = () => {
    const seen = new Uint8Array(open.length);
    for (const d of doors) {
      const r = doorwayRect(d, room, 60);
      fill(seen, r.x, r.x + r.w, r.y, r.y + r.h, 1);
    }
    const queue: number[] = [];
    seen.forEach((v, i) => {
      if (v && open[i]) queue.push(i);
      else seen[i] = 0;
    });
    while (queue.length) {
      const i = queue.pop() as number;
      const cx = i % nx;
      for (const j of [cx > 0 ? i - 1 : -1, cx < nx - 1 ? i + 1 : -1, i - nx, i + nx]) {
        if (j < 0 || j >= open.length || seen[j] || !open[j]) continue;
        seen[j] = 1;
        queue.push(j);
      }
    }
    return seen;
  };

  const before = walk();
  // item 이 덮는 칸을 뺀 나머지 가운데 더는 갈 수 없게 된 칸
  cover(open, footprintParts(item), 0);
  const after = walk();
  let cut = 0;
  before.forEach((v, i) => {
    if (v && open[i] && !after[i]) cut++;
  });
  return (cut * CELL * CELL) / 10000 >= CUT_AREA;
}
