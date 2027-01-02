import type { Furniture, FurnitureType, WallFrame } from '../types/layout';

export type CategoryId = 'bedroom' | 'desk' | 'storage' | 'living' | 'kitchen' | 'appliance' | 'structure';

export interface CatalogItem {
  type: FurnitureType;
  label: string;
  /** 2D 도면에 쓰는 짧은 이름 (없으면 label) */
  planLabel?: string;
  category: CategoryId;
  /** 함께 보여 줄 다른 분류 탭 */
  also?: CategoryId[];
  w: number;
  d: number;
  h: number;
  /** 3D 주 재질 색 */
  color: string;
  /** 3D 보조 재질 색 */
  accent: string;
  /** 2D 평면 채움 색 */
  fill: string;
  /** 색을 바꾸면 달라지는 부위의 기본 색이 color 와 다를 때 (예: 침대는 이불) */
  tint?: string;
  /** 가구 위에 올려 쓰는 소품: 아래에 상판이 있으면 그 위에, 없으면 바닥에 놓임 (lib/tabletop) */
  isTabletop?: true;
}

/** 치수는 국내에서 흔히 쓰는 표준 규격 (cm) */
export const FURNITURE_CATALOG: Record<FurnitureType, CatalogItem> = {
  // 침실
  bed: { type: 'bed', label: '침대', category: 'bedroom', w: 100, d: 200, h: 45, color: '#c8a27a', accent: '#f4f1ea', fill: '#f3e7d8', tint: '#c3cfda' },
  mattress: { type: 'mattress', label: '저상형 매트리스', category: 'bedroom', w: 110, d: 200, h: 28, color: '#d8cdbd', accent: '#f4f1ea', fill: '#ece6dc' },
  sofabed: { type: 'sofabed', label: '소파베드', category: 'bedroom', w: 180, d: 90, h: 75, color: '#8f9aa3', accent: '#6b4f3a', fill: '#dfe4e8' },
  nightstand: { type: 'nightstand', label: '협탁', category: 'bedroom', w: 40, d: 40, h: 50, color: '#a47148', accent: '#e5d3bf', fill: '#e8d5c2' },
  // 책상·작업
  desk: { type: 'desk', label: '책상', category: 'desk', w: 120, d: 60, h: 74, color: '#b98b5e', accent: '#4b5563', fill: '#ecdcc8' },
  cornerDesk: { type: 'cornerDesk', label: 'ㄱ자 책상', category: 'desk', w: 140, d: 120, h: 72, color: '#c19a6b', accent: '#3f444c', fill: '#eee0cd' },
  chair: { type: 'chair', label: '책상 의자', planLabel: '의자', category: 'desk', w: 45, d: 45, h: 85, color: '#475569', accent: '#1f2937', fill: '#dbe1ea' },
  diningChair: { type: 'diningChair', label: '등받이 의자', category: 'desk', also: ['living', 'kitchen'], w: 45, d: 48, h: 80, color: '#b98b5e', accent: '#e6ddcf', fill: '#eedfcb' },
  roundStool: { type: 'roundStool', label: '원형 스툴', category: 'desk', also: ['living'], w: 35, d: 35, h: 45, color: '#e2d3c0', accent: '#b0804f', fill: '#f2e9dc' },
  squareStool: { type: 'squareStool', label: '사각 스툴', category: 'desk', also: ['living'], w: 38, d: 38, h: 45, color: '#c9cdc6', accent: '#b0804f', fill: '#e8ebe5' },
  trolley: { type: 'trolley', label: '3단 트롤리', category: 'desk', w: 45, d: 35, h: 78, color: '#e3e1db', accent: '#3a3f46', fill: '#ebeae6' },
  deskLamp: { type: 'deskLamp', label: '책상 스탠드', planLabel: '스탠드', category: 'desk', also: ['bedroom', 'appliance'], w: 20, d: 20, h: 35, color: '#b08d57', accent: '#f3e9d8', fill: '#fdf1d8', isTabletop: true },
  // 수납·의류
  wardrobe: { type: 'wardrobe', label: '옷장', category: 'storage', w: 90, d: 60, h: 200, color: '#e7e1d7', accent: '#9ca3af', fill: '#ece8e1' },
  bookshelf: { type: 'bookshelf', label: '책장', category: 'storage', w: 80, d: 30, h: 180, color: '#d6c3a5', accent: '#6b7280', fill: '#efe5d6' },
  hanger: { type: 'hanger', label: '스탠드 행거', category: 'storage', w: 100, d: 40, h: 165, color: '#3a3f46', accent: '#c19a6b', fill: '#e6e8eb' },
  drawers: { type: 'drawers', label: '서랍장', category: 'storage', w: 80, d: 40, h: 80, color: '#d2b48c', accent: '#8a6a45', fill: '#f0e4d3' },
  shoeRack: { type: 'shoeRack', label: '신발장', category: 'storage', w: 80, d: 35, h: 105, color: '#e9e4da', accent: '#c19a6b', fill: '#f1ece3' },
  // 거실·식사
  sofa: { type: 'sofa', label: '2인 소파', category: 'living', w: 140, d: 80, h: 75, color: '#b9ad9b', accent: '#7a5534', fill: '#e8e2d8' },
  armchair: { type: 'armchair', label: '1인용 소파', planLabel: '1인 소파', category: 'living', w: 75, d: 75, h: 78, color: '#a9b0a2', accent: '#6b4a2f', fill: '#e3e7df' },
  beanbag: { type: 'beanbag', label: '빈백', category: 'living', w: 90, d: 100, h: 70, color: '#cbb9a2', accent: '#a3826a', fill: '#efe6da' },
  cafeTable: { type: 'cafeTable', label: '원형 테이블', category: 'living', w: 80, d: 80, h: 72, color: '#d9bd96', accent: '#e8e8e6', fill: '#f3e8d6' },
  floorTable: { type: 'floorTable', label: '좌식 테이블', category: 'living', w: 90, d: 55, h: 35, color: '#b88a5c', accent: '#8f6a45', fill: '#ecdcc8' },
  tvStand: { type: 'tvStand', label: 'TV 거실장', category: 'living', w: 120, d: 40, h: 45, color: '#a67c52', accent: '#2b2f36', fill: '#e8d8c5' },
  mobileTv: { type: 'mobileTv', label: '이동식 TV', category: 'living', also: ['appliance'], w: 97, d: 50, h: 145, color: '#eceae5', accent: '#1b1f24', fill: '#eef0f2' },
  // 주방
  sink: { type: 'sink', label: '싱크대', category: 'kitchen', also: ['storage'], w: 120, d: 60, h: 85, color: '#ece8e0', accent: '#d9d6cf', fill: '#f1eee8' },
  diningTable: { type: 'diningTable', label: '식탁·바 테이블', planLabel: '식탁', category: 'kitchen', also: ['living'], w: 100, d: 60, h: 75, color: '#c9a274', accent: '#3f444c', fill: '#f0e2cd' },
  // 가전·데코
  fridge: { type: 'fridge', label: '냉장고', category: 'appliance', also: ['kitchen'], w: 55, d: 60, h: 155, color: '#e6e8ea', accent: '#9aa1a9', fill: '#eceff2' },
  microwaveRack: { type: 'microwaveRack', label: '렌지대', category: 'appliance', also: ['kitchen'], w: 60, d: 45, h: 120, color: '#dcc7a6', accent: '#3a3f46', fill: '#f1e7d7' },
  washer: { type: 'washer', label: '세탁기·건조기', planLabel: '세탁기', category: 'appliance', w: 60, d: 65, h: 85, color: '#eceeef', accent: '#2b2f36', fill: '#eef2f5' },
  standAC: { type: 'standAC', label: '스탠드 에어컨', planLabel: '에어컨', category: 'appliance', w: 36, d: 36, h: 187, color: '#f0f0ed', accent: '#c9a36a', fill: '#e6f1f6' },
  wallAC: { type: 'wallAC', label: '벽걸이 에어컨', category: 'appliance', w: 80, d: 22, h: 30, color: '#f3f3f1', accent: '#c3c7cc', fill: '#e0eff7' },
  vanity: { type: 'vanity', label: '화장대', category: 'appliance', w: 70, d: 40, h: 130, color: '#efe9e0', accent: '#c9a36a', fill: '#f4f0e9' },
  mirror: { type: 'mirror', label: '전신거울', category: 'appliance', w: 45, d: 40, h: 165, color: '#c49a6c', accent: '#8f6a45', fill: '#e6eef2' },
  dryingRack: { type: 'dryingRack', label: '빨래건조대', category: 'appliance', w: 110, d: 60, h: 100, color: '#d5d8dc', accent: '#6b7280', fill: '#eef1f4' },
  floorLamp: { type: 'floorLamp', label: '장스탠드', category: 'appliance', w: 35, d: 35, h: 155, color: '#2f343b', accent: '#f3e9d8', fill: '#fdf1d8' },
  rug: { type: 'rug', label: '러그', category: 'appliance', w: 120, d: 170, h: 1, color: '#dccfbb', accent: '#a3826a', fill: '#f3ece1' },
  plant: { type: 'plant', label: '화분', category: 'appliance', w: 35, d: 35, h: 100, color: '#b86b52', accent: '#4a7a43', fill: '#ead0c5' },
  slatPartition: { type: 'slatPartition', label: '간살 우드 파티션', planLabel: '간살 파티션', category: 'appliance', w: 100, d: 8, h: 230, color: '#c19a6b', accent: '#a67c52', fill: '#ecd9bf' },
  flutedPartition: { type: 'flutedPartition', label: '모루유리 파티션', planLabel: '모루 파티션', category: 'appliance', w: 100, d: 10, h: 230, color: '#2f343b', accent: '#f1efea', fill: '#e2ecee' },
  // 공간·구조
  innerWall: { type: 'innerWall', label: '내부 벽(가벽)', planLabel: '내부 벽', category: 'structure', w: 150, d: 10, h: 240, color: '#f5f4f1', accent: '#c19a6b', fill: '#b4bfcd' },
  bathroom: { type: 'bathroom', label: '화장실(욕실)', planLabel: '화장실', category: 'structure', w: 150, d: 180, h: 240, color: '#eceeef', accent: '#dfe3e6', fill: '#f1f5f8' },
};

