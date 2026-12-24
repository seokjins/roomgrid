import { create } from 'zustand';

/** 처음 켤 때 실제로 끝나야 하는 일들. 로딩 화면의 진행률이 이 상태를 그대로 따라감 */
interface BootState {
  /** 주소의 ?id= 배치: 없음 · 받는 중 · 연결 실패 · 끝남(열 수 없는 배치로 확인된 경우 포함) */
  data: 'none' | 'loading' | 'failed' | 'done';
  /** 3D 화면: 기다리는 중 · Canvas 가 붙음 · 텍스처와 셰이더까지 준비돼 그릴 수 있음 */
  scene: 'waiting' | 'mounted' | 'ready';
  /** 새 버전으로 다시 열면서 쓰던 배치를 이어 받음: 주소의 ?id= 배치를 다시 받지 않음 */
  resumed: boolean;
  /** 로딩 화면이 걷혔는지 */
  finished: boolean;
}

export const useBootStore = create<BootState>()(() => ({ data: 'none', scene: 'waiting', resumed: false, finished: false }));
