import { FLOOR_COLORS, LOUVER_COLORS, WALL_COLORS, colorLabel, normalizeColor, type ColorPreset } from '../lib/colors';
import type { AccentWall, CeilingLightType, InteriorSettings, LightPower, Wall, WindowTreatment } from '../types/layout';

/**
 * 인테리어 마감재·조명 프리셋 (자체 JSON 데이터, 외부 API/CDN 미사용).
 * 무늬와 요철은 src/lib/finishes.ts 에서 캔버스로 직접 그린다.
 */

export type InteriorCategory = 'floor' | 'wall' | 'light' | 'window';

export const CATEGORY_LABEL: Record<InteriorCategory, string> = {
  floor: '바닥',
  wall: '벽면',
  light: '조명',
  window: '창문',
};

interface PresetBase {
  id: string;
  name: string;
  /** 마감재 그리드 카드에 쓰는 짧은 이름 */
  short?: string;
  description: string;
  keywords: string[];
}

export type FloorPattern = 'planks' | 'herringbone' | 'widePlank' | 'porcelain' | 'vinyl' | 'terrazzo' | 'microcement' | 'marble' | 'carpet' | 'deck' | 'grass' | 'slate';
export type WallPattern = 'silk' | 'plaster' | 'limewash' | 'tambour' | 'wainscot' | 'cement' | 'brick' | 'concrete' | 'subway' | 'linen';

export interface FloorPreset extends PresetBase {
  category: 'floor';
  pattern: FloorPattern;
  /** 색을 고르지 않았을 때의 기본 색 (무늬를 포함한 평균색) */
  base: string;
}

export interface WallPreset extends PresetBase {
  category: 'wall';
  pattern: WallPattern;
  base: string;
}

export interface LightPreset extends PresetBase {
  category: 'light';
  kelvin: number;
  /** 색온도 근사 RGB */
  color: string;
}

export type FinishPreset = FloorPreset | WallPreset;
export type InteriorPreset = FinishPreset | LightPreset;

/** 바닥 9종. 앞의 MAIN_FLOORS 개는 늘 보이고 나머지는 '더 보기'로 펼침. floor-oak · floor-walnut · floor-tile · floor-rug 는 이전 저장본과 같은 ID */
export const MAIN_FLOORS = 5;
export const FLOOR_PRESETS: FloorPreset[] = [
  {
    id: 'floor-oak',
    category: 'floor',
    name: '광폭 강마루',
    description: '폭 15cm × 길이 120cm 판재를 1/3씩 어긋나게 깐 마루',
    pattern: 'planks',
    base: '#C9A57A',
    keywords: ['오크', '마루', '강마루', '광폭', '우드', '원목', '나무', '내추럴', '밝은', 'oak', 'wood'],
  },
  {
    id: 'floor-herringbone',
    category: 'floor',
    name: '헤링본 우드 마루',
    short: '헤링본',
    description: 'V자로 엮은 판재, 장마다 다른 광택',
    pattern: 'herringbone',
    base: '#BE9468',
    keywords: ['헤링본', '마루', '우드', '원목', '나무', 'V자', '클래식', 'herringbone', 'wood'],
  },
  {
    id: 'floor-tile',
    category: 'floor',
    name: '600각 포세린 타일',
    short: '600각 포세린',
    description: '60×60cm 석재 타일, 장마다 다른 스톤 결과 2mm 줄눈',
    pattern: 'porcelain',
    base: '#D4D5D6',
    keywords: ['타일', '포세린', '600각', '그레이', '회색', '모던', '스톤', '시원', 'tile', 'gray', 'grey'],
  },
  {
    id: 'floor-vinyl',
    category: 'floor',
    name: '매트 장판',
    description: '이음새 없는 부드러운 우드 시트, 광택 없는 엠보싱',
    pattern: 'vinyl',
    base: '#D8C3A2',
    keywords: ['장판', '매트', '시트', '비닐', '원룸', '우드', '베이지', '무광', '부드러운', 'vinyl', 'sheet'],
  },
  {
    id: 'floor-microcement',
    category: 'floor',
    name: '마이크로시멘트',
    short: '시멘트',
    description: '이음새 없는 미장 바닥, 잔 골재와 은은한 반광택',
    pattern: 'microcement',
    base: '#B4B1AB',
    keywords: ['마이크로시멘트', '콘크리트', '노출', '시멘트', '그레이', '회색', '모던', '미니멀', 'concrete', 'cement'],
  },
  {
    id: 'floor-walnut',
    category: 'floor',
    name: '와이드 우드 플랭크',
    short: '와이드 플랭크',
    description: '폭 24cm 넓은 원목 판재',
    pattern: 'widePlank',
    base: '#79563D',
    keywords: ['와이드', '플랭크', '월넛', '마루', '우드', '원목', '나무', '다크', '어두운', '고급', 'walnut', 'wood', 'plank'],
  },
  {
    id: 'floor-terrazzo',
    category: 'floor',
    name: '테라조 타일',
    short: '테라조',
    description: '잔잔한 스톤 칩 패턴',
    pattern: 'terrazzo',
    base: '#E1DDD6',
    keywords: ['테라조', '타일', '스톤', '칩', '포인트', '화이트', 'terrazzo', 'tile'],
  },
  {
    id: 'floor-marble',
    category: 'floor',
    name: '비앙코 대리석 타일',
    short: '비앙코 대리석',
    description: '은은한 마블 베인과 부드러운 광택',
    pattern: 'marble',
    base: '#EAE9E7',
    keywords: ['대리석', '비앙코', '마블', '타일', '화이트', '고급', '광택', 'marble', 'tile'],
  },
  {
    id: 'floor-rug',
    category: 'floor',
    name: '우븐 타일 카펫',
    short: '우븐 카펫',
    description: '포근한 패브릭 직조, 광택 없음',
    pattern: 'carpet',
    base: '#DFD8CB',
    keywords: ['러그', '카펫', '우븐', '타일 카펫', '아이보리', '패브릭', '포근', '따뜻', '부드러운', 'rug', 'carpet'],
  },
];

