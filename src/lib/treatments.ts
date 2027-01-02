import { isStructure, takesFloor } from '../data/furnitureCatalog';
import type { CurtainState, Furniture, Opening, Room, Wall, WindowOpening, WindowTreatment } from '../types/layout';
import { footprintParts, placeRect, tableUnder, topOf } from './footprints';
import { besideWall, footprint, partIn, rectsOverlap, wallFrame } from './geometry';
import { treatmentOf } from './openings';

/** 커튼·블라인드가 창을 덮는 모양 (순수 함수, 단위 cm · 벽 로컬 좌표) */

/** 창 높이에서 위쪽으로 내려온 비율: 우드 블라인드 45% · 롤스크린 58% */
export const BLIND_DROP = 0.45;
export const ROLLER_DROP = 0.58;

/** 쉬폰: 비치는 속커튼 · 암막: 두꺼운 겉커튼 */
export type Cloth = 'sheer' | 'blackout';

export const isCurtain = (t: WindowTreatment) => t === 'chiffon' || t === 'blackout' || t === 'double';
/** 색을 고를 수 있는 커튼 */
export const hasBlackout = (t: WindowTreatment) => t === 'blackout' || t === 'double';
export const curtainStateOf = (win: Pick<WindowOpening, 'curtainState'>): CurtainState => win.curtainState ?? 'open';

/** 커튼 한 겹: 벽에서 띄운 거리 · 주름 깊이(물결의 진폭) · 한쪽 폭이 창을 덮는 비율(열림·반열림·닫힘) */
interface Layer {
  cloth: Cloth;
  z: number;
  fold: number;
  cover: Record<CurtainState, number>;
}
// 창턱 코가 벽 앞으로 3.2cm 나와 있으므로 그 바로 앞에 걸림
const LAYERS: Partial<Record<WindowTreatment, Layer[]>> = {
  chiffon: [{ cloth: 'sheer', z: 6, fold: 1.7, cover: { open: 0.31, half: 0.42, closed: 0.5 } }],
  blackout: [{ cloth: 'blackout', z: 6.4, fold: 2, cover: { open: 0.1, half: 0.25, closed: 0.5 } }],
  double: [
    { cloth: 'sheer', z: 5.1, fold: 1.1, cover: { open: 0.31, half: 0.42, closed: 0.5 } },
    { cloth: 'blackout', z: 9.4, fold: 1.8, cover: { open: 0.1, half: 0.19, closed: 0.5 } },
  ],
};
const layersOf = (win: Pick<WindowOpening, 'treatment'>) => LAYERS[treatmentOf(win)] ?? [];
/** 주름 끝까지 벽에서 나온 거리 */
const reachOf = (layers: Layer[]) => layers.reduce((max, l) => Math.max(max, l.z + l.fold * 1.5), 0);

/**
 * 창이 가려진 정도.
 *  u0~v1 = 가리지 않고 트인 부분 (가로 0~1, 아래에서 위로 0~1) · sky = 창 전체로 드는 하늘빛의 비율
 *  sun = 방에 되튀는 햇살의 비율 · beam = 허공에 보이는 빛줄기의 진하기 · room = 방 전체 밝기의 비율
 */
interface Cover {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  sky: number;
  sun: number;
  beam: number;
  room: number;
}
const FULL: Cover = { u0: 0, u1: 1, v0: 0, v1: 1, sky: 1, sun: 1, beam: 1, room: 1 };
const COVER: Record<Exclude<WindowTreatment, 'chiffon' | 'blackout' | 'double'>, Cover> = {
  none: FULL,
  blind: { ...FULL, v1: 1 - BLIND_DROP, sky: 0.74 },
  roller: { ...FULL, v1: 1 - ROLLER_DROP, sky: 0.7 },
};
const clearBetween = (side: number) => ({ ...FULL, u0: side, u1: 1 - side });
const CURTAIN_COVER: Record<'chiffon' | 'blackout' | 'double', Record<CurtainState, Cover>> = {
  // 닫아도 빛이 천을 지나 부드럽게 퍼짐
  chiffon: {
    open: { ...clearBetween(0.31), sky: 0.88 },
    half: { ...clearBetween(0.42), sky: 0.82, sun: 0.88 },
    closed: { ...FULL, sky: 0.75, sun: 0.75, beam: 0.5 },
  },
  blackout: {
    open: { ...clearBetween(0.1), sky: 0.9, sun: 0.9 },
    half: { ...clearBetween(0.25), sky: 0.55, sun: 0.55, room: 0.78 },
    closed: { ...FULL, sky: 0.12, sun: 0.12, beam: 0, room: 0.48 },
  },
  double: {
    open: { ...clearBetween(0.31), sky: 0.84, sun: 0.88 },
    half: { ...clearBetween(0.42), sky: 0.52, sun: 0.52, room: 0.76 },
    closed: { ...FULL, sky: 0.11, sun: 0.11, beam: 0, room: 0.48 },
  },
};

