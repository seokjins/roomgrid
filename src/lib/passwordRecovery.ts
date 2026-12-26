import type { SupabaseClient } from '@supabase/supabase-js';
import { dropMailToken, isTokenDead, takeMailToken } from './mailToken';
import { isNetworkError, NETWORK_MESSAGE } from './network';
import { MIN_PASSWORD } from './password';
import { storedLogin } from './session';
import { AUTH_KEY, createRecoveryClient, isSupabaseConfigured, RECOVERY_KEY } from './supabase';

/** token: 아직 쓰지 않은 메일 링크의 토큰. 비밀번호를 바꿀 때 쓰며, 그 전에는 누구의 것인지(email) 모름 */
export interface ReadyRecovery {
  state: 'ready';
  email: string;
  client: SupabaseClient;
  token?: string;
}
/** 재설정 메일의 링크로 들어온 결과. offline: 링크는 멀쩡할 수 있지만 서버에 확인하지 못함 */
export type Recovery = ReadyRecovery | { state: 'expired' } | { state: 'offline' };

/** 서버가 이 시간 안에 답하지 않으면 연결 문제로 봄 (ms) */
const WAIT_MS = 15_000;

const TOKEN_KEY = 'roomgrid:recovery-token';

const forget = () => {
  dropMailToken(TOKEN_KEY);
  try {
    sessionStorage.removeItem(RECOVERY_KEY);
  } catch {
    /* 저장소를 쓸 수 없으면 남은 것도 없음 */
  }
};

/** 주소에 붙어 온 토큰·오류를 지움. 방문 기록에 남지 않게 */
const cleanUrl = () => window.history.replaceState(null, '', window.location.pathname);

async function open(): Promise<Recovery> {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  // type=recovery 는 라이브러리가 PASSWORD_RECOVERY 를 알리는 것과 같은 조건. 이벤트는 구독하기 전에 지나갈 수 있어 주소로 판단함
  const fromMail = hash.has('access_token') && hash.get('type') === 'recovery';
  const failed = [hash, new URLSearchParams(window.location.search)].some((p) => p.has('error') || p.has('error_code'));
  if (failed || !isSupabaseConfigured) {
    forget();
    cleanUrl();
    return { state: 'expired' };
  }
  const linked = new URLSearchParams(window.location.search).has('token_hash');
  // 새 링크로 들어왔으면 이 탭에 남은 이전 링크의 것은 버림. 링크 없이 왔으면 새로고침한 경우에만 이어짐
  if (fromMail || linked) forget();
  const token = takeMailToken('recovery', TOKEN_KEY);
  try {
    if (token) return { state: 'ready', email: '', client: await createRecoveryClient(false), token };
    const client = await createRecoveryClient(fromMail);
    const { error: failure } = await client.auth.initialize();
    if (failure) throw failure;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    cleanUrl();
    if (!data.session) {
      forget();
      return { state: 'expired' };
    }
    return { state: 'ready', email: data.session.user.email ?? '', client };
  } catch (e) {
    console.error(e);
    // 토큰은 주소에 그대로 두어 새로고침으로 다시 해 볼 수 있음
    if (isNetworkError(e)) return { state: 'offline' };
    forget();
    cleanUrl();
    return { state: 'expired' };
  }
}

let opened: Promise<Recovery> | null = null;

/** 링크의 토큰은 한 번만 읽어야 하므로 몇 번을 불러도 같은 결과를 줌 */
export const openRecovery = () =>
  (opened ??= Promise.race([open(), new Promise<Recovery>((resolve) => window.setTimeout(() => resolve({ state: 'offline' }), WAIT_MS))]));

const MESSAGES: Record<string, string> = {
  same_password: '지금 쓰는 비밀번호와 같아요. 다른 비밀번호로 정해 주세요',
  weak_password: `비밀번호가 너무 쉬워요. ${MIN_PASSWORD}자 이상으로 더 어렵게 정해 주세요`,
  over_request_rate_limit: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요',
};

const FAILED = '비밀번호를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요';

/** 새 비밀번호를 저장. 되면 null, 링크가 만료됐으면 'expired', 나머지는 보여 줄 이유와 이어서 쓸 상태 */
export async function changePassword(recovery: ReadyRecovery, password: string): Promise<null | 'expired' | { message: string; recovery: ReadyRecovery }> {
  const { client, token } = recovery;
  if (token) {
    const { data, error } = await client.auth.verifyOtp({ token_hash: token, type: 'recovery' });
    if (error) {
      if (isNetworkError(error)) return { message: NETWORK_MESSAGE, recovery };
      if (isTokenDead(error)) {
        forget();
        return 'expired';
      }
      console.error(error);
      return { message: MESSAGES[error.code ?? ''] ?? FAILED, recovery };
    }
    // 토큰은 한 번만 쓸 수 있음. 비밀번호가 거부되면 여기서 받은 로그인으로 이어서 함
    dropMailToken(TOKEN_KEY);
    recovery = { state: 'ready', email: data.user?.email ?? '', client };
  }
  const { data, error } = await client.auth.updateUser({ password });
  if (error) {
    if (isNetworkError(error)) return { message: NETWORK_MESSAGE, recovery };
    if (error.code && MESSAGES[error.code]) return { message: MESSAGES[error.code], recovery };
    if (error.name === 'AuthSessionMissingError' || error.status === 401 || error.status === 403) {
      forget();
      return 'expired';
    }
    console.error(error);
    return { message: FAILED, recovery };
  }
  // 재설정용 로그인은 여기서 끝냄. 지우지 못해도 이 탭의 기록은 지움
  await client.auth.signOut({ scope: 'local' }).catch(console.warn);
  forget();
  try {
    // 비밀번호를 바꾸면 이 계정의 예전 로그인은 서버에서 풀리므로, 이 브라우저에 남은 것도 지워 로그인 화면부터 시작. 저장한 방은 그대로 둠
    if (storedLogin()?.member.id === data.user.id) localStorage.removeItem(AUTH_KEY);
    sessionStorage.removeItem('roomgrid:guest');
  } catch {
    /* 저장소를 쓸 수 없으면 남은 것도 없음 */
  }
  return null;
}
