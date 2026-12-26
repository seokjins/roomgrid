import { Capacitor } from '@capacitor/core';

/**
 * 그래픽 장치의 종류. 화면 배치(폭)와는 따로 본다: 태블릿은 화면이 넓어도 휴대폰과 같은 모바일 GPU 라
 * 데스크톱용 고화질(높은 해상도·MSAA·큰 그림자 맵·접촉 음영 버퍼)을 그대로 쓰면 화면이 검게 나올 수 있다.
 */

export interface DeviceHints {
  native: boolean;
  ua: string;
  /** navigator.platform (데스크톱 사이트로 보기를 켠 안드로이드는 UA 가 리눅스 PC 로 바뀌지만 여기는 그대로임) */
  platform: string;
  touchPoints: number;
  coarse: boolean;
}

export function detectMobileGPU({ native, ua, platform, touchPoints, coarse }: DeviceHints): boolean {
  if (native) return true;
  // 터치스크린 노트북: 손가락으로 쓰는 중(태블릿 모드)이어도 그래픽 장치는 PC 의 것
  if (/Windows NT|CrOS/.test(ua)) return false;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  if (touchPoints < 1) return false;
  // iPadOS 는 자신을 맥이라고 알림. 터치 화면이 있는 맥은 없음
  if (/Macintosh/.test(ua)) return touchPoints > 1;
  // 데스크톱 사이트로 보기를 켠 안드로이드 태블릿, 그 밖의 손가락 전용 기기
  return coarse || /arm|aarch/i.test(platform);
}

let mobile: boolean | null = null;

/** 휴대폰·태블릿의 그래픽 장치인지 (쓰는 동안 바뀌지 않음) */
export function isMobileGPU(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (mobile ??= detectMobileGPU({
    native: Capacitor.isNativePlatform(),
    ua: navigator.userAgent,
    platform: navigator.platform ?? '',
    touchPoints: navigator.maxTouchPoints ?? 0,
    coarse: typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches,
  }));
}

/** 모바일 GPU 에서 넘지 않는 값 */
export const MOBILE_LIMIT = {
  /** 화면 해상도 배율 */
  dpr: 1.5,
  /** 한 장의 픽셀 수 (멈춘 화면·사진) */
  pixels: 2_600_000,
  /** 햇빛 그림자 맵 한 변 */
  shadow: 1024,
} as const;
