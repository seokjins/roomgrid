import type { Member } from '../store/authStore';
import { AUTH_KEY } from './supabase';

/** 이 기기에 남아 있는 로그인한 사람. Supabase 라이브러리를 받기 전에도 바로 알 수 있음 */
export function storedMember(): Member | null {
  try {
    const user = (JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null') as { user?: { id?: unknown; email?: unknown } } | null)?.user;
    return typeof user?.id === 'string' ? { id: user.id, email: String(user.email ?? '') } : null;
  } catch {
    return null;
  }
}
