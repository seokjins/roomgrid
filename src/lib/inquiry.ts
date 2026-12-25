import { isNetworkError, isOnline } from './network';
import { getSupabase } from './supabase';

/** 문의 유형. 글자 그대로 저장함 (supabase/inquiry_board.sql 과 같게) */
export const CATEGORIES = ['버그 신고', '가구·기능 요청', '제휴·협업', '기타'] as const;
export type Category = (typeof CATEGORIES)[number];

export const MAX_NAME = 20;
export const MAX_TITLE = 100;
export const MIN_CONTENT = 5;
export const MAX_CONTENT = 1000;
export const MIN_PASSWORD = 4;
export const MAX_REPLY = 2000;
/** 한 번에 받는 글 수 */
export const PAGE = 30;

/** 목록의 글. 볼 수 없는 비밀글은 서버가 제목을 가리고 content·admin_reply 를 비워서 보냄 */
export interface InquiryRow {
  id: string;
  category: Category;
  author_name: string;
  title: string;
  content: string | null;
  is_secret: boolean;
  is_mine: boolean;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
  as_admin: boolean;
}

export interface InquiryPost extends InquiryRow {
  content: string;
  /** 게시판이 되기 전에 받은 문의의 답변받을 이메일 (관리자에게만 옴) */
  reply_email: string | null;
}

export type Problem = 'offline' | 'failed' | 'not_found' | 'password_required' | 'wrong_password' | 'locked' | 'private' | 'denied' | 'invalid_input' | 'too_many' | 'full';
export type Result<T> = { ok: true; data: T } | { ok: false; error: Problem };

/** 게시판은 표를 직접 읽지 못하고 서버 함수로만 다룸 */
async function call<T>(name: string, args: Record<string, unknown>): Promise<Result<T>> {
  if (!isOnline()) return { ok: false, error: 'offline' };
  try {
    const db = await getSupabase();
    const { data, error } = await db.rpc(name, args);
    if (!error) return { ok: true, data: data as T };
    const known = /password_required|invalid_input|too_many/.exec(error.message)?.[0] as Problem | undefined;
    if (known) return { ok: false, error: known };
    if (/inquiry limit reached/.test(error.message)) return { ok: false, error: 'full' };
    throw error;
  } catch (e) {
    console.warn(e);
    return { ok: false, error: isNetworkError(e) ? 'offline' : 'failed' };
  }
}

/** 틀린 비밀번호처럼 결과 안에 담겨 오는 거절을 풀어 줌 */
async function callChecked<T>(name: string, args: Record<string, unknown>): Promise<Result<T>> {
  const r = await call<{ ok: boolean; error?: Problem } & T>(name, args);
  if (!r.ok || r.data.ok) return r;
  return { ok: false, error: r.data.error ?? 'failed' };
}

export const listInquiries = (category: Category | null, passkey: string | null, before: string | null = null) =>
  call<InquiryRow[]>('list_inquiries', { p_category: category, p_admin_passkey: passkey, p_before: before });

export interface NewInquiry {
  category: Category;
  name: string;
  title: string;
  content: string;
  secret: boolean;
  password: string | null;
}
export const createInquiry = (q: NewInquiry) =>
  call<string>('create_inquiry', { p_category: q.category, p_author_name: q.name, p_title: q.title, p_content: q.content, p_is_secret: q.secret, p_post_password: q.password });

export const readInquiry = (id: string, password: string | null, passkey: string | null) =>
  callChecked<{ post: InquiryPost }>('get_inquiry_detail', { p_id: id, p_post_password: password, p_admin_passkey: passkey });

export const verifyPasskey = (passkey: string) => call<boolean>('verify_admin_passkey', { p_passkey: passkey });

export const replyInquiry = (id: string, reply: string, passkey: string) =>
  callChecked<{ replied_at: string }>('admin_reply_inquiry', { p_id: id, p_reply: reply, p_admin_passkey: passkey });

export const deleteInquiry = (id: string, passkey: string) => callChecked<unknown>('admin_delete_inquiry', { p_id: id, p_admin_passkey: passkey });

/** 관리자 패스키는 이 탭에만 두고, 탭을 닫거나 로그아웃하면 사라짐 */
const ADMIN_KEY = 'roomgrid:admin';
export function storedPasskey(): string | null {
  try {
    return sessionStorage.getItem(ADMIN_KEY);
  } catch {
    return null;
  }
}
export function storePasskey(passkey: string | null) {
  try {
    if (passkey === null) sessionStorage.removeItem(ADMIN_KEY);
    else sessionStorage.setItem(ADMIN_KEY, passkey);
  } catch {
    // 저장이 막힌 브라우저에서는 창을 닫을 때까지만 관리자
  }
}
