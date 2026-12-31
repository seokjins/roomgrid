import { isBuilt } from '../../data/furnitureCatalog';
import { entrywayDrop, type EntrywayPlace } from '../../lib/entryway';
import { topOf } from '../../lib/footprints';
import { footprint } from '../../lib/geometry';
import { standOff } from '../../lib/tabletop';
import { inVeranda } from '../../lib/veranda';
import { reliefPush } from '../../lib/wallRelief';
import type { Furniture, Room } from '../../types/layout';

type PatternOf = Parameters<typeof reliefPush>[2];

/**
 * 가구를 3D 에 세우는 자리 (방 좌표, cm). 상판 위의 스탠드는 받치는 가구(table)를 그대로 따라감.
 * - 루버·몰딩이 튀어나온 벽에 붙인 가구는 그 두께만큼 앞에 섬 (도면 위치는 그대로). 내부 벽과 화장실은 바깥벽에 맞닿아야 하므로 그대로
 * - 현관 안에 온전히 놓인 가구는 낮은 바닥에 섬
 */
export function restPose(item: Furniture, table: Furniture | null, room: Room, entryway: EntrywayPlace | null, patternOf: PatternOf): { x: number; y: number; lift: number } {
  const base = table ?? item;
  const push = isBuilt(base.type) || inVeranda(base, room) ? { x: 0, y: 0 } : reliefPush(footprint(base), room, patternOf);
  const off = table ? standOff(item, table) : { x: 0, y: 0 };
  const drop = entryway ? entrywayDrop(base, entryway) : 0;
  return { x: item.x + push.x + off.x, y: item.y + push.y + off.y, lift: (table ? topOf(table) : 0) - drop };
}
