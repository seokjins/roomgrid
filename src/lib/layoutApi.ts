import type { LayoutSnapshot } from '../types/layout';
import { isSnapshot } from './snapshot';
import { supabase } from './supabase';

/** 공유 링크가 가리키는 방 (Supabase layouts 한 줄) */
export interface LayoutRecord {
  id: string;
  title: string;
  room_data: LayoutSnapshot;
}

/** 이보다 오래 답이 없으면 연결 문제로 봄 (ms) */
const UPLOAD_TIMEOUT = 15_000;

function client() {
  if (!supabase) throw new Error('Supabase 환경변수가 없습니다 (.env.local 확인)');
  return supabase;
}

/** 현재 배치를 새 행으로 올리고 id 를 받음 (이미 보낸 공유 링크의 내용은 바뀌지 않도록 항상 insert) */
export async function uploadLayout(title: string, snapshot: LayoutSnapshot): Promise<string> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), UPLOAD_TIMEOUT);
  try {
    const { data, error } = await client().from('layouts').insert({ title, room_data: snapshot }).select('id').abortSignal(abort.signal).single();
    if (error) throw new Error(abort.signal.aborted ? 'network timeout' : error.message);
    return data.id as string;
  } finally {
    clearTimeout(timer);
  }
}

/** 다시 시도해도 열 수 없는 경우 (지워졌거나 잘못된 배치). 연결 문제와 구분 */
export class LayoutUnavailable extends Error {}

export async function loadLayout(id: string, signal?: AbortSignal): Promise<LayoutRecord> {
  const query = client().from('layouts').select('id, title, room_data').eq('id', id);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  if (error) throw new Error(`불러오기 실패: ${error.message}`);
  if (!data) throw new LayoutUnavailable('공유된 방을 찾을 수 없습니다');
  if (!isSnapshot(data.room_data)) throw new LayoutUnavailable('공유된 방을 열 수 없습니다');
  return data as LayoutRecord;
}

/** 여러 방을 한 번에 (예전 클라우드 저장본을 저장함으로 옮길 때). 열 수 없는 것은 뺌 */
export async function loadLayouts(ids: string[]): Promise<(LayoutRecord & { option_name: string; created_at: string })[]> {
  const { data, error } = await client().from('layouts').select('id, title, option_name, room_data, created_at').in('id', ids);
  if (error) throw new Error(error.message);
  return data.filter((row) => isSnapshot(row.room_data));
}
