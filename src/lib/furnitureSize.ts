import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import type { Furniture, FurnitureType, Room } from '../types/layout';
import { clamp, footprint, footprintSize } from './geometry';

/** 개별 가구 치수(가로 w · 세로 d · 높이 h) 편집 규칙. 단위 cm */

export type SizeKey = 'w' | 'd' | 'h';
export type FurnitureSize = Pick<Furniture, 'w' | 'd' | 'h'>;

export interface SizeRange {
  min: number;
  max: number;
  /** 최대값이 가구 종류 한계가 아니라 방 크기(벽 길이·천장 높이) 때문에 줄어든 경우 */
  byRoom: boolean;
}

/** +/− 버튼 한 번에 바뀌는 양 */
export const SIZE_STEP = 5;
/** 가구 위로 남겨 둘 최소 천장 여유 */
const CEILING_GAP = 5;

export const SIZE_KEYS: SizeKey[] = ['w', 'd', 'h'];

export const SIZE_LABEL: Record<SizeKey, { name: string; short: string }> = {
  w: { name: '가로', short: 'W' },
  d: { name: '세로', short: 'D' },
  h: { name: '높이', short: 'H' },
};

/** 가구 종류별 안전 범위 (실제 상한은 방 크기·천장고로 한 번 더 제한) */
export const SIZE_LIMITS: Record<FurnitureType, Record<SizeKey, Omit<SizeRange, 'byRoom'>>> = {
  bed: { w: { min: 80, max: 200 }, d: { min: 180, max: 220 }, h: { min: 30, max: 70 } },
  desk: { w: { min: 60, max: 200 }, d: { min: 40, max: 90 }, h: { min: 60, max: 110 } },
  chair: { w: { min: 35, max: 75 }, d: { min: 35, max: 75 }, h: { min: 70, max: 135 } },
  wardrobe: { w: { min: 40, max: 240 }, d: { min: 40, max: 70 }, h: { min: 120, max: 240 } },
  nightstand: { w: { min: 30, max: 70 }, d: { min: 30, max: 60 }, h: { min: 35, max: 80 } },
  bookshelf: { w: { min: 40, max: 200 }, d: { min: 20, max: 45 }, h: { min: 60, max: 240 } },
};

export interface SizePreset {
  id: string;
  label: string;
  w: number;
  d: number;
  /** 없으면 현재 높이 유지 */
  h?: number;
}

/** 가구 종류별 빠른 규격 */
export const SIZE_PRESETS: Record<FurnitureType, SizePreset[]> = {
  bed: [
    { id: 'single', label: '싱글', w: 100, d: 200 },
    { id: 'super-single', label: '슈퍼싱글', w: 110, d: 200 },
    { id: 'queen', label: '퀸', w: 150, d: 200 },
  ],
  desk: [
    { id: 'compact', label: '컴팩트', w: 100, d: 60 },
    { id: 'standard', label: '표준', w: 120, d: 60 },
    { id: 'wide', label: '와이드', w: 140, d: 70 },
    { id: 'gaming', label: '게이밍', w: 160, d: 80 },
  ],
  wardrobe: [
    { id: 'door1', label: '1문', w: 60, d: 60 },
    { id: 'door2', label: '2문', w: 100, d: 60 },
    { id: 'door3', label: '3문', w: 150, d: 60 },
  ],
  bookshelf: [
    { id: 'small', label: '소형', w: 60, d: 30, h: 120 },
    { id: 'standard', label: '표준', w: 80, d: 30, h: 180 },
    { id: 'large', label: '대형', w: 120, d: 35, h: 200 },
  ],
  nightstand: [
    { id: 'small', label: '소형', w: 35, d: 35, h: 45 },
    { id: 'standard', label: '표준', w: 40, d: 40, h: 50 },
    { id: 'large', label: '대형', w: 50, d: 45, h: 60 },
  ],
  chair: [
    { id: 'small', label: '소형', w: 42, d: 42, h: 80 },
    { id: 'standard', label: '표준', w: 45, d: 45, h: 85 },
    { id: 'large', label: '대형', w: 60, d: 60, h: 115 },
  ],
};

