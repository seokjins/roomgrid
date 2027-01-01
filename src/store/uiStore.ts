import { create } from 'zustand';
import type { CategoryId } from '../data/furnitureCatalog';
import type { TemplateId } from '../data/templates';
import { PHONE_QUERY, isTouchDevice } from '../hooks/useMediaQuery';
import { isMobileGPU } from '../lib/gpuProfile';

/** 화면 구성: 2D만 · 2D+3D 분할 (태블릿 이상) · 3D만 */
export type ViewMode = '2d' | 'split' | '3d';

/** 3D 화질: 고화질은 선명한 해상도·그림자, 표준은 배터리·발열 우선 */
export type Quality = 'high' | 'standard';

/** 실내뷰 화각(세로 기준, 도): 건축 인테리어 사진에 가까운 52° 를 기본으로 45~65° */
export const FOV = { min: 45, max: 65, default: 52 } as const;

interface UiState {
  view: ViewMode;
  /** 좌측 [가구 / 인테리어 서치] 서랍 펼침 여부 */
  drawerOpen: boolean;
  /** 모바일 [+ 가구 / 인테리어] 서랍 펼침 여부 (기본 접힘, 저장하지 않음) */
  mobileDrawerOpen: boolean;
  quality: Quality;
  /** 3D 시점: true 면 천장까지 닫힌 방 안에서 보는 실내뷰(1인칭), false 면 위에서 보는 전체뷰 (저장하지 않음) */
  inside: boolean;
  /** 실내뷰 화각 (저장하지 않음) */
  fov: number;
  setInside: (inside: boolean) => void;
  /** [원룸 쇼룸]에서 구경 중인 원룸. null 이면 내 방 (저장하지 않음) */
  showroom: TemplateId | null;
  /** 쇼룸을 열거나 다른 원룸으로 바꿈. id 를 주지 않으면 마지막으로 보던 원룸 */
  openShowroom: (id?: TemplateId) => void;
  /** 내 방으로 돌아감. 3D 시점(전체뷰·실내뷰)은 쇼룸을 열기 전으로. whole 이면(원룸을 내 방에 불러왔으면) 방 전체가 보이는 처음 시점으로 */
  closeShowroom: (whole?: boolean) => void;
  /** 쇼룸의 화질. 구경하는 동안 가볍게 움직이도록 늘 표준으로 시작하고, 내 방의 화질 설정은 건드리지 않음 (저장하지 않음) */
  showroomQuality: Quality;
  /** 쇼룸의 + 상품 태그를 보일지. 들어갈 때마다 숨긴 채로 시작 (저장하지 않음) */
  showShoppingPins: boolean;
  setShowShoppingPins: (show: boolean) => void;
  /** 쇼룸 상품 바에서 고른 가구로 카메라를 보냄. 같은 것을 다시 눌러도 움직이도록 nonce 를 올림 (저장하지 않음) */
  showroomFocus: { id: string; nonce: number } | null;
  focusShowroomItem: (id: string) => void;
  /** 방이 통째로 바뀌었을 때 올리는 값: 3D 가 방 전체가 한눈에 보이는 처음 시점으로 돌아감 (저장하지 않음) */
  wholeView: number;
  /** 실사 렌더 창이 열려 있는지: 하루 재생을 멈춰 얼린 장면과 시각이 어긋나지 않게 함 (저장하지 않음) */
  rendering: boolean;
  /** 색을 끌어서 고르는 중인 암막 커튼: 확정하기 전까지 3D 재질의 색만 바꿈. ids = 3D 창 id (저장하지 않음) */
  curtainDraft: { ids: string[]; color: string } | null;
  setFov: (fov: number) => void;
  /** 휴대폰에서 치수·색 패널을 펼쳐 둔 가구·문·창·액자 id (다른 것을 고르면 저절로 접힘, 저장하지 않음) */
  sizeFor: string | null;
  setSizeFor: (id: string | null) => void;
  /** 가구 팔레트에서 보고 있는 종류 (저장하지 않음) */
  paletteTab: CategoryId | 'all';
  setPaletteTab: (tab: CategoryId | 'all') => void;
  setView: (view: ViewMode) => void;
  setDrawerOpen: (open: boolean) => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setQuality: (quality: Quality) => void;
}

const KEY = 'roomgrid:ui';

type Prefs = Pick<UiState, 'view' | 'drawerOpen' | 'quality'>;

