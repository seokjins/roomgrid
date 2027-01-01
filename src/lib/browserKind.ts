/** 어떤 브라우저에서 열렸는지. 그림을 저장하는 방법이 저마다 달라서 나눠 봄 */
export type InApp = 'kakao' | 'line' | 'other';

/** 카카오톡·네이버·인스타그램처럼 앱 안에 들어 있는 브라우저인지. 아니면 null */
export function detectInApp(ua: string): InApp | null {
  if (/KAKAOTALK/i.test(ua)) return 'kakao';
  if (/\bLine\//i.test(ua)) return 'line';
  if (/NAVER\(|KAKAOSTORY|DaumApps|Instagram|FBAN|FBAV|FB_IAB|Threads|Barcelona|musical_ly|BytedanceWebview|everytimeApp|\bBAND\//i.test(ua)) return 'other';
  // 이름을 모르는 앱이라도 안드로이드의 내장 화면(WebView)은 스스로 이렇게 밝힘
  return /Android.*;\s?wv\)/.test(ua) ? 'other' : null;
}

/** iPhone·iPad. iPadOS 는 자신을 맥이라고 알리지만, 터치 화면이 있는 맥은 없음 */
export const detectIOS = (ua: string, touchPoints: number) => /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);

export const inAppBrowser = () => detectInApp(navigator.userAgent);
export const isIOS = () => detectIOS(navigator.userAgent, navigator.maxTouchPoints ?? 0);
