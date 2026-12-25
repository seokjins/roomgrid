import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { useAuthStore, type Member } from '../store/authStore';
import { useBootStore } from '../store/bootStore';
import { useCloudStore } from '../store/cloudStore';
import { adoptGuestRooms, forgetRooms, setRoomsOwner, syncRooms } from './myRooms';
import { urlLayoutId } from './snapshot';
import { AUTH_KEY, getSupabase, isGoogleEnabled, isSupabaseConfigured } from './supabase';

/** 게스트로 시작했다는 기록. 같은 세션(탭)에서는 시작 화면을 다시 띄우지 않음 */
const GUEST_KEY = 'roomgrid:guest';
/** 비밀번호 최소 글자 수 (Supabase 설정과 같게) */
export const MIN_PASSWORD = 6;

const toast = (kind: 'success' | 'error' | 'info', text: string, ms?: number) => useCloudStore.getState().showToast(kind, text, ms);

/** 로그인을 마치고 돌아올 앱 주소. Supabase 의 Redirect URLs 에 있어야 함 */
const returnUrl = () => `${(import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin).replace(/\/+$/, '')}/`;

const OFFLINE = '인터넷에 연결할 수 없어요. 연결을 확인하고 다시 시도해 주세요';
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
  const e = (error ?? {}) as { code?: string; message?: string; status?: number; name?: string };
  if (e.code && MESSAGES[e.code]) return MESSAGES[e.code];
  if (!navigator.onLine || e.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(e.message ?? '')) return OFFLINE;
  if (e.status === 429) return MESSAGES.over_request_rate_limit;
  return '잠시 문제가 생겼어요. 조금 뒤 다시 시도해 주세요';
}

function storedMember(): Member | null {
  try {
    const user = (JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null') as { user?: { id?: unknown; email?: unknown } } | null)?.user;
    return typeof user?.id === 'string' ? { id: user.id, email: String(user.email ?? '') } : null;
  } catch {
    return null;
  }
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

let connected: Promise<void> | null = null;

/** 로그인 상태가 바뀌는 것을 따라감 (다른 탭에서 로그아웃하거나 로그인이 만료된 경우 포함) */
function connect(): Promise<void> {
  connected ??= getSupabase().then(
    (db) => {
      db.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
        // 이 안에서 Supabase 를 바로 부르면 서로 기다리다 멈추므로 한 박자 뒤에
        window.setTimeout(() => {
          if (session) setMember({ id: session.user.id, email: session.user.email ?? '' });
          // 인터넷이 없어 로그인을 갱신하지 못한 것은 로그아웃이 아님
          else if (event === 'SIGNED_OUT') setMember(null);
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

/** 켤 때 한 번. 화면을 그리기 전에 불러, 로그인한 사람과 공유 링크로 온 사람에게 시작 화면이 스치지 않게 함 */
export function startAuth() {
  if (!isSupabaseConfigured) return;
  const member = storedMember();
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const failure = [hash, new URLSearchParams(window.location.search)].find((p) => p.has('error'));
  const returning = hash.has('access_token');

  if (member) {
    setRoomsOwner(member.id);
    useAuthStore.setState({ member });
  }
  if (failure) {
    const code = failure.get('error_code') ?? failure.get('error') ?? '';
    useAuthStore.setState({ gate: member ? 'closed' : 'entry', problem: MESSAGES[code] ?? '로그인을 마치지 못했어요. 다시 시도해 주세요' });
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
        useAuthStore.setState({ returning: false, gate: useAuthStore.getState().member ? 'closed' : 'entry', problem: '로그인을 마치지 못했어요. 다시 시도해 주세요' });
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

/** Google 화면으로 이동. 이동하지 못하면 이유를 던짐 */
export async function signInWithGoogle() {
  if (!(await isGoogleEnabled())) throw { code: 'provider_disabled' };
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

export async function signOut() {
  const { member } = useAuthStore.getState();
  await connect();
  // 이 기기에서만 로그아웃. 인터넷이 없어도 기기의 로그인 정보는 지워짐
  const { error } = await (await getSupabase()).auth.signOut({ scope: 'local' });
  if (error) console.warn(error);
  setMember(null);
  if (member) forgetRooms(member.id);
}

/** 회원 탈퇴: 서버에서 저장한 방과 계정을 지우고 이 기기에서도 지움. 지우지 못하면 이유를 던지고 아무것도 바꾸지 않음 */
export async function deleteAccount() {
  await connect();
  const { error } = await (await getSupabase()).rpc('delete_own_account');
  if (error) throw error;
  await signOut();
}