export const CATEGORY_TABS: { id: CategoryId | 'all'; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'bedroom', label: '침실' },
  { id: 'desk', label: '책상' },
  { id: 'storage', label: '수납' },
  { id: 'living', label: '거실' },
  { id: 'kitchen', label: '주방' },
  { id: 'appliance', label: '가전·데코' },
  { id: 'structure', label: '공간/구조' },
];

export const CATALOG_ORDER = Object.keys(FURNITURE_CATALOG) as FurnitureType[];

/** 바닥 장식(러그): 가구 겹침·문 열림·통로 계산에서 빼고 다른 가구 아래에 그림 */
export const isFloorDecor = (type: FurnitureType) => type === 'rug';

/** 가구 위에 올려 쓰는 소품 (책상 스탠드) */
export const isTabletop = (type: FurnitureType) => FURNITURE_CATALOG[type].isTabletop === true;

/** 벽 위쪽에 거는 가전(벽걸이 에어컨): 늘 벽에 붙고, 바닥은 차지하지 않음 */
export const isWallMounted = (type: FurnitureType) => type === 'wallAC';

/** 쉽게 옮기는 의자·스툴: 통로 폭과 중문 앞을 막는지 따질 때 뺌 */
export const isMovableSeat = (type: FurnitureType) => type === 'chair' || type === 'diningChair' || type === 'roundStool' || type === 'squareStool';