/**
 * 벽면 10종. 앞의 MAIN_WALLS 개는 늘 보이고 나머지는 '더 보기'로 펼침.
 * wall-white · wall-stucco · wall-beige · wall-tambour 등은 이전 저장본과 같은 ID (wall-sage 는 LEGACY_ACCENT 참고)
 */
export const MAIN_WALLS = 6;
export const WALL_PRESETS: WallPreset[] = [
  {
    id: 'wall-white',
    category: 'wall',
    name: '실크 벽지',
    short: '실크 벽지',
    description: '린넨 직조 엠보싱과 부드러운 저광택, 아파트 표준 벽지',
    pattern: 'silk',
    base: '#F6F6F4',
    keywords: ['실크', '벽지', '화이트', '흰색', '하얀', '기본', '깔끔', '넓어', 'white', 'silk'],
  },
  {
    id: 'wall-stucco',
    category: 'wall',
    name: '회벽 미장',
    description: '고운 석고 입자와 은은한 구름결의 무광 회벽',
    pattern: 'plaster',
    base: '#F3F1ED',
    keywords: ['유럽', '미장', '스타코', '회벽', '석고', '무광', '세이지', '포인트월', '화이트', 'stucco', 'plaster'],
  },
  {
    id: 'wall-limewash',
    category: 'wall',
    name: '라임워시',
    description: '붓이 지나간 방향대로 농담이 흐르는 유럽 미장',
    pattern: 'limewash',
    base: '#DDCFBC',
    keywords: ['라임워시', '유럽', '미장', '붓터치', '웜베이지', '베이지', '포인트월', '포인트', 'limewash', 'lime'],
  },
  {
    id: 'wall-tambour',
    category: 'wall',
    name: '템바보드',
    description: '반원형 원목 루버를 세로로 이어 붙인 입체 벽',
    pattern: 'tambour',
    base: '#BB9A74',
    keywords: ['템바보드', '우드', '나무', '포인트월', '포인트', '루버', '슬랫', 'tambour', 'wood'],
  },
  {
    id: 'wall-wainscot',
    category: 'wall',
    name: '웨인스코팅',
    description: '허리선과 위아래 사각 몰딩을 입체로 두른 벽',
    pattern: 'wainscot',
    base: '#F1EEE8',
    keywords: ['웨인스코팅', '몰딩', '클래식', '프렌치', '화이트', 'wainscoting', 'molding'],
  },
  {
    id: 'wall-microcement',
    category: 'wall',
    name: '마이크로시멘트',
    description: '흙손 자국과 미세 기공이 남은 그레이 미장',
    pattern: 'cement',
    base: '#C3BFB8',
    keywords: ['마이크로시멘트', '시멘트', '미장', '콘크리트', '노출', '그레이', '회색', '모던', '스튜디오', '포인트월', 'microcement', 'cement'],
  },
  {
    id: 'wall-brick',
    category: 'wall',
    name: '파벽돌 브릭 타일',
    short: '파벽돌',
    description: '벽돌 줄눈과 거친 표면',
    pattern: 'brick',
    base: '#B0806A',
    keywords: ['파벽돌', '벽돌', '브릭', '빈티지', '포인트월', '포인트', '레드', 'brick'],
  },
  {
    id: 'wall-concrete',
    category: 'wall',
    name: '노출 콘크리트',
    description: '모던한 거푸집 자국과 타이홀',
    pattern: 'concrete',
    base: '#B7B7B5',
    keywords: ['노출', '콘크리트', '시멘트', '그레이', '회색', '모던', '인더스트리얼', '포인트월', 'concrete'],
  },
  {
    id: 'wall-subway',
    category: 'wall',
    name: '서브웨이 세라믹 타일',
    short: '서브웨이 타일',
    description: '엇갈린 가로 줄눈과 세미 글로스 광택',
    pattern: 'subway',
    base: '#EEF0EE',
    keywords: ['서브웨이', '타일', '세라믹', '화이트', '광택', '주방', '포인트월', 'subway', 'tile'],
  },
  {
    id: 'wall-beige',
    category: 'wall',
    name: '린넨 패브릭 월',
    short: '린넨 패브릭',
    description: '따뜻한 패브릭 짜임',
    pattern: 'linen',
    base: '#E9DCC7',
    keywords: ['린넨', '패브릭', '베이지', '웜', '따뜻', '크림', '아늑', 'beige', 'warm', 'linen'],
  },
];

