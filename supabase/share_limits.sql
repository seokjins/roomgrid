-- RoomGrid: 공유 방(layouts)을 한없이 만들지 못하게 함. 여러 번 실행해도 결과가 같다.
-- shared_layouts.sql 과 inquiry_board.sql 다음에 실행한다. 그 파일들을 다시 실행했다면 이 파일도 다시 실행할 것.
-- 공유할 때 접속 IP 를 기록하므로, 그 내용이 담긴 개인정보처리방침을 먼저 배포한 뒤에 실행한다.
--
-- 한 곳(IP)에서 10분에 20번, 하루 60번. 방 하나는 100KB, 표 전체는 150MB 까지.
-- 이미 만든 공유 방은 바뀌지 않고, 열기(get_shared_layout)에는 제한이 없다.

begin;

-- 횟수는 문의와 같은 기록 표에 셈 (하루가 지난 기록은 다음 기록을 남길 때 지워짐)
alter table public.inquiry_attempts drop constraint if exists inquiry_attempts_kind_check;
alter table public.inquiry_attempts add constraint inquiry_attempts_kind_check check (kind in ('admin', 'guest', 'post', 'write', 'share', 'report'));

create or replace function public.create_shared_layout(p_title text, p_option_name text, p_room_data jsonb)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ip text := public.inquiry_client_ip();
  new_id uuid;
begin
  -- IPv6 는 한 사람이 뒤쪽 64비트를 마음대로 바꿀 수 있어 앞부분만 봄
  if ip like '%:%' and pg_input_is_valid(ip, 'inet') then
    ip := host(network(set_masklen(ip::inet, 64)));
  end if;
  if p_room_data is null or jsonb_typeof(p_room_data) <> 'object' or octet_length(p_room_data::text) > 100000 then
    raise exception 'share_invalid' using errcode = '22023';
  end if;
  -- 같은 곳의 요청을 한 줄로 세워, 동시에 여러 번 보내 횟수를 넘기지 못하게 함
  perform pg_advisory_xact_lock(hashtextextended('share:' || ip, 0));
  if public.inquiry_attempt_count('share', ip, interval '10 minutes') >= 20
    or public.inquiry_attempt_count('share', ip, interval '1 day') >= 60 then
    raise exception 'share_too_many' using errcode = 'P0001';
  end if;
  if pg_total_relation_size('public.layouts'::regclass) > 150 * 1024 * 1024 then
    raise exception 'share_full' using errcode = 'P0001';
  end if;
  insert into public.layouts (title, option_name, room_data)
    values (coalesce(p_title, '내 방'), coalesce(p_option_name, 'A'), p_room_data)
    returning id into new_id;
  perform public.log_inquiry_attempt('share', ip);
  return new_id;
end $$;

revoke all on function public.create_shared_layout(text, text, jsonb) from public;
grant execute on function public.create_shared_layout(text, text, jsonb) to anon, authenticated;

commit;