function loadPrefs(): Prefs {
  // 휴대폰·태블릿은 표준, 데스크톱은 고화질로 시작 (직접 바꾸면 기기에 기억)
  const fallback: Prefs = { view: 'split', drawerOpen: true, quality: isTouchDevice() || isMobileGPU() ? 'standard' : 'high' };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<UiState>;
    return {
      view: p.view === '2d' || p.view === '3d' || p.view === 'split' ? p.view : fallback.view,
      drawerOpen: typeof p.drawerOpen === 'boolean' ? p.drawerOpen : fallback.drawerOpen,
      quality: p.quality === 'high' || p.quality === 'standard' ? p.quality : fallback.quality,
    };
  } catch {
    return fallback;
  }
}

/** 화질은 사용자가 직접 고른 뒤에만 저장 (그 전에는 기기에 맞는 기본값을 계속 사용) */
let qualityChosen = false;
/** 분할을 보다가 휴대폰 폭이 되어 3D 로 바꿔 둔 상태. 창을 다시 넓히면 분할로 돌아감 */
let splitOnWide = false;
try {
  qualityChosen = 'quality' in (JSON.parse(localStorage.getItem(KEY) ?? '{}') as object);
} catch {
  /* 저장된 설정을 읽을 수 없으면 기본값 사용 */
}

function savePrefs(s: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ view: splitOnWide ? 'split' : s.view, drawerOpen: s.drawerOpen, ...(qualityChosen && { quality: s.quality }) }));
  } catch {
    /* 저장 공간을 쓸 수 없는 환경(사파리 개인정보 보호 모드 등)은 이번 세션만 유지 */
  }
}

/** 쇼룸을 열기 전에 실내뷰였는지 · 마지막으로 구경한 원룸 */
let insideBefore = false;
let lastShowroom: TemplateId = 'campus';

/** 기기별 화면 배치 설정 (레이아웃 데이터와 별개라 클라우드 저장·공유에 포함되지 않음) */
export const useUiStore = create<UiState>()((set, get) => ({
  ...loadPrefs(),
  mobileDrawerOpen: false,
  inside: false,
  fov: FOV.default,
  setInside: (inside) => set({ inside }),
  showroom: null,
  openShowroom: (id) => {
    const showroom = (lastShowroom = id ?? lastShowroom);
    // 처음 열 때는 방 전체가 한눈에 보이는 전체뷰부터. 원룸을 바꿀 때는 보던 방식 그대로
    if (get().showroom) return set({ showroom, showroomFocus: null });
    insideBefore = get().inside;
    set({ showroom, inside: false, showroomQuality: 'standard', showShoppingPins: false, showroomFocus: null });
  },
  closeShowroom: (whole = false) => {
    const s = get();
    if (s.showroom) set({ showroom: null, inside: !whole && insideBefore, showShoppingPins: false, showroomFocus: null, wholeView: s.wholeView + Number(whole) });
  },
  showroomQuality: 'standard',
  showShoppingPins: false,
  setShowShoppingPins: (showShoppingPins) => set({ showShoppingPins }),
  showroomFocus: null,
  focusShowroomItem: (id) => set((s) => ({ showroomFocus: { id, nonce: (s.showroomFocus?.nonce ?? 0) + 1 } })),
  wholeView: 0,
  rendering: false,
  curtainDraft: null,
  setFov: (fov) => set({ fov: Math.min(Math.max(fov, FOV.min), FOV.max) }),
  sizeFor: null,
  setSizeFor: (sizeFor) => set({ sizeFor }),
  paletteTab: 'all',
  setPaletteTab: (paletteTab) => set({ paletteTab }),
  setMobileDrawerOpen: (mobileDrawerOpen) => set({ mobileDrawerOpen }),
  setView: (view) => {
    splitOnWide = false;
    set({ view });
    savePrefs(get());
  },
  setDrawerOpen: (drawerOpen) => {
    set({ drawerOpen });
    savePrefs(get());
  },
  setQuality: (quality) => {
    qualityChosen = true;
    set({ quality });
    savePrefs(get());
  },
}));

/** 휴대폰에는 분할이 없음: 분할인 채로 접속했거나 창이 좁아지면 3D 로 바꾸고, 다시 넓어지면 되돌림 */
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const phone = window.matchMedia(PHONE_QUERY);
  const fit = () => {
    if (phone.matches && useUiStore.getState().view === 'split') {
      splitOnWide = true;
      useUiStore.setState({ view: '3d' });
    } else if (!phone.matches && splitOnWide) {
      splitOnWide = false;
      useUiStore.setState({ view: 'split' });
    }
  };
  fit();
  phone.addEventListener('change', fit);
}
