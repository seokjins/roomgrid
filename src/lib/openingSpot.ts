import type { DoorOpening, Furniture, Opening, Room, Wall, WallFrame, WindowOpening } from '../types/layout';
import { isWallMounted, takesFloor } from '../data/furnitureCatalog';
import { DOORWAY_DEPTH } from './diagnostics';
import { footprintParts } from './footprints';
import { doorSwing, doorwayRect, footprint, rectIntersectsSwing, rectsOverlap } from './geometry';
import { DOOR_DEFAULT, WALLS, WINDOW_DEFAULT, clampOpeningSize, freeOffset, wallLength } from './openings';
import { frameOpeningOverlaps } from './wallFrames';
import { wallSpot } from './wallUnits';

/** 자리가 좁으면 차례로 줄여 볼 폭 (cm) */
const WIDTHS = { door: [90, 80, 70, 60], window: [120, 100, 80, 60] } as const;
/** 벽을 따라 살펴보는 간격 (cm) */
const STEP = 10;
/** 이만큼 벽에 붙어 선 키 큰 가구는 창을 가림 (cm) */
const COVERS = 40;

/**
 * 새 문·창문 자리. 다른 문·창문과 겹치지 않는 벽의 빈자리 가운데 가구·액자와 부딪치지 않고,
 * 비어 있는 벽의 가운데에 가까운 곳을 고름. 어느 벽에도 들어가지 않으면 null.
 */
export function findOpeningSpot(id: string, kind: Opening['kind'], room: Room, openings: Opening[], furniture: Furniture[], frames: WallFrame[], /** 쓰지 않을 벽 */ avoid?: Wall): Opening | null {
  const items = furniture.filter((f) => takesFloor(f.type));
  const hung = [...frames, ...furniture.filter((f) => isWallMounted(f.type)).map((f) => wallSpot(f, room))];
  const doors = openings.filter((o): o is DoorOpening => o.kind === 'door');

  /** 가구·액자·다른 문과 부딪치는 정도 */
  const clash = (op: Opening) => {
    let hits = hung.filter((f) => frameOpeningOverlaps(f, [op]).length > 0).length;
    if (op.kind === 'door') {
      const swing = doorSwing(op, room);
      const front = doorwayRect(op, room, DOORWAY_DEPTH);
      hits += items.filter((f) => footprintParts(f).some((r) => rectIntersectsSwing(r, swing) || rectsOverlap(r, front))).length;
      hits += doors.filter((d) => rectsOverlap(front, doorwayRect(d, room, DOORWAY_DEPTH))).length;
    } else {
      hits += items.filter((f) => {
        const r = footprint(f);
        const gap = { N: r.y, S: room.depth - r.y - r.h, W: r.x, E: room.width - r.x - r.w }[op.wall];
        const [a, b] = op.wall === 'N' || op.wall === 'S' ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
        return f.h > op.sillHeight + 20 && gap <= COVERS && a < op.offset + op.width && b > op.offset;
      }).length;
    }
    return hits;
  };

  let best: { op: Opening; cost: number } | null = null;
  for (const width of WIDTHS[kind]) {
    for (const wall of WALLS) {
      if (wall === avoid) continue;
      const L = wallLength(wall, room);
      const mates = openings.filter((o) => o.wall === wall);
      const blocked = mates.map((o) => [o.offset, o.offset + o.width] as [number, number]);
      const crowded = mates.reduce((sum, o) => sum + (o.kind === kind ? 300 : 150), 0);
      const middle = (L - width) / 2;
      const seen = new Set<number>();
      for (const want of [middle, ...Array.from({ length: Math.floor(L / STEP) }, (_, i) => i * STEP)]) {
        const free = freeOffset(width, want, L, blocked);
        if (free === null) break;
        // 1cm 눈금에 두되, 빈틈이 꼭 맞는 자리는 그대로
        const offset = freeOffset(width, Math.round(free), L, blocked) ?? free;
        if (seen.has(offset)) continue;
        seen.add(offset);
        const base = { id, wall, offset, width };
        const options: Opening[] =
          kind === 'door'
            ? (['right', 'left'] as const).map((hinge): DoorOpening => ({ ...DOOR_DEFAULT, ...base, kind: 'door', hinge }))
            : [{ ...WINDOW_DEFAULT, ...base, kind: 'window' } satisfies WindowOpening];
        for (const raw of options) {
          const op = { ...clampOpeningSize(raw, room, openings), width };
          const cost = clash(op) * 1000 + crowded + (WIDTHS[kind][0] - width) * 3 + Math.abs(offset - middle) * 0.5;
          if (!best || cost < best.cost) best = { op, cost };
        }
      }
    }
  }
  return best && best.op;
}
