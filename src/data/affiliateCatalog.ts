import type { FurnitureType } from '../types/layout';

/** 쇼핑 리스트에서 다루는 품목: 가구 + 벽걸이 액자 */
export type ShoppingType = FurnitureType | 'wallFrame';

/** Supabase affiliate_products 한 행 (화면에 쓰는 칸만) */
export interface AffiliateProduct {
  id: string;
  category_key: string;
  furniture_types: string[];
  title: string;
  badge: string | null;
  description: string | null;
  partner_url: string;
  priority: number;
}

const product = (n: number, category_key: string, furniture_types: ShoppingType[], name: string, description: string, code: string): AffiliateProduct => ({
  // supabase/affiliate_schema.sql 의 초기 데이터와 같은 id → 폴백으로 열어도 클릭 기록이 같은 상품으로 모임
  id: `a1f00000-0000-4000-8000-00000000000${n}`,
  category_key,
  furniture_types,
  title: `쿠팡 판매수 1위 인기 ${name}`,
  badge: '쿠팡 판매수 1위',
  description,
  partner_url: `https://link.coupang.com/a/${code}`,
  priority: 10,
});

/** Supabase 에 연결하지 못할 때 쓰는 상품 7종 */
export const AFFILIATE_FALLBACK: readonly AffiliateProduct[] = [
  product(1, 'bed', ['bed'], '침대', '프레임 바깥 크기가 내 방에 놓은 치수와 맞는지 확인하세요.', 'jJDftxFs9A'),
  product(2, 'desk', ['desk', 'cornerDesk'], '책상', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'jJDqEBpkKO'),
  product(3, 'chair', ['chair'], '의자', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', 'jJDvoh1Ps4'),
  product(4, 'wardrobe', ['wardrobe'], '옷장', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', 'jJDzcbNgNE'),
  product(5, 'table', ['cafeTable', 'floorTable'], '테이블', '입식·좌식 높이와 상판 크기를 확인하세요.', 'jJDDhNxb3s'),
  product(6, 'sofa', ['sofa'], '소파', '팔걸이를 포함한 전체 가로 길이를 확인하세요.', 'jJDIXSpHIy'),
  product(7, 'fridge', ['fridge'], '냉장고', '문 열리는 방향과 뒤·옆 방열 간격을 확인하세요.', 'jJDP7gp4KG'),
];
