import { create } from 'zustand';

/** 사용법을 봤는지 이 기기에 남기는 기록: 없음(처음) · 'hint'(말풍선을 한 번 보임) · '1'(버튼을 눌러 봄) */
const KEY = 'roomgrid_guide_seen';

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return '1'; // 기록할 수 없는 브라우저에서는 매번 안내하지 않게
  }
};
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
  /** 아직 한 번도 열지 않음: 버튼에 점 표시 */
  fresh: boolean;
  show: () => void;
  close: () => void;
}

export const useGuideStore = create<GuideState>()((set) => ({
  open: false,
  fresh: read() !== '1',
  show: () => {
    write('1');
    set({ open: true, fresh: false });
  },
  close: () => set({ open: false }),
}));

/** 말풍선을 보여 줄 차례면 true. 한 번만 */
export function takeGuideHint(): boolean {
  if (read() !== null) return false;
  write('hint');
  return true;
}
