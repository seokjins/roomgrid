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
  /** 규격 이름. 크기와 상관없이 상품이 하나면 'default' */
  variant_key: string;
  /** 화면에 보여 줄 규격 이름 (예: 컴팩트). 상품이 하나면 null */
  variant_label: string | null;
  /** 이 상품이 맞는 가구 크기 (앱의 빠른 규격과 같은 값). 상품이 하나면 null */
  target_width_cm: number | null;
  target_depth_cm: number | null;
  target_height_cm: number | null;
}

const single = (n: number, type: ShoppingType, name: string, description: string, code: string): AffiliateProduct => ({
  // supabase/affiliate_schema.sql 의 초기 데이터와 같은 id → 폴백으로 열어도 클릭 기록이 같은 상품으로 모임
  id: `a1f00000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  category_key: type,
  furniture_types: [type],
  title: `RoomGrid 픽 ${name}`,
  badge: 'RoomGrid 픽',
  description,
  partner_url: `https://link.coupang.com/a/${code}`,
  priority: 10,
  variant_key: 'default',
  variant_label: null,
  target_width_cm: null,
  target_depth_cm: null,
  target_height_cm: null,
});

type Variant = [n: number, key: string, label: string, w: number, d: number, h: number, code: string];

/** 크기별 상품. 치수는 SIZE_PRESETS 의 빠른 규격, 높이가 없는 규격은 가구의 기본 높이 */
const sized = (type: ShoppingType, name: string, description: string, variants: Variant[]): AffiliateProduct[] =>
  variants.map(([n, variant_key, variant_label, w, d, h, code]) => ({
    ...single(n, type, `${name} (${variant_label})`, description, code),
    variant_key,
    variant_label,
    target_width_cm: w,
    target_depth_cm: d,
    target_height_cm: h,
  }));

