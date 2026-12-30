import { isStructure, takesFloor } from '../data/furnitureCatalog';
import type { Furniture, Opening, Room, Wall, WindowOpening, WindowTreatment } from '../types/layout';
import { footprintParts } from './footprints';
import { footprint, rectsOverlap, wallFrame } from './geometry';
import { treatmentOf } from './openings';

/** 커튼·블라인드가 창을 덮는 모양 (순수 함수, 단위 cm · 벽 로컬 좌표) */

/** 커튼이 벽에서 떨어진 폭: 창대가 튀어나온 창은 그 앞으로 */
const CURTAIN_REACH = 18;

/** 창 높이에서 위쪽으로 내려온 비율: 우드 블라인드 45% · 롤스크린 58% */
export const BLIND_DROP = 0.45;
export const ROLLER_DROP = 0.58;

/** 창에서 가리지 않고 트인 부분의 비율 (가로 0~1, 아래에서 위로 0~1)과 창 전체로 드는 하늘빛의 비율 */
const COVER: Record<WindowTreatment, { u0: number; u1: number; v0: number; v1: number; sky: number }> = {
  none: { u0: 0, u1: 1, v0: 0, v1: 1, sky: 1 },
  // 양쪽 커튼 사이로 트인 가운데
  chiffon: { u0: 0.31, u1: 0.69, v0: 0, v1: 1, sky: 0.88 },
  blind: { u0: 0, u1: 1, v0: 0, v1: 1 - BLIND_DROP, sky: 0.74 },
  roller: { u0: 0, u1: 1, v0: 0, v1: 1 - ROLLER_DROP, sky: 0.7 },
};

export const coverOf = (win: Pick<WindowOpening, 'treatment'>) => COVER[treatmentOf(win)];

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

/** 양쪽 커튼이 차지하는 구간 (벽 로컬 cm): 창 바깥으로 조금 더 나가고, 가운데는 트임 */
export function curtainPanels(u0: number, u1: number, wallLength: number): [number, number][] {
  const w = u1 - u0;
  const spill = Math.min(16, w * 0.16);
  return [
    [Math.max(2, u0 - spill), u0 + w * COVER.chiffon.u0],
    [u0 + w * COVER.chiffon.u1, Math.min(wallLength - 2, u1 + spill)],
  ];
}

/**
 * 커튼 아랫단 높이. 바닥까지 늘어뜨리되 그 자리에 가구가 있으면
 * 창대 조금 아래, 또는 가구 바로 위에서 끝나 가구를 뚫지 않는다.
 */
export function curtainBottom(win: WindowOpening, panel: [number, number], wallLength: number, flip: boolean, room: Room, furniture: Furniture[]): number {
  const [a, b] = flip ? [wallLength - panel[1], wallLength - panel[0]] : panel;
  const { origin, dir, normal } = wallFrame(win.wall, room);
  const xs = [a, b].flatMap((o) => [0, CURTAIN_REACH].map((n) => origin.x + dir.x * o + normal.x * n));
  const ys = [a, b].flatMap((o) => [0, CURTAIN_REACH].map((n) => origin.y + dir.y * o + normal.y * n));
  const strip = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const tall = furniture
    .filter((f) => takesFloor(f.type) && !isStructure(f.type) && footprintParts(f).some((r) => rectsOverlap(r, strip)))
    .reduce((h, f) => Math.max(h, f.h), 0);
  if (!tall) return 1.5;
  return Math.min(room.wallHeight - 25, Math.max(tall + 3, win.sillHeight - 14));
}

/** 가구 기준 [뒤, 오른쪽, 앞, 왼쪽] 순서 (회전 0° 일 때 위·오른쪽·아래·왼쪽 벽을 보는 면) */
export type Sides = [number, number, number, number];
const WALL_ORDER: Wall[] = ['N', 'E', 'S', 'W'];

/**
 * 창가에 붙인 가구 윗면을 커튼이 지나가는 깊이 (cm, 면별).
 * 책상 위 노트북·스탠드를 그만큼 커튼 앞으로 당겨 놓아 천을 뚫지 않게 한다.
 */
export function curtainOver(item: Furniture, room: Room, openings: Opening[]): Sides {
  const out: Sides = [0, 0, 0, 0];
  const r = footprint(item);
  for (const win of openings) {
    if (win.kind !== 'window' || treatmentOf(win) !== 'chiffon') continue;
    const flat = win.wall === 'N' || win.wall === 'S';
    const [a, b] = flat ? [r.x, r.x + r.w] : [r.y, r.y + r.h];
    const gap = { N: r.y, W: r.x, S: room.depth - r.y - r.h, E: room.width - r.x - r.w }[win.wall];
    // 주름이 아래로 갈수록 퍼지는 만큼 2cm 여유
    const over = CURTAIN_REACH + 2 - gap;
    if (over <= 0 || !curtainPanels(win.offset, win.offset + win.width, flat ? room.width : room.depth).some((p) => p[0] < b && p[1] > a)) continue;
    const side = (WALL_ORDER.indexOf(win.wall) - item.rotation / 90 + 4) % 4;
    out[side] = Math.max(out[side], over);
  }
  return out;
}
