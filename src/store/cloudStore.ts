import { create } from 'zustand';
import { copyText } from '../lib/clipboard';
import { LayoutUnavailable, loadLayout, saveLayout, type LayoutSummary } from '../lib/layoutApi';
import { pushHistory, readHistory } from '../lib/savedHistory';
import { setUrlLayoutId, shareUrl } from '../lib/snapshot';
import { DEFAULT_TITLE, useLayoutStore } from './layoutStore';

type Status = 'idle' | 'saving' | 'loading' | 'error';
type ToastKind = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

interface CloudState {
  status: Status;
  history: LayoutSummary[];
  toast: Toast | null;
  /** 현재 배치를 저장하고 새 id 반환 (실패 시 null) */
  save: () => Promise<string | null>;
  /** signal 로 취소하면 늦게 온 응답이 지금 배치를 덮어쓰지 않음 */
  load: (id: string, signal?: AbortSignal) => Promise<boolean>;
  /** 마지막 불러오기가 연결 문제로 실패해 다시 시도할 만한지 */
  retryable: boolean;
  copyShareLink: () => Promise<void>;
  showToast: (kind: ToastKind, text: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastSeq = 0;

export const useCloudStore = create<CloudState>()((set, get) => ({
  status: 'idle',
  history: readHistory(),
  toast: null,
  retryable: false,

  showToast: (kind, text) => {
    clearTimeout(toastTimer);
    set({ toast: { id: ++toastSeq, kind, text } });
    toastTimer = setTimeout(() => set({ toast: null }), 2800);
  },

  save: async () => {
    if (get().status === 'saving') return null;
    const layout = useLayoutStore.getState();
    set({ status: 'saving' });
    try {
      const row = await saveLayout({
        title: layout.title.trim() || DEFAULT_TITLE,
        optionName: layout.optionName,
        snapshot: layout.getSnapshot(),
      });
      useLayoutStore.getState().markSaved(row.id);
      setUrlLayoutId(row.id);
      set({ status: 'idle', history: pushHistory(row) });
      get().showToast('success', 'Saved to Cloud');
      return row.id;
    } catch (e) {
      set({ status: 'error' });
      get().showToast('error', e instanceof Error ? e.message : '저장 실패');
      return null;
    }
  },

  load: async (id, signal) => {
    set({ status: 'loading', retryable: false });
    try {
      const row = await loadLayout(id, signal);
      if (signal?.aborted) return false;
      useLayoutStore.getState().applySnapshot(row.room_data, {
        id: row.id,
        title: row.title,
        optionName: row.option_name,
      });
      setUrlLayoutId(row.id);
      const summary: LayoutSummary = {
        id: row.id,
        title: row.title,
        option_name: row.option_name,
        created_at: row.created_at,
      };
      set({ status: 'idle', history: pushHistory(summary) });
      get().showToast('info', `'${row.title}' (배치안 ${row.option_name}) 불러옴`);
      return true;
    } catch (e) {
      if (signal?.aborted) return false;
      set({ status: 'error', retryable: !(e instanceof LayoutUnavailable) });
      get().showToast('error', e instanceof Error ? e.message : '불러오기 실패');
      return false;
    }
  },

  copyShareLink: async () => {
    const { cloudId, dirty } = useLayoutStore.getState();
    // 저장 전이거나 저장 후 수정했다면 먼저 저장해서 링크가 현재 화면을 가리키게 함
    const id = cloudId && !dirty ? cloudId : await get().save();
    if (!id) return;
    try {
      await copyText(shareUrl(id));
      get().showToast('success', '공유 링크가 복사되었습니다');
    } catch {
      get().showToast('error', `복사 실패 · 직접 복사하세요: ${shareUrl(id)}`);
    }
  },
}));
