import { create } from 'zustand';
import { fileMissing } from '../lib/lateFile';

interface SheetState {
  busy: boolean;
  /** 2D + 3D 3컷을 찍어 2×2 시트 PNG 로 저장. 만드는 코드는 누를 때 받음 */
  exportSheet: () => Promise<void>;
}

export const useSheetStore = create<SheetState>()((set, get) => ({
  busy: false,

  exportSheet: async () => {
    if (get().busy) return;
    set({ busy: true });
    try {
      const sheet = await import('../lib/sheetExport').catch(fileMissing);
      await sheet?.exportSheet();
    } finally {
      set({ busy: false });
    }
  },
}));