/** 바닥을 차지해 겹침·문 열림·통로 계산에 넣는 가구 */
export const takesFloor = (type: FurnitureType) => !isFloorDecor(type) && !isWallMounted(type);

/** 이 탭에 보여 줄 가구인지 */
export const inCategory = (type: FurnitureType, tab: CategoryId | 'all') => {
  const { category, also } = FURNITURE_CATALOG[type];
  return tab === 'all' || category === tab || !!also?.includes(tab);
};

/** 이보다 높으면 세탁기 위에 건조기를 올린 타워 / 식탁이 아니라 바 테이블 (cm) */
export const WASHER_TOWER_H = 140;
export const BAR_TABLE_H = 90;

/** 이보다 높으면 LED 관절 스탠드, 낮으면 무드등형 (cm) */
export const BAR_LAMP_H = 40;

/** 내부 벽 높이 (cm): 반가벽 · 파티션. 이보다 높으면 천장까지 닿는 완전 가벽 */
export const HALF_WALL_H = 110;
export const SCREEN_WALL_H = 180;

/** 놓인 가구의 이름: 같은 종류라도 규격에 따라 부르는 이름이 다른 것을 구분 */
export function furnitureName({ type, h }: Pick<Furniture, 'type' | 'h'>): string {
  if (type === 'deskLamp') return h >= BAR_LAMP_H ? 'LED 책상 스탠드' : '책상 스탠드';
  if (type === 'washer') return h >= WASHER_TOWER_H ? '세탁·건조 타워' : '드럼 세탁기';
  if (type === 'diningTable') return h >= BAR_TABLE_H ? '바 테이블' : '식탁';
  if (type === 'innerWall') return h <= HALF_WALL_H ? '반가벽' : h <= SCREEN_WALL_H ? '파티션 벽' : '내부 벽';
  if (type === 'bathroom') return '화장실';
  return FURNITURE_CATALOG[type].label;
}

