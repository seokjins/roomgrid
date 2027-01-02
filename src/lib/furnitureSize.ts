import { FURNITURE_CATALOG, HALF_WALL_H, SCREEN_WALL_H, isBathroom, isBuilt, isFloorDecor, isPartition, isRoundType, isStructure, isTabletop } from '../data/furnitureCatalog';
import type { Furniture, FurnitureType, PlantStyle, Rect, Room } from '../types/layout';
import { clamp, fitsRoom, footprint, footprintSize, isTilted, unitOf } from './geometry';
import { fitDoor } from './innerDoor';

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

/** 치수창에 보여 줄 칸: 원형 가구는 지름 하나, 러그는 두께를 바꾸지 않음. 책상 스탠드는 두 규격 중에서만 고름 */
export const sizeKeysOf = (type: FurnitureType): SizeKey[] => (isTabletop(type) ? [] : isRoundType(type) ? ['w', 'h'] : isFloorDecor(type) || isBuilt(type) ? ['w', 'd'] : SIZE_KEYS);

const WALL_LABEL: Record<SizeKey, { name: string; short: string }> = { w: { name: '길이', short: 'L' }, d: { name: '두께', short: 'T' }, h: SIZE_LABEL.h };

export const sizeLabel = (type: FurnitureType, key: SizeKey) => (isStructure(type) ? WALL_LABEL[key] : key === 'w' && isRoundType(type) ? { name: '지름', short: 'Ø' } : SIZE_LABEL[key]);

/** 가구 종류별 안전 범위 (실제 상한은 방 크기·천장고로 한 번 더 제한) */
export const SIZE_LIMITS: Record<FurnitureType, Record<SizeKey, Omit<SizeRange, 'byRoom'>>> = {
  bed: { w: { min: 80, max: 200 }, d: { min: 180, max: 220 }, h: { min: 30, max: 70 } },
  desk: { w: { min: 60, max: 200 }, d: { min: 40, max: 90 }, h: { min: 60, max: 110 } },
  chair: { w: { min: 35, max: 75 }, d: { min: 35, max: 75 }, h: { min: 70, max: 135 } },
  diningChair: { w: { min: 38, max: 65 }, d: { min: 40, max: 65 }, h: { min: 70, max: 110 } },
  roundStool: { w: { min: 28, max: 50 }, d: { min: 28, max: 50 }, h: { min: 35, max: 75 } },
  squareStool: { w: { min: 28, max: 60 }, d: { min: 28, max: 50 }, h: { min: 35, max: 75 } },
  wardrobe: { w: { min: 40, max: 240 }, d: { min: 40, max: 70 }, h: { min: 120, max: 240 } },
  nightstand: { w: { min: 30, max: 70 }, d: { min: 30, max: 60 }, h: { min: 35, max: 80 } },
  bookshelf: { w: { min: 40, max: 200 }, d: { min: 20, max: 45 }, h: { min: 60, max: 240 } },
  mattress: { w: { min: 80, max: 200 }, d: { min: 180, max: 220 }, h: { min: 15, max: 45 } },
  sofabed: { w: { min: 90, max: 220 }, d: { min: 70, max: 110 }, h: { min: 60, max: 100 } },
  cornerDesk: { w: { min: 110, max: 200 }, d: { min: 95, max: 180 }, h: { min: 60, max: 110 } },
  trolley: { w: { min: 30, max: 60 }, d: { min: 25, max: 50 }, h: { min: 55, max: 110 } },
  hanger: { w: { min: 60, max: 180 }, d: { min: 30, max: 60 }, h: { min: 120, max: 200 } },
  drawers: { w: { min: 40, max: 160 }, d: { min: 30, max: 60 }, h: { min: 40, max: 140 } },
  sofa: { w: { min: 100, max: 240 }, d: { min: 65, max: 110 }, h: { min: 60, max: 100 } },
  armchair: { w: { min: 60, max: 110 }, d: { min: 60, max: 110 }, h: { min: 65, max: 110 } },
  beanbag: { w: { min: 60, max: 130 }, d: { min: 60, max: 140 }, h: { min: 50, max: 100 } },
  cafeTable: { w: { min: 45, max: 120 }, d: { min: 45, max: 120 }, h: { min: 50, max: 110 } },
  floorTable: { w: { min: 50, max: 150 }, d: { min: 40, max: 100 }, h: { min: 25, max: 45 } },
  tvStand: { w: { min: 80, max: 220 }, d: { min: 30, max: 55 }, h: { min: 30, max: 70 } },
  fridge: { w: { min: 45, max: 95 }, d: { min: 50, max: 80 }, h: { min: 80, max: 200 } },
  microwaveRack: { w: { min: 45, max: 120 }, d: { min: 35, max: 60 }, h: { min: 95, max: 200 } },
  vanity: { w: { min: 50, max: 130 }, d: { min: 35, max: 60 }, h: { min: 110, max: 170 } },
  mirror: { w: { min: 30, max: 90 }, d: { min: 5, max: 60 }, h: { min: 120, max: 200 } },
  dryingRack: { w: { min: 60, max: 180 }, d: { min: 40, max: 80 }, h: { min: 70, max: 140 } },
  floorLamp: { w: { min: 22, max: 50 }, d: { min: 22, max: 50 }, h: { min: 110, max: 190 } },
  deskLamp: { w: { min: 18, max: 20 }, d: { min: 20, max: 35 }, h: { min: 35, max: 45 } },
  rug: { w: { min: 60, max: 300 }, d: { min: 60, max: 300 }, h: { min: 1, max: 1 } },
  plant: { w: { min: 20, max: 70 }, d: { min: 20, max: 70 }, h: { min: 30, max: 180 } },
  slatPartition: { w: { min: 40, max: 240 }, d: { min: 5, max: 20 }, h: { min: 100, max: 290 } },
  flutedPartition: { w: { min: 40, max: 240 }, d: { min: 6, max: 20 }, h: { min: 120, max: 290 } },
  sink: { w: { min: 100, max: 260 }, d: { min: 50, max: 70 }, h: { min: 75, max: 95 } },
  diningTable: { w: { min: 60, max: 180 }, d: { min: 35, max: 100 }, h: { min: 65, max: 110 } },
  mobileTv: { w: { min: 50, max: 110 }, d: { min: 30, max: 60 }, h: { min: 95, max: 165 } },
  washer: { w: { min: 50, max: 75 }, d: { min: 50, max: 90 }, h: { min: 75, max: 210 } },
  standAC: { w: { min: 25, max: 60 }, d: { min: 25, max: 60 }, h: { min: 150, max: 200 } },
  wallAC: { w: { min: 60, max: 120 }, d: { min: 15, max: 35 }, h: { min: 20, max: 40 } },
  shoeRack: { w: { min: 40, max: 180 }, d: { min: 25, max: 45 }, h: { min: 60, max: 210 } },
  innerWall: { w: { min: 60, max: 1000 }, d: { min: 8, max: 20 }, h: { min: HALF_WALL_H, max: 300 } },
  bathroom: { w: { min: 110, max: 250 }, d: { min: 110, max: 250 }, h: { min: 220, max: 300 } },
};

