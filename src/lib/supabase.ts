import type { SupabaseClient } from '@supabase/supabase-js';
import { timedFetch } from './network';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** 로그인 상태를 기기에 보관하는 이름. 라이브러리를 받기 전에도 로그인했는지 바로 알 수 있게 정해 둠 (lib/session.ts) */
export const AUTH_KEY = 'roomgrid:auth';

/** 환경변수가 없으면 앱은 로컬 모드로 동작하고 클라우드 버튼만 비활성화된다. */
export const isSupabaseConfigured = Boolean(url && key);

let client: Promise<SupabaseClient> | null = null;

/** Supabase 연결. 로그인·공유·상품 조회처럼 실제로 쓸 때 라이브러리를 받음 (첫 화면에는 필요 없음). 받지 못했으면 다음에 다시 받음 */
export function getSupabase(): Promise<SupabaseClient> {
  if (!url || !key) return Promise.reject(new Error('Supabase 환경변수가 없습니다 (.env.local 확인)'));
  client ??= import('@supabase/supabase-js').then(
    ({ createClient }) => createClient(url, key, { global: { fetch: timedFetch }, auth: { storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }),
    (error) => {
      client = null;
      throw error;
    },
  );
  return client;
}

/** 앱의 Google 로그인을 잠시 보관하는 이름 */
export const OAUTH_KEY = 'roomgrid:oauth';

/** 안드로이드 앱의 Google 로그인에만 쓰는 연결. 돌아오는 주소에 토큰이 남지 않는 PKCE 방식이고, 웹과 이메일 로그인은 위의 연결을 그대로 씀 */
export async function createOAuthClient(): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url!, key!, { global: { fetch: timedFetch }, auth: { storageKey: OAUTH_KEY, flowType: 'pkce', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** 재설정 링크의 로그인을 이 탭에만 잠시 보관하는 이름 */
export const RECOVERY_KEY = 'roomgrid:recovery';

/** 새 비밀번호 화면에만 쓰는 연결. 앱의 로그인(AUTH_KEY)과 섞이지 않게 이 탭에만 보관함. fromUrl: 주소의 토큰을 읽음 */
export async function createRecoveryClient(fromUrl: boolean): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url!, key!, { global: { fetch: timedFetch }, auth: { storageKey: RECOVERY_KEY, storage: window.sessionStorage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: fromUrl } });
}

/** 가입 인증(/confirm-email)에만 쓰는 연결. 로그인은 앱이 이어받으므로 아무것도 보관하지 않음 */
export async function createConfirmClient(): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url!, key!, { global: { fetch: timedFetch }, auth: { storageKey: 'roomgrid:confirm', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** 대시보드에서 Google 로그인을 켜 두었는지. 꺼져 있는데 이동하면 오류 글자만 있는 화면에 갇히므로 먼저 확인 */
export async function isGoogleEnabled(): Promise<boolean> {
  const res = await timedFetch(`${url}/auth/v1/settings`, { headers: { apikey: key! } });
  if (!res.ok) throw new Error(`auth settings ${res.status}`);
  const settings = (await res.json()) as { external?: { google?: boolean } };
  return settings.external?.google === true;
}
