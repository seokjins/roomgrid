-- RoomGrid: layouts 테이블
-- 로그인 없이(anon) 방을 공유하고 여는 표.
--  - 표는 직접 읽거나 쓸 수 없고, shared_layouts.sql 의 함수로만 한 건씩 열고 새로 만듦. 이 파일 다음에 그 파일을 실행할 것.
--  - 수정·삭제하는 함수는 없어 공유 링크의 내용이 바뀌지 않음.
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

-- 새 테이블에 기본으로 붙는 권한을 모두 회수. 정책도 없으므로 직접 접근은 모두 거부됨
drop policy if exists "layouts are readable by anyone" on public.layouts;
drop policy if exists "anyone can save a new layout" on public.layouts;
revoke all on table public.layouts from anon, authenticated;
revoke insert (title, option_name, room_data) on table public.layouts from anon, authenticated;
