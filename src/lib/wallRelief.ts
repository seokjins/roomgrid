import type { WallPattern } from '../data/interiorCatalog';
import type { Rect, Room, Wall } from '../types/layout';

/**
 * 벽에서 실제로 튀어나오는 마감과 몰딩의 자리 계산 (순수 함수, 단위 cm · 벽 로컬 좌표).
 * 문·창문 구멍을 피해 나누므로 어떤 방 크기·개구부에서도 뚫고 나오지 않는다.
 */

/** 벽 로컬 좌표의 사각형 */
export interface WallRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** 걸레받이: 높이 · 두께 · 윗모서리 모따기 */
export const BASEBOARD = { height: 6.5, depth: 1.2, bevel: 0.4 } as const;
/** 슬림 문선: 문틀 바깥으로 보이는 폭 · 벽에서 나온 두께 */
export const CASING = { width: 0.9, depth: 1.3 } as const;

/** 템바보드 루버: 간격 · 간격에서 루버가 차지하는 비율 · 튀어나온 두께 */
export const LOUVER = { pitch: 3, fill: 1, depth: 1.1 } as const;

/** 웨인스코팅: 허리선 가운데 높이 · 폭 · 두께, 사각 몰딩 폭 · 두께, 몰딩끼리의 간격, 한 칸의 기준 폭 */
export const WAINSCOT = { rail: 95, railWidth: 5, railDepth: 1.8, molding: 3.2, depth: 1.3, gap: 7, panel: 72 } as const;

/** 벽에 거는 것(액자)과 벽에 겹쳐 그리는 옅은 빛·그늘을 벽면에서 띄울 거리 */
export const wallLift = (pattern: WallPattern): number => (pattern === 'tambour' ? LOUVER.depth + 0.1 : pattern === 'wainscot' ? WAINSCOT.railDepth + 0.1 : 0);

/** 스위치·콘센트를 붙일 면의 깊이: 웨인스코팅은 몰딩 사이의 평평한 벽 */
export const plateLift = (pattern: WallPattern): number => (pattern === 'tambour' ? LOUVER.depth : 0);

/** 벽에 바짝 붙인 가구가 루버·몰딩에 파묻히지 않도록 방 안쪽으로 밀어 낼 거리 */
export function reliefPush(r: Rect, room: Room, patternOf: (wall: Wall) => WallPattern): { x: number; y: number } {
  const need = (wall: Wall, gap: number) => Math.max(0, wallLift(patternOf(wall)) - Math.max(0, gap));
  const [w, e] = [need('W', r.x), need('E', room.width - r.x - r.w)];
  const [n, s] = [need('N', r.y), need('S', room.depth - r.y - r.h)];
  return { x: w && e ? 0 : w - e, y: n && s ? 0 : n - s };
}

const grow = (h: WallRect, by: number): WallRect => ({ u0: h.u0 - by, u1: h.u1 + by, v0: h.v0 - by, v1: h.v1 + by });

/** 템바보드 루버 하나하나의 자리. 걸레받이 위에서 천장까지, 문·창 테두리에서 정확히 잘림 */
export function louverRects(length: number, height: number, holes: WallRect[]): WallRect[] {
  const count = Math.max(1, Math.round(length / LOUVER.pitch));
  const pitch = length / count;
  const cuts = holes.map((h) => grow(h, CASING.width));
  const out: WallRect[] = [];
  for (let i = 0; i < count; i++) {
    const [a, b] = [i * pitch, (i + 1) * pitch];
    const near = cuts.filter((h) => h.u0 < b && h.u1 > a);
    const vs = [BASEBOARD.height, height, ...near.flatMap((h) => [h.v0, h.v1])].filter((v) => v >= BASEBOARD.height && v <= height).sort((p, q) => p - q);
    for (let k = 0; k < vs.length - 1; k++) {
      const [v0, v1] = [vs[k], vs[k + 1]];
      if (v1 - v0 < 0.5) continue;
      let [u0, u1] = [a, b];
      for (const h of near) {
        if (h.v0 >= v1 || h.v1 <= v0) continue;
        // 테두리에 걸친 루버는 남는 쪽만 좁게
        if (h.u0 - u0 >= u1 - h.u1) u1 = Math.min(u1, h.u0);
        else u0 = Math.max(u0, h.u1);
      }
      if (u1 - u0 > 0.6) out.push({ u0, u1, v0, v1 });
    }
  }
  return out;
}

export interface WainscotPlan {
  /** 사각 몰딩의 바깥 테두리 */
  frames: WallRect[];
  /** 허리선이 이어지는 구간 */
  rails: [number, number][];
}

/** 벽을 문·창문에서 나누고, 남은 폭마다 같은 크기의 칸으로 고르게 나눔 */
export function wainscotPlan(length: number, height: number, holes: WallRect[]): WainscotPlan {
  const { rail, railWidth, gap, panel, molding } = WAINSCOT;
  const low = { v0: BASEBOARD.height + gap, v1: rail - railWidth / 2 - gap };
  const high = { v0: rail + railWidth / 2 + gap - 1, v1: height - gap - 2 };
  const frames: WallRect[] = [];
  const fill = (u0: number, u1: number, v0: number, v1: number) => {
    const n = Math.max(1, Math.round((u1 - u0 - gap) / (panel + gap)));
    const w = (u1 - u0 - gap) / n - gap;
    if (w < molding * 3 || v1 - v0 < molding * 4) return;
    for (let i = 0; i < n; i++) {
      const a = u0 + gap + i * (w + gap);
      frames.push({ u0: a, u1: a + w, v0, v1 });
    }
  };
  let cursor = 0;
  const rails: [number, number][] = [];
  let from = 0;
  for (const h of [...holes].sort((a, b) => a.u0 - b.u0)) {
    fill(cursor, h.u0 - CASING.width, low.v0, low.v1);
    fill(cursor, h.u0 - CASING.width, high.v0, high.v1);
    // 창 아래 벽
    if (h.v0 > 0) fill(h.u0, h.u1, low.v0, Math.min(low.v1, h.v0 - gap));
    cursor = h.u1 + CASING.width;
    if (h.v0 - 3 < rail + railWidth / 2 && h.v1 + CASING.width > rail - railWidth / 2) {
      // 창턱은 구멍보다 조금 넓으므로 그만큼 더 띄움
      const side = h.v0 > 0 ? 3 : CASING.width;
      rails.push([from, h.u0 - side]);
      from = h.u1 + side;
    }
  }
  fill(cursor, length, low.v0, low.v1);
  fill(cursor, length, high.v0, high.v1);
  rails.push([from, length]);
  return { frames, rails: rails.filter(([a, b]) => b - a > 2) };
}
