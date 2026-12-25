import type { Member } from '../store/authStore';
import { needsConsent, type Account } from './consent';
import { AUTH_KEY } from './supabase';

/** 이 기기에 남아 있는 로그인한 사람. Supabase 라이브러리를 받기 전에도 바로 알 수 있음. pending: 아직 필수 약관에 동의하지 않음 */
export function storedLogin(): { member: Member; pending: boolean } | null {
  try {
    const user = (JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null') as { user?: Account & { id?: unknown; email?: unknown } } | null)?.user;
    return typeof user?.id === 'string' ? { member: { id: user.id, email: String(user.email ?? '') }, pending: needsConsent(user) } : null;
  } catch {
    return null;
  }
}
