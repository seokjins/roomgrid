-- RoomGrid: 공유된 방 신고하기. 여러 번 실행해도 결과가 같다.
-- shared_layouts.sql, inquiry_board.sql, share_limits.sql 다음에 실행한다. share_limits.sql 을 다시 실행했다면 이 파일도 다시 실행할 것.
--
-- 앱은 report_room() 으로만 신고를 남기고, 표는 직접 읽거나 쓰지 못한다. 신고는 [문의하기]의 관리자 모드에서 본다 (20261231000000_report_admin.sql).
-- 게스트도 신고할 수 있고, 한 곳(IP)에서 10분에 5번, 하루 20번까지. IP 는 신고에 적지 않고 횟수를 세는 기록에만 하루 남는다.

begin;

create table if not exists public.room_reports (
  id          uuid        primary key default gen_random_uuid(),
  -- 신고된 방을 지워도 신고 기록은 남도록 layouts 를 참조하지 않음
  room_id     uuid        not null,
  reason      text        not null check (reason in ('부적절한 방 제목/내용', '스팸·광고성 링크', '저작권/권리 침해', '기타')),
  detail      text        check (char_length(detail) between 1 and 300),
  -- 로그인한 채 신고한 회원. 게스트이거나 탈퇴하면 null
  reporter_id uuid        references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists room_reports_created_idx on public.room_reports (created_at desc);
create index if not exists room_reports_reporter_idx on public.room_reports (reporter_id);
-- 회원은 같은 방을 한 번만
create unique index if not exists room_reports_once_idx on public.room_reports (room_id, reporter_id) where reporter_id is not null;

alter table public.room_reports enable row level security;
revoke all on table public.room_reports from public, anon, authenticated;

-- 횟수는 문의, 공유와 같은 기록 표에 셈
alter table public.inquiry_attempts drop constraint if exists inquiry_attempts_kind_check;
alter table public.inquiry_attempts add constraint inquiry_attempts_kind_check check (kind in ('admin', 'guest', 'post', 'write', 'share', 'report'));

create or replace function public.report_room(p_room_id uuid, p_reason text, p_detail text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ip text := public.inquiry_client_ip();
  note text := nullif(btrim(coalesce(p_detail, ''), E' \t\r\n'), '');
begin
  -- IPv6 는 한 사람이 뒤쪽 64비트를 마음대로 바꿀 수 있어 앞부분만 봄
  if ip like '%:%' and pg_input_is_valid(ip, 'inet') then
    ip := host(network(set_masklen(ip::inet, 64)));
  end if;
  if p_room_id is null or p_reason is null
    or p_reason not in ('부적절한 방 제목/내용', '스팸·광고성 링크', '저작권/권리 침해', '기타')
    or char_length(note) > 300 then
    raise exception 'report_invalid' using errcode = '22023';
  end if;
  -- 같은 곳의 요청을 한 줄로 세워, 동시에 여러 번 보내 횟수를 넘기지 못하게 함
  perform pg_advisory_xact_lock(hashtextextended('report:' || ip, 0));
  if public.inquiry_attempt_count('report', ip, interval '10 minutes') >= 5
    or public.inquiry_attempt_count('report', ip, interval '1 day') >= 20 then
    raise exception 'report_too_many' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.layouts l where l.id = p_room_id) then
    raise exception 'report_not_found' using errcode = 'P0002';
  end if;
  insert into public.room_reports (room_id, reason, detail, reporter_id)
    values (p_room_id, p_reason, note, auth.uid())
    on conflict (room_id, reporter_id) where reporter_id is not null do nothing;
  perform public.log_inquiry_attempt('report', ip);
end $$;

revoke all on function public.report_room(uuid, text, text) from public;
grant execute on function public.report_room(uuid, text, text) to anon, authenticated;

commit;

-- API 가 새 함수를 바로 알게 함
notify pgrst, 'reload schema';
