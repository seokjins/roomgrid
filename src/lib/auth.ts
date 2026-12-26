import { Capacitor } from '@capacitor/core';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { useAuthStore, type Member } from '../store/authStore';
import { useBootStore } from '../store/bootStore';
import { useCloudStore } from '../store/cloudStore';
import { consentRecord, needsConsent } from './consent';
import { adoptGuestRooms, forgetKept, forgetRooms, setRoomsOwner, syncRooms } from './myRooms';
import { isNetworkError, NETWORK_MESSAGE } from './network';
import { MIN_PASSWORD } from './password';
import { storedLogin } from './session';
import { appUrl, urlLayoutId } from './snapshot';
import { getSupabase, isGoogleEnabled, isSupabaseConfigured } from './supabase';

/** 게스트로 시작했다는 기록. 같은 세션(탭)에서는 시작 화면을 다시 띄우지 않음 */
const GUEST_KEY = 'roomgrid:guest';

const toast = (kind: 'success' | 'error' | 'info', text: string, ms?: number) => useCloudStore.getState().showToast(kind, text, ms);

export { MIN_PASSWORD };

/** 로그인을 마치고 돌아올 앱 주소. Supabase 의 Redirect URLs 에 있어야 함 */
const returnUrl = () => `${appUrl()}/`;

const MESSAGES: Record<string, string> = {
  invalid_credentials: '이메일 또는 비밀번호가 맞지 않아요',
  email_not_confirmed: '아직 이메일 인증을 하지 않았어요. 받은 편지함의 인증 링크를 먼저 눌러 주세요',
  user_already_exists: '이미 가입된 이메일이에요. 로그인해 주세요',
  email_exists: '이미 가입된 이메일이에요. 로그인해 주세요',
  weak_password: `비밀번호가 너무 쉬워요. ${MIN_PASSWORD}자 이상으로 더 어렵게 정해 주세요`,
  email_address_invalid: '사용할 수 없는 이메일 주소예요. 주소를 다시 확인해 주세요',
  validation_failed: '이메일 주소 형식을 확인해 주세요',
  email_address_not_authorized: '지금은 이 주소로 인증 메일을 보낼 수 없어요. Google 로그인이나 게스트로 이용해 주세요',
  over_email_send_rate_limit: '인증 메일을 너무 많이 요청했어요. 잠시 후 다시 시도해 주세요',
  over_request_rate_limit: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요',
  signup_disabled: '지금은 회원가입을 받지 않고 있어요',
  email_provider_disabled: '지금은 이메일 로그인을 쓸 수 없어요',
  provider_disabled: 'Google 로그인은 아직 준비 중이에요. 이메일이나 게스트로 시작해 주세요',
  user_banned: '이용이 제한된 계정이에요. 개발자에게 문의해 주세요',
  otp_expired: '인증 링크가 만료되었거나 이미 사용되었어요. 로그인해 보고, 안 되면 다시 가입해 새 링크를 받아 주세요',
  access_denied: 'Google 로그인을 취소했어요',
};

/** 서버와 브라우저의 오류를 화면에 보일 한국어로 */
export function authMessage(error: unknown): string {
  const e = (error ?? {}) as { code?: string; message?: string; status?: number };
  if (e.code && MESSAGES[e.code]) return MESSAGES[e.code];
  if (isNetworkError(error)) return NETWORK_MESSAGE;
  if (e.status === 429) return MESSAGES.over_request_rate_limit;
  return '잠시 문제가 생겼어요. 조금 뒤 다시 시도해 주세요';
}

/** 로그인한 사람이 바뀜: 저장함을 그 사람의 것으로 바꾸고 맞춤 */
function setMember(next: Member | null) {
  const { member } = useAuthStore.getState();
  if (member?.id === next?.id) {
    if (member?.email !== next?.email) useAuthStore.setState({ member: next });
    return;
  }
  setRoomsOwner(next?.id ?? null);
  useAuthStore.setState(next ? { member: next, gate: 'closed', returning: false, problem: null } : { member: null });
  if (!next) return;
  const moved = adoptGuestRooms();
  toast('success', moved ? `로그인했습니다. 이 기기에 있던 방 ${moved}개를 계정으로 옮겼어요` : '로그인했습니다', moved ? 4000 : 1800);
  void syncRooms();
}

/** 로그인 상태를 앱에 반영. 필수 약관에 동의하지 않은 첫 가입자는 회원으로 만들지 않고 동의 화면에 둠 (이 기기의 방은 게스트의 것으로 그대로) */
function follow(user: User | null) {
  const { member, pending } = useAuthStore.getState();
  const next = user && { id: user.id, email: user.email ?? '' };
  // 방금 동의한 사람에게 동의 전의 정보가 뒤늦게 와도 되돌리지 않음
  if (user && needsConsent(user) && member?.id !== user.id) {
    setRoomsOwner(null);
    useAuthStore.setState({ member: null, pending: next, gate: 'entry', returning: false, problem: null });
    return;
  }
  if (pending) useAuthStore.setState({ pending: null });
  setMember(next);
}