export const LIGHT_PRESETS: LightPreset[] = [
  {
    id: 'light-3000',
    category: 'light',
    name: '전구색 (3000K)',
    short: '전구색',
    description: '노란빛 · 휴식과 아늑한 분위기',
    kelvin: 3000,
    color: '#ffc88a',
    keywords: ['전구색', '3000', '3000k', '노란', '따뜻', '웜', '아늑', '휴식', 'warm'],
  },
  {
    id: 'light-4000',
    category: 'light',
    name: '주백색 (4000K)',
    short: '주백색',
    description: '자연스러운 중간 톤 · 일상 생활',
    kelvin: 4000,
    color: '#fff1da',
    keywords: ['주백색', '4000', '4000k', '자연광', '중성', '일상', '내추럴', 'neutral'],
  },
  {
    id: 'light-5500',
    category: 'light',
    name: '주광색 (5500K)',
    short: '주광색',
    description: '밝고 선명한 백색 · 공부·작업 집중',
    kelvin: 5500,
    color: '#eaf0ff',
    keywords: ['주광색', '5500', '5500k', '6500', '하얀', '백색', '쿨', '공부', '집중', '선명', 'daylight', 'cool'],
  },
];

/** 이름이 바뀐 조명 프리셋 (이전 저장본의 ID → 지금 ID) */
const LEGACY_LIGHT: Record<string, string> = { 'light-6500': 'light-5500' };

/** 고르는 항목 하나 (천장 조명·전원·창문 스타일) */
export interface ChoiceOption<T extends string> {
  id: T;
  label: string;
  /** 좁은 칸에 쓰는 짧은 이름 */
  short: string;
  description: string;
}

