-- 공유한 방(layouts)은 링크의 id를 아는 사람만 한 건씩 열 수 있습니다.
-- 이 파일 다음에 share_limits.sql 을 실행합니다 (횟수 제한).
-- 1단계: 함수를 만듭니다. 새 웹을 배포하기 전에 실행합니다.
begin;

create or replace function public.get_shared_layout(p_id uuid)
returns table (id uuid, title text, option_name text, room_data jsonb, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.title, l.option_name, l.room_data, l.created_at
  from public.layouts l
  where l.id = p_id
$$;

create or replace function public.create_shared_layout(p_title text, p_option_name text, p_room_data jsonb)
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.layouts (title, option_name, room_data)
  values (coalesce(p_title, '내 방'), coalesce(p_option_name, 'A'), p_room_data)
  returning id
$$;

revoke all on function public.get_shared_layout(uuid) from public;
revoke all on function public.create_shared_layout(text, text, jsonb) from public;
grant execute on function public.get_shared_layout(uuid) to anon, authenticated;
grant execute on function public.create_shared_layout(text, text, jsonb) to anon, authenticated;

commit;

-- 2단계: 목록 조회와 직접 추가를 막습니다. 새 웹을 배포하고 확인한 뒤에 실행합니다.
begin;

drop policy if exists "layouts are readable by anyone" on public.layouts;
drop policy if exists "anyone can save a new layout" on public.layouts;
revoke all on table public.layouts from anon, authenticated;
revoke insert (title, option_name, room_data) on table public.layouts from anon, authenticated;

commit;
