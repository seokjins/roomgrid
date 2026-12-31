import type { CeilingLightType, LightPower, Opening, Room, Wall } from '../types/layout';

/** 천장 조명 배치와 점등 (순수 함수, 단위 m · 방 중심 원점) */

const M = (cm: number) => cm / 100;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** 천장 테두리 마이너스 몰딩: 벽과 천장판 사이에 비워 두는 틈 */
export const SHADOW_GAP = 0.012;
/** 간접조명 LED 의 색: 웜화이트 2850K */
export const COVE_COLOR = '#ffc07c';
/** 커튼박스(간접등 홈)가 벽에서 나온 폭 · 천장 위로 파인 깊이 */
export const COVE_DEPTH = 0.2;
export const COVE_RISE = 0.13;
/** 매입등: 타공 반지름 · 베젤 바깥 반지름 · 디퓨저 반지름 · 들어간 깊이 (m) */
export const HOLE = 0.048;
export const BEZEL = 0.058;
export const LENS = 0.035;
export const RECESS = 0.034;
/** 라인등 폭 · 들어간 깊이 (m) */
export const LINE_W = 0.036;
export const LINE_RECESS = 0.007;

/** 해 질 무렵 from 시부터 to 시까지 서서히 밝아짐 (0~1) */
function dusk(hour: number, from: number, to: number): number {
  if (hour < 6) return 1;
  const t = clamp((hour - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * 천장 조명이 켜진 정도 (0 = 꺼짐, 1 = 다 켜짐).
 * 자동은 19시~06시 점등: 해가 넘어가는 18:30 부터 은은하게 밝아져 19:36 이면 다 켜지고, 해가 뜨는 06시에 꺼진다.
 */
export function ceilingLevel(power: LightPower, hour: number): number {
  if (power !== 'auto') return power === 'on' ? 1 : 0;
  return dusk(hour, 18.5, 19.6);
}

/** 장스탠드가 켜진 정도. 천장등보다 조금 먼저 켜져 노을에서 밤으로 이어 줌 */
export const lampLevel = (on: boolean, hour: number): number => (on ? 1 : dusk(hour, 18.3, 19.3));

/** 켜 둔 책상 스탠드의 밝기 0~1. 낮에는 창빛에 묻히지 않을 만큼만 은은하게, 해 질 무렵부터 밤까지 환하게 */
export const deskLampLevel = (hour: number): number => 0.32 + 0.68 * dusk(hour, 16.5, 19.3);

/** 커튼박스를 매입하는 벽: 창이 있는 벽. 창이 없는 방은 간접조명을 켰을 때만 문이 없는 가장 긴 벽 */
export function coveWalls(room: Room, openings: Opening[], coveOn: boolean): Wall[] {
  const withWindow = [...new Set(openings.filter((o) => o.kind === 'window').map((o) => o.wall))];
  if (withWindow.length || !coveOn) return withWindow;
  const doors = new Set(openings.filter((o) => o.kind === 'door').map((o) => o.wall));
  const length = (w: Wall) => (w === 'N' || w === 'S' ? room.width : room.depth);
  const free = (['N', 'S', 'W', 'E'] as Wall[]).filter((w) => !doors.has(w)).sort((a, b) => length(b) - length(a));
  return [free[0] ?? 'N'];
}

/** 천장판이 덮는 범위 (m): 커튼박스 쪽은 홈만큼, 나머지는 마이너스 몰딩 틈만큼 벽에서 띄움 */
export interface Board {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export function ceilingBoard(room: Room, coves: readonly Wall[]): Board {
  const inset = (w: Wall) => (coves.includes(w) ? COVE_DEPTH : SHADOW_GAP);
  return {
    x0: -M(room.width) / 2 + inset('W'),
    x1: M(room.width) / 2 - inset('E'),
    z0: -M(room.depth) / 2 + inset('N'),
    z1: M(room.depth) / 2 - inset('S'),
  };
}

export interface CeilingPlan {
  board: Board;
  /** 매입등 중심 */
  spots: [number, number][];
  /** 라인등: 가운데 위치 · 길이 · 가로 방향인지 */
  line: { x: number; z: number; length: number; alongX: boolean } | null;
  coves: Wall[];
}

/** 방 크기에 맞춘 천장 조명 배치: 작은 방 4구, 긴 변 4.2m 이상이거나 13㎡ 이상이면 6구 */
export function ceilingPlan(room: Room, openings: Opening[], type: CeilingLightType, coveOn: boolean): CeilingPlan {
  const coves = coveWalls(room, openings, coveOn);
  const board = ceilingBoard(room, coves);
  const [bw, bd] = [board.x1 - board.x0, board.z1 - board.z0];
  const [cx, cz] = [(board.x0 + board.x1) / 2, (board.z0 + board.z1) / 2];
  const alongX = bw >= bd;
  const long = Math.max(bw, bd);
  if (type === 'linear') {
    return { board, spots: [], line: { x: cx, z: cz, length: clamp(long * 0.62, 1.2, 3.2), alongX }, coves };
  }
  const cols = Math.max(M(room.width), M(room.depth)) >= 4.2 || M(room.width) * M(room.depth) >= 13 ? 3 : 2;
  const spots: [number, number][] = [];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < 2; j++) {
      // 등과 등 사이의 절반만큼 벽에서 띄워 빛이 고르게
      const a = ((i + 0.5) / cols - 0.5) * long;
      const b = ((j + 0.5) / 2 - 0.5) * Math.min(bw, bd);
      spots.push(alongX ? [cx + a, cz + b] : [cx + b, cz + a]);
    }
  }
  return { board, spots, line: null, coves };
}

/** 셰이더를 다시 컴파일하지 않도록 광원은 늘 4개. 6구는 가운데 두 등의 빛을 양옆 네 자리에 나눠 담음 */
export const LIGHT_SLOTS = 4;

/** 천장 광원 4개의 자리 */
export function lightSlots(plan: CeilingPlan): [number, number][] {
  if (plan.line) {
    const { x, z, length, alongX } = plan.line;
    return Array.from({ length: LIGHT_SLOTS }, (_, i) => {
      const a = ((i + 0.5) / LIGHT_SLOTS - 0.5) * length;
      return alongX ? [x + a, z] : [x, z + a];
    });
  }
  if (plan.spots.length <= LIGHT_SLOTS) return plan.spots;
  const cols = plan.spots.length / 2;
  const at = (i: number, j: number) => plan.spots[i * 2 + j];
  // 양 끝 등에 가운데 등의 절반씩을 더한 무게중심
  const lean = (a: [number, number], b: [number, number]): [number, number] => [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3];
  return [0, 1].flatMap((j) => [lean(at(0, j), at(1, j)), lean(at(cols - 1, j), at(cols - 2, j))]);
}
