-- 화면에서 난 오류 기록. 앱이 보내는 곳: src/lib/errorReport.ts
-- 순서: 개인정보처리방침 배포 → 이 SQL 실행 → VITE_ERROR_REPORT=1 로 배포
-- 되돌리기: drop function public.report_client_error(text, text, text, text, text, text); drop table public.client_errors;
begin;

create table if not exists public.client_errors (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  message    text not null check (char_length(message) <= 300),
  stack      text check (char_length(stack) <= 2000),
  place      text check (char_length(place) <= 20),
  build      text check (char_length(build) <= 40),
  platform   text check (char_length(platform) <= 20),
  browser    text check (char_length(browser) <= 250)
);
create index if not exists client_errors_created_at on public.client_errors (created_at desc);

-- 표는 대시보드(운영자)에서만 읽음
alter table public.client_errors enable row level security;
revoke all on table public.client_errors from public, anon, authenticated;

-- 하루 500건까지만 받고 30일이 지난 것은 지움. 넘으면 조용히 버림. IP 와 회원 정보는 남기지 않음
create or replace function public.report_client_error(p_message text, p_stack text, p_place text, p_build text, p_platform text, p_browser text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if coalesce(p_message, '') = '' then return; end if;
  delete from public.client_errors where created_at < now() - interval '30 days';
  if (select count(*) from public.client_errors where created_at > now() - interval '1 day') >= 500 then return; end if;
  insert into public.client_errors (message, stack, place, build, platform, browser)
  values (left(p_message, 300), left(p_stack, 2000), left(p_place, 20), left(p_build, 40), left(p_platform, 20), left(p_browser, 250));
end $$;
revoke all on function public.report_client_error(text, text, text, text, text, text) from public;
grant execute on function public.report_client_error(text, text, text, text, text, text) to anon, authenticated;

commit;

-- 최근 오류 보기
-- select date_trunc('hour', created_at) as hour, build, platform, message, count(*) from public.client_errors group by 1, 2, 3, 4 order by 1 desc, 5 desc limit 50;