export interface SizePreset {
  id: string;
  label: string;
  w: number;
  d: number;
  /** 없으면 현재 높이 유지 */
  h?: number;
  /** 화분: 크기와 함께 바뀌는 식물 종류 */
  plantStyle?: PlantStyle;
}

/** 가구 종류별 빠른 규격 */
export const SIZE_PRESETS: Record<FurnitureType, SizePreset[]> = {
  bed: [
    { id: 'single', label: '싱글', w: 100, d: 200, h: 45 },
    { id: 'super-single', label: '슈퍼싱글', w: 110, d: 200, h: 45 },
    { id: 'queen', label: '퀸', w: 150, d: 200, h: 45 },
  ],
  mattress: [
    { id: 'single', label: '싱글', w: 100, d: 200 },
    { id: 'super-single', label: '슈퍼싱글', w: 110, d: 200 },
    { id: 'queen', label: '퀸', w: 150, d: 200 },
  ],
  sofabed: [
    { id: 'one', label: '1인', w: 110, d: 90 },
    { id: 'two', label: '2~3인', w: 180, d: 90 },
  ],
  nightstand: [
    { id: 'small', label: '소형', w: 35, d: 35, h: 45 },
    { id: 'standard', label: '표준', w: 40, d: 40, h: 50 },
    { id: 'large', label: '대형', w: 50, d: 45, h: 60 },
  ],
  desk: [
    { id: 'compact', label: '컴팩트', w: 100, d: 60 },
    { id: 'standard', label: '표준', w: 120, d: 60 },
    { id: 'wide', label: '와이드', w: 140, d: 70 },
    { id: 'gaming', label: '게이밍', w: 160, d: 80 },
  ],
  cornerDesk: [
    { id: 'compact', label: '컴팩트', w: 120, d: 100 },
    { id: 'standard', label: '표준', w: 140, d: 120 },
    { id: 'wide', label: '와이드', w: 160, d: 120 },
  ],
  chair: [
    { id: 'dining', label: '식탁', w: 42, d: 42, h: 80 },
    { id: 'standard', label: '표준', w: 45, d: 45, h: 85 },
    { id: 'office', label: '오피스', w: 60, d: 60, h: 115 },
  ],
  diningChair: [
    { id: 'standard', label: '기본', w: 45, d: 48, h: 80 },
    { id: 'wide', label: '와이드', w: 50, d: 52, h: 82 },
  ],
  roundStool: [
    { id: 'standard', label: '기본', w: 35, d: 35, h: 45 },
    { id: 'wide', label: '와이드 쿠션', w: 40, d: 40, h: 45 },
  ],
  squareStool: [
    { id: 'square', label: '정사각', w: 38, d: 38, h: 45 },
    { id: 'rect', label: '직사각', w: 45, d: 35, h: 45 },
  ],
  trolley: [
    { id: 'slim', label: '슬림', w: 35, d: 30 },
    { id: 'standard', label: '표준', w: 45, d: 35 },
  ],
  wardrobe: [
    { id: 'door1', label: '1문', w: 60, d: 60 },
    { id: 'door2', label: '2문', w: 100, d: 60 },
    { id: 'door3', label: '3문', w: 150, d: 60 },
  ],
  bookshelf: [
    { id: 'slim', label: '슬림', w: 60, d: 30 },
    { id: 'standard', label: '5단 표준', w: 80, d: 30 },
    { id: 'wide', label: '와이드', w: 120, d: 30 },
  ],
  hanger: [
    { id: 'single', label: '1단', w: 80, d: 40 },
    { id: 'standard', label: '표준', w: 100, d: 40 },
    { id: 'wide', label: '와이드', w: 120, d: 40 },
  ],
  drawers: [
    { id: 'three', label: '3단', w: 80, d: 40, h: 80 },
    { id: 'five', label: '5단', w: 80, d: 40, h: 115 },
    { id: 'wide', label: '와이드', w: 120, d: 40, h: 80 },
  ],
  sofa: [
    { id: 'compact', label: '컴팩트', w: 120, d: 75 },
    { id: 'two', label: '2인', w: 140, d: 80 },
    { id: 'two-half', label: '2.5인', w: 165, d: 85 },
  ],
  armchair: [
    { id: 'compact', label: '원룸 컴팩트', w: 75, d: 75, h: 78 },
    { id: 'roomy', label: '여유형', w: 85, d: 85, h: 80 },
  ],
  beanbag: [
    { id: 'standard', label: '기본', w: 90, d: 100, h: 70 },
  ],
  cafeTable: [
    { id: 'd60', label: '지름 60', w: 60, d: 60 },
    { id: 'd70', label: '지름 70', w: 70, d: 70 },
    { id: 'd80', label: '지름 80', w: 80, d: 80 },
  ],
  floorTable: [
    { id: 'small', label: '소형', w: 70, d: 50 },
    { id: 'standard', label: '표준', w: 90, d: 55 },
    { id: 'large', label: '대형', w: 110, d: 60 },
  ],
  tvStand: [
    { id: 'studio', label: '원룸', w: 100, d: 38 },
    { id: 'standard', label: '표준', w: 120, d: 40 },
    { id: 'wide', label: '와이드', w: 150, d: 40 },
  ],
  fridge: [
    { id: 'mini', label: '미니', w: 50, d: 55, h: 85 },
    { id: 'small', label: '소형', w: 50, d: 55, h: 120 },
    { id: 'slim', label: '1인 슬림', w: 55, d: 60, h: 150 },
    { id: 'studio', label: '원룸표준', w: 55, d: 60, h: 155 },
    { id: 'regular', label: '일반', w: 60, d: 65, h: 175 },
    { id: 'two-door', label: '2도어', w: 60, d: 65, h: 180 },
  ],
  microwaveRack: [
    { id: 'standard', label: '표준', w: 60, d: 45, h: 120 },
    { id: 'cafe', label: '홈카페', w: 80, d: 45, h: 120 },
  ],
  vanity: [
    { id: 'mini', label: '미니', w: 60, d: 40 },
    { id: 'standard', label: '표준', w: 70, d: 40 },
    { id: 'wide', label: '와이드', w: 90, d: 40 },
  ],
  mirror: [
    { id: 'slim', label: '슬림', w: 40, d: 35 },
    { id: 'standard', label: '표준', w: 45, d: 40 },
    { id: 'wide', label: '와이드', w: 60, d: 40 },
    { id: 'stand', label: '스탠드형', w: 45, d: 35, h: 165 },
    { id: 'lean', label: '벽 기대기', w: 45, d: 6, h: 165 },
  ],
  dryingRack: [
    { id: 'compact', label: '컴팩트', w: 80, d: 55 },
    { id: 'standard', label: '표준', w: 110, d: 60 },
  ],
  floorLamp: [
    { id: 'mini', label: '미니', w: 30, d: 30, h: 135 },
    { id: 'standard', label: '표준', w: 35, d: 35, h: 155 },
  ],
  deskLamp: [
    { id: 'mood', label: '무드등형', w: 20, d: 20, h: 35 },
    { id: 'bar', label: 'LED 관절형', w: 18, d: 35, h: 45 },
  ],
  rug: [
    { id: 'round', label: '원형', w: 120, d: 120 },
    { id: 'medium', label: '중형', w: 120, d: 170 },
    { id: 'large', label: '대형', w: 150, d: 200 },
  ],
  plant: [
    { id: 'mini', label: '미니 선반형', w: 25, d: 25, h: 45, plantStyle: 'mini' },
    { id: 'medium', label: '중형 몬스테라', w: 35, d: 35, h: 100, plantStyle: 'medium' },
    { id: 'large', label: '대형 여인초', w: 45, d: 45, h: 155, plantStyle: 'large' },
  ],
  slatPartition: [
    { id: 'w80', label: '폭 80', w: 80, d: 8 },
    { id: 'w100', label: '폭 100', w: 100, d: 8 },
    { id: 'w120', label: '폭 120', w: 120, d: 8 },
  ],
  flutedPartition: [
    { id: 'w80', label: '폭 80', w: 80, d: 10 },
    { id: 'w100', label: '폭 100', w: 100, d: 10 },
    { id: 'w120', label: '폭 120', w: 120, d: 10 },
  ],
  sink: [
    { id: 'studio', label: '원룸 기본', w: 120, d: 60, h: 85 },
    { id: 'medium', label: '중형', w: 160, d: 60, h: 85 },
    { id: 'large', label: '대형', w: 200, d: 60, h: 85 },
  ],
  diningTable: [
    { id: 'square', label: '정사각 2인', w: 80, d: 80, h: 75 },
    { id: 'two', label: '직사각 2인', w: 100, d: 60, h: 75 },
    { id: 'bar', label: '바 테이블', w: 120, d: 45, h: 100 },
  ],
  mobileTv: [{ id: 'in43', label: '43인치', w: 97, d: 50, h: 145 }],
  washer: [
    { id: 'drum', label: '드럼 세탁기', w: 60, d: 65, h: 85 },
    { id: 'tower', label: '세탁·건조 타워', w: 70, d: 77, h: 189 },
  ],
  standAC: [{ id: 'standard', label: '스탠드형', w: 36, d: 36, h: 187 }],
  wallAC: [{ id: 'standard', label: '벽걸이형', w: 80, d: 22, h: 30 }],
  shoeRack: [
    { id: 'small', label: '소형', w: 60, d: 35, h: 105 },
    { id: 'medium', label: '중형', w: 80, d: 35, h: 105 },
    { id: 'large', label: '대형', w: 100, d: 35, h: 105 },
  ],
  innerWall: [100, 150, 200, 250].map((w) => ({ id: `l${w}`, label: `${w}cm`, w, d: 10 })),
  bathroom: [
    { id: 'small', label: '소형 원룸', w: 140, d: 180 },
    { id: 'standard', label: '표준 원룸', w: 150, d: 180 },
    { id: 'officetel', label: '오피스텔 기본', w: 160, d: 200 },
    { id: 'roomy', label: '여유형', w: 180, d: 220 },
  ],
};