export const CEILING_LIGHTS: ChoiceOption<CeilingLightType>[] = [
  { id: 'downlight', label: '미니멀 매입등', short: '매입등', description: '방 크기에 맞춰 4구·6구 자동 배치' },
  { id: 'linear', label: '모던 슬림 라인등', short: '라인등', description: '천장을 가로지르는 직선 바 조명' },
];

export const LIGHT_POWERS: ChoiceOption<LightPower>[] = [
  { id: 'auto', label: '자동', short: '자동', description: '19시~06시에 자동 점등' },
  { id: 'on', label: '켜기', short: '켜기', description: '낮에도 항상 켜기' },
  { id: 'off', label: '끄기', short: '끄기', description: '밤에도 끄기' },
];

export const WINDOW_TREATMENTS: ChoiceOption<WindowTreatment>[] = [
  { id: 'none', label: '없음', short: '없음', description: '깔끔한 창틀과 이중 유리' },
  { id: 'chiffon', label: '화이트 쉬폰 커튼', short: '쉬폰 커튼', description: '햇빛이 은은하게 비치는 속커튼' },
  { id: 'blackout', label: '암막 커튼', short: '암막 커튼', description: '빛을 막는 두꺼운 패브릭 커튼' },
  { id: 'double', label: '이중 커튼 (쉬폰 + 암막)', short: '이중 커튼', description: '안쪽 쉬폰과 바깥쪽 암막을 겹친 커튼' },
  { id: 'blind', label: '우드 블라인드', short: '우드 블라인드', description: '상단만 내린 수평 원목 슬랫' },
  { id: 'roller', label: '화이트 롤스크린', short: '롤스크린', description: '반투명 스크린과 알루미늄 바' },
];

/** 암막 커튼 추천 색 */
export const CURTAIN_COLORS: readonly ColorPreset[] = [
  { label: '크림 아이보리', value: '#F3EFE6' },
  { label: '웜 베이지', value: '#D8CBB8' },
  { label: '오트밀 그레이', value: '#C8C4BC' },
  { label: '쿨 라이트 그레이', value: '#B8BDC4' },
  { label: '차콜 그레이', value: '#4A4E54' },
  { label: '세이지 그린', value: '#8F9E8B' },
  { label: '딥 네이비', value: '#2E3B4E' },
  { label: '모카 브라운', value: '#7D6756' },
];
export const DEFAULT_CURTAIN = '#D8CBB8';

/** 천장 조명·창문 스타일도 인테리어 검색에서 찾을 수 있도록 키워드 제공 */
export const CEILING_KEYWORDS = ['조명', '천장', '매입등', '다운라이트', '라인등', '라인 조명', '간접등', '간접조명', '커튼박스', '코브', '실내등', '전원', 'downlight', 'linear', 'cove', 'led'];
export const TREATMENT_KEYWORDS = ['창문', '커튼', '쉬폰', '시폰', '블라인드', '우드', '롤스크린', '스크린', '차광', '암막', '이중', '창', 'curtain', 'blind', 'roller'];

export const getCeilingLight = (id: CeilingLightType) => CEILING_LIGHTS.find((c) => c.id === id) ?? CEILING_LIGHTS[0];
export const getTreatment = (id: WindowTreatment | undefined) => WINDOW_TREATMENTS.find((t) => t.id === id) ?? WINDOW_TREATMENTS[0];

/** 스탠드 조명 토글도 검색되도록 키워드 제공 */
export const LAMP_KEYWORDS = ['스탠드', '조명', '램프', '무드등', '수면등', 'lamp', 'stand'];

export const ALL_PRESETS: InteriorPreset[] = [...FLOOR_PRESETS, ...WALL_PRESETS, ...LIGHT_PRESETS];

export const DEFAULT_INTERIOR: InteriorSettings = {
  floorId: 'floor-oak',
  wallId: 'wall-white',
  lightId: 'light-4000',
  ceilingLight: 'downlight',
  lightPower: 'auto',
  coveOn: true,
  lampOn: false,
  accentWall: null,
};

