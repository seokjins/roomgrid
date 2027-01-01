import { useCloudStore } from '../store/cloudStore';
import { inAppBrowser } from './browserKind';
import { copyText } from './clipboard';
import { isSupabaseConfigured } from './supabase';

/** 기본 브라우저에서 열 주소. 앱 안의 브라우저에 저장된 방은 기본 브라우저에 없으므로, 지금 방의 공유 링크를 만들어 같은 방이 열리게 함 */
const currentUrl = async () => (isSupabaseConfigured && (await useCloudStore.getState().share())) || window.location.href;

/** 앱 안의 브라우저에서 지금 방을 휴대폰의 기본 브라우저로 엶. 그런 방법이 없는 앱은 주소를 복사하고 안내 */
export async function openInDefaultBrowser(): Promise<void> {
  const app = inAppBrowser();
  const url = currentUrl();
  if (app === 'kakao') {
    window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(await url)}`;
    return;
  }
  if (app === 'line') {
    const to = new URL(await url);
    to.searchParams.set('openExternalBrowser', '1');
    window.location.href = to.href;
    return;
  }
  const { showToast } = useCloudStore.getState();
  try {
    await copyText(url);
    showToast('success', '주소를 복사했어요. 크롬이나 사파리 주소창에 붙여 넣어 주세요.', 6000);
  } catch {
    showToast('info', '화면 위나 아래의 메뉴(⋮)에서 ‘다른 브라우저로 열기’를 눌러 주세요.', 6000);
  }
}
