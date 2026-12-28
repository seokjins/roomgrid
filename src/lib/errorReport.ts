import { Capacitor } from '@capacitor/core';
import { APP_BUILD } from '../data/version';

/**
 * 사용자의 화면에서 난 오류를 Supabase 에 남김 (supabase/client_errors.sql).
 * SQL 을 실행하고 개인정보처리방침을 고친 뒤 VITE_ERROR_REPORT=1 로 빌드해야 켜짐. 그 전에는 아무것도 보내지 않음.
 * 방 내용, 회원 정보, 주소의 ? 뒤는 보내지 않음.
 */
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const enabled = import.meta.env.VITE_ERROR_REPORT === '1' && Boolean(url && key);

/** 같은 오류가 되풀이되어도 한 번 켠 동안 이만큼만 */
const MAX_REPORTS = 5;
const sent = new Set<string>();

/** 이메일, 토큰처럼 보이는 긴 글자, 주소의 ? 와 # 뒤를 지움 */
const scrub = (text: string) =>
  text
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.\w+/g, '[email]')
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s):]*/g, '$1')
    .replace(/[\w-]{16,}\.[\w-]{16,}\.[\w-]+/g, '[token]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]');

export function reportError(error: unknown, where: string) {
  if (!enabled || !navigator.onLine) return;
  const e = (error ?? {}) as { name?: unknown; message?: unknown; stack?: unknown };
  const message = scrub(typeof e.message === 'string' ? `${String(e.name ?? 'Error')}: ${e.message}` : String(error)).slice(0, 300);
  if (sent.size >= MAX_REPORTS || sent.has(message)) return;
  sent.add(message);
  const body = {
    p_message: message,
    p_stack: typeof e.stack === 'string' ? scrub(e.stack).slice(0, 2000) : null,
    p_place: where,
    p_build: APP_BUILD,
    p_platform: Capacitor.getPlatform(),
    p_browser: navigator.userAgent.slice(0, 250),
  };
  // 보고가 실패해도 앱에는 영향이 없게 함
  fetch(`${url}/rest/v1/rpc/report_client_error`, {
    method: 'POST',
    keepalive: true,
    headers: { apikey: key!, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {});
}

/** 아무도 잡지 않은 오류까지 받음. 앱을 켤 때 한 번만 */
export function watchErrors() {
  if (!enabled) return;
  window.addEventListener('error', (e) => e.error && reportError(e.error, 'window'));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'promise'));
}
