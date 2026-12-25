import { Browser } from '@capacitor/browser';
import { fileMissing } from './lateFile';

/**
 * 안드로이드 앱: 바깥 사이트로 가는 링크를 앱 화면(WebView)이 아니라 @capacitor/browser 로 엶.
 * referrerPolicy="no-referrer" 인 쿠팡 링크는 건드리지 않음. Browser 는 앱 주소를 Referer 로 붙여 쿠팡의 보안 화면이 뜰 수 있고,
 * 그대로 두면 Capacitor 가 Referer 없이 쿠팡 앱이나 기본 브라우저로 넘겨 줌
 */
export function startNativeLinks() {
  document.addEventListener('click', (e) => {
    const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || e.defaultPrevented || !/^https?:$/.test(link.protocol) || link.origin === window.location.origin) return;
    if (link.referrerPolicy === 'no-referrer') return;
    e.preventDefault();
    Browser.open({ url: link.href }).catch(fileMissing);
  });
}
