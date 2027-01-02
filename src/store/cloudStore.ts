import { create } from 'zustand';
import type { ToastKind } from '../components/layout/ToastBubble';
import { copyText } from '../lib/clipboard';
import { LayoutUnavailable, ShareRefused, loadLayout, uploadLayout } from '../lib/layoutApi';
import { keepCurrentWork, NO_ROOM_TO_KEEP } from '../lib/myRooms';
import { isNetworkError, isOnline, NETWORK_MESSAGE } from '../lib/network';
import { setUrlLayoutId, shareUrl } from '../lib/snapshot';
import { DEFAULT_HOUR, DEFAULT_TITLE, onLocked, useLayoutStore } from './layoutStore';

type Status = 'idle' | 'sharing' | 'loading' | 'error';

export interface ToastAction {
  label: string;
  run: () => void;
}

interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
  /** 글 옆의 작은 버튼. 누르면 알림을 닫고 실행 */
  action?: ToastAction;
}

interface CloudState {
  status: Status;
  toast: Toast | null;
  /** 공유 링크로 받은 배치를 엶. signal 로 취소하면 늦게 온 응답이 지금 배치를 덮어쓰지 않음 */
  load: (id: string, signal?: AbortSignal) => Promise<boolean>;
  /** 마지막 불러오기가 연결 문제로 실패해 다시 시도할 만한지 */
  retryable: boolean;
  /** 지금 배치의 공유 주소. 아직 올리지 않았거나 고쳤거나 시각을 바꿨으면 먼저 올림. 만들 수 없으면 안내를 띄우고 null */
  share: () => Promise<string | null>;
  /** 공유 주소를 만들어 복사. 주소는 만들었지만 복사가 막혔으면 그 주소를 돌려줌 */
  copyShareLink: () => Promise<string | null>;
  showToast: (kind: ToastKind, text: string, ms?: number, action?: ToastAction) => void;
}

/** 주소를 새로 연 것이 아니라 보던 화면을 새로고침한 것인지 */
const isReload = () => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastSeq = 0;
/** 올리는 중인 공유. 링크 복사와 QR 을 이어 눌러도 한 번만 올림 */
let uploading: Promise<string | null> | null = null;

export const useCloudStore = create<CloudState>()((set, get) => ({
  status: 'idle',
  toast: null,
  retryable: false,

  showToast: (kind, text, ms = 2800, action) => {
    clearTimeout(toastTimer);
    set({ toast: { id: ++toastSeq, kind, text, action } });
    toastTimer = setTimeout(() => set({ toast: null }), ms);
  },

  load: async (id, signal) => {
    set({ status: 'loading', retryable: false });
    try {
      const row = await loadLayout(id, signal);
      if (signal?.aborted) return false;
      if (!keepCurrentWork()) {
        set({ status: 'error' });
        get().showToast('error', NO_ROOM_TO_KEEP, 5000);
        return false;
      }
      const { cloudId, dirty, hour, applySnapshot, setHour } = useLayoutStore.getState();
      applySnapshot(row.room_data, { id: row.id, title: row.title });
      // 보던 링크를 새로고침했으면 맞춰 둔 시각 그대로. 시각이 담기지 않은 이전 링크는 처음 시각으로
      if (isReload() && cloudId === row.id && !dirty) setHour(hour);
      else if (useLayoutStore.getState().linkHour === null) setHour(DEFAULT_HOUR);
      setUrlLayoutId(row.id);
      set({ status: 'idle' });
      get().showToast('info', '방을 불러왔습니다', 1500);
      return true;
    } catch (e) {
      if (signal?.aborted) return false;
      set({ status: 'error', retryable: !(e instanceof LayoutUnavailable) });
      if (e instanceof LayoutUnavailable) get().showToast('error', e.message);
      else if (isNetworkError(e)) get().showToast('info', NETWORK_MESSAGE);
      else get().showToast('error', '방을 불러오지 못했어요. 잠시 후 다시 시도해 주세요');
      return false;
    }
  },

  share: async () => {
    if (!isOnline()) {
      get().showToast('info', NETWORK_MESSAGE);
      return null;
    }
    // 기다리는 버튼이 여럿이면 앞의 것이 실패했을 때도 한 번에 하나씩만 다시 올림
    while (uploading) await uploading;
    const layout = useLayoutStore.getState();
    // 내가 올린 링크인데 그 뒤로 시각을 바꿨으면 바꾼 시각으로 다시 올림. 받은 링크는 둘러보며 시각을 바꿔도 받은 그대로 전함
    const sameHour = layout.visiting || layout.hour === (layout.linkHour ?? DEFAULT_HOUR);
    if (layout.cloudId && !layout.dirty && sameHour) return shareUrl(layout.cloudId);

    set({ status: 'sharing' });
    uploading = uploadLayout(layout.title.trim().slice(0, 80) || DEFAULT_TITLE, layout.getSnapshot()).then(
      (id) => {
        uploading = null;
        useLayoutStore.getState().markShared(id, layout);
        set({ status: 'idle' });
        return shareUrl(id);
      },
      (e: unknown) => {
        uploading = null;
        console.error(e);
        set({ status: 'error' });
        if (isNetworkError(e)) get().showToast('info', NETWORK_MESSAGE);
        else if (e instanceof ShareRefused) get().showToast('error', e.message, 5000);
        else get().showToast('error', '공유 링크를 만들지 못했어요. 잠시 후 다시 시도해 주세요');
        return null;
      },
    );
    return uploading;
  },

  copyShareLink: async () => {
    const shared = get().share();
    if (!isOnline()) return shared; // 안내만 띄우고 클립보드는 건드리지 않음
    try {
      // 주소를 다 만들 때까지 기다렸다 복사하면 iPhone 이 막으므로, 누른 순간에 복사를 걸어 둠
      await copyText(
        shared.then((url) => {
          if (!url) throw new Error('공유 주소 없음');
          return url;
        }),
      );
      get().showToast('success', '공유 링크가 복사되었습니다');
      return null;
    } catch {
      return shared;
    }
  },
}));

const LOCKED = {
  item: '잠금을 해제한 뒤 수정할 수 있어요',
  angle: '이 각도로는 방 안에 다 들어가지 않아요',
  door: '현관이 잠겨 있어요. 현관 잠금을 해제한 뒤 문을 수정할 수 있어요',
};
onLocked((why) => {
  const { toast, showToast } = useCloudStore.getState();
  // 슬라이더를 끄는 동안 같은 안내가 깜빡이지 않게
  if (toast?.text !== LOCKED[why]) showToast('info', LOCKED[why]);
});
