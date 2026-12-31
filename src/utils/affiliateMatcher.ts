import type { AffiliateProduct, ShoppingType } from '../data/affiliateCatalog';
import { furnitureName, isFloorDecor, isBuilt, isPartition, isRoundType } from '../data/furnitureCatalog';
import { COLOR_PRESETS, frameColor, furnitureTint } from '../lib/colors';
import { isRoundRug } from '../lib/furnitureSize';
import type { Furniture, WallFrame } from '../types/layout';

/** 종류·치수·색이 모두 같은 가구를 한 줄로 묶은 것 */
export interface ShoppingItem {
  key: string;
  type: ShoppingType;
  label: string;
  /** 묶인 가구·액자의 id (놓은 순서) */
  ids: string[];
  count: number;
  /** 화면에 보여 줄 치수 (예: 110×200×45 cm) */
  size: string;
  /** 치수표 복사용 짧은 치수 (예: 110×200) */
  shortSize: string;
  color: string;
  colorName: string;
  /** 미리보기 심볼용 원본. 액자는 없음 */
  furniture?: Furniture;
  /** 등록된 상품이 없으면 null → 검색어 복사만 제공 */
  product: AffiliateProduct | null;
  keyword: string;
}

/**
 * 파트너스 단축 주소 정리: 앞뒤 공백·줄바꿈과 복사할 때 섞이는 보이지 않는 문자를 없애고,
 * https://link.coupang.com/a/… 형식이 아니면 null (깨진 주소를 링크로 내보내지 않게)
 */
export function normalizePartnerUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const clean = url.replace(/\p{Cf}/gu, '').trim();
  return /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9]+$/.test(clean) ? clean : null;
}

/** 놓은 가구의 크기 (회전하기 전 가로·세로·높이, cm) */
type PlacedSize = Pick<Furniture, 'w' | 'd' | 'h'>;

/** 상품 규격과의 거리: 가로 차이를 가장 크게 보고 세로는 0.6배, 높이는 0.4배. 규격이 없는 상품은 가장 뒤 */
function sizeGap(p: AffiliateProduct, size: PlacedSize): number {
  if (p.target_width_cm == null) return Infinity;
  return Math.abs(size.w - p.target_width_cm) + Math.abs(size.d - (p.target_depth_cm ?? size.d)) * 0.6 + Math.abs(size.h - (p.target_height_cm ?? size.h)) * 0.4;
}

/**
 * 가구 타입과 크기에 맞는 상품 하나. 크기별 상품이면 규격이 가장 가까운 것,
 * 같은 거리면 priority 가 작은 것. partner_url 은 정리된 주소로 돌려줌
 */
export function matchProduct(type: ShoppingType, size: PlacedSize | null, products: readonly AffiliateProduct[]): AffiliateProduct | null {
  const found = products
    .filter((p) => p.furniture_types.includes(type))
    .flatMap((p) => {
      const partner_url = normalizePartnerUrl(p.partner_url);
      return partner_url ? [{ product: { ...p, partner_url }, gap: size ? sizeGap(p, size) : 0 }] : [];
    })
    .sort((a, b) => (a.gap === b.gap ? 0 : a.gap - b.gap) || a.product.priority - b.product.priority);
  return found[0]?.product ?? null;
}

/** 품목 이름에 규격을 붙인 것 (예: 책상 (컴팩트)). 상품이 하나인 품목은 이름 그대로 */
export const itemName = ({ label, product }: ShoppingItem) => (product?.variant_label ? `${label} (${product.variant_label})` : label);

/** 색상 코드 → 검색에 쓸 수 있는 색 이름. 추천 색이면 그 이름, 아니면 가까운 일반 색 이름 */
export function colorName(hex: string): string {
  const preset = COLOR_PRESETS.find((p) => p.value === hex.toUpperCase());
  if (preset) return preset.label;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const c = max - min;
  if (l > 0.93) return '화이트';
  if (l < 0.13) return '블랙';
  const h = c === 0 ? 0 : max === r ? (((g - b) / c + 6) % 6) * 60 : max === g ? ((b - r) / c + 2) * 60 : ((r - g) / c + 4) * 60;
  const warm = h >= 15 && h < 70;
  if (c < 0.05 || (c < 0.16 && !warm)) return l > 0.85 ? '화이트' : l < 0.3 ? '차콜' : '그레이';
  if (warm && l > 0.85) return '아이보리';
  if (warm && c < 0.5) return l > 0.6 ? '베이지' : '브라운';
  if (h < 15 || h >= 345) return l > 0.72 ? '핑크' : '레드';
  if (h < 45) return l < 0.45 ? '브라운' : '오렌지';
  if (h < 70) return '옐로우';
  if (h < 170) return '그린';
  if (h < 255) return l < 0.25 ? '네이비' : '블루';
  if (h < 290) return '퍼플';
  return '핑크';
}