/** 옷장 문짝 수: 75cm 미만 1문(여닫이), 125cm 미만 2문, 그 이상 3문(슬라이딩) */
export const wardrobeDoorCount = (wCm: number) => (wCm < 75 ? 1 : wCm < 125 ? 2 : 3);

/** 책장 세로 칸막이로 나뉘는 칸 수 (약 70cm마다 한 칸) */
export const bookshelfColumns = (wCm: number) => (wCm > 100 ? Math.max(2, Math.round(wCm / 70)) : 1);

/** 서랍장 단 수 (한 단 약 22cm)와 열 수 */
export const drawerRows = (hCm: number) => Math.min(6, Math.max(2, Math.round((hCm - 8) / 22)));
export const drawerColumns = (wCm: number) => (wCm >= 110 ? 2 : 1);

/** 소파 좌방석 수 */
export const sofaSeats = (wCm: number) => (wCm < 110 ? 1 : wCm < 190 ? 2 : 3);

/** 러그는 가로·세로가 같으면 원형 */
export const isRoundRug = (f: Pick<Furniture, 'w' | 'd'>) => f.w === f.d;

/**
 * ㄱ자 책상 상판: 뒤쪽을 가로지르는 본 상판(main) + 오른쪽에서 앞으로 나온 보조 상판(side).
 * 회전 전 로컬 좌표, 중심 원점, cm
 */
