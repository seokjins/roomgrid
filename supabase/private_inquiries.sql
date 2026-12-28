-- RoomGrid: 문의를 모두 비공개로 (쓴 사람과 운영자만 봄). 여러 번 실행해도 결과가 같다.
-- inquiry_board.sql 다음에 실행한다. 그 파일을 다시 실행했다면 이 파일도 다시 실행할 것.
-- 화면은 이 파일을 실행하기 전에도 동작하지만, 실행해야 서버에서도 남의 문의 목록과 공개글을 막는다.

begin;

update public.inquiries set is_secret = true where not is_secret;

-- 목록: 관리자는 전부, 회원은 자기 문의만. 게스트는 기기에 남긴 목록에서 비밀번호로 엶 (get_inquiry_detail)
create or replace function public.list_inquiries(
  p_category text default null,
  p_admin_passkey text default null,
  -- [더 보기]: 이 시각보다 오래된 글부터
  p_before timestamptz default null
) returns table (
  id uuid, category text, author_name text, title text, content text, is_secret boolean, is_mine boolean,
  admin_reply text, replied_at timestamptz, created_at timestamptz, as_admin boolean
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  boss boolean := public.check_admin_passkey(p_admin_passkey);
  me uuid := auth.uid();
begin
  delete from public.inquiry_attempts a where a.at < now() - interval '1 day';
  return query
    select i.id, i.category, i.author_name,
      i.title, i.content,
      i.is_secret,
      coalesce(i.user_id = me, false),
      i.admin_reply, i.replied_at, i.created_at, boss
    from public.inquiries i
    where (boss or i.user_id = me) and (p_category is null or i.category = p_category) and (p_before is null or i.created_at < p_before)
    order by i.created_at desc
    limit 30;
end $$;

create or replace function public.create_inquiry(
  p_category text,
  p_author_name text,
  p_title text,
  p_content text,
  -- 예전 앱이 보내는 값. 이제 모든 문의가 비공개라 false 여도 비공개로 저장함
  p_is_secret boolean default true,
  p_post_password text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ip text := public.inquiry_client_ip();
  -- 이름과 제목은 한 줄로
  who text := coalesce(nullif(btrim(regexp_replace(p_author_name, '\s+', ' ', 'g')), ''), '익명');
  head text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  body text := btrim(coalesce(p_content, ''), E' \t\r\n');
  hash text;
  new_id uuid;
begin
  if p_category is null or p_category not in ('버그 신고', '가구·기능 요청', '제휴·협업', '기타')
    or char_length(who) > 20 or char_length(head) not between 1 and 100 or char_length(body) not between 5 and 1000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  -- 공개글로 보낸 예전 앱의 문의는 비밀번호 없이 받아 운영자만 봄
  if me is null and coalesce(p_is_secret, true) then
    -- bcrypt 는 72바이트까지만 봄
    if char_length(coalesce(p_post_password, '')) < 4 or octet_length(p_post_password) > 72 then
      raise exception 'password_required' using errcode = '22023';
    end if;
    hash := extensions.crypt(p_post_password, extensions.gen_salt('bf', 10));
  end if;
  if public.inquiry_attempt_count('write', ip, interval '10 minutes') >= 5 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  insert into public.inquiries (category, author_name, title, content, is_secret, post_password_hash, user_id)
    values (p_category, who, head, body, true, hash, me)
    returning id into new_id;
  perform public.log_inquiry_attempt('write', ip);
  return new_id;
end $$;

commit;
