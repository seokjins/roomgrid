import { isFloorDecor, takesFloor } from '../data/furnitureCatalog';
import type { Furniture, Opening, Point, Rect, Room, WallFrame } from '../types/layout';
import { DOORWAY_DEPTH } from './diagnostics';
import { blocksWalkway } from './access';
import { footprintParts } from './footprints';
import { innerDoorway } from './innerWalls';
import { GRID, doorSwing, doorwayRect, footprint, placeFurniture, rectIntersectsSwing, rectsOverlap, wallFrame } from './geometry';
import { WALLS, isHorizontalWall, wallLength } from './openings';

/** 새 가구를 놓을 자리: 방 가운데(near 를 주면 그 점)에서 가장 가까운 빈자리. 문이 열리는 자리는 되도록 피하고, 빈자리가 없으면 다른 가구와 똑같이 포개지지 않게 비켜 놓음 */
export function freeSpot(item: Furniture, room: Room, openings: Opening[], furniture: Furniture[], near: Point = { x: room.width / 2, y: room.depth / 2 }): Point {
  const center = placeFurniture(item, near.x, near.y, room);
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
  const doorways = furniture.flatMap(innerDoorway);
  const partsAt = (p: Point) => footprintParts({ ...item, ...p });
  const free = (parts: Rect[]) => parts.every((r) => taken.every((t) => !rectsOverlap(r, t)));
  const clearOfDoor = (parts: Rect[]) =>
    parts.every((r) => doors.every((d) => (d.swing.inward ? !rectIntersectsSwing(r, d.swing) : !rectsOverlap(r, d.front))) && doorways.every((d) => !rectsOverlap(r, d)));

  const empty = spots.filter((p) => free(partsAt(p)));
  // 가운데에 이미 놓인 것과 두 눈금(20cm) 이상 떨어져야 두 개로 보임
  const apart = (p: Point) => furniture.every((f) => !takesFloor(f.type) || Math.hypot(f.x - p.x, f.y - p.y) >= 2 * GRID);
  return empty.find((p) => clearOfDoor(partsAt(p))) ?? empty[0] ?? spots.find(apart) ?? center;
}

/** 처음 세우는 내부 벽의 길이 후보 (cm): 자리가 없으면 점점 짧게 */
const WALL_TRIES = [1, 0.8, 0.65, 0.5];
/** 내부 벽 끝에서 맞은편 벽까지 지나다닐 폭 (cm) */
const WALK_GAP = 70;

/**
 * 내부 벽을 처음 세울 자리: 한쪽 끝을 바깥벽에 붙이고 방 안쪽으로 뻗어, 방을 나누는 모습으로.
 * 가구·문·창문을 피하고, 방 가운데에 가까우면서 걸어 다닐 자리를 막지 않는 곳을 고른다. 그런 자리가 없으면 null
 */
export function dividerSpot(item: Furniture, room: Room, openings: Opening[], furniture: Furniture[], frames: WallFrame[] = []): Pick<Furniture, 'x' | 'y' | 'w' | 'rotation'> | null {
  const taken = furniture.filter((f) => !isFloorDecor(f.type)).flatMap((f) => [...footprintParts(f), ...innerDoorway(f)]);
  const doors = openings.flatMap((o) => (o.kind === 'door' ? [{ swing: doorSwing(o, room), front: doorwayRect(o, room, DOORWAY_DEPTH) }] : []));
  const onWalls = [...openings, ...frames];
  const tried = new Set<number>();
  for (const k of WALL_TRIES) {
    const w = Math.max(60, Math.round((item.w * k) / GRID) * GRID);
    if (tried.has(w)) continue;
    tried.add(w);
    const spots: { made: Furniture; away: number }[] = [];
    for (const wall of WALLS) {
      const flat = isHorizontalWall(wall);
      const L = wallLength(wall, room);
      if ((flat ? room.depth : room.width) - w < WALK_GAP) continue;
      const { origin, dir, normal } = wallFrame(wall, room);
      for (let at = GRID * 6; at <= L - GRID * 6; at += GRID) {
        // 창문·문·액자를 가로막고 서지 않게
        if (onWalls.some((o) => o.wall === wall && at > o.offset - item.d && at < o.offset + o.width + item.d)) continue;
        const made: Furniture = { ...item, w, rotation: flat ? 90 : 0, x: origin.x + dir.x * at + (normal.x * w) / 2, y: origin.y + dir.y * at + (normal.y * w) / 2 };
        const r = footprint(made);
        if (taken.some((t) => rectsOverlap(r, t)) || doors.some((d) => (d.swing.inward ? rectIntersectsSwing(r, d.swing) : rectsOverlap(r, d.front)))) continue;
        spots.push({ made, away: Math.abs(at - L / 2) });
      }
    }
    spots.sort((a, b) => a.away - b.away);
    const found = spots.slice(0, 24).find(({ made }) => !blocksWalkway(made, room, openings, furniture));
    if (found) return { x: found.made.x, y: found.made.y, w, rotation: found.made.rotation };
  }
  return null;
}
