import { create } from 'zustand';

/** 앱을 열 때 사용법을 저절로 띄울지: 없음(띄움) · '2026-12-28'(그날 하루는 띄우지 않음) · 'done'(끝까지 봐서 더 띄우지 않음) */
const KEY = 'roomgrid_guide_auto';
/** 이번에 앱을 연 동안 이미 띄웠는지. 새로고침이나 새 버전으로 다시 열 때 또 뜨지 않게 */
const SHOWN_KEY = 'roomgrid_guide_shown';

/** 기기 시계 기준 오늘 (자정이 지나면 바뀜) */
function today(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

const write = (value: string) => {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* 다음에 다시 안내할 뿐 */
  }
};

/**
 * 사용법 창. 여닫는 상태를 창 밖에 두어, 안드로이드 앱의 뒤로 가기 버튼도 open 을 보고 close() 만 부르면 닫을 수 있게 함
 */
interface GuideState {
  open: boolean;
  /** 앱을 열 때 저절로 뜬 창: [오늘 하루 다시 보지 않기]를 함께 보임 */
  auto: boolean;
  show: () => void;
  close: () => void;
  /** 오늘 하루 다시 띄우지 않음 */
  snooze: () => void;
  /** 마지막 단계의 [시작하기]: 더는 저절로 띄우지 않음 */
  finish: () => void;
}

export const useGuideStore = create<GuideState>()((set) => ({
  open: false,
  auto: false,
  show: () => set({ open: true, auto: false }),
  close: () => set({ open: false }),
  snooze: () => {
    write(today());
    set({ open: false });
  },
  finish: () => {
    write('done');
    set({ open: false });
  },
}));

/** 앱을 연 뒤 한 번 부름. 띄울 차례면 사용법을 띄움 */
export function openGuideOnStart() {
  try {
    const seen = localStorage.getItem(KEY);
    if (seen === 'done' || seen === today() || sessionStorage.getItem(SHOWN_KEY)) return;
    sessionStorage.setItem(SHOWN_KEY, '1');
  } catch {
    return; // 기록할 수 없는 브라우저에서는 매번 뜨지 않게
  }
  useGuideStore.setState({ open: true, auto: true });
}
