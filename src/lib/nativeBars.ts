import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { useAuthStore } from '../store/authStore';
import { useBootStore } from '../store/bootStore';
import { useUiStore } from '../store/uiStore';

const LIGHT = '#FFFFFF';
const DARK = '#0F172A';

/** 라이트 테마여도 화면 전체가 남색인 때: 로딩 화면, 앱을 켤 때의 시작·동의 화면, 실사 렌더 창 */
const onDarkScreen = () => !useBootStore.getState().finished || useAuthStore.getState().gate === 'entry' || useUiStore.getState().rendering;

/**
 * 안드로이드 앱의 상태바(위)와 내비게이션 바(아래)를 앱 테마에 맞춤. 켤 때 한 번 부르면 테마가 바뀔 때마다 따라감.
 * Android 15 부터는 시스템이 상태바 배경색을 무시하고 앱 화면을 그 뒤까지 그리므로, 그 기기에서는 상단 바가 pt-safe 로 칠한 바탕이 보임.
 */
export function startNativeBars() {
  let last: boolean | undefined;
  const apply = () => {
    const dark = document.documentElement.classList.contains('dark') || onDarkScreen();
    if (dark === last) return;
    last = dark;
    // SystemBars 는 화면을 돌리거나 기기 테마가 바뀔 때 자기가 기억한 모양으로 되돌리므로 함께 알려 줌
    void Promise.all([
      SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }),
      StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }),
      StatusBar.setBackgroundColor({ color: dark ? DARK : LIGHT }),
    ]).catch(console.warn);
  };
  apply();
  // html.dark 는 테마 선택, 기기 설정, 다른 탭의 변경을 모두 반영함 (src/lib/theme.ts)
  new MutationObserver(apply).observe(document.documentElement, { attributeFilter: ['class'] });
  useBootStore.subscribe(apply);
  useAuthStore.subscribe(apply);
  useUiStore.subscribe(apply);
}
