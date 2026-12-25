import type { UserMetadata } from '@supabase/supabase-js';

/** 회원가입 필수 동의의 약관 버전. data/policies.ts 의 시행일(since)과 같게 */
const CONSENT_VERSION = '2026-12-26';
/** 이 시각 뒤에 Google 로 처음 가입한 사람만 동의를 받음. 그 전의 회원은 다시 묻지 않음 */
const CONSENT_SINCE = Date.parse('2026-12-25T19:10:00Z');
/** Supabase Auth 의 user_metadata 에 남기는 이름. Google 이 로그인할 때마다 채우는 이름들과 겹치지 않게 */
const KEY = 'roomgrid_consent';

export interface Account {
  created_at?: string;
  app_metadata?: { provider?: string };
  user_metadata?: UserMetadata;
}

/**
 * Google 로 처음 가입했는데 아직 필수 약관에 동의하지 않았는지.
 * provider 는 계정을 처음 만든 방법이라, 이메일 회원이 나중에 Google 을 연결해도 'email' 로 남음 (이메일 가입은 가입 화면에서 동의를 받음)
 */
export const needsConsent = (user: Account) =>
  user.app_metadata?.provider === 'google' && Date.parse(user.created_at ?? '') >= CONSENT_SINCE && typeof user.user_metadata?.[KEY]?.agreed_at !== 'string';

export const consentRecord = () => ({ [KEY]: { agreed_at: new Date().toISOString(), version: CONSENT_VERSION } });
