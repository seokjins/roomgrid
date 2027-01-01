import { create } from 'zustand';
import { fileMissing } from '../lib/lateFile';

interface SheetState {
  /** 4컷을 찍는 중. 3D 화면의 크기와 시점이 잠시 바뀜 */
  busy: boolean;
  /** 치수 도면을 그리는 중. 화면은 건드리지 않음 */
  drawing: boolean;
  /** 2D + 3D 3컷을 찍어 2×2 시트 PNG 로 저장. 만드는 코드는 누를 때 받음 */
  exportSheet: () => Promise<void>;
  /** 치수 도면 한 장을 PNG 로 저장. 만드는 코드는 누를 때 받음 */
  exportDrawing: () => Promise<void>;
}

export const useSheetStore = create<SheetState>()((set, get) => ({
  busy: false,
  drawing: false,

  exportSheet: async () => {
    if (get().busy || get().drawing) return;
    set({ busy: true });
    try {
      const sheet = await import('../lib/sheetExport').catch(fileMissing);
      await sheet?.exportSheet();
    } finally {
      set({ busy: false });
    }
  },

  exportDrawing: async () => {
    if (get().busy || get().drawing) return;
    set({ drawing: true });
    try {
      const drawing = await import('../lib/drawingExport').catch(fileMissing);
      await drawing?.exportDrawing();
    } finally {
      set({ drawing: false });
    }
  },
}));
