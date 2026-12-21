import type { Furniture, Opening, Room } from '../types/layout';
import { normalizeSize } from './furnitureSize';
import { clamp, placeFurniture, snap } from './geometry';

/** 방 크기 입력 범위 (cm) */
export const ROOM_LIMITS = {
  width: { min: 200, max: 600, step: 10 },
  depth: { min: 200, max: 600, step: 10 },
  wallHeight: { min: 220, max: 300, step: 10 },
} as const;

export type RoomDimension = keyof typeof ROOM_LIMITS;

export interface RoomPreset {
  id: string;
  label: string;
  width: number;
  depth: number;
}

export const ROOM_PRESETS: RoomPreset[] = [
  { id: 'compact', label: '컴팩트 원룸', width: 300, depth: 280 },
  { id: 'standard', label: '표준 자취방', width: 360, depth: 320 },
  { id: 'wide', label: '넓은 원룸', width: 420, depth: 360 },
  { id: 'dorm2', label: '기숙사 2인실', width: 400, depth: 360 },
];

/** 범위 제한 + 10cm 단위 스냅 */
export function clampDimension(key: RoomDimension, value: number): number {
  const { min, max, step } = ROOM_LIMITS[key];
  if (!Number.isFinite(value)) return min;
  return clamp(snap(value, step), min, max);
}

export function normalizeRoom(room: Room): Room {
  return {
    width: clampDimension('width', room.width),
    depth: clampDimension('depth', room.depth),
    wallHeight: clampDimension('wallHeight', room.wallHeight),
  };
}

const PYEONG_M2 = 3.3058;

/** 바닥 면적: ㎡ 와 평 (소수 1자리) */
export function roomArea(room: Pick<Room, 'width' | 'depth'>) {
  const m2 = (room.width * room.depth) / 10000;
  return { m2: Math.round(m2 * 10) / 10, pyeong: Math.round((m2 / PYEONG_M2) * 10) / 10 };
}

/** 개구부가 벽 모서리에서 떨어져야 하는 최소 거리 (cm) */
const EDGE_MARGIN = 10;
/** 개구부 위로 남겨 둘 최소 벽 높이 (cm) */
const HEAD_MARGIN = 10;

const wallLength = (wall: Opening['wall'], room: Room) => (wall === 'N' || wall === 'S' ? room.width : room.depth);

/**
 * 새 벽 길이에 맞춰 창문·문 위치 보정.
 * 원래 방에서 벽 중앙에 있던 것은 중앙 유지, 한쪽 모서리에 가까웠던 것은 그 모서리와의 거리 유지,
 * 그다음 벽 안전 범위(모서리에서 10cm) 안으로 클램핑. 높이는 천장고를 넘지 않게 줄임.
 */
export function fitOpening(op: Opening, from: Room, to: Room): Opening {
  const L0 = wallLength(op.wall, from);
  const L = wallLength(op.wall, to);
  const width = Math.min(op.width, L - EDGE_MARGIN * 2);
  const startGap = op.offset;
  const endGap = L0 - op.offset - op.width;

  let offset: number;
  if (L === L0) offset = op.offset;
  else if (Math.abs(startGap - endGap) <= 10) offset = (L - width) / 2;
  else if (startGap < endGap) offset = startGap;
  else offset = L - width - endGap;
  offset = clamp(offset, EDGE_MARGIN, L - EDGE_MARGIN - width);

  const maxTop = to.wallHeight - HEAD_MARGIN;
  if (op.kind === 'window') {
    const height = Math.min(op.height, maxTop - op.sillHeight);
    const sillHeight = height < 60 ? Math.max(30, maxTop - 60) : op.sillHeight;
    return { ...op, offset, width, sillHeight, height: Math.min(op.height, maxTop - sillHeight) };
  }
  return { ...op, offset, width, height: Math.min(op.height, maxTop) };
}

/** 새 방에 들어가지 않는 치수(방보다 긴 가구·천장보다 높은 가구)를 줄이고, 벽 밖으로 나간 가구를 안쪽으로 보정 */
export function fitFurniture(f: Furniture, to: Room): Furniture {
  const sized = normalizeSize(f, to);
  const pos = placeFurniture(sized, sized.x, sized.y, to);
  return sized === f && pos.x === f.x && pos.y === f.y ? f : { ...sized, ...pos };
}

export function fitLayout(from: Room, to: Room, openings: Opening[], furniture: Furniture[]) {
  return {
    openings: openings.map((op) => fitOpening(op, from, to)),
    furniture: furniture.map((f) => fitFurniture(f, to)),
  };
}