export const getFloor = (id: string) => FLOOR_PRESETS.find((p) => p.id === id) ?? FLOOR_PRESETS[0];
export const getWall = (id: string) => WALL_PRESETS.find((p) => p.id === id) ?? WALL_PRESETS[0];
/** 이 벽 마감에 어울리는 추천 색 */
export const wallColors = (id: string): readonly ColorPreset[] => (getWall(id).pattern === 'tambour' ? LOUVER_COLORS : WALL_COLORS);
/** 이 바닥재에 어울리는 추천 색 */
const FLOOR_TONES: Record<FloorPattern, keyof typeof FLOOR_COLORS> = {
  planks: 'wood',
  herringbone: 'wood',
  widePlank: 'wood',
  vinyl: 'vinyl',
  porcelain: 'stone',
  terrazzo: 'stone',
  marble: 'stone',
  microcement: 'cement',
  carpet: 'fabric',
  deck: 'wood',
  grass: 'fabric',
  slate: 'stone',
};
export const floorColors = (id: string): readonly ColorPreset[] => FLOOR_COLORS[FLOOR_TONES[getFloor(id).pattern]];
/** 바닥 색 이름. 다른 바닥재의 추천 색을 쓰는 예전 저장본도 이름으로 */
export const floorColorLabel = (s: Pick<InteriorSettings, 'floorId' | 'floorColor'>) =>
  colorLabel(s.floorColor, [...floorColors(s.floorId), ...Object.values(FLOOR_COLORS).flat()]);
/** 바닥재를 바꿀 때 이어서 쓸 색: 추천 톤은 새 바닥재에도 있을 때만, 직접 고른 색은 그대로 */
export const keepFloorColor = (s: Pick<InteriorSettings, 'floorId' | 'floorColor'>, next: string) => {
  const has = (id: string) => floorColors(id).some((c) => c.value === s.floorColor);
  return has(s.floorId) && !has(next) ? undefined : s.floorColor;
};
export const getLight = (id: string) =>
  LIGHT_PRESETS.find((p) => p.id === id) ?? LIGHT_PRESETS.find((p) => p.id === DEFAULT_INTERIOR.lightId)!;

/** 화면에 보이는 색: 직접 고른 색이 있으면 그 색, 없으면 마감재 기본 색 */
export const floorShownColor = (s: InteriorSettings) => s.floorColor ?? getFloor(s.floorId).base;
export const wallShownColor = (s: Pick<InteriorSettings, 'wallId' | 'wallColor'>) => s.wallColor ?? getWall(s.wallId).base;
export const accentShownColor = (a: AccentWall) => a.color ?? getWall(a.wallId).base;

/** 한 번에 벽·바닥·간접등을 함께 바꾸는 추천 조합. accent 가 있으면 침대 머리 벽(없으면 정면)에 적용 */
export interface MoodPreset {
  id: string;
  name: string;
  description: string;
  look: Pick<InteriorSettings, 'floorId' | 'floorColor' | 'wallId' | 'wallColor' | 'coveOn'>;
  accent?: Omit<AccentWall, 'wall'>;
}

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'white-wood',
    name: '화이트 & 우드',
    description: '웜화이트 실크 벽지와 내추럴 오크 광폭 강마루',
    look: { wallId: 'wall-white', wallColor: '#F5F1E9', floorId: 'floor-oak', floorColor: '#C8A27A', coveOn: true },
  },
  {
    id: 'hotel',
    name: '호텔식 포세린',
    description: '그레이지 회벽, 웜베이지 600각 타일, 커튼박스 간접등',
    look: { wallId: 'wall-stucco', wallColor: '#DDD5C9', floorId: 'floor-tile', floorColor: '#D8CFC2', coveOn: true },
  },
  {
    id: 'midcentury',
    name: '미드센추리 우드',
    description: '침대 벽 템바보드, 화이트 벽지, 헤링본 마루',
    look: { wallId: 'wall-white', wallColor: '#F7F7F5', floorId: 'floor-herringbone', floorColor: '#B38252', coveOn: true },
    accent: { wallId: 'wall-tambour', color: '#A9774A' },
  },
  {
    id: 'studio',
    name: '모던 스튜디오',
    description: '라이트그레이 라임워시와 마이크로시멘트 바닥',
    look: { wallId: 'wall-limewash', wallColor: '#E2E5E9', floorId: 'floor-microcement', floorColor: '#B4B1AB', coveOn: false },
  },
];