export function cornerDeskParts(w: number, d: number): { main: Rect; side: Rect } {
  const depth = Math.min(60, d * 0.52);
  const arm = Math.min(55, w * 0.42);
  return {
    main: { x: -w / 2, y: -d / 2, w, h: depth },
    side: { x: w / 2 - arm, y: -d / 2 + depth, w: arm, h: d - depth },
  };
}

/**
 * 간살 파티션의 세로 살대 배치 (cm, 중심 원점). 살대 굵기는 그대로 두고 폭에 맞춰 개수를 정한 뒤 틈을 똑같이 나눔.
 * 2D 도면과 3D 모델이 함께 씀
 */
export function slatLayout(w: number) {
  const post = 4;
  const slat = 2.6;
  const inner = w - post * 2;
  const n = Math.max(3, Math.round(inner / 5.8) - 1);
  const gap = (inner - n * slat) / (n + 1);
  return { post, slat, gap, xs: Array.from({ length: n }, (_, i) => -inner / 2 + gap + slat / 2 + i * (slat + gap)) };
}

/** 모루유리 파티션: 유리 칸 수(한 칸 약 50cm)와 아래쪽 가벽 높이 */
export const flutedPanes = (wCm: number) => Math.max(1, Math.round(wCm / 52));
export const flutedBase = (h: number) => h * 0.4;

