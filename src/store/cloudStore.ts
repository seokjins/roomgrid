import { create } from 'zustand';
import { loadLayout, saveLayout, type LayoutSummary } from '../lib/layoutApi';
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
  load: (id: string) => Promise<boolean>;
  copyShareLink: () => Promise<void>;
  showToast: (kind: ToastKind, text: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastSeq = 0;

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // clipboard API가 막힌 환경(권한/비보안 컨텍스트) 대비
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('클립보드 복사 실패');
  }
}

export const useCloudStore = create<CloudState>()((set, get) => ({
  status: 'idle',
  history: readHistory(),
  toast: null,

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

  load: async (id) => {
    set({ status: 'loading' });
    try {
      const row = await loadLayout(id);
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
      set({ status: 'error' });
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
