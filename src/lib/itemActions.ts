import { useCloudStore } from '../store/cloudStore';
import { useLayoutStore } from '../store/layoutStore';
import { BATHROOM_ID } from './bathroom';
import { ENTRYWAY_ID } from './entryway';
import { MAX_FURNITURE } from './snapshot';

/** 고른 가구를 하나 더 놓음. 복제할 수 없으면 이유를 알림 */
export function duplicateOrExplain(id: string) {
  const result = useLayoutStore.getState().duplicateFurniture(id);
  if (result === 'ok') return;
  const name = id === BATHROOM_ID ? '화장실은' : id === ENTRYWAY_ID ? '현관은' : '베란다는';
  useCloudStore.getState().showToast(
    'info',
    result === 'limit' ? `가구는 방 하나에 ${MAX_FURNITURE}개까지 놓을 수 있어요` : result === 'single' ? `${name} 방에 하나만 둘 수 있어 복제할 수 없어요` : '복제는 가구와 내부 벽만 할 수 있어요',
  );
}
