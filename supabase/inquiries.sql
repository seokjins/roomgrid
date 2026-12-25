-- RoomGrid: 앱 안에서 보낸 문의 (게시판이 되기 전 구조). 새 데이터베이스에서 이 파일 다음에 inquiry_board.sql 을 실행.
-- inquiry_board.sql 을 실행한 뒤에는 다시 실행하지 말 것 (message 칸이 없어 아무것도 바꾸지 않고 멈춤)
-- 누구나 보낼 수만 있고, 읽기·고치기·지우기는 앱에서 아무도 못 함. 내용은 Supabase 대시보드(Table Editor)에서만 봄

begin;

create table if not exists public.inquiries (
  id          uuid        primary key default gen_random_uuid(),
  category    text        not null check (category in ('버그 신고', '가구·기능 요청', '제휴·협업 문의', '기타 문의')),
  reply_email text        check (char_length(reply_email) <= 254 and reply_email like '%_@_%'),
  message     text        not null check (char_length(message) <= 1000 and char_length(btrim(message)) >= 5),
  -- 아래 세 칸은 보내는 쪽이 정하지 못하고 서버가 채움. 회원이 탈퇴하면 그 회원의 문의도 함께 지움
  user_id     uuid        default auth.uid() references auth.users (id) on delete cascade,
  user_agent  text        default left(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', 400),
  created_at  timestamptz not null default now()
);
create index if not exists inquiries_created_at_idx on public.inquiries (created_at desc);
create index if not exists inquiries_user_id_idx on public.inquiries (user_id);

alter table public.inquiries enable row level security;

revoke all on table public.inquiries from public, anon, authenticated;
grant insert (category, reply_email, message) on table public.inquiries to anon, authenticated;

drop policy if exists "anyone can send an inquiry" on public.inquiries;
create policy "anyone can send an inquiry" on public.inquiries
  for insert to anon, authenticated with check (user_id is not distinct from (select auth.uid()));

-- 무료 용량 보호: 하루 200건까지. 보내는 사람은 표를 읽을 수 없으므로 세는 일만 SECURITY DEFINER 로 함
create or replace function public.limit_inquiries() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.inquiries where created_at > now() - interval '1 day') >= 200 then
    raise exception 'inquiry limit reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.limit_inquiries() from public, anon, authenticated;

drop trigger if exists inquiries_limit on public.inquiries;
create trigger inquiries_limit before insert on public.inquiries
  for each row execute function public.limit_inquiries();

commit;