/** 품목마다 실제로 검색에 쓰는 치수: 러그·책상은 가로×세로, 거울·파티션은 가로×높이, 원형은 지름 */
function searchSize(f: Furniture): string {
  if (f.type === 'floorLamp' || f.type === 'deskLamp' || f.type === 'plant') return `높이${f.h}cm`;
  if (isRoundType(f.type) || (f.type === 'rug' && isRoundRug(f))) return `지름${f.w}cm`;
  if (f.type === 'mirror' || isPartition(f.type)) return `${f.w}x${f.h}`;
  return `${f.w}x${f.d}`;
}

const keywordOf = (size: string, color: string, noun: string) => `${size} ${color.replace(/\s/g, '')} ${noun}`;

type Placed = Omit<ShoppingItem, 'count' | 'product'>;

function fromFurniture(f: Furniture): Placed {
  const label = furnitureName(f);
  const color = furnitureTint(f);
  const name = colorName(color);
  const round = isRoundType(f.type) || (f.type === 'rug' && isRoundRug(f));
  const plan = round ? `지름 ${f.w}` : `${f.w}×${f.d}`;
  const size = isFloorDecor(f.type) ? plan : round ? `${plan} × 높이 ${f.h}` : `${plan}×${f.h}`;
  return {
    key: [f.type, f.w, f.d, f.h, color.toUpperCase(), f.type === 'plant' ? (f.plantStyle ?? 'medium') : ''].join('|'),
    type: f.type,
    label,
    ids: [f.id],
    size: `${size} cm`,
    // 거울·파티션은 높이가 있어야 고를 수 있음
    shortSize: f.type === 'mirror' || isPartition(f.type) ? size : plan,
    color,
    colorName: name,
    furniture: f,
    keyword: keywordOf(searchSize(f), name, round && f.type === 'rug' ? '원형 러그' : label),
  };
}

function fromFrame(f: WallFrame): Placed {
  const color = frameColor(f);
  const name = colorName(color);
  return {
    key: ['wallFrame', f.width, f.height, color.toUpperCase()].join('|'),
    type: 'wallFrame',
    label: '벽걸이 액자',
    ids: [f.id],
    size: `${f.width}×${f.height} cm`,
    shortSize: `${f.width}×${f.height}`,
    color,
    colorName: name,
    keyword: keywordOf(`${f.width}x${f.height}`, name, '액자'),
  };
}

/** 배치된 가구·액자를 묶고 상품을 연결. 크기가 다르면 따로, 모두 같으면 하나로. 상품이 있는 품목이 먼저, 그 안에서는 놓은 순서 */
export function buildShoppingList(furniture: readonly Furniture[], frames: readonly WallFrame[], products: readonly AffiliateProduct[]): ShoppingItem[] {
  const groups = new Map<string, ShoppingItem>();
  for (const base of [...furniture.filter((f) => !isBuilt(f.type)).map(fromFurniture), ...frames.map(fromFrame)]) {
    const found = groups.get(base.key);
    if (found) {
      found.count += 1;
      found.ids.push(...base.ids);
    } else groups.set(base.key, { ...base, count: 1, product: matchProduct(base.type, base.furniture ?? null, products) });
  }
  return [...groups.values()].sort((a, b) => Number(!a.product) - Number(!b.product));
}

/** 치수표 한 줄 (예: 침대 110×200 / 책상 120×60 / 의자 45×45 2개) */
export const sizeTableText = (items: readonly ShoppingItem[]) =>
  items.map((i) => `${i.label} ${i.shortSize}${i.count > 1 ? ` ${i.count}개` : ''}`).join(' / ');
