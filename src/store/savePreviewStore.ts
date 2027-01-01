import { create } from 'zustand';

/** 자동으로 저장할 수 없는 브라우저에서, 꾹 눌러 저장하도록 크게 보여 줄 그림 */
export interface SavePreview {
  file: File;
  /** data:image/png;base64,… 앱 안의 브라우저는 blob 주소의 그림을 저장하지 못하는 경우가 있음 */
  src: string;
}

interface SavePreviewState {
  preview: SavePreview | null;
  open: (preview: SavePreview) => void;
  /** 그림이 차지하던 메모리도 함께 놓아 줌 */
  close: () => void;
}

export const useSavePreviewStore = create<SavePreviewState>()((set) => ({
  preview: null,
  open: (preview) => set({ preview }),
  close: () => set({ preview: null }),
}));
