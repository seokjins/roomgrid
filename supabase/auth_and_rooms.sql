-- RoomGrid: 회원 저장함과 회원 탈퇴. 여러 번 실행해도 결과가 같다.
--   user_rooms            회원이 저장한 방. 본인만 조회·추가·수정·삭제 (로그인하지 않으면 아무것도 못 함)
--   delete_own_account()  로그인한 본인의 방과 계정을 즉시 완전 삭제

begin;

create table if not exists public.user_rooms (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  -- 앱이 기기에서 지은 id. 같은 방을 다시 올려도 한 줄로 남음
  id         text        not null check (char_length(id) between 1 and 64),
  title      text        not null check (char_length(title) between 1 and 120),
  room_data  jsonb       not null check (pg_column_size(room_data) < 200000),
  saved_at   timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.user_rooms enable row level security;

-- 권한: 새 테이블에 기본으로 붙는 권한을 모두 회수하고 회원에게 필요한 칸만. user_id 는 서버가 정한다
revoke all on table public.user_rooms from public, anon, authenticated;
grant select, delete on table public.user_rooms to authenticated;
grant insert (id, title, room_data, saved_at) on table public.user_rooms to authenticated;
grant update (id, title, room_data, saved_at) on table public.user_rooms to authenticated;

drop policy if exists "members read own rooms"   on public.user_rooms;
drop policy if exists "members add own rooms"    on public.user_rooms;
drop policy if exists "members edit own rooms"   on public.user_rooms;
drop policy if exists "members delete own rooms" on public.user_rooms;

create policy "members read own rooms" on public.user_rooms
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "members add own rooms" on public.user_rooms
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "members edit own rooms" on public.user_rooms
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "members delete own rooms" on public.user_rooms
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 무료 용량 보호: 한 사람당 100개까지 (이미 있는 방을 고치는 것은 셈에 넣지 않음)
create or replace function public.limit_user_rooms() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.user_rooms r where r.user_id = new.user_id and r.id <> new.id) >= 100 then
    raise exception 'room limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.limit_user_rooms() from public, anon, authenticated;

drop trigger if exists user_rooms_limit on public.user_rooms;
create trigger user_rooms_limit before insert on public.user_rooms
  for each row execute function public.limit_user_rooms();

-- 회원 탈퇴. 계정(auth.users)은 회원 권한으로 지울 수 없으므로 SECURITY DEFINER 이고,
-- 지울 대상은 인자로 받지 않고 로그인 토큰의 본인으로만 정한다.
create or replace function public.delete_own_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  delete from public.user_rooms where user_id = me;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_own_account() from public, anon, authenticated;
grant execute on function public.delete_own_account() to authenticated;

commit;
