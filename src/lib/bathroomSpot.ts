import { isBuilt, isWallMounted, takesFloor } from '../data/furnitureCatalog';
import type { BathDoor, BathDoorAlign, DoorOpening, Furniture, Opening, Rect, Room, Wall, WallFrame } from '../types/layout';
import { blocksWalkway } from './access';
import { BATH_FRONT, alongWall, bathDoorRoom, bathFront, bathPlan, centerSide, newBathroom, openSides } from './bathroom';
import { DOORWAY_DEPTH } from './diagnostics';
import type { EntrywayPlace } from './entryway';
import { footprintParts, rectGap } from './footprints';
import { doorSwing, doorwayRect, footprint, rectIntersectsSwing, rectsOverlap } from './geometry';
import { innerDoorway } from './innerWalls';

/**
 * 화장실을 처음 놓을 자리와 문 (순수 함수, 단위 cm).
 * 언제나 방의 모서리에 붙임. 현관문을 막지 않는 모서리 가운데 창문과 가구를 가장 덜 가리고 현관에 가까운 곳을 고르고,
 * 표준 크기로는 문이나 현관을 막을 수밖에 없는 방에서만 한 단계씩 줄여 본다.
 */

/** 크기 후보와, 표준보다 줄이는 것을 꺼리는 정도 */
const TRIES = [
  [150, 180, 0],
  [140, 180, 90],
  [130, 160, 130],
  [120, 150, 170],
  [110, 140, 210],
] as const;

/** 가로로 긴 모양을 꺼리는 정도: 비슷하게 좋은 자리면 알려진 표기(150×180)대로 세로로 긴 모양을 먼저 */
const SIDEWAYS = 15;

interface Around {
  room: Room;
  /** 방 안에서 본 문·창문 (베란다가 붙은 벽은 유리 중문) */
  openings: Opening[];
  /** 방 안의 가구 */
  furniture: Furniture[];
  frames: WallFrame[];
  entryway: EntrywayPlace | null;
}

const isDoor = (o: Opening): o is DoorOpening => o.kind === 'door';

/** 현관문이 도는 자리나 그 앞을 막는지 */
const hitsEntrance = (r: Rect, { room, openings }: Around) =>
  openings.some((o) => {
    if (!isDoor(o)) return false;
    const swing = doorSwing(o, room);
    return rectsOverlap(r, doorwayRect(o, room, DOORWAY_DEPTH)) || (swing.inward && rectIntersectsSwing(r, swing));
  });

/** 이 모서리에 두었을 때의 아쉬운 정도 */
function cornerCost(f: Furniture, around: Around): number {
  const { room, openings, furniture, frames, entryway } = around;
  const r = footprint(f);
  let cost = 0;
  if (hitsEntrance(r, around)) cost += 1000;
  if (entryway && rectsOverlap(r, entryway.rect)) cost += 600;
  const covered = (o: { wall: Wall; offset: number; width: number }) => {
    const span = alongWall(f, o.wall, room);
    return span ? Math.max(0, Math.min(span.to, o.offset + o.width) - Math.max(span.from, o.offset)) / o.width : 0;
  };
  for (const o of openings) {
    if (o.kind !== 'window') continue;
    const share = covered(o);
    if (share > 0) cost += o.veranda ? 500 : 100 + share * 300;
  }
  for (const o of frames) if (covered(o) > 0) cost += 15;
  const hit = furniture.filter((o) => footprintParts(o).some((p) => rectsOverlap(p, r)));
  cost += hit.filter((o) => isBuilt(o.type)).length * 400;
  cost += Math.min(4, hit.filter((o) => takesFloor(o.type) && !isBuilt(o.type)).length) * 35 + hit.filter((o) => isWallMounted(o.type)).length * 20;
  if (furniture.some((o) => isBuilt(o.type) && innerDoorway(o).some((p) => rectsOverlap(p, r)))) cost += 200;
  // 문 앞에 설 자리가 없거나, 방을 걸어 다닐 수 없게 끊는 자리
  if (bathDoorRoom(f, room) < BATH_FRONT + 10) cost += 300;
  if (cost < 1000 && blocksWalkway(f, room, openings, [...furniture.filter((o) => isBuilt(o.type)), f])) cost += 300;
  // 현관이 있으면 그 옆 모서리를 먼저
  const diag = Math.hypot(room.width, room.depth);
  const doors = openings.filter(isDoor).map((d) => rectGap(r, doorwayRect(d, room, 1)));
  const away = entryway ? rectGap(r, entryway.rect) : doors.length ? Math.min(...doors) : 0;
  return cost + (away / diag) * (entryway ? 200 : 60);
}

const ALIGNS: BathDoorAlign[] = ['left', 'center', 'right'];

/** 처음 다는 문: 방 가운데를 향한 면에, 안쪽 기구와 문 앞의 가구에 가장 덜 걸리는 자리로 */
function firstDoor(f: Furniture, around: Around): BathDoor {
  const { room, openings, furniture } = around;
  const main = centerSide(f, room);
  const sides = openSides(f, room).filter((side) => side === main || (side === 'N' || side === 'S' ? 'NS' : 'WE') !== (main === 'N' || main === 'S' ? 'NS' : 'WE'));
  let best = { door: { side: main, align: 'center', width: 70 } as BathDoor, cost: Infinity };
  for (const side of sides) {
    for (const align of ALIGNS) {
      for (const hinge of [undefined, 'right'] as const) {
        const door: BathDoor = { side, align, width: 70, ...(hinge && { hinge }) };
        const made = { ...f, bath: door };
        const front = bathFront(made);
        const inFront = furniture.filter((o) => takesFloor(o.type) && footprintParts(o).some((p) => rectsOverlap(p, front)));
        // 벽 끝에 낸 문은 가까운 옆벽 쪽에 경첩을 달아, 열어 둔 문짝이 벽에 붙어 서게
        const nearWall = align !== 'center' && (align === 'left') === (side === 'S' || side === 'W') === !hinge;
        const cost =
          bathPlan(made, room, openings).cost -
          (nearWall ? 5 : 0) +
          (side === main ? 0 : 45) +
          (bathDoorRoom(made, room) < BATH_FRONT ? 300 : 0) +
          (hitsEntrance(front, around) ? 60 : 0) +
          inFront.reduce((sum, o) => sum + (isBuilt(o.type) ? 200 : 14), 0);
        if (cost < best.cost - 0.01) best = { door, cost };
      }
    }
  }
  return best.door;
}

export function bathroomSpot(around: Around): Furniture {
  const { room } = around;
  const base = newBathroom(room);
  let best: { f: Furniture; cost: number } | null = null;
  for (const [a, b, late] of TRIES) {
    if (best && best.cost <= late) break;
    for (const [w, d] of [[a, b], [b, a]]) {
      if (w > room.width || d > room.depth) continue;
      for (const x of [w / 2, room.width - w / 2]) {
        for (const y of [d / 2, room.depth - d / 2]) {
          const spot: Furniture = { ...base, w, d, x, y };
          const f: Furniture = { ...spot, bath: { ...spot.bath!, side: centerSide(spot, room) } };
          const cost = late + (w > d ? SIDEWAYS : 0) + cornerCost(f, around);
          if (!best || cost < best.cost - 0.01) best = { f, cost };
        }
      }
    }
  }
  const { f } = best!;
  return { ...f, bath: firstDoor(f, around) };
}
