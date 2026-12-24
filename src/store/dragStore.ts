import { create } from 'zustand';

/** 3D 화면에서 가구·액자를 직접 끄는 상태 */
interface DragState {
  /** 선택한 것을 누르고 있는 중: 카메라 조작을 잠금 */
  held: boolean;
  /** 실제로 끌려 움직이는 중인 가구·액자 */
  moving: string | null;
}

export const useDragStore = create<DragState>()(() => ({ held: false, moving: null }));
