import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** 환경변수가 없으면 앱은 로컬 모드로 동작하고 클라우드 버튼만 비활성화된다. */
export const isSupabaseConfigured = Boolean(url && key);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, key!, {
      // 로그인 없이 익명으로만 사용하므로 세션 저장/갱신은 끔
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;
