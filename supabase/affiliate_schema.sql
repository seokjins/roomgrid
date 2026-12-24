-- RoomGrid: 쿠팡 파트너스 상품(affiliate_products)과 클릭 기록(affiliate_clicks)
-- 여러 번 실행해도 안전하다. 아래 27종의 상품명·링크는 이 파일 내용으로 맞춰지고,
-- 대시보드에서 바꾼 is_active·priority 와 직접 추가한 상품은 그대로 유지된다.
-- 상품 추가·수정·숨기기(is_active = false)는 Supabase 대시보드에서만 할 수 있다.

-- 1) 상품 ---------------------------------------------------------------
create table if not exists public.affiliate_products (
  id              uuid primary key default gen_random_uuid(),
  -- 대표 가구 타입 ID (3번에서 허용 값 지정)
  category_key    text not null,
  -- 앱의 가구 타입 ID (src/types/layout.ts 의 FurnitureType, 벽걸이 액자는 wallFrame)
  furniture_types text[] not null default '{}',
  title           text not null,
  badge           text,
  description     text,
  partner_url     text not null,
  thumbnail_url   text,
  is_active       boolean not null default true,
  -- 작을수록 먼저 보인다
  priority        int not null default 10,
  created_at      timestamptz not null default now(),
  constraint affiliate_products_url_key unique (partner_url)
);

alter table public.affiliate_products enable row level security;

-- 새 테이블에 기본으로 붙는 권한을 모두 회수하고 읽기만 허용
revoke all on table public.affiliate_products from anon, authenticated;
grant select on table public.affiliate_products to anon, authenticated;
grant all on table public.affiliate_products to service_role;

drop policy if exists "active affiliate products are readable by anyone" on public.affiliate_products;
create policy "active affiliate products are readable by anyone"
  on public.affiliate_products for select
  to anon, authenticated
  using (is_active);

-- 2) 클릭 기록 -----------------------------------------------------------
-- 누가 눌렀는지 알 수 있는 정보(IP·기기·배치 ID)는 저장하지 않는다.
create table if not exists public.affiliate_clicks (
  id             uuid primary key default gen_random_uuid(),
  product_id     text not null,
  category_key   text,
  furniture_type text,
  source         text not null,
  room_size      text,
  created_at     timestamptz not null default now(),
  constraint affiliate_clicks_source check (source in ('shopping_list', 'showroom_pin', 'showroom_bar')),
  constraint affiliate_clicks_len check (
    char_length(product_id) between 1 and 64
    and char_length(category_key) <= 32
    and char_length(furniture_type) <= 32
    and char_length(room_size) <= 32
  )
);

alter table public.affiliate_clicks enable row level security;

-- 익명은 아래 다섯 칸만 새로 넣을 수 있고(id·created_at 은 서버가 정함), 조회·수정·삭제는 할 수 없다
revoke all on table public.affiliate_clicks from anon, authenticated;
grant insert (product_id, category_key, furniture_type, source, room_size) on table public.affiliate_clicks to anon, authenticated;
grant all on table public.affiliate_clicks to service_role;

drop policy if exists "anyone can record an affiliate click" on public.affiliate_clicks;
create policy "anyone can record an affiliate click"
  on public.affiliate_clicks for insert
  to anon, authenticated
  with check (source in ('shopping_list', 'showroom_pin', 'showroom_bar'));

-- 3) 상품 27종 (src/data/affiliateCatalog.ts 와 같은 내용) ------------------
alter table public.affiliate_products drop constraint if exists affiliate_products_category;
alter table public.affiliate_products drop constraint if exists affiliate_products_url;