/** 몸체가 얇아 안에 글자를 쓰거나 손가락으로 잡기 어려운 것 (파티션 · 벽에 기댄 거울) */
export const isThin = (f: Pick<Furniture, 'type' | 'd'>) => isPartition(f.type) || isStructure(f.type) || f.d <= 12;

/** 전신거울: 이보다 얇으면 뒤 받침 다리 없이 벽에 기대는 형태 */
export const mirrorLeans = (dCm: number) => dCm < 20;

/** 신발장·싱크대 문짝 수 (한 짝 약 38cm) */
export const shoeRackDoors = (wCm: number) => (wCm < 90 ? 2 : Math.min(5, Math.round(wCm / 34)));
export const sinkDoors = (wCm: number) => Math.max(2, Math.round(wCm / 40));

interface Burner {
  x: number;
  y: number;
  r: number;
}

/** 나란히 둔 큰 화구와 작은 화구 */
function sideBySide(cook: Rect): Burner[] {
  const r = Math.min(11.5, cook.h / 2 - 4);
  return [-13.5, 13.5].map((dx, i) => ({ x: cook.x + cook.w / 2 + dx, y: cook.y + cook.h / 2 - 2, r: i ? r * 0.82 : r }));
}

/** 좁은 쿡탑의 뒤쪽 작은 화구와 앞쪽 큰 화구. 맨 앞 4.4cm 는 터치 조절부 */
function frontAndBack(cook: Rect): Burner[] {
  const room = cook.h - 4.4;
  const k = Math.min(1, (room - 3) / 28.4);
  const [big, small] = [7.7 * k, 6.5 * k];
  const gap = (room - (big + small) * 2) / 3;
  const x = cook.x + cook.w / 2;
  return [
    { x, y: cook.y + gap + small, r: small },
    { x, y: cook.y + gap * 2 + small * 2 + big, r: big },
  ];
}

