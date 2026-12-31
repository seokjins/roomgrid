-- RoomGrid: 관리자 신고 목록과 처리 상태. 여러 번 실행해도 결과가 같다.
-- inquiry_board.sql 과 20261230000000_room_reports.sql 다음에 실행한다. 새 웹을 배포하기 전에 실행할 것 (먼저 실행해도 예전 앱의 신고는 그대로 동작).
--
-- 문의하기와 같은 관리자 패스키를 부를 때마다 확인한다 (한 곳에서 15분에 10번 틀리면 잠김).
--   list_room_reports         신고 목록과 상태별 개수 (관리자)
--   admin_set_report_status   처리 상태 바꾸기 (관리자)
-- 신고한 회원이 누구인지는 알려 주지 않고 회원인지 게스트인지만 보낸다.

begin;

alter table public.room_reports add column if not exists status text not null default '접수';
-- 상태를 마지막으로 바꾼 시각. 접수로 되돌리면 비움
alter table public.room_reports add column if not exists handled_at timestamptz;
alter table public.room_reports drop constraint if exists room_reports_status_check;
alter table public.room_reports add constraint room_reports_status_check check (status in ('접수', '확인 중', '조치 완료', '문제 없음'));

-- [더 보기]가 같은 시각의 신고를 빠뜨리지 않도록 id 까지 순서에 넣음
drop index if exists public.room_reports_created_idx;
create index if not exists room_reports_latest_idx on public.room_reports (created_at desc, id desc);

-- 결과: {"ok": true, "counts": {"접수": 2, ...}, "reports": [...]} 또는 {"ok": false, "error": "denied | invalid_input"}
create or replace function public.list_room_reports(
  p_admin_passkey text,
  p_status text default null,
  -- [더 보기]: 마지막으로 받은 신고의 시각과 id. 그다음부터
  p_before timestamptz default null,
  p_before_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.check_admin_passkey(p_admin_passkey) then
    return jsonb_build_object('ok', false, 'error', 'denied');
  end if;
  if p_status not in ('접수', '확인 중', '조치 완료', '문제 없음') or (p_before is null) <> (p_before_id is null) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  return jsonb_build_object(
    'ok', true,
    'counts', (select coalesce(jsonb_object_agg(c.status, c.n), '{}'::jsonb) from (select r.status, count(*) as n from public.room_reports r group by r.status) c),
    'reports', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', q.id, 'room_id', q.room_id, 'reason', q.reason, 'detail', q.detail, 'status', q.status,
        'created_at', q.created_at, 'handled_at', q.handled_at,
        'by_member', q.reporter_id is not null,
        -- 방이 지워졌으면 null
        'room_title', l.title,
        -- 같은 방에 들어온 신고 수 (이 신고 포함)
        'room_reports', (select count(*) from public.room_reports s where s.room_id = q.room_id)
      ) order by q.created_at desc, q.id desc), '[]'::jsonb)
      from (
        select r.* from public.room_reports r
        where (p_status is null or r.status = p_status) and (p_before is null or (r.created_at, r.id) < (p_before, p_before_id))
        order by r.created_at desc, r.id desc
        limit 30
      ) q
      left join public.layouts l on l.id = q.room_id
    )
  );
end $$;

-- 결과: {"ok": true, "handled_at": ...} 또는 {"ok": false, "error": "denied | not_found | invalid_input"}
create or replace function public.admin_set_report_status(p_id uuid, p_status text, p_admin_passkey text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  stamp timestamptz;
begin
  if not public.check_admin_passkey(p_admin_passkey) then
    return jsonb_build_object('ok', false, 'error', 'denied');
  end if;
  if p_status is null or p_status not in ('접수', '확인 중', '조치 완료', '문제 없음') then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  update public.room_reports r set status = p_status, handled_at = case when p_status <> '접수' then now() end
    where r.id = p_id returning r.handled_at into stamp;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'handled_at', stamp);
end $$;

revoke all on function public.list_room_reports(text, text, timestamptz, uuid), public.admin_set_report_status(uuid, text, text) from public, anon, authenticated;
grant execute on function public.list_room_reports(text, text, timestamptz, uuid), public.admin_set_report_status(uuid, text, text) to anon, authenticated;

commit;

-- API 가 새 함수를 바로 알게 함
notify pgrst, 'reload schema';
