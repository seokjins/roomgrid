import type { WallPattern } from '../data/interiorCatalog';
import { takesFloor } from '../data/furnitureCatalog';
import type { DoorOpening, Furniture, Opening, Room, Wall, WallFrame } from '../types/layout';
import { wallSpan } from './wallSpan';
import { footprintParts, withoutRiders } from './footprints';
import { hingeAtStart } from './geometry';
import { treatmentOf, wallLength } from './openings';
import { isCurtain } from './treatments';
import { CASING, WAINSCOT, wainscotPlan, type WallRect } from './wallRelief';

/**
 * 벽 설비(조명 스위치 · 온도조절기 · 콘센트)의 자동 배치.
 * 실제 집처럼 자리는 문·창문만 보고 정해져 있고, 가구가 가리는 것만 그 자리에서 숨긴다.
 * 도면·충돌 진단·저장과 무관한 순수 장식. (순수 함수, 단위 cm)
 */
export type FixtureKind = 'switch' | 'thermostat' | 'outlet';

export interface Fixture {
  kind: FixtureKind;
  wall: Wall;
  /** 벽 시작점에서 판 가운데까지 (문·창문 offset 과 같은 기준) */
  along: number;
  /** 바닥에서 판 가운데까지 */
  height: number;
}

/** 판 크기 */
export const PLATE: Record<FixtureKind, { w: number; h: number }> = {
  switch: { w: 7.2, h: 11.6 },
  thermostat: { w: 8.8, h: 8.8 },
  outlet: { w: 12, h: 7.4 },
};
const HEIGHT: Record<FixtureKind, number> = { switch: 110, thermostat: 138, outlet: 30 };
/** 스위치를 문틀에서 띄우는 거리 후보 */
const FROM_DOOR = [20, 22, 18, 25];
/** 웨인스코팅에서는 액자 몰딩의 아래 테두리를 피해 스위치를 이만큼까지 올려 봄 */
const RAISE = [0, 4, 7, 10];
/** 콘센트를 두는 자리 후보 (벽 길이에 대한 비율) */
const OUTLET_AT = [0.68, 0.32, 0.76, 0.24, 0.6, 0.4, 0.5, 0.85, 0.15];
const OUTLETS = { min: 2, max: 3 };
/** 이만큼 앞까지 가구가 있으면 가려진 것으로 봄 */
const COVERED = 15;

const WALLS: Wall[] = ['N', 'E', 'S', 'W'];

const plateRect = ({ kind, along, height }: Fixture): WallRect => {
  const { w, h } = PLATE[kind];
  return { u0: along - w / 2, u1: along + w / 2, v0: height - h / 2, v1: height + h / 2 };
};
const overlaps = (a: WallRect, b: WallRect, pad = 0) => a.u0 < b.u1 + pad && a.u1 > b.u0 - pad && a.v0 < b.v1 + pad && a.v1 > b.v0 - pad;

const openingRect = (o: Opening): WallRect => {
  // 커튼은 창 바깥까지 바닥 가까이 드리움
  if (o.kind === 'window' && isCurtain(treatmentOf(o))) return { u0: o.offset - 20, u1: o.offset + o.width + 20, v0: 0, v1: 400 };
  return o.kind === 'door' ? { u0: o.offset, u1: o.offset + o.width, v0: 0, v1: o.height } : { u0: o.offset, u1: o.offset + o.width, v0: o.sillHeight, v1: o.sillHeight + o.height };
};

/** 웨인스코팅 몰딩에 걸치면 판이 비뚤게 뜨므로 몰딩 사이 평평한 자리만 */
function onMolding(rect: WallRect, wall: Wall, room: Room, openings: Opening[]): boolean {
  const length = wallLength(wall, room);
  const flip = wall === 'S' || wall === 'W';
  const local = (r: WallRect): WallRect => {
    const [u0, u1] = wallSpan(r.u0, r.u1 - r.u0, length, flip);
    return { ...r, u0, u1 };
  };
  const holes = openings
    .filter((o) => o.wall === wall)
    .map((o) => local(o.kind === 'door' ? openingRect(o) : { u0: o.offset, u1: o.offset + o.width, v0: o.sillHeight, v1: o.sillHeight + o.height }))
    .sort((a, b) => a.u0 - b.u0);
  const { frames, rails } = wainscotPlan(length, room.wallHeight, holes);
  const r = local(rect);
  const m = WAINSCOT.molding;
  const { rail, railWidth } = WAINSCOT;
  return (
    frames.some((f) => overlaps(r, f, 0.5) && !(r.u0 > f.u0 + m && r.u1 < f.u1 - m && r.v0 > f.v0 + m && r.v1 < f.v1 - m)) ||
    rails.some(([a, b]) => overlaps(r, { u0: a, u1: b, v0: rail - railWidth / 2, v1: rail + railWidth / 2 }, 0.5))
  );
}