insert into public.affiliate_products (id, category_key, furniture_types, title, badge, description, partner_url) values
  ('a1f00000-0000-4000-8000-000000000001', 'bed', '{bed}', 'RoomGrid 픽 침대', 'RoomGrid 픽', '프레임 바깥 크기가 내 방에 놓은 치수와 맞는지 확인하세요.', 'https://link.coupang.com/a/jJOrgg1qNw'),
  ('a1f00000-0000-4000-8000-000000000002', 'desk', '{desk}', 'RoomGrid 픽 책상', 'RoomGrid 픽', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'https://link.coupang.com/a/jJPaKXzl36'),
  ('a1f00000-0000-4000-8000-000000000003', 'chair', '{chair}', 'RoomGrid 픽 의자', 'RoomGrid 픽', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', 'https://link.coupang.com/a/jJPj9VoxC8'),
  ('a1f00000-0000-4000-8000-000000000004', 'wardrobe', '{wardrobe}', 'RoomGrid 픽 옷장', 'RoomGrid 픽', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jJODE1m24O'),
  ('a1f00000-0000-4000-8000-000000000005', 'floorTable', '{floorTable}', 'RoomGrid 픽 좌식 테이블', 'RoomGrid 픽', '상판 크기와 다리 높이를 확인하세요.', 'https://link.coupang.com/a/jJDDhNxb3s'),
  ('a1f00000-0000-4000-8000-000000000006', 'sofabed', '{sofabed}', 'RoomGrid 픽 소파베드', 'RoomGrid 픽', '접었을 때와 펼쳤을 때 크기를 모두 확인하세요.', 'https://link.coupang.com/a/jJPpcgf9t6'),
  ('a1f00000-0000-4000-8000-000000000007', 'fridge', '{fridge}', 'RoomGrid 픽 원룸 냉장고', 'RoomGrid 픽', '문 열리는 방향과 뒤·옆 방열 간격을 확인하세요.', 'https://link.coupang.com/a/jJPzuCp5NI'),
  ('a1f00000-0000-4000-8000-000000000008', 'cornerDesk', '{cornerDesk}', 'RoomGrid 픽 ㄱ자 책상', 'RoomGrid 픽', '꺾이는 방향(좌·우)과 양쪽 길이를 확인하세요.', 'https://link.coupang.com/a/jJPhp009y8'),
  ('a1f00000-0000-4000-8000-000000000009', 'trolley', '{trolley}', 'RoomGrid 픽 3단 트롤리', 'RoomGrid 픽', '폭과 깊이가 넣을 틈보다 작은지 확인하세요.', 'https://link.coupang.com/a/jJLWsgVQ2C'),
  ('a1f00000-0000-4000-8000-000000000010', 'hanger', '{hanger}', 'RoomGrid 픽 스탠드 행거', 'RoomGrid 픽', '전체 높이와 받침 폭을 확인하세요.', 'https://link.coupang.com/a/jJO1EPtSOO'),
  ('a1f00000-0000-4000-8000-000000000011', 'drawers', '{drawers}', 'RoomGrid 픽 서랍장', 'RoomGrid 픽', '서랍을 끝까지 열 앞 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jJO35nvrie'),
  ('a1f00000-0000-4000-8000-000000000012', 'bookshelf', '{bookshelf}', 'RoomGrid 픽 책장', 'RoomGrid 픽', '깊이와 높이, 벽 고정이 되는지 확인하세요.', 'https://link.coupang.com/a/jJOXAcnwd2'),
  ('a1f00000-0000-4000-8000-000000000013', 'nightstand', '{nightstand}', 'RoomGrid 픽 협탁', 'RoomGrid 픽', '침대 매트리스 윗면과 높이가 비슷한지 확인하세요.', 'https://link.coupang.com/a/jJOysswvNk'),
  ('a1f00000-0000-4000-8000-000000000014', 'cafeTable', '{cafeTable}', 'RoomGrid 픽 원형 테이블', 'RoomGrid 픽', '지름과 의자를 뺄 둘레 공간을 확인하세요.', 'https://link.coupang.com/a/jJPsC8yUtW'),
  ('a1f00000-0000-4000-8000-000000000015', 'sofa', '{sofa}', 'RoomGrid 픽 2인 소파', 'RoomGrid 픽', '팔걸이를 포함한 전체 가로 길이를 확인하세요.', 'https://link.coupang.com/a/jJMnkFLbe8'),
  ('a1f00000-0000-4000-8000-000000000016', 'tvStand', '{tvStand}', 'RoomGrid 픽 TV 거실장', 'RoomGrid 픽', '가로 길이가 TV 받침보다 넓은지 확인하세요.', 'https://link.coupang.com/a/jJPvLt614C'),
  ('a1f00000-0000-4000-8000-000000000017', 'microwaveRack', '{microwaveRack}', 'RoomGrid 픽 렌지대', 'RoomGrid 픽', '선반 안쪽 크기가 전자레인지보다 큰지 확인하세요.', 'https://link.coupang.com/a/jJPDz1iUxg'),
  ('a1f00000-0000-4000-8000-000000000018', 'vanity', '{vanity}', 'RoomGrid 픽 화장대', 'RoomGrid 픽', '거울을 포함한 전체 높이와 폭을 확인하세요.', 'https://link.coupang.com/a/jJO6bJgGrc'),
  ('a1f00000-0000-4000-8000-000000000019', 'mirror', '{mirror}', 'RoomGrid 픽 전신거울', 'RoomGrid 픽', '전체 높이와 세웠을 때 받침 깊이를 확인하세요.', 'https://link.coupang.com/a/jJMyNVTIya'),
  ('a1f00000-0000-4000-8000-000000000020', 'dryingRack', '{dryingRack}', 'RoomGrid 픽 빨래건조대', 'RoomGrid 픽', '펼쳤을 때 크기를 확인하세요.', 'https://link.coupang.com/a/jJMBKwGV4u'),
  ('a1f00000-0000-4000-8000-000000000021', 'floorLamp', '{floorLamp}', 'RoomGrid 픽 장스탠드', 'RoomGrid 픽', '전체 높이와 받침 지름을 확인하세요.', 'https://link.coupang.com/a/jJMEJa2Eay'),
  ('a1f00000-0000-4000-8000-000000000022', 'rug', '{rug}', 'RoomGrid 픽 러그', 'RoomGrid 픽', '가로×세로와 문이 걸리지 않는 두께인지 확인하세요.', 'https://link.coupang.com/a/jJMHegWDGS'),
  ('a1f00000-0000-4000-8000-000000000023', 'plant', '{plant}', 'RoomGrid 픽 화분', 'RoomGrid 픽', '화분 지름과 식물을 포함한 전체 높이를 확인하세요.', 'https://link.coupang.com/a/jJMJxmtMZg'),
  ('a1f00000-0000-4000-8000-000000000024', 'slatPartition', '{slatPartition}', 'RoomGrid 픽 간살 우드 파티션', 'RoomGrid 픽', '폭과 높이, 고정 방식을 확인하세요.', 'https://link.coupang.com/a/jJMME32v2y'),
  ('a1f00000-0000-4000-8000-000000000025', 'flutedPartition', '{flutedPartition}', 'RoomGrid 픽 모루유리 파티션', 'RoomGrid 픽', '폭과 높이, 고정 방식을 확인하세요.', 'https://link.coupang.com/a/jJMUeSR78K'),
  ('a1f00000-0000-4000-8000-000000000026', 'wallFrame', '{wallFrame}', 'RoomGrid 픽 벽걸이 액자', 'RoomGrid 픽', '액자 바깥 크기와 거는 방식을 확인하세요.', 'https://link.coupang.com/a/jJM6DLfmx2'),
  ('a1f00000-0000-4000-8000-000000000027', 'mattress', '{mattress}', 'RoomGrid 픽 저상형 매트리스', 'RoomGrid 픽', '매트리스 두께와 바닥에 놓았을 때 전체 높이를 확인하세요.', 'https://link.coupang.com/a/jJOuF17RxQ')
on conflict (id) do update set
  category_key    = excluded.category_key,
  furniture_types = excluded.furniture_types,
  title           = excluded.title,
  badge           = excluded.badge,
  description     = excluded.description,
  partner_url     = excluded.partner_url;

alter table public.affiliate_products add constraint affiliate_products_category check (category_key in (
  'bed', 'desk', 'chair', 'wardrobe', 'floorTable', 'sofabed', 'fridge',
  'cornerDesk', 'trolley', 'hanger', 'drawers', 'bookshelf', 'nightstand', 'cafeTable',
  'sofa', 'tvStand', 'microwaveRack', 'vanity', 'mirror', 'dryingRack', 'floorLamp',
  'rug', 'plant', 'slatPartition', 'flutedPartition', 'wallFrame', 'mattress'
));

-- 파트너스 단축 주소만 허용. 공백·줄바꿈이 섞인 주소는 저장되지 않음 (앱의 normalizePartnerUrl 과 같은 기준)
alter table public.affiliate_products add constraint affiliate_products_url check (partner_url ~ '^https://link\.coupang\.com/a/[A-Za-z0-9]+$');
