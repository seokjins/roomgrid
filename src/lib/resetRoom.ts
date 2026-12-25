import { useLayoutStore } from '../store/layoutStore';
import { keepCurrentWork } from './myRooms';
import { setUrlLayoutId } from './snapshot';

/** 기본 방으로 초기화. 저장하지 않은 작업은 저장함에 남겨 둠 */
export function resetRoom() {
  keepCurrentWork();
  useLayoutStore.getState().reset();
  setUrlLayoutId(null);
}
