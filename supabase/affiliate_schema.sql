-- RoomGrid: 쿠팡 파트너스 상품(affiliate_products)과 클릭 기록(affiliate_clicks)
-- 여러 번 실행해도 안전하다. 이미 있는 상품 행은 덮어쓰지 않아 대시보드에서 고친 내용이 유지된다.
-- 상품 추가·수정·숨기기(is_active = false)는 Supabase 대시보드에서만 할 수 있다.

-- 1) 상품 ---------------------------------------------------------------
create table if not exists public.affiliate_products (
  id              uuid primary key default gen_random_uuid(),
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
  constraint affiliate_products_category check (category_key in ('bed', 'desk', 'chair', 'wardrobe', 'table', 'sofa', 'fridge')),
  constraint affiliate_products_url check (partner_url ~ '^https://([a-z0-9-]+\.)*coupang\.com/.+'),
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

-- 3) 초기 상품 7종 (src/data/affiliateCatalog.ts 와 같은 내용) ----------------
insert into public.affiliate_products (id, category_key, furniture_types, title, badge, description, partner_url) values
  ('a1f00000-0000-4000-8000-000000000001', 'bed', '{bed}', '쿠팡 판매수 1위 인기 침대', '쿠팡 판매수 1위', '프레임 바깥 크기가 내 방에 놓은 치수와 맞는지 확인하세요.', 'https://link.coupang.com/a/jJDftxFs9A'),
  ('a1f00000-0000-4000-8000-000000000002', 'desk', '{desk,cornerDesk}', '쿠팡 판매수 1위 인기 책상', '쿠팡 판매수 1위', '상판 가로×세로와 의자를 뺄 자리를 함께 확인하세요.', 'https://link.coupang.com/a/jJDqEBpkKO'),
  ('a1f00000-0000-4000-8000-000000000003', 'chair', '{chair}', '쿠팡 판매수 1위 인기 의자', '쿠팡 판매수 1위', '좌판 높이와 팔걸이가 책상 아래로 들어가는지 확인하세요.', 'https://link.coupang.com/a/jJDvoh1Ps4'),
  ('a1f00000-0000-4000-8000-000000000004', 'wardrobe', '{wardrobe}', '쿠팡 판매수 1위 인기 옷장', '쿠팡 판매수 1위', '높이가 천장보다 낮은지, 문을 열 공간이 있는지 확인하세요.', 'https://link.coupang.com/a/jJDzcbNgNE'),
  ('a1f00000-0000-4000-8000-000000000005', 'table', '{cafeTable,floorTable}', '쿠팡 판매수 1위 인기 테이블', '쿠팡 판매수 1위', '입식·좌식 높이와 상판 크기를 확인하세요.', 'https://link.coupang.com/a/jJDDhNxb3s'),
  ('a1f00000-0000-4000-8000-000000000006', 'sofa', '{sofa}', '쿠팡 판매수 1위 인기 소파', '쿠팡 판매수 1위', '팔걸이를 포함한 전체 가로 길이를 확인하세요.', 'https://link.coupang.com/a/jJDIXSpHIy'),
  ('a1f00000-0000-4000-8000-000000000007', 'fridge', '{fridge}', '쿠팡 판매수 1위 인기 냉장고', '쿠팡 판매수 1위', '문 열리는 방향과 뒤·옆 방열 간격을 확인하세요.', 'https://link.coupang.com/a/jJDP7gp4KG')
on conflict do nothing;