/**
 * 싱크대 상판 배치 (cm, 중심 원점, 앞 = +y): 왼쪽 쿡탑, 오른쪽 싱크볼, 볼 뒤 수전. 화구는 늘 둘: 폭 150cm 미만은 좁은 쿡탑에 앞뒤로, 그 이상은 나란히.
 * 2D 도면과 3D 모델이 함께 씀
 */
export function sinkLayout(w: number, d: number) {
  const depth = Math.min(36, d - 21);
  const y = -d / 2 + 8;
  const wide = w >= 150;
  const cookW = wide ? 56 : 30;
  const bowlW = w < 150 ? 48 : w < 190 ? 60 : 78;
  const side = Math.min(10, (w - cookW - bowlW) / 3);
  const cook: Rect = { x: -w / 2 + side, y, w: cookW, h: depth };
  const bowl: Rect = { x: w / 2 - side - bowlW, y, w: bowlW, h: depth };
  return { cook, bowl, burners: wide ? sideBySide(cook) : frontAndBack(cook), faucet: { x: bowl.x + bowlW / 2, y: -d / 2 + 4.5 } };
}

/** 화장대 상판 높이 (cm): 앉아서 쓰는 높이(66~76cm). 나머지 높이는 거울이 채움 */
export const vanityTop = (h: number) => clamp(h * 0.56, 66, 76);
/** 화장대 거울과 거실장 TV 의 폭 (cm) */
export const vanityMirror = (w: number, h: number) => Math.min(w * 0.72, 70, (h - vanityTop(h) - 1.2) * 1.1);
export const tvWidth = (w: number) => Math.min(124, w * 0.8);

/** 장스탠드 갓: 아래 지름은 가구 폭과 같고 높이는 전체의 1/6 안팎. 단위는 넣은 값 그대로 */
export function floorLampShade(w: number, h: number) {
  const height = Math.min(h * 0.18, w * 0.8);
  return { bottom: w / 2, top: w * 0.38, height, y: h - height / 2 };
}

export function defaultSize(type: FurnitureType): FurnitureSize {
  const { w, d, h } = FURNITURE_CATALOG[type];
  return { w, d, h };
}

/**
 * 실제 입력 가능 범위: 종류별 범위 ∩ 방 크기.
 * 90°/270° 회전 상태면 가로(w)가 방의 세로 방향을 차지하므로 그쪽 길이로 제한.
 * 비스듬하면 다른 쪽 치수(other)까지 더해 감싸는 크기가 방에 들어가는 만큼.
 */
export function sizeRange(type: FurnitureType, key: SizeKey, rotation: Furniture['rotation'], room: Room, other = 0): SizeRange {
  const base = SIZE_LIMITS[type][key];
  if (key !== 'h' && rotation % 90 !== 0 && !isRoundType(type)) {
    const { c, s } = unitOf(rotation);
    const [along, across] = key === 'w' ? [Math.abs(c), Math.abs(s)] : [Math.abs(s), Math.abs(c)];
    const most = Math.floor(Math.min((room.width - other * across) / along, (room.depth - other * along) / across));
    return { min: base.min, max: Math.max(base.min, Math.min(base.max, most)), byRoom: most < base.max };
  }
  const sideways = rotation % 180 !== 0;
  const roomMax =
    key === 'h' ? room.wallHeight - (isBuilt(type) ? 0 : CEILING_GAP) : isRoundType(type) ? Math.min(room.width, room.depth) : key === 'w' ? (sideways ? room.depth : room.width) : sideways ? room.width : room.depth;
  return { min: base.min, max: Math.max(base.min, Math.min(base.max, roomMax)), byRoom: roomMax < base.max };
}

export type WallMode = 'full' | 'screen' | 'half';

/** 내부 벽 높이 모드. 방 높이는 220cm 이상이라 세 높이가 서로 겹치지 않음 */
export const wallMode = (h: number): WallMode => (h < (HALF_WALL_H + SCREEN_WALL_H) / 2 ? 'half' : h <= SCREEN_WALL_H ? 'screen' : 'full');

export const innerWallHeight = (h: number, room: Pick<Room, 'wallHeight'>): number => ({ half: HALF_WALL_H, screen: SCREEN_WALL_H, full: room.wallHeight })[wallMode(h)];

