import { isNetworkError, isOnline } from './network';
import { getSupabase } from './supabase';

/** 신고 사유. 글자 그대로 저장함 (supabase/migrations/20261230000000_room_reports.sql 과 같게) */
export const REPORT_REASONS = ['부적절한 방 제목/내용', '스팸·광고성 링크', '저작권/권리 침해', '기타'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const MAX_DETAIL = 300;

export type ReportProblem = 'offline' | 'not_found' | 'too_many' | 'failed';

/** 앱을 켜 둔 동안 이미 신고한 방 */
const KEY = 'roomgrid:reported';
/** 저장이 막힌 브라우저에서는 새로고침할 때까지만 기억 */
let reported: string[] = [];
try {
  const saved: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  if (Array.isArray(saved)) reported = saved.filter((v): v is string => typeof v === 'string');
} catch {
  /* 처음부터 셈 */
}
export const alreadyReported = (roomId: string) => reported.includes(roomId);

function remember(roomId: string) {
  reported = [...reported, roomId];
  try {
    sessionStorage.setItem(KEY, JSON.stringify(reported));
  } catch {
    /* 위의 reported 로 충분 */
  }
}

/** 공유된 방을 신고. 접수되면 null, 아니면 이유 */
export async function reportRoom(roomId: string, reason: ReportReason, detail: string): Promise<ReportProblem | null> {
  if (!isOnline()) return 'offline';
  try {
    const { error } = await (await getSupabase()).rpc('report_room', { p_room_id: roomId, p_reason: reason, p_detail: detail.trim() || null });
    if (error) {
      const known = /report_(not_found|too_many)/.exec(error.message)?.[1];
      if (known) return known as ReportProblem;
      throw error;
    }
    remember(roomId);
    return null;
  } catch (e) {
    console.warn(e);
    return isNetworkError(e) ? 'offline' : 'failed';
  }
}
