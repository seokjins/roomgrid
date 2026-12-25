import { useEffect, useRef } from 'react';
import { pushLayer } from '../lib/backStack';

/**
 * open 인 동안 안드로이드 앱의 뒤로 가기 버튼이 이 창을 닫게 함 (여러 개면 나중에 열린 것부터).
 * 웹에서는 아무도 부르지 않으므로 동작이 달라지지 않음. 버튼을 다루는 곳은 useAndroidBackButton.ts
 */
export function useBackLayer(open: boolean, onBack: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => (open ? pushLayer(latest) : undefined), [open]);
}