let connected: Promise<void> | null = null;

/** 로그인 상태가 바뀌는 것을 따라감 (다른 탭에서 로그아웃하거나 로그인이 만료된 경우 포함) */
function connect(): Promise<void> {
  connected ??= getSupabase().then(
    (db) => {
      db.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
        // 이 안에서 Supabase 를 바로 부르면 서로 기다리다 멈추므로 한 박자 뒤에
        window.setTimeout(() => {
          if (session) follow(session.user);
          // 인터넷이 없어 로그인을 갱신하지 못한 것은 로그아웃이 아님
          else if (event === 'SIGNED_OUT') follow(null);
        });
      });
    },
    (error) => {
      connected = null;
      throw error;
    },
  );
  return connected;
}

/** 주소에 남은 로그인 정보를 지움 (?id= 등 나머지는 그대로) */
function cleanUrl() {
  const url = new URL(window.location.href);
  url.hash = '';
  for (const k of ['error', 'error_code', 'error_description']) url.searchParams.delete(k);
  window.history.replaceState(null, '', url);
}

const LOGIN_FAILED = '로그인을 마치지 못했어요. 다시 시도해 주세요';

/** 안드로이드 앱: 바깥 브라우저에서 Google 로그인을 마치고 돌아오면 이어서 로그인. 뒤는 웹과 같음 (follow: 첫 가입자는 동의부터, 게스트 방은 그다음에 옮김) */
function watchNativeLogin() {
  const reopen = (state: { returning: boolean; problem: string | null }) => {
    const { member, gate } = useAuthStore.getState();
    useAuthStore.setState({ ...state, gate: member ? 'closed' : gate === 'closed' ? 'entry' : gate });
  };
  import('./nativeLogin')
    .then(({ watchLoginReturn }) =>
      watchLoginReturn({
        start: () => reopen({ returning: true, problem: null }),
        finish: async (tokens) => {
          await connect();
          const { error } = await (await getSupabase()).auth.setSession(tokens);
          if (error) throw error;
        },
        fail: (e, code) => {
          console.error(e);
          reopen({ returning: false, problem: MESSAGES[code ?? ''] ?? (isNetworkError(e) ? NETWORK_MESSAGE : LOGIN_FAILED) });
        },
      }),
    )
    .catch(console.error);
}

/** 켤 때 한 번. 화면을 그리기 전에 불러, 로그인한 사람과 공유 링크로 온 사람에게 시작 화면이 스치지 않게 함 */
export function startAuth() {
  if (!isSupabaseConfigured) return;
  if (Capacitor.isNativePlatform()) watchNativeLogin();
  const login = storedLogin();
  const member = login && !login.pending ? login.member : null;
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const failure = [hash, new URLSearchParams(window.location.search)].find((p) => p.has('error'));
  const returning = hash.has('access_token');

  if (member) {
    setRoomsOwner(member.id);
    useAuthStore.setState({ member });
  }
  // 새로고침하거나 공유 링크로 열어도 동의 화면부터
  if (login?.pending) useAuthStore.setState({ pending: login.member, gate: 'entry' });
  if (failure) {
    const code = failure.get('error_code') ?? failure.get('error') ?? '';
    useAuthStore.setState({ gate: member ? 'closed' : 'entry', problem: MESSAGES[code] ?? LOGIN_FAILED });
    cleanUrl();
  } else if (returning) {
    useAuthStore.setState({ gate: 'entry', returning: true });
  } else if (!member && !urlLayoutId() && !isGuest()) {
    useAuthStore.setState({ gate: 'entry' });
  }

  if (returning) {
    connect()
      .then(getSupabase)
      .then((db) => db.auth.getSession())
      .then(({ data, error }) => {
        if (!data.session) throw error ?? new Error('로그인 정보 없음');
      })
      .catch((e) => {
        console.error(e);
        useAuthStore.setState({ returning: false, gate: useAuthStore.getState().member ? 'closed' : 'entry', problem: LOGIN_FAILED });
      })
      .finally(cleanUrl);
  } else if (member) {
    // 첫 화면의 3D 와 인터넷을 나눠 쓰지 않게 3D 가 뜬 뒤에
    const resume = () => {
      stop();
      window.clearTimeout(latest);
      connect().then(syncRooms).catch(() => {}); // 오프라인: 저장함을 열거나 다시 연결되면 맞춤
    };
    const stop = useBootStore.subscribe((s) => s.scene === 'ready' && resume());
    const latest = window.setTimeout(resume, 8000);
  }
  window.addEventListener('online', () => {
    if (useAuthStore.getState().member) connect().then(syncRooms).catch(() => {});
  });
}