/** 정수 cm 로 반올림 후 범위 제한 */
export function clampSize(type: FurnitureType, key: SizeKey, value: number, rotation: Furniture['rotation'], room: Room, other = 0): number {
  const { min, max } = sizeRange(type, key, rotation, room, other);
  if (!Number.isFinite(value)) return clamp(defaultSize(type)[key], min, max);
  // 내부 벽은 세 가지 높이만: 완전 가벽은 천장고를 바꾸면 함께 따라감. 화장실 벽은 언제나 방 벽과 같은 높이
  if (key === 'h' && isStructure(type)) return innerWallHeight(value, room);
  if (key === 'h' && isBathroom(type)) return room.wallHeight;
  return clamp(Math.round(value), min, max);
}

/** 세 치수를 모두 범위 안으로 (바뀐 게 없으면 같은 객체 반환) */
export function normalizeSize<T extends Pick<Furniture, 'type' | 'w' | 'd' | 'h' | 'rotation'> & { door?: Furniture['door'] }>(f: T, room: Room): T {
  if (isTabletop(f.type)) {
    // 두 규격뿐이라 가까운 쪽으로 맞춤
    const { w, d, h } = SIZE_PRESETS.deskLamp[f.d >= 28 ? 1 : 0] as FurnitureSize;
    return w === f.w && d === f.d && h === f.h ? f : { ...f, w, d, h };
  }
  const w = clampSize(f.type, 'w', f.w, f.rotation, room);
  const d = isRoundType(f.type) ? w : clampSize(f.type, 'd', f.d, f.rotation, room);
  const h = clampSize(f.type, 'h', f.h, f.rotation, room);
  const sized = w === f.w && d === f.d && h === f.h ? f : { ...f, w, d, h };
  if (!f.door) return sized;
  // 내부 벽이 짧아지거나 낮아지면 방문을 좁히고, 낼 수 없는 벽이 되면 막힌 벽으로
  const door = fitDoor(f.door, sized);
  if (door === f.door) return sized;
  const { door: _gone, ...rest } = sized;
  return { ...rest, ...(door && { door }) } as T;
}

/** 비스듬한 가구의 가로·세로를 바꿀 때: 돌아간 채로 방에 들어가는 만큼만 키움. 그래도 들어가지 않으면 null */
export function fitTurned<T extends Pick<Furniture, 'type' | 'w' | 'd' | 'rotation'>>(f: T, changed: ('w' | 'd')[], room: Room): T | null {
  let next = f;
  for (const k of changed) next = { ...next, [k]: clampSize(f.type, k, next[k], f.rotation, room, k === 'w' ? next.d : next.w) };
  return fitsRoom(next, room) ? next : null;
}

/** 5cm 눈금으로 한 칸 올림/내림 (47 → 50 / 45) */
export const stepUp = (v: number) => Math.floor(v / SIZE_STEP) * SIZE_STEP + SIZE_STEP;
export const stepDown = (v: number) => Math.ceil(v / SIZE_STEP) * SIZE_STEP - SIZE_STEP;

/** 화분은 크기를 바꿔도 고른 식물 종류가 켜져 있게 */
export function activePresetId(f: Pick<Furniture, 'type' | 'w' | 'd' | 'h' | 'plantStyle'>): string | null {
  const p = SIZE_PRESETS[f.type].find((p) =>
    p.plantStyle ? p.plantStyle === (f.plantStyle ?? 'medium') : p.w === f.w && p.d === f.d && (p.h === undefined || p.h === f.h),
  );
  return p?.id ?? null;
}

const TOUCH = 1;

/**
 * 크기 변경 후 위치: 벽에 붙어 있던 쪽은 벽에 붙인 채로, 아니면 왼쪽·위쪽 모서리를 고정하고 늘어나며,
 * 방 밖으로 나가는 만큼은 안쪽으로 밀어 넣음 (회전 상태의 실제 점유 폭 기준).
 */
export function resizedPosition(base: Furniture, size: FurnitureSize, room: Room): Pick<Furniture, 'x' | 'y'> {
  const fp = footprint(base);
  const { fw, fd } = footprintSize({ ...size, type: base.type, rotation: base.rotation });
  // 비스듬한 가구는 붙은 면이 없으므로 가운데를 지키며 커짐
  if (isTilted(base)) return { x: clamp(base.x, fw / 2, Math.max(fw / 2, room.width - fw / 2)), y: clamp(base.y, fd / 2, Math.max(fd / 2, room.depth - fd / 2)) };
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