export function coverOf(win: Pick<WindowOpening, 'treatment' | 'curtainState'>): Cover {
  const t = treatmentOf(win);
  return t === 'chiffon' || t === 'blackout' || t === 'double' ? CURTAIN_COVER[t][curtainStateOf(win)] : COVER[t];
}

/** 암막 커튼으로 어두워진 방의 밝기 0~1. 창이 여럿이면 넓이만큼 나눠 셈. 암막을 치지 않은 방은 1 */
export function roomDimming(openings: Opening[]): number {
  let area = 0;
  let lit = 0;
  for (const o of openings) {
    if (o.kind !== 'window') continue;
    area += o.width * o.height;
    lit += o.width * o.height * coverOf(o).room;
  }
  return area > 0 ? lit / area : 1;
}

/** 햇살이 그대로 들어오는 부분만 남긴 창 */
export function clearWindow(win: WindowOpening): WindowOpening {
  const c = coverOf(win);
  return {
    ...win,
    offset: win.offset + win.width * c.u0,
    width: win.width * (c.u1 - c.u0),
    sillHeight: win.sillHeight + win.height * c.v0,
    height: win.height * (c.v1 - c.v0),
  };
}

/** 가구가 없을 때 양쪽 커튼이 차지하는 구간: 창 바깥으로 조금 더 나가고, 닫으면 가운데에서 살짝 겹침 */
function panelsOf(cover: number, u0: number, u1: number, wallLength: number): [[number, number], [number, number]] {
  const w = u1 - u0;
  const spill = Math.min(16, w * 0.16);
  const lap = cover >= 0.5 ? 0.8 : 0;
  return [
    [Math.max(2, u0 - spill), u0 + w * cover + lap],
    [u1 - w * cover - lap, Math.min(wallLength - 2, u1 + spill)],
  ];
}

/** 커튼 앞에 놓인 가구. 벽을 따라 [from, to], 높이, 벽과의 틈 (cm) */
export interface Neighbor {
  from: number;
  to: number;
  h: number;
  gap: number;
}

/** 드리운 천 한 폭 */
export interface Drape {
  cloth: Cloth;
  /** 벽을 따라 [from, to] */
  from: number;
  to: number;
  pleats: number;
  z: number;
  fold: number;
  /** 다 펼친 폭인지. 모아 둔 천은 허리가 살짝 잘록함 */
  spread: boolean;
  /** 천이 뒤로 지나가는 가구 */
  behind: Neighbor[];
}

/** 이 높이부터는 커튼을 옆으로 모아 비킴. 그보다 낮은 가구는 천이 가구 뒤로 내려감 */
export const TALL_NEIGHBOR = 110;
/** 비켜난 커튼과 가구 사이 · 이보다 좁아지면 모으지 않고 가구 뒤로 내림 */
const CLEAR = 1;
const NARROWEST = 10;
/** 주름 하나의 폭: 펼쳤을 때 · 가장 촘촘히 모았을 때 */
const PLEAT: Record<Cloth, [number, number]> = { sheer: [8.8, 2.6], blackout: [11, 3.1] };

/** 매트리스보다 높이 솟은 침대 헤드보드 (3D 침대와 같은 치수) */
const headboard = (f: Furniture) => (f.type === 'bed' ? [{ r: placeRect({ x: -f.w / 2 - 1.5, y: -f.d / 2, w: f.w + 3, h: 10 }, f), h: f.h + 47 }] : []);

