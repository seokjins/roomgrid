import { dropMailToken, isTokenDead, takeMailToken } from './mailToken';
import { isNetworkError, NETWORK_MESSAGE } from './network';
import { createConfirmClient, isSupabaseConfigured } from './supabase';

const TOKEN_KEY = 'roomgrid:confirm-token';

let token: string | null | undefined;

/** 가입 인증 링크로 들어왔는지. 몇 번을 불러도 같은 결과를 줌 */
export const hasConfirmToken = () => Boolean((token ??= isSupabaseConfigured ? takeMailToken('email', TOKEN_KEY) : null));

/** 가입을 끝냄. 되면 옮겨 갈 주소, 이미 쓰였거나 만료됐으면 'expired', 나머지는 보여 줄 이유 */
export async function confirmEmail(): Promise<{ next: string } | 'expired' | { message: string }> {
  if (!token) return 'expired';
  const { data, error } = await (await createConfirmClient()).auth.verifyOtp({ token_hash: token, type: 'email' });
  if (error) {
    if (isNetworkError(error)) return { message: NETWORK_MESSAGE };
    if (isTokenDead(error)) {
      dropMailToken(TOKEN_KEY);
      return 'expired';
    }
    console.error(error);
    return { message: error.status === 429 ? '요청이 너무 많아요. 잠시 후 다시 시도해 주세요' : '가입을 마치지 못했어요. 잠시 후 다시 시도해 주세요' };
  }
  dropMailToken(TOKEN_KEY);
  if (!data.session) return { next: '/' };
  // 예전 인증 링크가 앱으로 돌아올 때와 같은 주소. 로그인과 게스트 방 옮기기는 앱(lib/auth.ts 의 startAuth)이 그대로 맡고, 주소의 토큰도 앱이 지움
  const { access_token, refresh_token, expires_in, token_type } = data.session;
  return { next: `/#${new URLSearchParams({ access_token, refresh_token, expires_in: String(expires_in), token_type, type: 'signup' })}` };
}