/** Supabase 에 연결하지 못할 때 쓰는 상품 74개 (구조물을 뺀 모든 가구 타입 + 벽걸이 액자 40종) */
export const AFFILIATE_FALLBACK: readonly AffiliateProduct[] = [
  // 크기별 상품 22종 (56개)
  ...sized('nightstand', '협탁', '침대 매트리스 윗면과 높이가 비슷한지 확인하세요.', [
    [28, 'small', '소형', 35, 35, 45, 'jKhLT8R0N2'],
    [13, 'standard', '표준', 40, 40, 50, 'jKhSGWplx6'],
    [29, 'large', '대형', 50, 45, 60, 'jKh6CQNwxU'],
  ]),
  ...sized('wardrobe', '옷장', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', [
    [30, '1door', '1문', 60, 60, 200, 'jKihsq7176'],
    [4, '2door', '2문', 100, 60, 200, 'jKimLMJWs8'],
    [31, '3door', '3문', 150, 60, 200, 'jKio4HZJAW'],
  ]),
  ...sized('bookshelf', '책장', '깊이와 높이, 벽 고정이 되는지 확인하세요.', [
    [32, 'slim', '슬림', 60, 30, 180, 'jKiFrflyDd'],
    [12, '5tier', '5단', 80, 30, 180, 'jKiJSA1mV2'],
    [33, 'wide', '와이드', 120, 30, 180, 'jKiK5IyOPY'],
  ]),
  ...sized('hanger', '스탠드 행거', '전체 높이와 받침 폭을 확인하세요.', [
    [34, '1tier', '1단', 80, 40, 165, 'jKiU83GsvY'],
    [10, '2tier', '2단', 100, 40, 165, 'jKi1kaX7Bs'],
    [35, '3tier', '3단', 120, 40, 165, 'jKi3XPNcPs'],
  ]),
  ...sized('drawers', '서랍장', '서랍을 끝까지 열 앞 공간이 있는지 확인하세요.', [
    [11, '3tier', '3단', 80, 40, 80, 'jKjgp2oaPc'],
    [36, '5tier', '5단', 80, 40, 115, 'jKjkCdstJA'],
    [37, 'wide', '와이드', 120, 40, 80, 'jKjlRMuzqD'],
  ]),
  ...sized('vanity', '화장대', '거울을 포함한 전체 높이와 폭을 확인하세요.', [
    [38, 'mini', '미니', 60, 40, 130, 'jKjGMehoaa'],
    [18, 'standard', '표준', 70, 40, 130, 'jKjIdtkmnQ'],
    [39, 'wide', '와이드', 90, 40, 130, 'jKjPx83ZQG'],
  ]),
  ...sized('desk', '책상', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', [
    [40, 'compact', '컴팩트', 100, 60, 74, 'jKktN6btnw'],
    [2, 'standard', '표준', 120, 60, 74, 'jKkuXwjVjE'],
    [41, 'wide', '와이드', 140, 70, 74, 'jKkv5R3Zvh'],
    [42, 'gaming', '게이밍', 160, 80, 74, 'jKkxPZbyGy'],
  ]),
  ...sized('chair', '의자', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', [
    [43, 'dining', '식탁', 42, 42, 80, 'jKk8iEl2FE'],
    [3, 'standard', '표준', 45, 45, 85, 'jKld2pDNKK'],
    [44, 'office', '오피스', 60, 60, 115, 'jKlhoXp1Hw'],
  ]),
  ...sized('sofabed', '소파베드', '접었을 때와 펼쳤을 때 크기를 모두 확인하세요.', [
    [45, '1seat', '1인', 110, 90, 75, 'jKlxQpghDE'],
    [6, '2-3seat', '2인~3인', 180, 90, 75, 'jKlElPaHEi'],
  ]),
  ...sized('sofa', '2인 소파', '팔걸이를 포함한 전체 가로 길이를 확인하세요.', [
    [46, 'compact', '컴팩트', 120, 75, 75, 'jKlP91ThlY'],
    [15, '2seat', '2인', 140, 80, 75, 'jKlTmurMVo'],
  ]),
  ...sized('tvStand', 'TV 거실장', '가로 길이가 TV 받침보다 넓은지 확인하세요.', [
    [47, 'studio', '원룸', 100, 38, 45, 'jKmepP4Rj2'],
    [16, 'standard', '표준', 120, 40, 45, 'jKmuqVwatM'],
    [48, 'wide', '와이드', 150, 40, 45, 'jKmrywljNI'],
  ]),
  ...sized('microwaveRack', '렌지대', '선반 안쪽 크기가 전자레인지보다 큰지 확인하세요.', [
    [17, 'standard', '표준', 60, 45, 120, 'jKmTyxrQL6'],
    [49, 'cafe', '홈카페', 80, 45, 120, 'jKm2tmp6J2'],
  ]),
  ...sized('sink', '싱크대', '상판 가로와 급수·배수 위치가 맞는지 확인하세요.', [
    [50, 'studio', '원룸 기본', 120, 60, 85, 'jUZuvBIw6C'],
    [51, 'medium', '중형', 160, 60, 85, 'jUZoOn0b00'],
    [52, 'large', '대형', 200, 60, 85, 'jUZy8MDKPk'],
  ]),
  ...sized('mobileTv', '이동식 TV', '화면 크기(인치)와 받침 지름, 전체 높이를 확인하세요.', [
    [53, 'in43', '43인치', 97, 50, 145, 'jUZKaoN1qK'],
  ]),
  ...sized('washer', '세탁기', '놓을 자리의 폭·깊이와 급수·배수 위치를 확인하세요.', [
    [54, 'drum', '드럼', 60, 65, 85, 'jUZTgrU9wy'],
    [55, 'tower', '세탁·건조 타워', 70, 77, 189, 'jUZ44mI91g'],
  ]),
  ...sized('diningTable', '식탁', '상판 크기와 높이, 의자를 뺄 자리를 확인하세요.', [
    [56, 'square', '정사각 2인', 80, 80, 75, 'jU0sNQqE44'],
    [57, 'two', '직사각 2인', 100, 60, 75, 'jU0sNQqE44'],
    [58, 'bar', '바 테이블', 120, 45, 100, 'jU0uRFdJim'],
  ]),
  ...sized('shoeRack', '신발장', '현관 폭과 문을 열 앞 공간이 있는지 확인하세요.', [
    [59, 'small', '소형', 60, 35, 105, 'jU0OThdMOa'],
    [60, 'medium', '중형', 80, 35, 105, 'jU0VpZwt7k'],
    [61, 'large', '대형', 100, 35, 105, 'jU04y9BtOm'],
  ]),
  ...sized('diningChair', '등받이 의자', '좌판 높이와 식탁 아래로 들어가는 폭을 확인하세요.', [
    [64, 'standard', '기본', 45, 48, 80, 'jVkAEzQ7eC'],
    [65, 'wide', '와이드', 50, 52, 82, 'jVkCT0Q5SK'],
  ]),
  ...sized('roundStool', '원형 스툴', '좌판 지름과 앉는 높이를 확인하세요.', [
    [66, 'standard', '기본', 35, 35, 45, 'jViMBWT1b2'],
    [67, 'wide', '와이드 쿠션', 40, 40, 45, 'jVi7HzNt4S'],
  ]),
  ...sized('squareStool', '사각 스툴', '좌판 가로×세로와 앉는 높이를 확인하세요.', [
    [68, 'square', '정사각', 38, 38, 45, 'jVjcjACALc'],
    [69, 'rect', '직사각', 45, 35, 45, 'jVjgbOuTcq'],
  ]),
  ...sized('armchair', '1인용 소파', '팔걸이를 포함한 전체 폭과 깊이를 확인하세요.', [
    [70, 'compact', '원룸 컴팩트', 75, 75, 78, 'jVkHBh8aZ2'],
    [71, 'roomy', '여유형', 85, 85, 80, 'jVkR3KMsCa'],
  ]),
  ...sized('deskLamp', '책상 스탠드', '받침이 상판에 올라가는 크기인지, 전체 높이와 전원 방식을 확인하세요.', [
    [73, 'mood', '무드등형', 20, 20, 35, 'jXwKDXigxM'],
    [74, 'bar', 'LED 관절형', 18, 35, 45, 'jXwOTVXDpI'],
  ]),
  // 크기와 상관없이 상품이 하나인 18종
  single(1, 'bed', '침대', '프레임 바깥 크기가 내 방에 놓은 치수와 맞는지 확인하세요.', 'jKhhG1TQYu'),
  single(27, 'mattress', '저상형 매트리스', '매트리스 두께와 바닥에 놓았을 때 전체 높이를 확인하세요.', 'jKgu51v3V6'),
  single(8, 'cornerDesk', 'ㄱ자 책상', '꺾이는 방향(좌·우)과 양쪽 길이를 확인하세요.', 'jKkXnUjmkS'),
  single(9, 'trolley', '3단 트롤리', '폭과 깊이가 넣을 틈보다 작은지 확인하세요.', 'jJLWsgVQ2C'),
  single(14, 'cafeTable', '원형 테이블', '지름과 의자를 뺄 둘레 공간을 확인하세요.', 'jJPsC8yUtW'),
  single(5, 'floorTable', '좌식 테이블', '상판 크기와 다리 높이를 확인하세요.', 'jJDDhNxb3s'),
  single(7, 'fridge', '냉장고', '문 열리는 방향과 뒤·옆 방열 간격을 확인하세요.', 'jJPzuCp5NI'),
  single(19, 'mirror', '전신거울', '전체 높이와 세웠을 때 받침 깊이를 확인하세요.', 'jJMyNVTIya'),
  single(20, 'dryingRack', '빨래건조대', '펼쳤을 때 크기를 확인하세요.', 'jJMBKwGV4u'),
  single(21, 'floorLamp', '장스탠드', '전체 높이와 받침 지름을 확인하세요.', 'jJMEJa2Eay'),
  single(22, 'rug', '러그', '가로×세로와 문이 걸리지 않는 두께인지 확인하세요.', 'jJMHegWDGS'),
  single(23, 'plant', '화분', '화분 지름과 식물을 포함한 전체 높이를 확인하세요.', 'jJMJxmtMZg'),
  single(24, 'slatPartition', '간살 우드 파티션', '폭과 높이, 고정 방식을 확인하세요.', 'jJMME32v2y'),
  single(25, 'flutedPartition', '모루유리 파티션', '폭과 높이, 고정 방식을 확인하세요.', 'jJMUeSR78K'),
  single(26, 'wallFrame', '벽걸이 액자', '액자 바깥 크기와 거는 방식을 확인하세요.', 'jJM6DLfmx2'),
  single(62, 'standAC', '스탠드 에어컨', '본체 크기와 배관 구멍, 실외기 자리를 확인하세요.', 'jU0xxhh3Ho'),
  single(63, 'wallAC', '벽걸이 에어컨', '벽 폭과 배관 구멍, 실외기 자리를 확인하세요.', 'jU0AwE3eeq'),
  single(72, 'beanbag', '빈백', '앉았을 때 퍼지는 폭과 속 충전재, 커버 분리 여부를 확인하세요.', 'jVkWDq76s0'),
];

/** 크기별 상품인데 비교할 규격이 빠진 행 (크기별 링크를 넣기 전의 자료) */
const SIZED = new Set(AFFILIATE_FALLBACK.filter((p) => p.target_width_cm != null).map((p) => p.category_key));
const usable = (p: AffiliateProduct) => !SIZED.has(p.category_key) || [p.target_width_cm, p.target_depth_cm, p.target_height_cm].every((v) => typeof v === 'number');
const slot = (p: AffiliateProduct) => `${p.category_key}/${p.variant_key}`;

/** DB 에서 받은 상품에 빠진 품목·규격이 있으면 그 자리만 로컬 상품으로 채움. 74개가 온전하면 받은 그대로 */
export function completeProducts(rows: readonly AffiliateProduct[]): readonly AffiliateProduct[] {
  const good = rows.filter(usable);
  const have = new Set(good.map(slot));
  return [...good, ...AFFILIATE_FALLBACK.filter((p) => !have.has(slot(p)))];
}
