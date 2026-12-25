-- RoomGrid: layouts 테이블
-- 로그인 없이(anon) 저장·조회하는 해커톤용 구성.
--  - 읽기(SELECT)와 새로 저장(INSERT)만 허용하고, 수정·삭제는 막아 공유 링크 내용이 바뀌지 않게 함.
--  - 저장 크기와 제목 길이를 제한해 스팸성 대용량 쓰기를 줄임.

create table if not exists public.layouts (
  id          uuid primary key default gen_random_uuid(),
  title       text not null default '내 방',
  option_name text not null default 'A',
  room_data   jsonb not null,
  created_at  timestamptz not null default now(),
  constraint layouts_title_len check (char_length(title) between 1 and 80),
  constraint layouts_option_len check (char_length(option_name) between 1 and 20),
  constraint layouts_room_data_size check (pg_column_size(room_data) < 200000)
);

alter table public.layouts enable row level security;

-- Data API에서 접근하려면 역할에 테이블 권한이 필요 (RLS와 별개)
-- 새 테이블에 기본으로 붙는 권한을 모두 회수하고 읽기와 추가만 허용 (id·created_at 은 서버가 정함)
revoke all on table public.layouts from anon, authenticated;
grant select on table public.layouts to anon, authenticated;
grant insert (title, option_name, room_data) on table public.layouts to anon, authenticated;

drop policy if exists "layouts are readable by anyone" on public.layouts;
create policy "layouts are readable by anyone"
  on public.layouts for select
  to anon, authenticated
  using (true);

drop policy if exists "anyone can save a new layout" on public.layouts;
create policy "anyone can save a new layout"
  on public.layouts for insert
  to anon, authenticated
  with check (true);