/** 도면에 쓰는 짧은 이름 */
export const planName = (f: Pick<Furniture, 'type' | 'h'>): string =>
  f.type === 'diningTable' || f.type === 'innerWall' ? furnitureName(f) : FURNITURE_CATALOG[f.type].planLabel ?? FURNITURE_CATALOG[f.type].label;

/** 공간을 나누는 얇은 가벽 (바닥부터 천장 가까이까지) */
export const isPartition = (type: FurnitureType) => type === 'slatPartition' || type === 'flutedPartition';

/** 방 안에 세우는 내부 벽 */
export const isStructure = (type: FurnitureType) => type === 'innerWall';

/** 방 안쪽 모서리에 두는 화장실 (방마다 하나) */
export const isBathroom = (type: FurnitureType) => type === 'bathroom';

/** 방의 구조(내부 벽·화장실): 사는 물건이 아니므로 가구 수와 쇼핑 목록에 넣지 않음 */
export const isBuilt = (type: FurnitureType) => isStructure(type) || isBathroom(type);

/** 아무 각도로나 돌릴 수 있는 가구. 벽에 맞춰 놓는 내부 벽·화장실·벽걸이 에어컨은 90° 단위로만 */
export const canTilt = (type: FurnitureType) => !isBuilt(type) && !isWallMounted(type);

/** 배치한 가구·액자 수 (내부 벽과 화장실은 빼고) */
export const countItems = (furniture: readonly Furniture[], frames: readonly WallFrame[] = []) => furniture.filter((f) => !isBuilt(f.type)).length + frames.length;

/** 가로와 세로가 늘 같은 원형 가구: 치수는 지름 하나로 조절 */
export const isRoundType = (type: FurnitureType) => type === 'cafeTable' || type === 'roundStool' || type === 'floorLamp' || type === 'plant';