function isGuest() {
  try {
    return sessionStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

export function startAsGuest() {
  try {
    sessionStorage.setItem(GUEST_KEY, '1');
  } catch {
    /* 기록할 수 없으면 새로고침할 때 다시 물음 */
  }
  useAuthStore.setState({ gate: 'closed', problem: null });
}

/** Google 화면으로 이동 (안드로이드 앱에서는 바깥 브라우저 창). 이동하지 못하면 이유를 던짐 */
export async function signInWithGoogle() {
  if (!(await isGoogleEnabled())) throw { code: 'provider_disabled' };
  if (Capacitor.isNativePlatform()) return (await import('./nativeLogin')).openGoogleLogin();
  const db = await getSupabase();
  const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnUrl() } });
  if (error) throw error;
}

export async function signInWithEmail(email: string, password: string) {
  await connect();
  const { error } = await (await getSupabase()).auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** 가입. 이메일 확인이 꺼져 있으면 바로 로그인되고 true, 켜져 있으면 인증 메일이 가고 false */
export async function signUpWithEmail(email: string, password: string): Promise<boolean> {
  await connect();
  const { data, error } = await (await getSupabase()).auth.signUp({ email, password, options: { emailRedirectTo: returnUrl() } });
  if (error) throw error;
  // 이메일 확인이 켜져 있으면 이미 가입된 주소도 오류 없이 빈 계정으로 답함
  if (!data.session && data.user?.identities?.length === 0) throw { code: 'user_already_exists' };
  return data.session !== null;
}

/** 메일의 링크가 여는 주소. 앱(https://localhost)에서 요청해도 휴대폰 브라우저에서 열려야 하므로 고정. Supabase 의 Redirect URLs 에 있어야 함 */
const RESET_URL = 'https://roomgrid.kr/reset-password';

const RESET_MESSAGES: Record<string, string> = {
  over_email_send_rate_limit: '메일을 너무 자주 요청했어요. 잠시 후 다시 시도해 주세요',
  email_address_not_authorized: '지금은 이 주소로 메일을 보낼 수 없어요. 문의하기로 알려 주세요',
};

/** 비밀번호 재설정 메일을 보냄. 가입하지 않은 주소인지는 서버가 알려 주지 않음. 보내지 못하면 보여 줄 이유(message)나 연결 오류를 던짐 */
export async function sendPasswordReset(email: string) {
  const { error } = await (await getSupabase()).auth.resetPasswordForEmail(email, { redirectTo: RESET_URL });
  if (error) throw error;
}
export const resetMessage = (error: unknown) => RESET_MESSAGES[(error as { code?: string } | null)?.code ?? ''] ?? authMessage(error);

export async function signOut() {
  const { member } = useAuthStore.getState();
  await connect();
  // 이 기기에서만 로그아웃. 인터넷이 없어도 기기의 로그인 정보는 지워짐
  const { error } = await (await getSupabase()).auth.signOut({ scope: 'local' });
  if (error) console.warn(error);
  follow(null);
  if (member) forgetRooms(member.id);
}

const LOGIN_EXPIRED = '로그인이 만료되었어요. 다시 로그인해 주세요';

/** Google 첫 가입자의 필수 동의를 계정에 남기고 회원으로 시작. 남기지 못하면 이유를 던지고 동의 화면에 그대로 둠 */
export async function acceptConsent() {
  await connect();
  const { data, error } = await (await getSupabase()).auth.updateUser({ data: consentRecord() });
  if (error) {
    if (error.name !== 'AuthSessionMissingError' && !['session_not_found', 'user_not_found', 'refresh_token_not_found'].includes(error.code ?? '')) throw error;
    await signOut();
    useAuthStore.setState({ problem: LOGIN_EXPIRED });
    return;
  }
  if (needsConsent(data.user)) throw new Error('동의가 저장되지 않음');
  follow(data.user);
}

/** 동의하지 않고 게스트로. 이 기기에서 로그아웃만 하고, 만들어진 계정은 지우지 않음 */
export async function declineConsent() {
  await signOut();
  startAsGuest();
}

/** 회원 탈퇴: 서버에서 저장한 방과 계정을 지우고 이 기기에서도 지움. 지우지 못하면 이유를 던지고 아무것도 바꾸지 않음 */
export async function deleteAccount() {
  await connect();
  const { error } = await (await getSupabase()).rpc('delete_own_account');
  if (error) throw error;
  const { member } = useAuthStore.getState();
  await signOut();
  if (member) forgetKept(member.id);
}
