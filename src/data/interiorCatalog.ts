import type { InteriorSettings } from '../types/layout';

/**
 * 인테리어 마감재·조명 프리셋 (자체 JSON 데이터, 외부 API/CDN 미사용).
 * 바닥 무늬와 템바보드 결은 src/lib/textures.ts 에서 캔버스로 직접 그린다.
 */

export type InteriorCategory = 'floor' | 'wall' | 'light';

export const CATEGORY_LABEL: Record<InteriorCategory, string> = {
  floor: '바닥',
  wall: '벽면',
  light: '조명',
};

interface PresetBase {
  id: string;
  name: string;
  description: string;
  keywords: string[];
}

export interface FloorPreset extends PresetBase {
  category: 'floor';
  pattern: 'planks' | 'tile' | 'carpet';
  base: string;
  accent: string;
  roughness: number;
}

export interface WallPreset extends PresetBase {
  category: 'wall';
  /** 전체 벽 색 */
  base: string;
  /** 벽 표면 질감: 도장 회벽(기본) / 패브릭 벽지 */
  finish?: 'plaster' | 'linen';
  /** 포인트월(북쪽 벽 한 면) */
  accent?: { color: string; pattern?: 'tambour'; grain?: string };
}

export interface LightPreset extends PresetBase {
  category: 'light';
  kelvin: number;
  /** 색온도 근사 RGB */
  color: string;
}

export type InteriorPreset = FloorPreset | WallPreset | LightPreset;

export const FLOOR_PRESETS: FloorPreset[] = [
  {
    id: 'floor-oak',
    category: 'floor',
    name: '내추럴 오크 마루',
    description: '밝고 따뜻한 원목 마루',
    pattern: 'planks',
    base: '#d4ad7d',
    accent: '#8a6038',
    roughness: 0.72,
    keywords: ['오크', '마루', '우드', '원목', '나무', '내추럴', '밝은', 'oak', 'wood'],
  },
  {
    id: 'floor-walnut',
    category: 'floor',
    name: '월넛 우드 마루',
    description: '깊고 차분한 다크 우드',
    pattern: 'planks',
    base: '#7d5538',
    accent: '#3e2716',
    roughness: 0.65,
    keywords: ['월넛', '마루', '우드', '원목', '나무', '다크', '어두운', '고급', 'walnut', 'wood'],
  },
  {
    id: 'floor-tile',
    category: 'floor',
    name: '라이트 그레이 포세린 타일',
    description: '600각 포세린, 모던하고 깔끔',
    pattern: 'tile',
    base: '#d9dadb',
    accent: '#aeb2b6',
    roughness: 0.35,
    keywords: ['타일', '포세린', '그레이', '회색', '모던', '대리석', '시원', 'tile', 'gray', 'grey'],
  },
  {
    id: 'floor-rug',
    category: 'floor',
    name: '아이보리 러그',
    description: '포근한 패브릭 질감',
    pattern: 'carpet',
    base: '#efe8da',
    accent: '#cdbfa5',
    roughness: 0.95,
    keywords: ['러그', '카펫', '아이보리', '패브릭', '포근', '따뜻', '부드러운', 'rug', 'carpet'],
  },
];

export const WALL_PRESETS: WallPreset[] = [
  {
    id: 'wall-white',
    category: 'wall',
    name: '퓨어 화이트',
    description: '가장 넓어 보이는 기본 벽',
    base: '#f7f7f5',
    keywords: ['화이트', '흰색', '하얀', '기본', '깔끔', '넓어', 'white'],
  },
  {
    id: 'wall-beige',
    category: 'wall',
    name: '웜 베이지',
    description: '부드럽고 따뜻한 전체 벽',
    base: '#ecdfca',
    finish: 'linen',
    keywords: ['베이지', '웜', '따뜻', '크림', '아늑', 'beige', 'warm'],
  },
  {
    id: 'wall-sage',
    category: 'wall',
    name: '세이지 그린 포인트월',
    description: '북쪽 벽 한 면을 차분한 그린으로',
    base: '#f5f3ef',
    accent: { color: '#9daf89' },
    keywords: ['세이지', '그린', '초록', '포인트월', '포인트', '차분', 'green', 'sage'],
  },
  {
    id: 'wall-tambour',
    category: 'wall',
    name: '우드 템바보드 포인트월',
    description: '북쪽 벽에 세로 우드 슬랫 마감',
    base: '#f5f3ef',
    accent: { color: '#c09466', pattern: 'tambour', grain: '#7a5236' },
    keywords: ['템바보드', '우드', '나무', '포인트월', '포인트', '루버', '슬랫', 'tambour', 'wood'],
  },
];

