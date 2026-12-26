import { useLayoutStore } from '../store/layoutStore';
import { keepCurrentWork } from './myRooms';
import { setUrlLayoutId } from './snapshot';

/** 기본 배치로, blank 면 방 크기·문·창문을 둔 빈 방으로 초기화. 저장하지 않은 작업은 자동 보관에 남겨 둠. 맡기지 못했으면 false (되돌리기로는 복구됨) */
export function resetRoom(blank: boolean): boolean {
  const kept = keepCurrentWork();
  useLayoutStore.getState().reset(blank);
  setUrlLayoutId(null);
  return kept;
}
