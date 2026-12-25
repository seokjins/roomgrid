import { getSupabase } from './supabase';

/** 문의 유형. 대시보드에서 바로 읽히도록 글자 그대로 저장함 (supabase/inquiries.sql 과 같게) */
export const CATEGORIES = ['버그 신고', '가구·기능 요청', '제휴·협업 문의', '기타 문의'] as const;
export type Category = (typeof CATEGORIES)[number];

export const MIN_MESSAGE = 5;
export const MAX_MESSAGE = 1000;

export type SendResult = 'sent' | 'offline' | 'full' | 'failed';

/** 문의를 보냄. 보낸 사람(회원)과 브라우저 종류, 시각은 서버가 적음 */
export async function sendInquiry(category: Category, email: string, message: string): Promise<SendResult> {
  if (!navigator.onLine) return 'offline';
  try {
    const db = await getSupabase();
    const { error } = await db.from('inquiries').insert({ category, reply_email: email || null, message });
    if (!error) return 'sent';
    if (error.code === 'P0001') return 'full';
    throw error;
  } catch (e) {
    console.warn(e);
    return !navigator.onLine || /fetch|network|load failed/i.test(String((e as Error | null)?.message)) ? 'offline' : 'failed';
  }
}
