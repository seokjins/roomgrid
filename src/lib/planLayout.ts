import type { Opening, Room, Veranda, Wall } from '../types/layout';
import { VERANDA_GAP } from './veranda';

/** 도면 벽 두께 (cm) */
export const WALL_T = 14;

/** 벽 바깥 치수 영역의 줄 위치 (벽 바깥면에서 떨어진 화면 px) */
export interface DimMetrics {
  /** 개구부 이름 줄 */
  label: number;
  /** 구간 치수선 */
  chain: number;
  chainText: number;
  /** 전체 치수선 (위·왼쪽) */
  overall: number;
  overallText: number;
  font: number;
  /** 전체 치수가 있는 쪽 / 없는 쪽 여백 */
  padMain: number;
  padSide: number;
}

const REGULAR: DimMetrics = { label: 8, chain: 15.5, chainText: 22.5, overall: 35, overallText: 43, font: 11, padMain: 52, padSide: 30 };
const COMPACT: DimMetrics = { label: 7, chain: 13, chainText: 19, overall: 28.5, overallText: 35.5, font: 9.5, padMain: 42, padSide: 25 };
const COMPACT_PX = 480;

export interface PlanLayout {
  /** 화면 1px 이 몇 cm 인지 */
  unit: number;
  metrics: DimMetrics;
  /** 벽 안쪽 면에서 치수 영역이 시작되는 거리 (cm). 밖여닫이 문이 있는 벽은 문짝이 도는 자리만큼 더 바깥 */
  base: Record<Wall, number>;
  viewBox: { x: number; y: number; w: number; h: number };
}

/**
 * 화면 크기에 맞춘 도면 배치. 방·벽은 cm 로 그리고 치수·글자 여백은 화면 px 로 고정해,
 * 휴대폰에서도 치수 글자가 작아지지 않는다.
 */
export function planLayout(room: Room, openings: Opening[], size: { w: number; h: number }, veranda: Veranda | null = null): PlanLayout {
  const metrics = size.w < COMPACT_PX ? COMPACT : REGULAR;
  const base: Record<Wall, number> = { N: WALL_T, E: WALL_T, S: WALL_T, W: WALL_T };
  for (const op of openings) {
    if (op.kind === 'door' && op.swing === 'outward') base[op.wall] = Math.max(base[op.wall], op.width + 4);
  }
  // 치수는 베란다 바깥벽보다 더 바깥에
  if (veranda) base[veranda.wall] = VERANDA_GAP + veranda.depth + WALL_T;
  const pads = metrics.padMain + metrics.padSide;
  const cw = room.width + base.W + base.E;
  const ch = room.depth + base.N + base.S;
  const scale = Math.max(0.1, Math.min((size.w - pads) / cw, (size.h - pads) / ch));
  const unit = 1 / scale;
  const main = metrics.padMain * unit;
  return {
    unit,
    metrics,
    base,
    viewBox: { x: -base.W - main, y: -base.N - main, w: cw + pads * unit, h: ch + pads * unit },
  };
}
