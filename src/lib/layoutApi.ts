import type { LayoutSnapshot } from '../types/layout';
import { isSnapshot, isTooBig } from './snapshot';
import { getSupabase } from './supabase';

/**
 * 공유한 방. 표(layouts)는 직접 읽거나 쓸 수 없고 함수 두 개로만 다룬다 (supabase/schema.sql).
 * id 를 아는 방 하나만 받을 수 있어, 다른 사람이 공유한 방의 목록은 볼 수 없다.
 */

/** 공유 링크가 가리키는 방 */
export interface LayoutRecord {
  id: string;
  title: string;
  option_name: string;
  room_data: LayoutSnapshot;
  created_at: string;
}

/** 이보다 오래 답이 없으면 연결 문제로 봄 (ms) */
const UPLOAD_TIMEOUT = 15_000;

/** 서버가 공유를 받지 않은 까닭 (supabase/share_limits.sql). message 를 그대로 보여 줌 */
export class ShareRefused extends Error {}
const REFUSALS: Record<string, string> = {
  share_too_many: '짧은 시간에 공유를 여러 번 했어요. 나중에 다시 시도해 주세요',
  share_full: '지금은 새 공유 링크를 만들 수 없어요. 문의하기로 알려 주세요',
  share_invalid: '방이 너무 커서 공유할 수 없어요. 가구를 줄여 주세요',
};

/** 현재 배치를 새 행으로 올리고 id 를 받음 (이미 보낸 공유 링크의 내용은 바뀌지 않도록 항상 새로 만듦) */
export async function uploadLayout(title: string, snapshot: LayoutSnapshot): Promise<string> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), UPLOAD_TIMEOUT);
  try {
    const { data, error } = await (await getSupabase())
      .rpc('create_shared_layout', { p_title: title, p_option_name: 'A', p_room_data: snapshot })
      .abortSignal(abort.signal);
    const refusal = error && /share_(?:too_many|full|invalid)/.exec(error.message)?.[0];
    if (refusal) throw new ShareRefused(REFUSALS[refusal]);
    if (error) throw new Error(abort.signal.aborted ? 'network timeout' : error.message);
    if (typeof data !== 'string') throw new Error('공유한 방의 id 를 받지 못함');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** 다시 시도해도 열 수 없는 경우 (지워졌거나 잘못된 배치). 연결 문제와 구분 */
export class LayoutUnavailable extends Error {}
/** 방은 있지만 이 버전이 읽지 못함 (새 버전에만 있는 가구 등) */
export class LayoutUnreadable extends LayoutUnavailable {}

export async function loadLayout(id: string, signal?: AbortSignal): Promise<LayoutRecord> {
  const query = (await getSupabase()).rpc('get_shared_layout', { p_id: id });
  const { data: rows, error } = await (signal ? query.abortSignal(signal) : query);
  if (error) throw new Error(`불러오기 실패: ${error.message}`);
  const data = (rows as LayoutRecord[])[0];
  if (!data) throw new LayoutUnavailable('공유된 방을 찾을 수 없습니다');
  if (!isSnapshot(data.room_data)) throw new LayoutUnreadable('이 버전에서는 열 수 없는 방이에요. 최신 버전으로 업데이트한 뒤 다시 열어 보세요');
  if (isTooBig(data.room_data)) throw new LayoutUnavailable('가구가 너무 많아 열 수 없는 방이에요');
  return data;
}

/** 여러 방을 한 번에 (예전 클라우드 저장본을 저장함으로 옮길 때). 지워진 것은 빼고, 이 버전이 읽지 못한 것은 나중에 다시 받게 id 를 돌려줌 */
export async function loadLayouts(ids: string[]): Promise<{ rows: LayoutRecord[]; unread: string[] }> {
  const unread: string[] = [];
  const rows = await Promise.all(
    ids.map((id) =>
      loadLayout(id).catch((e: unknown) => {
        if (e instanceof LayoutUnreadable) unread.push(id);
        if (e instanceof LayoutUnavailable) return null;
        throw e;
      }),
    ),
  );
  return { rows: rows.filter((row) => row !== null), unread };
}