/** 옷장 문짝 수: 75cm 미만 1문(여닫이), 125cm 미만 2문, 그 이상 3문(슬라이딩) */
export const wardrobeDoorCount = (wCm: number) => (wCm < 75 ? 1 : wCm < 125 ? 2 : 3);

/** 책장 세로 칸막이로 나뉘는 칸 수 (약 70cm마다 한 칸) */
export const bookshelfColumns = (wCm: number) => (wCm > 100 ? Math.max(2, Math.round(wCm / 70)) : 1);

export function defaultSize(type: FurnitureType): FurnitureSize {
  const { w, d, h } = FURNITURE_CATALOG[type];
  return { w, d, h };
}

/**
 * 실제 입력 가능 범위: 종류별 범위 ∩ 방 크기.
 * 90°/270° 회전 상태면 가로(w)가 방의 세로 방향을 차지하므로 그쪽 길이로 제한.
 */
export function sizeRange(type: FurnitureType, key: SizeKey, rotation: Furniture['rotation'], room: Room): SizeRange {
  const base = SIZE_LIMITS[type][key];
  const sideways = rotation % 180 !== 0;
  const roomMax =
    key === 'h' ? room.wallHeight - CEILING_GAP : key === 'w' ? (sideways ? room.depth : room.width) : sideways ? room.width : room.depth;
  return { min: base.min, max: Math.max(base.min, Math.min(base.max, roomMax)), byRoom: roomMax < base.max };
}

/** 정수 cm 로 반올림 후 범위 제한 */
export function clampSize(type: FurnitureType, key: SizeKey, value: number, rotation: Furniture['rotation'], room: Room): number {
  const { min, max } = sizeRange(type, key, rotation, room);
  if (!Number.isFinite(value)) return clamp(defaultSize(type)[key], min, max);
  return clamp(Math.round(value), min, max);
}

/** 세 치수를 모두 범위 안으로 (바뀐 게 없으면 같은 객체 반환) */
export function normalizeSize<T extends Pick<Furniture, 'type' | 'w' | 'd' | 'h' | 'rotation'>>(f: T, room: Room): T {
  const w = clampSize(f.type, 'w', f.w, f.rotation, room);
  const d = clampSize(f.type, 'd', f.d, f.rotation, room);
  const h = clampSize(f.type, 'h', f.h, f.rotation, room);
  return w === f.w && d === f.d && h === f.h ? f : { ...f, w, d, h };
}

/** 5cm 눈금으로 한 칸 올림/내림 (47 → 50 / 45) */
export const stepUp = (v: number) => Math.floor(v / SIZE_STEP) * SIZE_STEP + SIZE_STEP;
export const stepDown = (v: number) => Math.ceil(v / SIZE_STEP) * SIZE_STEP - SIZE_STEP;

export function activePresetId(f: Pick<Furniture, 'type' | 'w' | 'd' | 'h'>): string | null {
  const p = SIZE_PRESETS[f.type].find((p) => p.w === f.w && p.d === f.d && (p.h === undefined || p.h === f.h));
  return p?.id ?? null;
}

const TOUCH = 1;

/**
 * 크기 변경 후 위치: 벽에 붙어 있던 쪽은 벽에 붙인 채로, 아니면 왼쪽·위쪽 모서리를 고정하고 늘어나며,
 * 방 밖으로 나가는 만큼은 안쪽으로 밀어 넣음 (회전 상태의 실제 점유 폭 기준).
 */
export function resizedPosition(base: Furniture, size: FurnitureSize, room: Room): Pick<Furniture, 'x' | 'y'> {
  const fp = footprint(base);
  const { fw, fd } = footprintSize({ ...size, rotation: base.rotation });
  const axis = (start: number, len: number, roomLen: number, newLen: number) => {
    const touchStart = start <= TOUCH;
    const touchEnd = start + len >= roomLen - TOUCH;
    const s = touchEnd && !touchStart ? roomLen - newLen : start;
    return clamp(s, 0, Math.max(0, roomLen - newLen));
  };
  const left = axis(fp.x, fp.w, room.width, fw);
  const top = axis(fp.y, fp.h, room.depth, fd);
  return { x: left + fw / 2, y: top + fd / 2 };
}