export const LIGHT_PRESETS: LightPreset[] = [
  {
    id: 'light-6500',
    category: 'light',
    name: '주광색 (6500K)',
    description: '푸른빛 백색 · 공부·작업 집중',
    kelvin: 6500,
    color: '#dfe8ff',
    keywords: ['주광색', '6500', '6500k', '하얀', '백색', '쿨', '공부', '집중', 'daylight', 'cool'],
  },
  {
    id: 'light-4000',
    category: 'light',
    name: '주백색 (4000K)',
    description: '자연스러운 중간 톤 · 일상 생활',
    kelvin: 4000,
    color: '#fff1da',
    keywords: ['주백색', '4000', '4000k', '자연광', '중성', '일상', 'neutral'],
  },
  {
    id: 'light-3000',
    category: 'light',
    name: '전구색 (3000K)',
    description: '노란빛 · 휴식과 아늑한 분위기',
    kelvin: 3000,
    color: '#ffc580',
    keywords: ['전구색', '3000', '3000k', '노란', '따뜻', '웜', '아늑', '휴식', 'warm'],
  },
];

/** 스탠드 조명 토글도 검색되도록 키워드 제공 */
export const LAMP_KEYWORDS = ['스탠드', '조명', '램프', '무드등', '수면등', 'lamp', 'stand'];

export const ALL_PRESETS: InteriorPreset[] = [...FLOOR_PRESETS, ...WALL_PRESETS, ...LIGHT_PRESETS];

export const DEFAULT_INTERIOR: InteriorSettings = {
  floorId: 'floor-oak',
  wallId: 'wall-white',
  lightId: 'light-4000',
  lampOn: false,
};

export const getFloor = (id: string) => FLOOR_PRESETS.find((p) => p.id === id) ?? FLOOR_PRESETS[0];
export const getWall = (id: string) => WALL_PRESETS.find((p) => p.id === id) ?? WALL_PRESETS[0];
export const getLight = (id: string) =>
  LIGHT_PRESETS.find((p) => p.id === id) ?? LIGHT_PRESETS.find((p) => p.id === DEFAULT_INTERIOR.lightId)!;

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** 검색어를 공백으로 나눠 모든 토큰이 이름·설명·키워드·카테고리 중 하나에 포함되는지 검사 */
export function matchesQuery(query: string, haystack: string[]): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const text = squash(haystack.join('|'));
  return tokens.every((t) => text.includes(squash(t)));
}

export function searchPresets(query: string, category: InteriorCategory | 'all'): InteriorPreset[] {
  return ALL_PRESETS.filter(
    (p) =>
      (category === 'all' || p.category === category) &&
      matchesQuery(query, [p.name, p.description, CATEGORY_LABEL[p.category], ...p.keywords]),
  );
}

/** 저장된 JSON(또는 이전 버전 데이터)을 안전한 설정값으로 정규화 */
export function normalizeInterior(v: unknown): InteriorSettings {
  if (typeof v !== 'object' || v === null) return { ...DEFAULT_INTERIOR };
  const o = v as Record<string, unknown>;
  const pick = (id: unknown, list: InteriorPreset[], fallback: string) =>
    typeof id === 'string' && list.some((p) => p.id === id) ? id : fallback;
  return {
    floorId: pick(o.floorId, FLOOR_PRESETS, DEFAULT_INTERIOR.floorId),
    wallId: pick(o.wallId, WALL_PRESETS, DEFAULT_INTERIOR.wallId),
    lightId: pick(o.lightId, LIGHT_PRESETS, DEFAULT_INTERIOR.lightId),
    lampOn: typeof o.lampOn === 'boolean' ? o.lampOn : DEFAULT_INTERIOR.lampOn,
  };
}
