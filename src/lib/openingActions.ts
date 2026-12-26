import { useCloudStore } from '../store/cloudStore';
import { useLayoutStore } from '../store/layoutStore';
import type { Opening } from '../types/layout';
import { MAX_OPENINGS, OPENING_LABEL } from './openings';

const toast = (text: string) => useCloudStore.getState().showToast('info', text, 4000);

/** 문·창문을 벽의 빈자리에 추가하고 고른 상태로. 못 넣거나 폭을 줄였으면 이유를 알림 */
export function addOpeningOrExplain(kind: Opening['kind']) {
  const result = useLayoutStore.getState().addOpening(kind);
  const name = OPENING_LABEL[kind];
  if (result === 'limit') toast(`${kind === 'door' ? '문은' : '창문은'} ${MAX_OPENINGS[kind]}개까지 넣을 수 있어요. 작은 방에서도 서로 겹치지 않게 정한 개수예요`);
  else if (result === 'no-space') toast(`벽에 ${name}을 넣을 빈자리가 없어요. 다른 문·창문의 폭을 줄이거나 옮긴 뒤 다시 눌러 주세요`);
  else if (result !== 'ok') toast(`빈자리에 맞춰 ${name} 폭을 ${result.width}cm로 넣었어요`);
}

/** 문·창문 삭제. 마지막 문이면 지우지 않고 이유를 알림 */
export function removeOpeningOrExplain(id: string) {
  if (!useLayoutStore.getState().removeOpening(id)) toast('방에 드나들 문이 하나는 있어야 해서 마지막 문은 지울 수 없어요');
}

/** 방 크기를 바꾸는 동안 문·창문이 다른 벽으로 옮겨지거나 폭이 줄면 알림 */
export function explainMoved(before: Opening[]) {
  const after = useLayoutStore.getState().openings;
  const find = (o: Opening) => after.find((x) => x.id === o.id);
  if (before.some((o) => (find(o)?.wall ?? o.wall) !== o.wall)) toast('벽에 자리가 모자라 문·창문을 다른 벽으로 옮겼어요');
  else if (before.some((o) => (find(o)?.width ?? o.width) < o.width)) toast('벽 길이에 맞춰 문·창문 폭을 줄였어요');
}
