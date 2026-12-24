import { useSyncExternalStore } from 'react';

/** 휴대폰·작은 태블릿 화면 (이 폭 이하에서는 모바일 전용 편집 배치) */
export const MOBILE_QUERY = '(max-width: 768px)';
/** 휴대폰 화면: Tailwind `md` 미만. 3D 를 화면 끝까지 키우고 조작부를 한 줄로 줄이는 배치 */
export const PHONE_QUERY = '(max-width: 767.98px)';
/** 휴대폰이거나 손가락·펜으로 조작하는 기기 (평면도 회전 핸들 표시) */
export const TOUCH_EDIT_QUERY = `${MOBILE_QUERY}, (pointer: coarse)`;

const read = (query: string) => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

/** 휴대폰·태블릿 여부 (3D 해상도 상한·기본 화질 결정용) */
export const isTouchDevice = () => read(TOUCH_EDIT_QUERY);

/** CSS 미디어 쿼리 일치 여부 (화면 회전·창 크기 변경 시 즉시 갱신) */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => read(query),
    () => false,
  );
}

export const useIsMobile = () => useMediaQuery(MOBILE_QUERY);
export const useIsPhone = () => useMediaQuery(PHONE_QUERY);
export const useTouchDevice = () => useMediaQuery(TOUCH_EDIT_QUERY);
