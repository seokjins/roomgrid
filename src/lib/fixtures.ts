import { isFloorDecor } from '../data/furnitureCatalog';
import type { DoorOpening, Furniture, Opening, Room, Wall, WallFrame } from '../types/layout';
import { pickFrameSpots, pickPlantSpot } from './decor';
import { footprint, hingeAtStart } from './geometry';
import { treatmentOf, wallLength } from './openings';

/**
 * 벽에 붙는 작은 건축 요소(조명 스위치·콘센트)의 자동 배치.
 * 도면·충돌·저장과 무관한 순수 장식이며, 가구를 옮기면 가려지지 않는 자리로 다시 잡는다. (순수 함수, 단위 cm)
 */
export interface Fixture {
  kind: 'switch' | 'outlet';
  wall: Wall;
  /** 벽 시작점에서 판 가운데까지 (문·창문 offset 과 같은 기준) */
  along: number;
  /** 바닥에서 판 가운데까지 */
  height: number;
}

/** 판 크기 */
export const PLATE = { switch: { w: 7.4, h: 11.8 }, outlet: { w: 12.2, h: 7.6 } } as const;
const SWITCH_HEIGHT = 120;
const OUTLET_HEIGHT = 30;
/** 스위치를 문틀에서 띄우는 거리 후보 */
const FROM_DOOR = [14, 18, 24, 32];
/** 콘센트를 가구 옆에서 띄우는 거리 후보 */
const FROM_ITEM = [10, 18, 28];
/** 등 뒤의 벽이 이보다 멀면 벽에 붙인 가구가 아님 */
const NEAR_WALL = 40;
/** 이보다 가까운 두 번째 콘센트는 만들지 않음 */
const APART = 60;

const BACK: Wall[] = ['N', 'E', 'S', 'W'];

/** 벽 위에서 판을 놓을 수 없는 사각형 */
interface Blocked {
  wall: Wall;
  from: number;
  to: number;
  low: number;
  high: number;
}

/** 가구와 네 벽 사이의 거리 · 그 벽을 따라 차지하는 구간 */
function against(item: Pick<Furniture, 'x' | 'y' | 'w' | 'd' | 'rotation'>, wall: Wall, room: Room) {
  const r = footprint(item as Furniture);
  const gap = { N: r.y, S: room.depth - r.y - r.h, W: r.x, E: room.width - r.x - r.w }[wall];
  const [from, to] = wall === 'N' || wall === 'S' ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
  return { gap, from, to };
}

/** 다리만 있어 아래가 훤히 보이는 가구 */
const seeThrough = (f: Furniture) => f.type === 'desk' || f.type === 'cornerDesk';

function obstacles(room: Room, openings: Opening[], furniture: Furniture[], frames: WallFrame[]): Blocked[] {
  const out: Blocked[] = [];
  for (const o of openings) {
    const drawn = o.kind === 'window' && treatmentOf(o) === 'chiffon';
    const [side, low, high] = o.kind === 'door' ? [8, 0, o.height + 8] : drawn ? [20, 0, room.wallHeight] : [9, o.sillHeight - 9, o.sillHeight + o.height + 9];
    out.push({ wall: o.wall, from: o.offset - side, to: o.offset + o.width + side, low, high });
  }
  for (const f of furniture) {
    if (isFloorDecor(f.type)) continue;
    for (const wall of BACK) {
      const { gap, from, to } = against(f, wall, room);
      if (gap <= 30) out.push({ wall, from, to, low: seeThrough(f) ? f.h - 8 : 0, high: f.h });
    }
  }
  if (frames.length) for (const f of frames) out.push({ wall: f.wall, from: f.offset - 3, to: f.offset + f.width + 3, low: f.mountHeight - 3, high: f.mountHeight + f.height + 3 });
  else for (const f of pickFrameSpots(room, openings, furniture)) out.push({ wall: f.wall, from: f.offset - f.width / 2 - 3, to: f.offset + f.width / 2 + 3, low: 155 - f.height / 2 - 3, high: 155 + f.height / 2 + 3 });
  // 자동으로 놓이는 창가 화분 뒤
  const plant = pickPlantSpot(room, openings, furniture);
  if (plant) for (const wall of BACK) {
    const { gap, from, to } = against({ ...plant, w: 34, d: 34, rotation: 0 }, wall, room);
    if (gap <= 30) out.push({ wall, from, to, low: 0, high: 70 });
  }
  return out;
}

export function pickFixtures(room: Room, openings: Opening[], furniture: Furniture[], frames: WallFrame[]): Fixture[] {
  const blocked = obstacles(room, openings, furniture, frames);
  const free = ({ kind, wall, along, height }: Fixture) => {
    const { w, h } = PLATE[kind];
    const [a, b] = [along - w / 2, along + w / 2];
    if (a < 4 || b > wallLength(wall, room) - 4) return false;
    return !blocked.some((o) => o.wall === wall && o.from < b && o.to > a && o.low < height + h / 2 && o.high > height - h / 2);
  };
  const out: Fixture[] = [];

  // 스위치: 문이 열리는 쪽(손잡이 쪽) 벽. 막혀 있으면 경첩 쪽
  for (const door of openings.filter((o): o is DoorOpening => o.kind === 'door')) {
    const after = hingeAtStart(door);
    const spots = [after, !after].flatMap((end) => FROM_DOOR.map((d): Fixture => ({ kind: 'switch', wall: door.wall, along: end ? door.offset + door.width + d : door.offset - d, height: SWITCH_HEIGHT })));
    const spot = spots.find(free);
    if (spot) out.push(spot);
  }

  // 콘센트: 침대(협탁)와 책상 등 뒤의 벽, 가구 바로 옆에서 눈에 보이는 자리
  const bedside = furniture.find((f) => f.type === 'nightstand') ?? furniture.find((f) => f.type === 'bed' || f.type === 'mattress' || f.type === 'sofabed');
  const desk = furniture.find(seeThrough);
  for (const item of [bedside, desk]) {
    if (!item) continue;
    const back = BACK[(((item.rotation / 90) % 4) + 4) % 4];
    const wall = [back, ...BACK].find((w) => against(item, w, room).gap <= NEAR_WALL);
    if (!wall) continue;
    const { from, to } = against(item, wall, room);
    const beside = FROM_ITEM.flatMap((d) => [to + d, from - d]);
    const under = seeThrough(item) ? [to - 22, from + 22, (from + to) / 2] : [];
    const spot = [...beside, ...under].map((along): Fixture => ({ kind: 'outlet', wall, along, height: OUTLET_HEIGHT })).find(free);
    if (spot && !out.some((o) => o.kind === 'outlet' && o.wall === spot.wall && Math.abs(o.along - spot.along) < APART)) out.push(spot);
  }
  return out;
}
