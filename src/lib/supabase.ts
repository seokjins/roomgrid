import type { SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** 환경변수가 없으면 앱은 로컬 모드로 동작하고 클라우드 버튼만 비활성화된다. */
export const isSupabaseConfigured = Boolean(url && key);

let client: Promise<SupabaseClient> | null = null;

/** Supabase 연결. 공유·상품 조회처럼 실제로 쓸 때 라이브러리를 받음 (첫 화면에는 필요 없음). 받지 못했으면 다음에 다시 받음 */
export function getSupabase(): Promise<SupabaseClient> {
  if (!url || !key) return Promise.reject(new Error('Supabase 환경변수가 없습니다 (.env.local 확인)'));
  client ??= import('@supabase/supabase-js').then(
    ({ createClient }) =>
      createClient(url, key, {
        // 로그인 없이 익명으로만 사용하므로 세션 저장/갱신은 끔
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    (error) => {
      client = null;
      throw error;
    },
  );
  return client;
}