/** 천이 비켜야 하는 높이. 상판 위의 스탠드는 가벼우므로 천을 옆으로 모으지 않고 스탠드 뒤로 내림 */
const reachUp = (f: Furniture, furniture: Furniture[]) => {
  const table = tableUnder(f, furniture);
  return table ? Math.min(TALL_NEIGHBOR - 1, topOf(table) + f.h) : f.h;
};

function neighbors(win: WindowOpening, span: [number, number], reach: number, wallLength: number, flip: boolean, room: Room, furniture: Furniture[]): Neighbor[] {
  const { origin, dir, normal } = wallFrame(win.wall, room);
  const ends = flip ? [wallLength - span[1], wallLength - span[0]] : span;
  const at = (o: number, n: number) => ({ x: origin.x + dir.x * o + normal.x * n, y: origin.y + dir.y * o + normal.y * n });
  const [p, q] = [at(ends[0], 0), at(ends[1], reach)];
  const strip = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
  return furniture.flatMap((f) =>
    !takesFloor(f.type) || isStructure(f.type)
      ? []
      : [...footprintParts(f).map((r) => ({ r, h: reachUp(f, furniture) })), ...headboard(f)]
          .filter(({ r }) => rectsOverlap(r, strip))
          .map(({ r: whole, h }) => {
            // 비스듬한 가구는 커튼 자리까지 들어온 모서리만
            const r = partIn(whole, strip) ?? whole;
            const along = [r.x, r.x + r.w].flatMap((x) => [r.y, r.y + r.h].map((y) => (x - origin.x) * dir.x + (y - origin.y) * dir.y));
            const out = [r.x, r.x + r.w].flatMap((x) => [r.y, r.y + r.h].map((y) => (x - origin.x) * normal.x + (y - origin.y) * normal.y));
            const [a, b] = [Math.min(...along), Math.max(...along)];
            return { from: flip ? wallLength - b : a, to: flip ? wallLength - a : b, h, gap: Math.max(0, Math.min(...out)) };
          }),
  );
}

/**
 * 키 큰 가구가 닿은 쪽에서 창 안쪽으로 모은 구간. 왼쪽 폭 기준이며 오른쪽 폭은 좌우를 뒤집어 부름.
 * 모을 자리가 없으면 (가구가 창을 거의 다 덮으면) null → 제자리에 걸어 두고 가구 뒤로 내림
 */
function gather([a, b]: [number, number], middle: number, closed: boolean, tall: [number, number][]): [number, number] | null {
  const blocks = [...tall].sort((p, q) => p[0] - q[0]);
  let from = a;
  for (const [p, q] of blocks) if (p < from + NARROWEST && q > from) from = q + CLEAR;
  let to = closed ? b : Math.max(b, from + Math.max(NARROWEST, (b - a) * 0.5));
  for (const [p, q] of blocks) if (p < to && q >= to - NARROWEST && p > from) to = p - CLEAR;
  return to - from >= NARROWEST && to <= Math.max(b, middle) ? [from, to] : null;
}

/** 창 하나에 드리운 천들. 키 큰 가구가 가장자리에 닿으면 그쪽 폭을 창 안쪽으로 촘촘히 모음 */
export function drapesOf(win: WindowOpening, hole: { u0: number; u1: number }, wallLength: number, flip: boolean, room: Room, furniture: Furniture[]): Drape[] {
  const layers = layersOf(win);
  if (!layers.length) return [];
  const state = curtainStateOf(win);
  const [[left], [, right]] = panelsOf(0.5, hole.u0, hole.u1, wallLength);
  const near = neighbors(win, [left, right], reachOf(layers), wallLength, flip, room, furniture);
  const tall = near.filter((n) => n.h >= TALL_NEIGHBOR).map((n): [number, number] => [n.from, n.to]);
  const middle = (hole.u0 + hole.u1) / 2;
  const closed = state === 'closed';
  return layers.flatMap(({ cloth, z, fold, cover }) => {
    const [a, b] = panelsOf(cover[state], hole.u0, hole.u1, wallLength);
    const mirror = ([p, q]: [number, number]): [number, number] => [-q, -p];
    const moved = tall.length ? gather(mirror(b), -middle, closed, tall.map(mirror)) : null;
    const sides: [number, number][] = [(tall.length && gather(a, middle, closed, tall)) || a, (moved && mirror(moved)) || b];
    return sides.map(([from, to], i): Drape => {
      const width = to - from;
      const wanted = cloth === 'blackout' ? middle - left : [a, b][i][1] - [a, b][i][0];
      const [loose, tight] = PLEAT[cloth];
      return {
        cloth,
        from,
        to,
        pleats: Math.max(3, Math.min(Math.round(wanted / loose), Math.floor(width / tight))),
        z,
        fold,
        spread: closed,
        behind: near.filter((n) => n.from < to - 0.5 && n.to > from + 0.5),
      };
    });
  });
}

