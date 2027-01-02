import { isBathroom, isWallMounted } from '../data/furnitureCatalog';
import type { Furniture, Opening, Room, Veranda, WallFrame } from '../types/layout';
import { fitBathroom } from './bathroom';
import { normalizeSize } from './furnitureSize';
import { clamp, fitsRoom, footprintSize, isTilted, nearestQuarter, snap } from './geometry';
import { carryRiders } from './tabletop';
import { EDGE_MARGIN, HEAD_MARGIN, fitOpenings, sanitizeOpening, wallLength } from './openings';
import { canStandOut, fromZone, inVeranda, roomOpenings, seatOut, seatsOut, toZone, verandaZone } from './veranda';
import { fitFrames } from './wallFrames';
import { refitOnWall } from './wallUnits';

/**
 * 방 크기 입력 범위 (cm). 숫자를 직접 적으면 max 까지: 긴 복도형 오피스텔·1.5룸(10~15평)도 담김.
 * slider = 슬라이더의 끝. 원룸 크기를 미세하게 고르는 감각이 무뎌지지 않게 max 보다 짧게 둠
 */
export const ROOM_LIMITS = {
  width: { min: 200, max: 1000, slider: 800, step: 10 },
  depth: { min: 200, max: 1000, slider: 800, step: 10 },
  wallHeight: { min: 220, max: 300, slider: 300, step: 10 },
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

/**
 * 새 벽 길이에 맞춰 창문·문 위치 보정.
 * 원래 방에서 벽 중앙에 있던 것은 중앙 유지, 한쪽 모서리에 가까웠던 것은 그 모서리와의 거리 유지,
 * 그다음 벽 안전 범위(모서리에서 10cm) 안으로 클램핑. 높이는 천장고를 넘지 않게 줄임.
 * (같은 벽 개구부끼리 겹치지 않게 하는 마무리는 fitOpenings 에서)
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
    // 천장이 낮아지면 창대를 먼저 내리고, 그래도 안 되면 창 높이를 줄임
    const sillHeight = Math.max(0, Math.min(op.sillHeight, maxTop - Math.min(op.height, maxTop)));
    const height = Math.min(op.height, maxTop - sillHeight);
    return { ...op, offset, width, sillHeight, height };
  }
  return { ...op, offset, width, height: Math.min(op.height, maxTop) };
}

/**
 * 새 방에 들어가지 않는 치수(방보다 긴 가구·천장보다 높은 가구)를 줄이고, 벽 밖으로 나간 가구를 안쪽으로 보정.
 * 다른 가구 모서리에 맞춰 둔 위치는 10cm 눈금이 아닐 수 있으므로 다시 스냅하지 않는다.
 */
export function fitFurniture(f: Furniture, to: Room): Furniture {
  let sized = normalizeSize(f, to);
  // 비스듬한 채로는 들어가지 않는 좁은 방이면 가까운 90° 로 세움
  if (isTilted(sized) && !fitsRoom(sized, to)) sized = normalizeSize({ ...sized, rotation: nearestQuarter(sized.rotation) }, to);
  const { fw, fd } = footprintSize(sized);
  const pos = {
    x: clamp(sized.x, fw / 2, Math.max(fw / 2, to.width - fw / 2)),
    y: clamp(sized.y, fd / 2, Math.max(fd / 2, to.depth - fd / 2)),
  };
  return sized === f && pos.x === f.x && pos.y === f.y ? f : { ...sized, ...pos };
}

/** 베란다에 둔 가구는 베란다를 방으로 보고 맞춤 */
function fitOut(f: Furniture, from: Room, to: Room, veranda: Veranda): Furniture {
  // 베란다보다 깊은 가구도 줄이지 않고 그대로 둠 (진단이 겹침으로 알림)
  const sized = normalizeSize(f, to);
  const moved = fromZone(toZone(sized, verandaZone(from, veranda)), verandaZone(to, veranda));
  const pos = seatOut(moved, to, veranda);
  return seatsOut(pos, to, veranda.wall) ? { ...moved, ...pos } : fitFurniture(f, to);
}

export function fitLayout(from: Room, to: Room, openings: Opening[], furniture: Furniture[], frames: WallFrame[], loading = false, veranda: Veranda | null = null) {
  const fitted = fitOpenings(
    openings.map((op) => fitOpening(sanitizeOpening(op), from, to)),
    to,
    loading,
  );
  return {
    openings: fitted,
    furniture: carryRiders(furniture, furniture.map((f) => (isWallMounted(f.type) ? refitOnWall(f, from, to) : isBathroom(f.type) ? fitBathroom(f, from, to) : veranda && canStandOut(f) && inVeranda(f, from) ? fitOut(f, from, to, veranda) : fitFurniture(f, to))), to, veranda),
    wallFrames: fitFrames(frames, from, to, roomOpenings({ room: to, openings: fitted, veranda })),
  };
}
