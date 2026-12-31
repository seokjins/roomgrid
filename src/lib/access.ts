import type { DoorOpening, Furniture, Opening, Rect, Room } from '../types/layout';
import { doorwayRect } from './geometry';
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
  const at = (i: number) => ({ x: ((i % nx) + 0.5) * CELL, y: (Math.floor(i / nx) + 0.5) * CELL });
  const hits = (rects: Rect[], x: number, y: number) =>
    rects.some((r) => x > r.x - BODY && x < r.x + r.w + BODY && y > r.y - BODY && y < r.y + r.h + BODY);

  const rest = furniture.filter((f) => f.id !== item.id && !isMovableSeat(f.type) && takesFloor(f.type) && !surfaceUnder(f, furniture)).flatMap(footprintParts);
  const mine = footprintParts(item);
  const free = Array.from({ length: nx * ny }, (_, i) => {
    const { x, y } = at(i);
    return x >= BODY && y >= BODY && x <= room.width - BODY && y <= room.depth - BODY && !hits(rest, x, y);
  });
  const own = free.map((_, i) => hits(mine, at(i).x, at(i).y));

  const walk = (open: (i: number) => boolean) => {
    const seen = new Set<number>();
    const queue: number[] = [];
    for (const d of doors) {
      const r = doorwayRect(d, room, 60);
      for (let i = 0; i < free.length; i++) {
        const { x, y } = at(i);
        if (open(i) && x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h && !seen.has(i)) {
          seen.add(i);
          queue.push(i);
        }
      }
    }
    while (queue.length) {
      const i = queue.pop() as number;
      const cx = i % nx;
      for (const j of [cx > 0 ? i - 1 : -1, cx < nx - 1 ? i + 1 : -1, i - nx, i + nx]) {
        if (j < 0 || j >= free.length || seen.has(j) || !open(j)) continue;
        seen.add(j);
        queue.push(j);
      }
    }
    return seen;
  };

  const before = walk((i) => free[i]);
  const after = walk((i) => free[i] && !own[i]);
  let cut = 0;
  before.forEach((i) => {
    if (!own[i] && !after.has(i)) cut++;
  });
  return (cut * CELL * CELL) / 10000 >= CUT_AREA;
}