/** 문·창문만 보고 정한 설비 자리 */
function plan(room: Room, openings: Opening[], patternOf: (wall: Wall) => WallPattern): Fixture[] {
  const fits = (f: Fixture) => {
    const r = plateRect(f);
    if (r.u0 < 4 || r.u1 > wallLength(f.wall, room) - 4) return false;
    if (openings.some((o) => o.wall === f.wall && overlaps(r, openingRect(o), CASING.width + 2))) return false;
    return patternOf(f.wall) !== 'wainscot' || !onMolding(r, f.wall, room, openings);
  };
  const out: Fixture[] = [];

  // 문이 열리는 쪽(손잡이 쪽) 벽에 스위치, 그 위에 온도조절기 하나. 벽이 모자라면 경첩 쪽
  for (const door of openings.filter((o): o is DoorOpening => o.kind === 'door')) {
    const after = hingeAtStart(door);
    const raise = patternOf(door.wall) === 'wainscot' ? RAISE : [0];
    const spots = [after, !after].flatMap((end) =>
      raise.flatMap((up) =>
        FROM_DOOR.map((d): Fixture => ({ kind: 'switch', wall: door.wall, along: end ? door.offset + door.width + CASING.width + d : door.offset - CASING.width - d, height: HEIGHT.switch + up })),
      ),
    );
    const spot = spots.find(fits);
    if (!spot || out.some((o) => o.wall === spot.wall && overlaps(plateRect(o), plateRect(spot), 20))) continue;
    out.push(spot);
    const above: Fixture = { ...spot, kind: 'thermostat', height: HEIGHT.thermostat };
    if (!out.some((o) => o.kind === 'thermostat') && fits(above)) out.push(above);
  }

  // 콘센트: 문·창문이 없는 벽마다 하나. 그런 벽이 하나뿐이면 다른 벽에서 보탬
  const plain = WALLS.filter((w) => !openings.some((o) => o.wall === w));
  let count = 0;
  for (const wall of [...plain, ...WALLS.filter((w) => !plain.includes(w))]) {
    if (count >= (plain.includes(wall) ? OUTLETS.max : OUTLETS.min)) break;
    const spot = OUTLET_AT.map((k): Fixture => ({ kind: 'outlet', wall, along: wallLength(wall, room) * k, height: HEIGHT.outlet })).find((f) => fits(f) && !out.some((o) => o.wall === wall && overlaps(plateRect(o), plateRect(f), 10)));
    if (!spot) continue;
    out.push(spot);
    count++;
  }
  return out;
}

/** 가구(3D 상자)가 설비와 겹치거나 바로 앞을 가리는지 */
function coveredBy(f: Fixture, item: Furniture, room: Room): boolean {
  if (!takesFloor(item.type)) return false;
  const r = plateRect(f);
  if (r.v0 >= item.h) return false;
  return footprintParts(item).some((p) => {
    const gap = { N: p.y, S: room.depth - p.y - p.h, W: p.x, E: room.width - p.x - p.w }[f.wall];
    const [from, to] = f.wall === 'N' || f.wall === 'S' ? [p.x, p.x + p.w] : [p.y, p.y + p.h];
    return gap <= COVERED && from < r.u1 && to > r.u0;
  });
}

/** 지금 보여 줄 설비: 가구나 액자가 가리는 것만 빠지고, 치우면 제자리에 다시 나타남 */
export function pickFixtures(room: Room, openings: Opening[], furniture: Furniture[], frames: WallFrame[], patternOf: (wall: Wall) => WallPattern): Fixture[] {
  const items = withoutRiders(furniture);
  return plan(room, openings, patternOf).filter((f) => {
    const r = plateRect(f);
    if (frames.some((p) => p.wall === f.wall && overlaps(r, { u0: p.offset, u1: p.offset + p.width, v0: p.mountHeight, v1: p.mountHeight + p.height }, 3))) return false;
    return !items.some((item) => coveredBy(f, item, room));
  });
}
