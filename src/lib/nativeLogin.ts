import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { createOAuthClient, OAUTH_KEY } from './supabase';

/** 로그인을 마치고 앱으로 돌아오는 주소. AndroidManifest.xml 의 intent-filter, Supabase 의 Redirect URLs 와 같게 */
const RETURN_URL = 'kr.roomgrid.app://auth-callback';
/** 로그인을 시작할 때 이 기기에만 남는 PKCE 비밀값. 이것이 없으면 앱이 시작한 로그인이 아님 */
const VERIFIER_KEY = `${OAUTH_KEY}-code-verifier`;

export interface Tokens {
  access_token: string;
  refresh_token: string;
}

/** Google 은 앱 화면(WebView) 안의 로그인을 막으므로 바깥 브라우저 창에서 엶 */
export async function openGoogleLogin() {
  const { data, error } = await (await createOAuthClient()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: RETURN_URL, skipBrowserRedirect: true } });
  if (error) throw error;
  await Browser.open({ url: data.url });
}

interface Handlers {
  start: () => void;
  /** 이 기기의 로그인으로 반영 */
  finish: (tokens: Tokens) => Promise<void>;
  /** code: 서버가 알려 준 이유 */
  fail: (error: unknown, code?: string) => void;
}

/**
 * 로그인을 마치고 앱으로 돌아오는 것을 기다림. 그 사이 안드로이드가 앱을 껐다 켜도 돌아온 주소가 전달됨.
 * 다른 앱도 이 주소로 앱을 열 수 있으므로, 이 기기에서 시작한 로그인의 일회용 코드만 받고 주소에 직접 담긴 토큰은 쓰지 않음 (남의 계정으로 로그인시키는 것을 막음)
 */
export async function watchLoginReturn({ start, finish, fail }: Handlers) {
  await App.addListener('appUrlOpen', async ({ url }) => {
    if (!url.startsWith(RETURN_URL) || !localStorage.getItem(VERIFIER_KEY)) return;
    const { searchParams, hash } = new URL(url);
    const params = [searchParams, new URLSearchParams(hash.slice(1))];
    const get = (name: string) => params.map((p) => p.get(name)).find(Boolean) ?? undefined;
    const code = get('code');
    start();
    try {
      if (!code) return fail(new Error(get('error_description') ?? '로그인 코드 없음'), get('error_code') ?? get('error'));
      const { data, error } = await (await createOAuthClient()).auth.exchangeCodeForSession(code);
      if (error) throw error;
      await finish(data.session);
    } catch (e) {
      fail(e);
    } finally {
      // 옮겨 담은 로그인과, 끝내지 않고 닫은 것까지 포함한 비밀값을 모두 지움
      for (const k of Object.keys(localStorage)) if (k.startsWith(OAUTH_KEY)) localStorage.removeItem(k);
      // 앱으로 돌아올 때 안드로이드가 브라우저 창을 이미 정리함. 정리되는 도중에 닫으면 빈 창이 새로 떠서 앱을 가리므로 끝난 뒤에 확인만
      window.setTimeout(() => void Browser.close().catch(() => {}), 1500);
    }
  });
}
