import { FURNITURE_CATALOG } from '../data/furnitureCatalog';
import type { Furniture, WallFrame } from '../types/layout';

export interface ColorPreset {
  value: string;
  label: string;
}

/** 가구·액자 공통 추천 색 */
export const COLOR_PRESETS: readonly ColorPreset[] = [
  { value: '#F4F4F2', label: '퓨어 화이트' },
  { value: '#E6DCCF', label: '웜 크림' },
  { value: '#C8A27A', label: '내추럴 오크' },
  { value: '#5C4033', label: '딥 월넛' },
  { value: '#9499A1', label: '웜 그레이' },
  { value: '#27272A', label: '매트 차콜' },
  { value: '#7D9783', label: '세이지 그린' },
  { value: '#B86B52', label: '테라코타' },
];

/** 벽면 추천 색 */
export const WALL_COLORS: readonly ColorPreset[] = [
  { value: '#F7F7F5', label: '퓨어 화이트' },
  { value: '#EFEAE1', label: '웜 아이보리' },
  { value: '#F3E8D2', label: '버터 크림' },
  { value: '#E2E5E9', label: '라이트 그레이' },
  { value: '#CAD6CB', label: '세이지 그린' },
  { value: '#C2CFD9', label: '더스티 블루' },
  { value: '#D6A896', label: '웜 테라코타' },
  { value: '#2E3136', label: '딥 차콜' },
];

/** 템바보드 추천 색: 원목 톤 위주 */
export const LOUVER_COLORS: readonly ColorPreset[] = [
  { value: '#D3B48C', label: '라이트 오크' },
  { value: '#C8A27A', label: '내추럴 오크' },
  { value: '#A9774A', label: '허니 티크' },
  { value: '#76523A', label: '월넛' },
  { value: '#4A3428', label: '다크 월넛' },
  { value: '#F3F1EC', label: '화이트' },
  { value: '#CFC6B8', label: '그레이지' },
  { value: '#2E3136', label: '딥 차콜' },
];

/** 바닥 추천 색 */
export const FLOOR_COLORS: readonly ColorPreset[] = [
  { value: '#DFCBB2', label: '라이트 애쉬' },
  { value: '#C8A27A', label: '내추럴 오크' },
  { value: '#B38252', label: '허니 티크' },
  { value: '#5C4033', label: '딥 월넛' },
  { value: '#EAECEF', label: '화이트 스톤' },
  { value: '#D8CFC2', label: '웜 베이지' },
  { value: '#9CA3AF', label: '쿨 콘크리트' },
  { value: '#3A3D42', label: '다크 슬레이트' },
];

/** 고른 색의 이름: 추천 색이면 색 이름, 직접 고른 색이면 색상 코드 */
export const colorLabel = (value: string | undefined, presets: readonly ColorPreset[]) =>
  value ? (presets.find((p) => p.value === value)?.label ?? value) : '기본 색';

export const FRAME_COLOR = '#27272A';

/** #rrggbb 만 허용 (저장본·공유 링크에서 온 값이 재질·SVG 에 그대로 들어가므로) */
export const normalizeColor = (v: unknown): string | undefined =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : undefined;

/** 색을 바꾸는 부위의 현재 색 */
export const furnitureTint = (f: Pick<Furniture, 'type' | 'color'>) => {
  const meta = FURNITURE_CATALOG[f.type];
  return f.color ?? meta.tint ?? meta.color;
};

export const frameColor = (f: Pick<WallFrame, 'color'>) => f.color ?? FRAME_COLOR;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** 두 색을 섞음 (t = 0 이면 a, 1 이면 b) */
export function mixColor(a: string, b: string, t: number): string {
  const q = channels(b);
  return `#${channels(a)
    .map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** 같은 색을 더 밝게(+)·어둡게(-): 색을 바꿔도 몰딩·받침·안쪽 면의 명도 차이가 남게 */
export const toneColor = (color: string, amount: number) => mixColor(color, amount < 0 ? '#000000' : '#ffffff', Math.abs(amount));

/** 2D 도면 채움: 고른 색을 옅게 풀어 글자와 선이 잘 보이게 */
export const planFill = (f: Pick<Furniture, 'type' | 'color'>) => (f.color ? mixColor(f.color, '#ffffff', 0.6) : FURNITURE_CATALOG[f.type].fill);

/** 2D 방 바닥 배경: 3D 바닥 색을 아주 옅게. 어두운 바닥일수록 더 풀어 격자·글자가 묻히지 않게 */
export function planFloorTint(color: string): string {
  const [r, g, b] = channels(color);
  const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return mixColor(color, '#ffffff', 0.87 - 0.1 * light);
}
