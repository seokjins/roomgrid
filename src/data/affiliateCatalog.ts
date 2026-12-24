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

const product = (n: number, furniture_types: [ShoppingType, ...ShoppingType[]], name: string, description: string, code: string): AffiliateProduct => ({
  // supabase/affiliate_schema.sql 의 초기 데이터와 같은 id → 폴백으로 열어도 클릭 기록이 같은 상품으로 모임
  id: `a1f00000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  category_key: furniture_types[0],
  furniture_types,
  title: `RoomGrid 픽 ${name}`,
  badge: 'RoomGrid 픽',
  description,
  partner_url: `https://link.coupang.com/a/${code}`,
  priority: 10,
});

/** Supabase 에 연결하지 못할 때 쓰는 상품 27종 (모든 가구 타입 + 벽걸이 액자, 한 상품에 한 타입) */
export const AFFILIATE_FALLBACK: readonly AffiliateProduct[] = [
  product(1, ['bed'], '침대', '프레임 바깥 크기가 내 방에 놓은 치수와 맞는지 확인하세요.', 'jJOrgg1qNw'),
  product(2, ['desk'], '책상', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'jJPaKXzl36'),
  product(3, ['chair'], '의자', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', 'jJPj9VoxC8'),
  product(4, ['wardrobe'], '옷장', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', 'jJODE1m24O'),
  product(5, ['floorTable'], '좌식 테이블', '상판 크기와 다리 높이를 확인하세요.', 'jJDDhNxb3s'),
  product(6, ['sofabed'], '소파베드', '접었을 때와 펼쳤을 때 크기를 모두 확인하세요.', 'jJPpcgf9t6'),
  product(7, ['fridge'], '원룸 냉장고', '문 열리는 방향과 뒤·옆 방열 간격을 확인하세요.', 'jJPzuCp5NI'),
  product(8, ['cornerDesk'], 'ㄱ자 책상', '꺾이는 방향(좌·우)과 양쪽 길이를 확인하세요.', 'jJPhp009y8'),
  product(9, ['trolley'], '3단 트롤리', '폭과 깊이가 넣을 틈보다 작은지 확인하세요.', 'jJLWsgVQ2C'),
  product(10, ['hanger'], '스탠드 행거', '전체 높이와 받침 폭을 확인하세요.', 'jJO1EPtSOO'),
  product(11, ['drawers'], '서랍장', '서랍을 끝까지 열 앞 공간이 있는지 확인하세요.', 'jJO35nvrie'),
  product(12, ['bookshelf'], '책장', '깊이와 높이, 벽 고정이 되는지 확인하세요.', 'jJOXAcnwd2'),
  product(13, ['nightstand'], '협탁', '침대 매트리스 윗면과 높이가 비슷한지 확인하세요.', 'jJOysswvNk'),
  product(14, ['cafeTable'], '원형 테이블', '지름과 의자를 뺄 둘레 공간을 확인하세요.', 'jJPsC8yUtW'),
  product(15, ['sofa'], '2인 소파', '팔걸이를 포함한 전체 가로 길이를 확인하세요.', 'jJMnkFLbe8'),
  product(16, ['tvStand'], 'TV 거실장', '가로 길이가 TV 받침보다 넓은지 확인하세요.', 'jJPvLt614C'),
  product(17, ['microwaveRack'], '렌지대', '선반 안쪽 크기가 전자레인지보다 큰지 확인하세요.', 'jJPDz1iUxg'),
  product(18, ['vanity'], '화장대', '거울을 포함한 전체 높이와 폭을 확인하세요.', 'jJO6bJgGrc'),
  product(19, ['mirror'], '전신거울', '전체 높이와 세웠을 때 받침 깊이를 확인하세요.', 'jJMyNVTIya'),
  product(20, ['dryingRack'], '빨래건조대', '펼쳤을 때 크기를 확인하세요.', 'jJMBKwGV4u'),
  product(21, ['floorLamp'], '장스탠드', '전체 높이와 받침 지름을 확인하세요.', 'jJMEJa2Eay'),
  product(22, ['rug'], '러그', '가로×세로와 문이 걸리지 않는 두께인지 확인하세요.', 'jJMHegWDGS'),
  product(23, ['plant'], '화분', '화분 지름과 식물을 포함한 전체 높이를 확인하세요.', 'jJMJxmtMZg'),
  product(24, ['slatPartition'], '간살 우드 파티션', '폭과 높이, 고정 방식을 확인하세요.', 'jJMME32v2y'),
  product(25, ['flutedPartition'], '모루유리 파티션', '폭과 높이, 고정 방식을 확인하세요.', 'jJMUeSR78K'),
  product(26, ['wallFrame'], '벽걸이 액자', '액자 바깥 크기와 거는 방식을 확인하세요.', 'jJM6DLfmx2'),
  product(27, ['mattress'], '저상형 매트리스', '매트리스 두께와 바닥에 놓았을 때 전체 높이를 확인하세요.', 'jJOuF17RxQ'),
];
