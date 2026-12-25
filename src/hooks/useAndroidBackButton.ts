import { useEffect } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { closeTopLayer } from '../lib/backStack';
import { useAuthStore } from '../store/authStore';
import { useBootStore } from '../store/bootStore';
import { useCloudStore } from '../store/cloudStore';
import { useLayoutStore } from '../store/layoutStore';

/** 이 시간 안에 한 번 더 누르면 앱을 끝냄 (ms). 안내가 떠 있는 시간과 같음 */
const EXIT_WINDOW = 2000;

/**
 * 안드로이드 앱의 물리·제스처 뒤로 가기. 한 번에 한 단계만 되돌아감:
 *  1. 가장 위에 열린 창 닫기 (각 창이 useBackLayer 로 등록. 스타일 쇼룸도 그중 하나라 내 방으로 돌아옴)
 *  2. 가구·문·창문·액자 선택 해제
 *  3. 2초 안에 두 번 누르면 앱 종료
 * 로딩·시작·필수 동의 화면은 닫을 수 없으므로, 그 위에 열린 창이 없으면 바로 3번으로 감 (동의를 건너뛰지 못함)
 */
export function useAndroidBackButton() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let gone = false;
    let handle: PluginListenerHandle | undefined;
    let warnedAt = -Infinity;

    // 웹에서는 받지 않도록 앱에서만 불러옴
    void import('@capacitor/app')
      .then(({ App }) =>
        App.addListener('backButton', () => {
          if (closeTopLayer()) {
            warnedAt = -Infinity;
            return;
          }
          const covered = !useBootStore.getState().finished || useAuthStore.getState().gate !== 'closed';
          const { selectedId, select } = useLayoutStore.getState();
          if (!covered && selectedId) {
            warnedAt = -Infinity;
            select(null);
            return;
          }
          const now = performance.now();
          if (now - warnedAt < EXIT_WINDOW) return void App.exitApp();
          warnedAt = now;
          useCloudStore.getState().showToast('info', '한 번 더 누르면 앱이 종료됩니다.', EXIT_WINDOW);
        }),
      )
      .then((h) => (gone ? void h.remove() : (handle = h)))
      .catch(console.error);

    return () => {
      gone = true;
      void handle?.remove();
    };
  }, []);
}
