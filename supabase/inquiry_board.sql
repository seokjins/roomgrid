-- RoomGrid: 문의게시판 (공개글·비밀글)과 관리자 답변. inquiries.sql 다음에 실행하고, 이어서 private_inquiries.sql 을 실행. 여러 번 실행해도 결과가 같다.
--
-- 앱은 inquiries 표를 직접 읽거나 고칠 수 없고 아래 함수로만 다룬다.
--   list_inquiries        목록. 비밀글은 관리자가 아니면 제목·본문·답변을 가림
--   create_inquiry        글쓰기. 게스트의 비밀글은 비밀번호 4자리 이상 (해시로만 보관)
--   get_inquiry_detail    한 글 읽기. 비밀글은 관리자, 로그인한 작성자, 비밀번호가 맞는 사람만
--   verify_admin_passkey  관리자 패스키가 맞는지
--   admin_reply_inquiry   답변 등록·수정 (관리자)
--   admin_delete_inquiry  글 삭제 (관리자)
--
-- 관리자 패스키는 이 파일에 적지 않는다 (공개 저장소). 정하거나 바꿀 때는 Supabase SQL Editor 에서:
--   insert into public.admin_config (key, passkey_hash) values ('admin_passkey', extensions.crypt('새 패스키', extensions.gen_salt('bf', 10))) on conflict (key) do update set passkey_hash = excluded.passkey_hash, updated_at = now();

begin;

create extension if not exists pgcrypto with schema extensions;

-- 1. 관리자 패스키 (bcrypt 해시만). 정책이 하나도 없으므로 앱에서는 아무도 읽거나 고치지 못함
create table if not exists public.admin_config (
  key          text        primary key,
  passkey_hash text        not null,
  updated_at   timestamptz not null default now()
);
alter table public.admin_config enable row level security;
revoke all on table public.admin_config from public, anon, authenticated;

-- 2. 비밀번호 대입과 도배를 막는 기록 (틀린 시도, 글쓴 횟수). 하루가 지나면 지움
create table if not exists public.inquiry_attempts (
  id   bigint      generated always as identity primary key,
  kind text        not null check (kind in ('admin', 'guest', 'post', 'write')),
  -- admin·guest·write 는 접속 IP, post 는 글 id
  who  text        not null,
  at   timestamptz not null default now()
);
create index if not exists inquiry_attempts_who_idx on public.inquiry_attempts (kind, who, at);
create index if not exists inquiry_attempts_at_idx on public.inquiry_attempts (at);
alter table public.inquiry_attempts enable row level security;
revoke all on table public.inquiry_attempts from public, anon, authenticated;

-- 3. inquiries 넓히기
drop policy if exists "anyone can send an inquiry" on public.inquiries;
revoke all on table public.inquiries from public, anon, authenticated;
revoke all (category, reply_email) on table public.inquiries from public, anon, authenticated;

alter table public.inquiries add column if not exists author_name        text        not null default '익명';
alter table public.inquiries add column if not exists title              text;
alter table public.inquiries add column if not exists is_secret          boolean     not null default false;
alter table public.inquiries add column if not exists post_password_hash text;
alter table public.inquiries add column if not exists admin_reply        text;
alter table public.inquiries add column if not exists replied_at         timestamptz;
alter table public.inquiries drop constraint if exists inquiries_category_check;

do $$
begin
  -- 게시판이 되기 전의 문의(message 칸)는 운영자만 본다고 안내하고 받은 글이므로 모두 비밀글로. 한 번만 실행됨
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'inquiries' and column_name = 'message') then
    alter table public.inquiries rename column message to content;
    execute $q$
      update public.inquiries set
        is_secret = true,
        title = left(btrim(regexp_replace(content, '\s+', ' ', 'g')), 40),
        category = case category when '제휴·협업 문의' then '제휴·협업' when '기타 문의' then '기타' else category end
    $q$;
  end if;
end $$;

alter table public.inquiries alter column title set not null;
alter table public.inquiries drop constraint if exists inquiries_board_check;
alter table public.inquiries add constraint inquiries_board_check check (
  category in ('버그 신고', '가구·기능 요청', '제휴·협업', '기타')
  and char_length(author_name) between 1 and 20
  and char_length(title) between 1 and 100
  and (admin_reply is null or char_length(admin_reply) between 1 and 2000)
  and (post_password_hash is null or is_secret)
);

-- 4. 안에서만 쓰는 함수 (앱에서는 부를 수 없음)
create or replace function public.inquiry_client_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(h ->> 'cf-connecting-ip', btrim(split_part(h ->> 'x-forwarded-for', ',', 1)), 'unknown')
  from (select nullif(current_setting('request.headers', true), '')::json as h) q
$$;

create or replace function public.inquiry_attempt_count(p_kind text, p_who text, p_within interval) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.inquiry_attempts a where a.kind = p_kind and a.who = p_who and a.at > now() - p_within
$$;

create or replace function public.log_inquiry_attempt(p_kind text, p_who text) returns void
language sql security definer set search_path = '' as $$
  delete from public.inquiry_attempts where at < now() - interval '1 day';
  insert into public.inquiry_attempts (kind, who) values (p_kind, p_who);
$$;

