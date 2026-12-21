import { useSyncExternalStore } from 'react';

/**
 * 홈 화면 설치(PWA) 상태.
 * - Chrome·Edge·삼성 인터넷(안드로이드 태블릿 등): beforeinstallprompt 이벤트를 받아 두었다가 버튼에서 설치 창 표시
 * - iPad·iPhone Safari 등 이벤트가 없는 브라우저: 안내 모달(공유 → 홈 화면에 추가)
 * - 이미 설치한 앱으로 실행 중(standalone)이면 버튼 자체를 숨김
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallState {
  /** 홈 화면 앱(standalone)으로 실행 중 */
  standalone: boolean;
  /** 브라우저 기본 설치 창을 띄울 수 있음 */
  canPrompt: boolean;
}

let deferred: BeforeInstallPromptEvent | null = null;
let state: InstallState = { standalone: false, canPrompt: false };
const listeners = new Set<() => void>();

const emit = (next: Partial<InstallState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

const standaloneQuery = typeof window !== 'undefined' ? window.matchMedia('(display-mode: standalone)') : null;

function detectStandalone() {
  if (!standaloneQuery) return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return standaloneQuery.matches || nav.standalone === true;
}

// 앱 시작 전에 발생할 수 있으므로 모듈 로드 시점에 바로 구독
if (typeof window !== 'undefined') {
  state = { standalone: detectStandalone(), canPrompt: false };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // 브라우저 기본 미니 배너 대신 상단 [앱 설치] 버튼으로 안내
    deferred = e as BeforeInstallPromptEvent;
    emit({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit({ canPrompt: false });
  });
  standaloneQuery?.addEventListener?.('change', () => emit({ standalone: detectStandalone() }));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** 브라우저 설치 창 표시. 창을 띄우지 못하면 'unavailable' */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const ev = deferred;
  if (!ev) return 'unavailable';
  // 설치 창은 이벤트당 한 번만 띄울 수 있음
  deferred = null;
  emit({ canPrompt: false });
  try {
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    return outcome;
  } catch {
    return 'unavailable';
  }
}

export type InstallPlatform = 'ios' | 'android' | 'mac-safari' | 'other';

/** 안내 문구를 고르기 위한 대략적인 기기 구분 (iPadOS 데스크톱 모드 포함) */
export function installPlatform(): InstallPlatform {
  const ua = navigator.userAgent;
  const iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iPad|iPhone|iPod/.test(ua) || iPadOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) return 'mac-safari';
  return 'other';
}