/** 레일이 지나가는 구간: 커튼을 어디로 모으든 창 전체를 지남 */
export const railOf = (hole: { u0: number; u1: number }, wallLength: number): [number, number] => {
  const [[from], [, to]] = panelsOf(0.5, hole.u0, hole.u1, wallLength);
  return [from, to];
};

const ramp = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** 가구 윗면에서 이만큼 위부터 천이 벽 쪽으로 눕기 시작 · 가구 옆으로는 이만큼에 걸쳐 펴짐 */
export const TUCK_RISE = 12;
const TUCK_SIDE = 7;

/** 이 자리(벽을 따라 u, 높이 v)에서 천을 벽 쪽으로 눕히는 비율: 1 = 그대로, 0 에 가까울수록 벽에 붙음 */
export function tuckAt(u: number, v: number, behind: Neighbor[], front: number): number {
  let keep = 1;
  for (const n of behind) {
    const flat = Math.min(1, Math.max(1, n.gap - 0.5) / front);
    const side = ramp(n.from - TUCK_SIDE, n.from - 0.5, u) * (1 - ramp(n.to + 0.5, n.to + TUCK_SIDE, u));
    const down = 1 - ramp(n.h + 0.5, n.h + TUCK_RISE, v);
    keep = Math.min(keep, 1 - (1 - flat) * side * down);
  }
  return keep;
}

/** 커튼의 가장 앞쪽까지의 거리 */
export const frontOf = (win: Pick<WindowOpening, 'treatment'>) => reachOf(layersOf(win));

/** 가구 기준 [뒤, 오른쪽, 앞, 왼쪽] 순서 (회전 0° 일 때 위·오른쪽·아래·왼쪽 벽을 보는 면) */
export type Sides = [number, number, number, number];
const WALL_ORDER: Wall[] = ['N', 'E', 'S', 'W'];

/**
 * 창가에 붙인 가구 윗면을 커튼이 지나가는 깊이 (cm, 면별).
 * 책상 스탠드를 그만큼 커튼 앞으로 당겨 놓아 천을 뚫지 않게 한다.
 */
export function curtainOver(item: Furniture, room: Room, openings: Opening[]): Sides {
  const out: Sides = [0, 0, 0, 0];
  const r = footprint(item);
  for (const win of openings) {
    if (win.kind !== 'window' || !isCurtain(treatmentOf(win))) continue;
    const flat = win.wall === 'N' || win.wall === 'S';
    const layers = layersOf(win);
    // 주름이 흔들리는 만큼 여유
    const reach = reachOf(layers) + 1.5;
    const beside = besideWall(r, win.wall, room, reach);
    if (!beside) continue;
    const { gap, from: a, to: b } = beside;
    const over = reach - gap;
    const length = flat ? room.width : room.depth;
    if (over <= 0 || !layers.some((l) => panelsOf(l.cover[curtainStateOf(win)], win.offset, win.offset + win.width, length).some((p) => p[0] < b && p[1] > a))) continue;
    // 비스듬하면 그 벽을 가장 마주 보는 면
    const side = (WALL_ORDER.indexOf(win.wall) - Math.round(item.rotation / 90) + 8) % 4;
    out[side] = Math.max(out[side], over);
  }
  return out;
}