-- 패스키 확인. 한 곳(IP)에서 15분에 10번 틀리면 맞는 패스키도 받지 않음.
-- 틀린 기록이 되돌려지지 않도록, 이 함수를 쓰는 쪽은 틀렸을 때 예외를 내지 않고 결과로 알려야 함
create or replace function public.check_admin_passkey(p_passkey text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ip text := public.inquiry_client_ip();
begin
  if coalesce(p_passkey, '') = '' or public.inquiry_attempt_count('admin', ip, interval '15 minutes') >= 10 then
    return false;
  end if;
  if exists (
    select 1 from public.admin_config c
    where c.key = 'admin_passkey' and c.passkey_hash = extensions.crypt(p_passkey, c.passkey_hash)
  ) then
    return true;
  end if;
  perform public.log_inquiry_attempt('admin', ip);
  return false;
end $$;

-- 5. 앱이 부르는 함수
drop function if exists public.list_inquiries(text, text, timestamptz);
create function public.list_inquiries(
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
      case when boss or not i.is_secret or i.user_id = me then i.title else '비밀글입니다' end,
      case when boss or not i.is_secret then i.content end,
      i.is_secret,
      coalesce(i.user_id = me, false),
      case when boss or not i.is_secret then i.admin_reply end,
      i.replied_at, i.created_at, boss
    from public.inquiries i
    where (p_category is null or i.category = p_category) and (p_before is null or i.created_at < p_before)
    order by i.created_at desc
    limit 30;
end $$;

create or replace function public.create_inquiry(
  p_category text,
  p_author_name text,
  p_title text,
  p_content text,
  p_is_secret boolean default false,
  p_post_password text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ip text := public.inquiry_client_ip();
  secret boolean := coalesce(p_is_secret, false);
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
  if secret and me is null then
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
    values (p_category, who, head, body, secret, hash, me)
    returning id into new_id;
  perform public.log_inquiry_attempt('write', ip);
  return new_id;
end $$;

-- 결과: {"ok": true, "post": {...}} 또는 {"ok": false, "error": "not_found | password_required | wrong_password | locked | private"}
create or replace function public.get_inquiry_detail(
  p_id uuid,
  p_post_password text default null,
  p_admin_passkey text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  boss boolean := public.check_admin_passkey(p_admin_passkey);
  me uuid := auth.uid();
  ip text := public.inquiry_client_ip();
  i public.inquiries;
begin
  select * into i from public.inquiries q where q.id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if i.is_secret and not boss and not coalesce(i.user_id = me, false) then
    if i.post_password_hash is null then
      return jsonb_build_object('ok', false, 'error', 'private');
    end if;
    if coalesce(p_post_password, '') = '' then
      return jsonb_build_object('ok', false, 'error', 'password_required');
    end if;
    -- 네 자리 비밀번호를 차례로 넣어 보지 못하게: 한 곳에서 15분에 10번, 한 글에 한 시간 20번
    if public.inquiry_attempt_count('guest', ip, interval '15 minutes') >= 10
      or public.inquiry_attempt_count('post', p_id::text, interval '1 hour') >= 20 then
      return jsonb_build_object('ok', false, 'error', 'locked');
    end if;
    if i.post_password_hash <> extensions.crypt(p_post_password, i.post_password_hash) then
      perform public.log_inquiry_attempt('guest', ip);
      perform public.log_inquiry_attempt('post', p_id::text);
      return jsonb_build_object('ok', false, 'error', 'wrong_password');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'post', jsonb_build_object(
    'id', i.id, 'category', i.category, 'author_name', i.author_name, 'title', i.title, 'content', i.content,
    'is_secret', i.is_secret, 'is_mine', coalesce(i.user_id = me, false),
    'admin_reply', i.admin_reply, 'replied_at', i.replied_at, 'created_at', i.created_at, 'as_admin', boss,
    -- 게시판이 되기 전에 받은 문의의 답변받을 이메일. 관리자에게만
    'reply_email', case when boss then i.reply_email end
  ));
end $$;

create or replace function public.verify_admin_passkey(p_passkey text) returns boolean
language sql security definer set search_path = '' as $$
  select public.check_admin_passkey(p_passkey)
$$;

-- 결과: {"ok": true, "replied_at": ...} 또는 {"ok": false, "error": "denied | not_found | invalid_input"}
create or replace function public.admin_reply_inquiry(p_id uuid, p_reply text, p_admin_passkey text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  body text := btrim(coalesce(p_reply, ''), E' \t\r\n');
  stamp timestamptz;
begin
  if not public.check_admin_passkey(p_admin_passkey) then
    return jsonb_build_object('ok', false, 'error', 'denied');
  end if;
  if char_length(body) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input');
  end if;
  update public.inquiries i set admin_reply = body, replied_at = now() where i.id = p_id returning i.replied_at into stamp;
  if stamp is null then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'replied_at', stamp);
end $$;

create or replace function public.admin_delete_inquiry(p_id uuid, p_admin_passkey text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.check_admin_passkey(p_admin_passkey) then
    return jsonb_build_object('ok', false, 'error', 'denied');
  end if;
  delete from public.inquiries i where i.id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 6. 실행 권한: 새 함수에 기본으로 붙는 권한을 모두 회수하고 앱이 부르는 여섯 개만
revoke all on function
  public.inquiry_client_ip(), public.inquiry_attempt_count(text, text, interval), public.log_inquiry_attempt(text, text), public.check_admin_passkey(text),
  public.list_inquiries(text, text, timestamptz), public.create_inquiry(text, text, text, text, boolean, text), public.get_inquiry_detail(uuid, text, text),
  public.verify_admin_passkey(text), public.admin_reply_inquiry(uuid, text, text), public.admin_delete_inquiry(uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.list_inquiries(text, text, timestamptz), public.create_inquiry(text, text, text, text, boolean, text), public.get_inquiry_detail(uuid, text, text),
  public.verify_admin_passkey(text), public.admin_reply_inquiry(uuid, text, text), public.admin_delete_inquiry(uuid, text)
  to anon, authenticated;

commit;