export const moodPatch = (m: MoodPreset, wall: Wall): Partial<InteriorSettings> => ({ ...m.look, accentWall: m.accent ? { wall, ...m.accent } : null });

/** 지금 방이 이 조합 그대로인지 (포인트 벽의 자리는 달라도 됨) */
export function isMood(s: InteriorSettings, m: MoodPreset): boolean {
  const same = (Object.keys(m.look) as (keyof MoodPreset['look'])[]).every((k) => s[k] === m.look[k]);
  return same && s.accentWall?.wallId === m.accent?.wallId && s.accentWall?.color === m.accent?.color;
}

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

/**
 * 포인트월 설정이 생기기 전 저장본(accentWall 항목이 없음)의 벽 마감.
 * 그때 세이지·템바보드는 북쪽 벽 한 면에만 적용하는 마감이었으므로 같은 모습의 포인트월로 바꿔 연다.
 */
const LEGACY_SAGE = '#9DAF89';
const LEGACY_ACCENT: Record<string, { wallId: string; accentWall: AccentWall }> = {
  'wall-sage': { wallId: 'wall-stucco', accentWall: { wall: 'N', wallId: 'wall-stucco', color: LEGACY_SAGE } },
  'wall-tambour': { wallId: 'wall-stucco', accentWall: { wall: 'N', wallId: 'wall-tambour' } },
};

const isWall = (v: unknown): v is Wall => v === 'N' || v === 'E' || v === 'S' || v === 'W';

function normalizeAccent(v: unknown): AccentWall | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!isWall(o.wall)) return null;
  const sage = o.wallId === 'wall-sage';
  const color = normalizeColor(o.color) ?? (sage ? LEGACY_SAGE : undefined);
  return { wall: o.wall, wallId: sage ? 'wall-stucco' : getWall(o.wallId as string).id, ...(color && { color }) };
}

/** 저장된 JSON(또는 이전 버전 데이터)을 안전한 설정값으로 정규화 */
export function normalizeInterior(v: unknown): InteriorSettings {
  if (typeof v !== 'object' || v === null) return { ...DEFAULT_INTERIOR };
  const o = v as Record<string, unknown>;
  const pick = (id: unknown, list: InteriorPreset[], fallback: string) =>
    typeof id === 'string' && list.some((p) => p.id === id) ? id : fallback;
  const legacy = 'accentWall' in o ? undefined : LEGACY_ACCENT[o.wallId as string];
  const floorColor = normalizeColor(o.floorColor);
  const wallColor = normalizeColor(o.wallColor);
  return {
    floorId: pick(o.floorId, FLOOR_PRESETS, DEFAULT_INTERIOR.floorId),
    wallId: legacy?.wallId ?? (o.wallId === 'wall-sage' ? 'wall-stucco' : pick(o.wallId, WALL_PRESETS, DEFAULT_INTERIOR.wallId)),
    lightId: pick(LEGACY_LIGHT[o.lightId as string] ?? o.lightId, LIGHT_PRESETS, DEFAULT_INTERIOR.lightId),
    // 간접등이 천장 조명의 한 종류이던 저장본('cove')은 매입등 + 간접조명 켬으로 이어짐
    ceilingLight: CEILING_LIGHTS.find((c) => c.id === o.ceilingLight)?.id ?? DEFAULT_INTERIOR.ceilingLight,
    lightPower: LIGHT_POWERS.find((p) => p.id === o.lightPower)?.id ?? DEFAULT_INTERIOR.lightPower,
    coveOn: typeof o.coveOn === 'boolean' ? o.coveOn : DEFAULT_INTERIOR.coveOn,
    lampOn: typeof o.lampOn === 'boolean' ? o.lampOn : DEFAULT_INTERIOR.lampOn,
    ...(floorColor && { floorColor }),
    ...(wallColor && { wallColor }),
    accentWall: legacy ? { ...legacy.accentWall } : normalizeAccent(o.accentWall),
  };
}
