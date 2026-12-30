import { isFloorDecor, takesFloor } from '../data/furnitureCatalog';
import type { Furniture, Opening, Point, Rect, Room } from '../types/layout';
import { DOORWAY_DEPTH } from './diagnostics';
import { footprintParts } from './footprints';
import { GRID, doorSwing, doorwayRect, footprint, placeFurniture, rectIntersectsSwing, rectsOverlap } from './geometry';

/** 새 가구를 놓을 자리: 방 가운데에서 가장 가까운 빈자리. 문이 열리는 자리는 되도록 피하고, 빈자리가 없으면 다른 가구와 똑같이 포개지지 않게 비켜 놓음 */
export function freeSpot(item: Furniture, room: Room, openings: Opening[], furniture: Furniture[]): Point {
  const center = placeFurniture(item, room.width / 2, room.depth / 2, room);
  // 러그는 가구 아래에 깔리는 것이라 늘 가운데
  if (isFloorDecor(item.type)) return center;

  const spots: Point[] = [];
  const { w, h } = footprint(item);
  for (let left = 0; left <= Math.max(0, room.width - w); left += GRID) {
    for (let top = 0; top <= Math.max(0, room.depth - h); top += GRID) spots.push(placeFurniture(item, left + w / 2, top + h / 2, room));
  }
  const far = (p: Point) => Math.hypot(p.x - center.x, p.y - center.y);
  spots.sort((a, b) => far(a) - far(b));

  const taken = furniture.filter((f) => takesFloor(f.type)).flatMap(footprintParts);
  const doors = openings.flatMap((o) => (o.kind === 'door' ? [{ swing: doorSwing(o, room), front: doorwayRect(o, room, DOORWAY_DEPTH) }] : []));
  const partsAt = (p: Point) => footprintParts({ ...item, ...p });
  const free = (parts: Rect[]) => parts.every((r) => taken.every((t) => !rectsOverlap(r, t)));
  const clearOfDoor = (parts: Rect[]) => parts.every((r) => doors.every((d) => (d.swing.inward ? !rectIntersectsSwing(r, d.swing) : !rectsOverlap(r, d.front))));

  const empty = spots.filter((p) => free(partsAt(p)));
  // 가운데에 이미 놓인 것과 두 눈금(20cm) 이상 떨어져야 두 개로 보임
  const apart = (p: Point) => furniture.every((f) => !takesFloor(f.type) || Math.hypot(f.x - p.x, f.y - p.y) >= 2 * GRID);
  return empty.find((p) => clearOfDoor(partsAt(p))) ?? empty[0] ?? spots.find(apart) ?? center;
}
