import { create } from 'zustand';

/** 화면 구성: 2D만 · 2D+3D 분할 · 3D만 */
export type ViewMode = '2d' | 'split' | '3d';

interface UiState {
  view: ViewMode;
  /** 좌측 [가구 / 인테리어 서치] 서랍 펼침 여부 */
  drawerOpen: boolean;
  /** 모바일 [+ 가구 / 인테리어] 서랍 펼침 여부 (기본 접힘, 저장하지 않음) */
  mobileDrawerOpen: boolean;
  setView: (view: ViewMode) => void;
  setDrawerOpen: (open: boolean) => void;
  setMobileDrawerOpen: (open: boolean) => void;
}

const KEY = 'roomgrid:ui';

function loadPrefs(): Pick<UiState, 'view' | 'drawerOpen'> {
  const fallback = { view: 'split' as ViewMode, drawerOpen: true };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<UiState>;
    return {
      view: p.view === '2d' || p.view === '3d' || p.view === 'split' ? p.view : fallback.view,
      drawerOpen: typeof p.drawerOpen === 'boolean' ? p.drawerOpen : fallback.drawerOpen,
    };
  } catch {
    return fallback;
  }
}

function savePrefs(s: Pick<UiState, 'view' | 'drawerOpen'>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ view: s.view, drawerOpen: s.drawerOpen }));
  } catch {
    /* 저장 공간을 쓸 수 없는 환경(사파리 개인정보 보호 모드 등)은 이번 세션만 유지 */
  }
}

/** 기기별 화면 배치 설정 (레이아웃 데이터와 별개라 클라우드 저장·공유에 포함되지 않음) */
export const useUiStore = create<UiState>()((set, get) => ({
  ...loadPrefs(),
  mobileDrawerOpen: false,
  setMobileDrawerOpen: (mobileDrawerOpen) => set({ mobileDrawerOpen }),
  setView: (view) => {
    set({ view });
    savePrefs(get());
  },
  setDrawerOpen: (drawerOpen) => {
    set({ drawerOpen });
    savePrefs(get());
  },
}));
