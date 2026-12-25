-- RoomGrid: 공개 전 권한 잠금. 여러 번 실행해도 결과가 같다.
-- 외부(anon·authenticated)에 허용하는 것은 아래가 전부이고, 여기에 없는 권한은 모두 거부된다.
--   affiliate_products  조회 (판매 중인 상품만)
--   affiliate_clicks    추가 (다섯 칸만). 조회·수정·삭제 불가
--   layouts             조회, 추가 (세 칸만). 수정·삭제 불가
-- 테이블 권한(GRANT)과 행 정책(RLS)을 둘 다 통과해야 하므로, 한쪽을 실수로 열어도 다른 쪽이 막는다.
-- 상품 관리와 클릭 통계 조회는 Supabase 대시보드에서 한다.

begin;

alter table public.affiliate_products enable row level security;
alter table public.affiliate_clicks   enable row level security;
alter table public.layouts            enable row level security;

-- 1) 세 테이블에 있던 정책을 이름과 상관없이 모두 지우고, 아래에서 필요한 것만 다시 만든다
do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in ('affiliate_products', 'affiliate_clicks', 'layouts')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 2) 테이블 권한도 모두 회수한 뒤 필요한 것만 (칸별 권한도 함께 회수됨)
revoke all on table public.affiliate_products, public.affiliate_clicks, public.layouts from public, anon, authenticated;

grant select on table public.affiliate_products to anon, authenticated;
grant insert (product_id, category_key, furniture_type, source, room_size) on table public.affiliate_clicks to anon, authenticated;
grant select on table public.layouts to anon, authenticated;
-- id 와 created_at 은 서버가 정한다
grant insert (title, option_name, room_data) on table public.layouts to anon, authenticated;

-- 3) 행 정책
create policy "active affiliate products are readable by anyone"
  on public.affiliate_products for select to anon, authenticated
  using (is_active);

create policy "anyone can record an affiliate click"
  on public.affiliate_clicks for insert to anon, authenticated
  with check (source in ('shopping_list', 'showroom_pin', 'showroom_bar'));

create policy "layouts are readable by anyone"
  on public.layouts for select to anon, authenticated
  using (true);

create policy "anyone can save a new layout"
  on public.layouts for insert to anon, authenticated
  with check (true);

-- 4) 공유 방 한 개는 200KB 미만 (보통 5KB 이하)
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.layouts'::regclass and conname = 'layouts_room_data_size') then
    alter table public.layouts add constraint layouts_room_data_size check (pg_column_size(room_data) < 200000);
  end if;
end $$;

commit;
