-- RoomGrid: 쿠팡 파트너스 상품(affiliate_products)과 클릭 기록(affiliate_clicks)
-- 여러 번 실행해도 안전하다. 아래 74개의 상품명·규격·링크는 이 파일 내용으로 맞춰지고,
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
  created_at      timestamptz not null default now()
);

-- 규격별 상품: 놓은 가구의 크기와 target_*_cm 이 가장 가까운 상품을 보여 준다.
-- 크기와 상관없이 상품이 하나인 품목은 variant_key = 'default', 나머지 네 칸은 null
alter table public.affiliate_products
  add column if not exists variant_key      text not null default 'default',
  add column if not exists variant_label    text,
  add column if not exists target_width_cm  int,
  add column if not exists target_depth_cm  int,
  add column if not exists target_height_cm int;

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

-- 3) 상품 74개: 40종 중 22종은 크기별 56개, 18종은 1개씩 (src/data/affiliateCatalog.ts 와 같은 내용) ------------------
alter table public.affiliate_products drop constraint if exists affiliate_products_category;
alter table public.affiliate_products drop constraint if exists affiliate_products_url;
-- 규격이 달라도 같은 상품일 수 있어(정사각·직사각 2인 식탁) 링크 중복을 허용
alter table public.affiliate_products drop constraint if exists affiliate_products_url_key;

insert into public.affiliate_products (id, category_key, furniture_types, title, badge, description, partner_url, variant_key, variant_label, target_width_cm, target_depth_cm, target_height_cm) values
  ('a1f00000-0000-4000-8000-000000000001', 'bed', '{bed}', 'RoomGrid 픽 침대', 'RoomGrid 픽', '프레임 바깥 크기가 내 방에 놓은 치수와 맞는지 확인하세요.', 'https://link.coupang.com/a/jKhhG1TQYu', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000002', 'desk', '{desk}', 'RoomGrid 픽 책상 (표준)', 'RoomGrid 픽', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'https://link.coupang.com/a/jKkuXwjVjE', 'standard', '표준', 120, 60, 74),
  ('a1f00000-0000-4000-8000-000000000003', 'chair', '{chair}', 'RoomGrid 픽 의자 (표준)', 'RoomGrid 픽', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', 'https://link.coupang.com/a/jKld2pDNKK', 'standard', '표준', 45, 45, 85),
  ('a1f00000-0000-4000-8000-000000000004', 'wardrobe', '{wardrobe}', 'RoomGrid 픽 옷장 (2문)', 'RoomGrid 픽', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jKimLMJWs8', '2door', '2문', 100, 60, 200),
  ('a1f00000-0000-4000-8000-000000000005', 'floorTable', '{floorTable}', 'RoomGrid 픽 좌식 테이블', 'RoomGrid 픽', '상판 크기와 다리 높이를 확인하세요.', 'https://link.coupang.com/a/jJDDhNxb3s', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000006', 'sofabed', '{sofabed}', 'RoomGrid 픽 소파베드 (2인~3인)', 'RoomGrid 픽', '접었을 때와 펼쳤을 때 크기를 모두 확인하세요.', 'https://link.coupang.com/a/jKlElPaHEi', '2-3seat', '2인~3인', 180, 90, 75),
  ('a1f00000-0000-4000-8000-000000000007', 'fridge', '{fridge}', 'RoomGrid 픽 냉장고', 'RoomGrid 픽', '문 열리는 방향과 뒤·옆 방열 간격을 확인하세요.', 'https://link.coupang.com/a/jJPzuCp5NI', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000008', 'cornerDesk', '{cornerDesk}', 'RoomGrid 픽 ㄱ자 책상', 'RoomGrid 픽', '꺾이는 방향(좌·우)과 양쪽 길이를 확인하세요.', 'https://link.coupang.com/a/jKkXnUjmkS', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000009', 'trolley', '{trolley}', 'RoomGrid 픽 3단 트롤리', 'RoomGrid 픽', '폭과 깊이가 넣을 틈보다 작은지 확인하세요.', 'https://link.coupang.com/a/jJLWsgVQ2C', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000010', 'hanger', '{hanger}', 'RoomGrid 픽 스탠드 행거 (2단)', 'RoomGrid 픽', '전체 높이와 받침 폭을 확인하세요.', 'https://link.coupang.com/a/jKi1kaX7Bs', '2tier', '2단', 100, 40, 165),
  ('a1f00000-0000-4000-8000-000000000011', 'drawers', '{drawers}', 'RoomGrid 픽 서랍장 (3단)', 'RoomGrid 픽', '서랍을 끝까지 열 앞 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jKjgp2oaPc', '3tier', '3단', 80, 40, 80),
  ('a1f00000-0000-4000-8000-000000000012', 'bookshelf', '{bookshelf}', 'RoomGrid 픽 책장 (5단)', 'RoomGrid 픽', '깊이와 높이, 벽 고정이 되는지 확인하세요.', 'https://link.coupang.com/a/jKiJSA1mV2', '5tier', '5단', 80, 30, 180),
  ('a1f00000-0000-4000-8000-000000000013', 'nightstand', '{nightstand}', 'RoomGrid 픽 협탁 (표준)', 'RoomGrid 픽', '침대 매트리스 윗면과 높이가 비슷한지 확인하세요.', 'https://link.coupang.com/a/jKhSGWplx6', 'standard', '표준', 40, 40, 50),
  ('a1f00000-0000-4000-8000-000000000014', 'cafeTable', '{cafeTable}', 'RoomGrid 픽 원형 테이블', 'RoomGrid 픽', '지름과 의자를 뺄 둘레 공간을 확인하세요.', 'https://link.coupang.com/a/jJPsC8yUtW', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000015', 'sofa', '{sofa}', 'RoomGrid 픽 2인 소파 (2인)', 'RoomGrid 픽', '팔걸이를 포함한 전체 가로 길이를 확인하세요.', 'https://link.coupang.com/a/jKlTmurMVo', '2seat', '2인', 140, 80, 75),
  ('a1f00000-0000-4000-8000-000000000016', 'tvStand', '{tvStand}', 'RoomGrid 픽 TV 거실장 (표준)', 'RoomGrid 픽', '가로 길이가 TV 받침보다 넓은지 확인하세요.', 'https://link.coupang.com/a/jKmuqVwatM', 'standard', '표준', 120, 40, 45),
  ('a1f00000-0000-4000-8000-000000000017', 'microwaveRack', '{microwaveRack}', 'RoomGrid 픽 렌지대 (표준)', 'RoomGrid 픽', '선반 안쪽 크기가 전자레인지보다 큰지 확인하세요.', 'https://link.coupang.com/a/jKmTyxrQL6', 'standard', '표준', 60, 45, 120),
  ('a1f00000-0000-4000-8000-000000000018', 'vanity', '{vanity}', 'RoomGrid 픽 화장대 (표준)', 'RoomGrid 픽', '거울을 포함한 전체 높이와 폭을 확인하세요.', 'https://link.coupang.com/a/jKjIdtkmnQ', 'standard', '표준', 70, 40, 130),
  ('a1f00000-0000-4000-8000-000000000019', 'mirror', '{mirror}', 'RoomGrid 픽 전신거울', 'RoomGrid 픽', '전체 높이와 세웠을 때 받침 깊이를 확인하세요.', 'https://link.coupang.com/a/jJMyNVTIya', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000020', 'dryingRack', '{dryingRack}', 'RoomGrid 픽 빨래건조대', 'RoomGrid 픽', '펼쳤을 때 크기를 확인하세요.', 'https://link.coupang.com/a/jJMBKwGV4u', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000021', 'floorLamp', '{floorLamp}', 'RoomGrid 픽 장스탠드', 'RoomGrid 픽', '전체 높이와 받침 지름을 확인하세요.', 'https://link.coupang.com/a/jJMEJa2Eay', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000022', 'rug', '{rug}', 'RoomGrid 픽 러그', 'RoomGrid 픽', '가로×세로와 문이 걸리지 않는 두께인지 확인하세요.', 'https://link.coupang.com/a/jJMHegWDGS', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000023', 'plant', '{plant}', 'RoomGrid 픽 화분', 'RoomGrid 픽', '화분 지름과 식물을 포함한 전체 높이를 확인하세요.', 'https://link.coupang.com/a/jJMJxmtMZg', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000024', 'slatPartition', '{slatPartition}', 'RoomGrid 픽 간살 우드 파티션', 'RoomGrid 픽', '폭과 높이, 고정 방식을 확인하세요.', 'https://link.coupang.com/a/jJMME32v2y', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000025', 'flutedPartition', '{flutedPartition}', 'RoomGrid 픽 모루유리 파티션', 'RoomGrid 픽', '폭과 높이, 고정 방식을 확인하세요.', 'https://link.coupang.com/a/jJMUeSR78K', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000026', 'wallFrame', '{wallFrame}', 'RoomGrid 픽 벽걸이 액자', 'RoomGrid 픽', '액자 바깥 크기와 거는 방식을 확인하세요.', 'https://link.coupang.com/a/jJM6DLfmx2', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000027', 'mattress', '{mattress}', 'RoomGrid 픽 저상형 매트리스', 'RoomGrid 픽', '매트리스 두께와 바닥에 놓았을 때 전체 높이를 확인하세요.', 'https://link.coupang.com/a/jKgu51v3V6', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000028', 'nightstand', '{nightstand}', 'RoomGrid 픽 협탁 (소형)', 'RoomGrid 픽', '침대 매트리스 윗면과 높이가 비슷한지 확인하세요.', 'https://link.coupang.com/a/jKhLT8R0N2', 'small', '소형', 35, 35, 45),
  ('a1f00000-0000-4000-8000-000000000029', 'nightstand', '{nightstand}', 'RoomGrid 픽 협탁 (대형)', 'RoomGrid 픽', '침대 매트리스 윗면과 높이가 비슷한지 확인하세요.', 'https://link.coupang.com/a/jKh6CQNwxU', 'large', '대형', 50, 45, 60),
  ('a1f00000-0000-4000-8000-000000000030', 'wardrobe', '{wardrobe}', 'RoomGrid 픽 옷장 (1문)', 'RoomGrid 픽', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jKihsq7176', '1door', '1문', 60, 60, 200),
  ('a1f00000-0000-4000-8000-000000000031', 'wardrobe', '{wardrobe}', 'RoomGrid 픽 옷장 (3문)', 'RoomGrid 픽', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jKio4HZJAW', '3door', '3문', 150, 60, 200),
  ('a1f00000-0000-4000-8000-000000000032', 'bookshelf', '{bookshelf}', 'RoomGrid 픽 책장 (슬림)', 'RoomGrid 픽', '깊이와 높이, 벽 고정이 되는지 확인하세요.', 'https://link.coupang.com/a/jKiFrflyDd', 'slim', '슬림', 60, 30, 180),
  ('a1f00000-0000-4000-8000-000000000033', 'bookshelf', '{bookshelf}', 'RoomGrid 픽 책장 (와이드)', 'RoomGrid 픽', '깊이와 높이, 벽 고정이 되는지 확인하세요.', 'https://link.coupang.com/a/jKiK5IyOPY', 'wide', '와이드', 120, 30, 180),
  ('a1f00000-0000-4000-8000-000000000034', 'hanger', '{hanger}', 'RoomGrid 픽 스탠드 행거 (1단)', 'RoomGrid 픽', '전체 높이와 받침 폭을 확인하세요.', 'https://link.coupang.com/a/jKiU83GsvY', '1tier', '1단', 80, 40, 165),
  ('a1f00000-0000-4000-8000-000000000035', 'hanger', '{hanger}', 'RoomGrid 픽 스탠드 행거 (3단)', 'RoomGrid 픽', '전체 높이와 받침 폭을 확인하세요.', 'https://link.coupang.com/a/jKi3XPNcPs', '3tier', '3단', 120, 40, 165),
  ('a1f00000-0000-4000-8000-000000000036', 'drawers', '{drawers}', 'RoomGrid 픽 서랍장 (5단)', 'RoomGrid 픽', '서랍을 끝까지 열 앞 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jKjkCdstJA', '5tier', '5단', 80, 40, 115),
  ('a1f00000-0000-4000-8000-000000000037', 'drawers', '{drawers}', 'RoomGrid 픽 서랍장 (와이드)', 'RoomGrid 픽', '서랍을 끝까지 열 앞 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jKjlRMuzqD', 'wide', '와이드', 120, 40, 80),
  ('a1f00000-0000-4000-8000-000000000038', 'vanity', '{vanity}', 'RoomGrid 픽 화장대 (미니)', 'RoomGrid 픽', '거울을 포함한 전체 높이와 폭을 확인하세요.', 'https://link.coupang.com/a/jKjGMehoaa', 'mini', '미니', 60, 40, 130),
  ('a1f00000-0000-4000-8000-000000000039', 'vanity', '{vanity}', 'RoomGrid 픽 화장대 (와이드)', 'RoomGrid 픽', '거울을 포함한 전체 높이와 폭을 확인하세요.', 'https://link.coupang.com/a/jKjPx83ZQG', 'wide', '와이드', 90, 40, 130),
  ('a1f00000-0000-4000-8000-000000000040', 'desk', '{desk}', 'RoomGrid 픽 책상 (컴팩트)', 'RoomGrid 픽', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'https://link.coupang.com/a/jKktN6btnw', 'compact', '컴팩트', 100, 60, 74),
  ('a1f00000-0000-4000-8000-000000000041', 'desk', '{desk}', 'RoomGrid 픽 책상 (와이드)', 'RoomGrid 픽', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'https://link.coupang.com/a/jKkv5R3Zvh', 'wide', '와이드', 140, 70, 74),
  ('a1f00000-0000-4000-8000-000000000042', 'desk', '{desk}', 'RoomGrid 픽 책상 (게이밍)', 'RoomGrid 픽', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'https://link.coupang.com/a/jKkxPZbyGy', 'gaming', '게이밍', 160, 80, 74),
  ('a1f00000-0000-4000-8000-000000000043', 'chair', '{chair}', 'RoomGrid 픽 의자 (식탁)', 'RoomGrid 픽', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', 'https://link.coupang.com/a/jKk8iEl2FE', 'dining', '식탁', 42, 42, 80),
  ('a1f00000-0000-4000-8000-000000000044', 'chair', '{chair}', 'RoomGrid 픽 의자 (오피스)', 'RoomGrid 픽', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', 'https://link.coupang.com/a/jKlhoXp1Hw', 'office', '오피스', 60, 60, 115),
  ('a1f00000-0000-4000-8000-000000000045', 'sofabed', '{sofabed}', 'RoomGrid 픽 소파베드 (1인)', 'RoomGrid 픽', '접었을 때와 펼쳤을 때 크기를 모두 확인하세요.', 'https://link.coupang.com/a/jKlxQpghDE', '1seat', '1인', 110, 90, 75),
  ('a1f00000-0000-4000-8000-000000000046', 'sofa', '{sofa}', 'RoomGrid 픽 2인 소파 (컴팩트)', 'RoomGrid 픽', '팔걸이를 포함한 전체 가로 길이를 확인하세요.', 'https://link.coupang.com/a/jKlP91ThlY', 'compact', '컴팩트', 120, 75, 75),
  ('a1f00000-0000-4000-8000-000000000047', 'tvStand', '{tvStand}', 'RoomGrid 픽 TV 거실장 (원룸)', 'RoomGrid 픽', '가로 길이가 TV 받침보다 넓은지 확인하세요.', 'https://link.coupang.com/a/jKmepP4Rj2', 'studio', '원룸', 100, 38, 45),
  ('a1f00000-0000-4000-8000-000000000048', 'tvStand', '{tvStand}', 'RoomGrid 픽 TV 거실장 (와이드)', 'RoomGrid 픽', '가로 길이가 TV 받침보다 넓은지 확인하세요.', 'https://link.coupang.com/a/jKmrywljNI', 'wide', '와이드', 150, 40, 45),
  ('a1f00000-0000-4000-8000-000000000049', 'microwaveRack', '{microwaveRack}', 'RoomGrid 픽 렌지대 (홈카페)', 'RoomGrid 픽', '선반 안쪽 크기가 전자레인지보다 큰지 확인하세요.', 'https://link.coupang.com/a/jKm2tmp6J2', 'cafe', '홈카페', 80, 45, 120),
  ('a1f00000-0000-4000-8000-000000000050', 'sink', '{sink}', 'RoomGrid 픽 싱크대 (원룸 기본)', 'RoomGrid 픽', '상판 가로와 급수·배수 위치가 맞는지 확인하세요.', 'https://link.coupang.com/a/jUZuvBIw6C', 'studio', '원룸 기본', 120, 60, 85),
  ('a1f00000-0000-4000-8000-000000000051', 'sink', '{sink}', 'RoomGrid 픽 싱크대 (중형)', 'RoomGrid 픽', '상판 가로와 급수·배수 위치가 맞는지 확인하세요.', 'https://link.coupang.com/a/jUZoOn0b00', 'medium', '중형', 160, 60, 85),
  ('a1f00000-0000-4000-8000-000000000052', 'sink', '{sink}', 'RoomGrid 픽 싱크대 (대형)', 'RoomGrid 픽', '상판 가로와 급수·배수 위치가 맞는지 확인하세요.', 'https://link.coupang.com/a/jUZy8MDKPk', 'large', '대형', 200, 60, 85),
  ('a1f00000-0000-4000-8000-000000000053', 'mobileTv', '{mobileTv}', 'RoomGrid 픽 이동식 TV (43인치)', 'RoomGrid 픽', '화면 크기(인치)와 받침 지름, 전체 높이를 확인하세요.', 'https://link.coupang.com/a/jUZKaoN1qK', 'in43', '43인치', 97, 50, 145),
  ('a1f00000-0000-4000-8000-000000000054', 'washer', '{washer}', 'RoomGrid 픽 세탁기 (드럼)', 'RoomGrid 픽', '놓을 자리의 폭·깊이와 급수·배수 위치를 확인하세요.', 'https://link.coupang.com/a/jUZTgrU9wy', 'drum', '드럼', 60, 65, 85),
  ('a1f00000-0000-4000-8000-000000000055', 'washer', '{washer}', 'RoomGrid 픽 세탁기 (세탁·건조 타워)', 'RoomGrid 픽', '놓을 자리의 폭·깊이와 급수·배수 위치를 확인하세요.', 'https://link.coupang.com/a/jUZ44mI91g', 'tower', '세탁·건조 타워', 70, 77, 189),
  ('a1f00000-0000-4000-8000-000000000056', 'diningTable', '{diningTable}', 'RoomGrid 픽 식탁 (정사각 2인)', 'RoomGrid 픽', '상판 크기와 높이, 의자를 뺄 자리를 확인하세요.', 'https://link.coupang.com/a/jU0sNQqE44', 'square', '정사각 2인', 80, 80, 75),
  ('a1f00000-0000-4000-8000-000000000057', 'diningTable', '{diningTable}', 'RoomGrid 픽 식탁 (직사각 2인)', 'RoomGrid 픽', '상판 크기와 높이, 의자를 뺄 자리를 확인하세요.', 'https://link.coupang.com/a/jU0sNQqE44', 'two', '직사각 2인', 100, 60, 75),
  ('a1f00000-0000-4000-8000-000000000058', 'diningTable', '{diningTable}', 'RoomGrid 픽 식탁 (바 테이블)', 'RoomGrid 픽', '상판 크기와 높이, 의자를 뺄 자리를 확인하세요.', 'https://link.coupang.com/a/jU0uRFdJim', 'bar', '바 테이블', 120, 45, 100),
  ('a1f00000-0000-4000-8000-000000000059', 'shoeRack', '{shoeRack}', 'RoomGrid 픽 신발장 (소형)', 'RoomGrid 픽', '현관 폭과 문을 열 앞 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jU0OThdMOa', 'small', '소형', 60, 35, 105),
  ('a1f00000-0000-4000-8000-000000000060', 'shoeRack', '{shoeRack}', 'RoomGrid 픽 신발장 (중형)', 'RoomGrid 픽', '현관 폭과 문을 열 앞 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jU0VpZwt7k', 'medium', '중형', 80, 35, 105),
  ('a1f00000-0000-4000-8000-000000000061', 'shoeRack', '{shoeRack}', 'RoomGrid 픽 신발장 (대형)', 'RoomGrid 픽', '현관 폭과 문을 열 앞 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jU04y9BtOm', 'large', '대형', 100, 35, 105),
  ('a1f00000-0000-4000-8000-000000000062', 'standAC', '{standAC}', 'RoomGrid 픽 스탠드 에어컨', 'RoomGrid 픽', '본체 크기와 배관 구멍, 실외기 자리를 확인하세요.', 'https://link.coupang.com/a/jU0xxhh3Ho', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000063', 'wallAC', '{wallAC}', 'RoomGrid 픽 벽걸이 에어컨', 'RoomGrid 픽', '벽 폭과 배관 구멍, 실외기 자리를 확인하세요.', 'https://link.coupang.com/a/jU0AwE3eeq', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000064', 'diningChair', '{diningChair}', 'RoomGrid 픽 등받이 의자 (기본)', 'RoomGrid 픽', '좌판 높이와 식탁 아래로 들어가는 폭을 확인하세요.', 'https://link.coupang.com/a/jVkAEzQ7eC', 'standard', '기본', 45, 48, 80),
  ('a1f00000-0000-4000-8000-000000000065', 'diningChair', '{diningChair}', 'RoomGrid 픽 등받이 의자 (와이드)', 'RoomGrid 픽', '좌판 높이와 식탁 아래로 들어가는 폭을 확인하세요.', 'https://link.coupang.com/a/jVkCT0Q5SK', 'wide', '와이드', 50, 52, 82),
  ('a1f00000-0000-4000-8000-000000000066', 'roundStool', '{roundStool}', 'RoomGrid 픽 원형 스툴 (기본)', 'RoomGrid 픽', '좌판 지름과 앉는 높이를 확인하세요.', 'https://link.coupang.com/a/jViMBWT1b2', 'standard', '기본', 35, 35, 45),
  ('a1f00000-0000-4000-8000-000000000067', 'roundStool', '{roundStool}', 'RoomGrid 픽 원형 스툴 (와이드 쿠션)', 'RoomGrid 픽', '좌판 지름과 앉는 높이를 확인하세요.', 'https://link.coupang.com/a/jVi7HzNt4S', 'wide', '와이드 쿠션', 40, 40, 45),
  ('a1f00000-0000-4000-8000-000000000068', 'squareStool', '{squareStool}', 'RoomGrid 픽 사각 스툴 (정사각)', 'RoomGrid 픽', '좌판 가로×세로와 앉는 높이를 확인하세요.', 'https://link.coupang.com/a/jVjcjACALc', 'square', '정사각', 38, 38, 45),
  ('a1f00000-0000-4000-8000-000000000069', 'squareStool', '{squareStool}', 'RoomGrid 픽 사각 스툴 (직사각)', 'RoomGrid 픽', '좌판 가로×세로와 앉는 높이를 확인하세요.', 'https://link.coupang.com/a/jVjgbOuTcq', 'rect', '직사각', 45, 35, 45),
  ('a1f00000-0000-4000-8000-000000000070', 'armchair', '{armchair}', 'RoomGrid 픽 1인용 소파 (원룸 컴팩트)', 'RoomGrid 픽', '팔걸이를 포함한 전체 폭과 깊이를 확인하세요.', 'https://link.coupang.com/a/jVkHBh8aZ2', 'compact', '원룸 컴팩트', 75, 75, 78),
  ('a1f00000-0000-4000-8000-000000000071', 'armchair', '{armchair}', 'RoomGrid 픽 1인용 소파 (여유형)', 'RoomGrid 픽', '팔걸이를 포함한 전체 폭과 깊이를 확인하세요.', 'https://link.coupang.com/a/jVkR3KMsCa', 'roomy', '여유형', 85, 85, 80),
  ('a1f00000-0000-4000-8000-000000000072', 'beanbag', '{beanbag}', 'RoomGrid 픽 빈백', 'RoomGrid 픽', '앉았을 때 퍼지는 폭과 속 충전재, 커버 분리 여부를 확인하세요.', 'https://link.coupang.com/a/jVkWDq76s0', 'default', null, null, null, null),
  ('a1f00000-0000-4000-8000-000000000073', 'deskLamp', '{deskLamp}', 'RoomGrid 픽 책상 스탠드 (무드등형)', 'RoomGrid 픽', '받침이 상판에 올라가는 크기인지, 전체 높이와 전원 방식을 확인하세요.', 'https://link.coupang.com/a/jXwKDXigxM', 'mood', '무드등형', 20, 20, 35),
  ('a1f00000-0000-4000-8000-000000000074', 'deskLamp', '{deskLamp}', 'RoomGrid 픽 책상 스탠드 (LED 관절형)', 'RoomGrid 픽', '받침이 상판에 올라가는 크기인지, 전체 높이와 전원 방식을 확인하세요.', 'https://link.coupang.com/a/jXwOTVXDpI', 'bar', 'LED 관절형', 18, 35, 45)
on conflict (id) do update set
  category_key     = excluded.category_key,
  furniture_types  = excluded.furniture_types,
  title            = excluded.title,
  badge            = excluded.badge,
  description      = excluded.description,
  partner_url      = excluded.partner_url,
  variant_key      = excluded.variant_key,
  variant_label    = excluded.variant_label,
  target_width_cm  = excluded.target_width_cm,
  target_depth_cm  = excluded.target_depth_cm,
  target_height_cm = excluded.target_height_cm;

alter table public.affiliate_products add constraint affiliate_products_category check (category_key in (
  'bed', 'desk', 'chair', 'wardrobe', 'floorTable', 'sofabed', 'fridge',
  'cornerDesk', 'trolley', 'hanger', 'drawers', 'bookshelf', 'nightstand', 'cafeTable',
  'sofa', 'tvStand', 'microwaveRack', 'vanity', 'mirror', 'dryingRack', 'floorLamp',
  'rug', 'plant', 'slatPartition', 'flutedPartition', 'wallFrame', 'mattress',
  'sink', 'mobileTv', 'washer', 'diningTable', 'shoeRack', 'standAC', 'wallAC',
  'diningChair', 'roundStool', 'squareStool', 'armchair', 'beanbag', 'deskLamp'
));

-- 파트너스 단축 주소만 허용. 공백·줄바꿈이 섞인 주소는 저장되지 않음 (앱의 normalizePartnerUrl 과 같은 기준)
alter table public.affiliate_products add constraint affiliate_products_url check (partner_url ~ '^https://link\.coupang\.com/a/[A-Za-z0-9]+$');
